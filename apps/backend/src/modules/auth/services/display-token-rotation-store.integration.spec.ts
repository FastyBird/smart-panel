import { EntitySchema, UpdateEvent } from 'typeorm';
import { v4 as uuid } from 'uuid';

import { ConfigService } from '@nestjs/config';

import { SqliteDataSource } from '../../../common/database/sqlite-data-source';
import { DisplayEntity } from '../../displays/entities/displays.entity';
import { UserEntity } from '../../users/entities/users.entity';
import { TokenOwnerType } from '../auth.constants';
import { AccessTokenEntity, LongLiveTokenEntity, RefreshTokenEntity, TokenEntity } from '../entities/auth.entity';
import { hashToken } from '../utils/token.utils';

import { TokenMetadataService } from './token-metadata.service';
import { TokenUsageService } from './token-usage.service';
import { TokensService } from './tokens.service';

/** Only the id of a display matters here, so its table is created without the tables it relates to. */
const displaySchema = new EntitySchema<Pick<DisplayEntity, 'id'>>({
	name: 'DisplayEntity',
	target: DisplayEntity,
	tableName: 'displays_module_displays',
	columns: { id: { type: 'varchar', primary: true } },
});

describe('Display token rotation store operations with real SQLite', () => {
	let database: SqliteDataSource;
	let metadata: TokenMetadataService;
	let service: TokensService;

	const insertDisplayToken = async (
		displayId: string,
		name: string,
		values: Partial<Pick<LongLiveTokenEntity, 'revoked' | 'rotatedAt' | 'successorId' | 'ownerType'>> = {},
	): Promise<string> => {
		const id = uuid();

		await database
			.createQueryBuilder()
			.insert()
			.into(LongLiveTokenEntity)
			.values({
				id,
				hashedToken: hashToken(name),
				ownerType: TokenOwnerType.DISPLAY,
				tokenOwnerId: displayId,
				name,
				expiresAt: new Date(Date.now() + 3_600_000),
				...values,
			})
			.callListeners(false)
			.execute();

		return id;
	};

	const row = (id: string) => database.getRepository(LongLiveTokenEntity).findOneByOrFail({ id });

	const liveIds = async (displayId: string) =>
		(
			await database.getRepository(LongLiveTokenEntity).findBy({
				ownerType: TokenOwnerType.DISPLAY,
				tokenOwnerId: displayId,
				revoked: false,
			})
		)
			.map((token) => token.id)
			.sort();

	const successorOf = (name: string, id: string = uuid()) => ({
		id,
		token: `${name}-raw-token`,
		expiresAt: new Date(Date.now() + 3_600_000),
		name: `Display Token - ${name}`,
		description: null,
	});

	const rotate = (tokenId: string, displayId: string, successor = successorOf('successor')) =>
		service.rotateDisplayToken({ tokenId, displayId, successor });

	beforeEach(async () => {
		database = await new SqliteDataSource({
			type: 'sqlite',
			database: ':memory:',
			synchronize: true,
			entities: [UserEntity, TokenEntity, AccessTokenEntity, RefreshTokenEntity, LongLiveTokenEntity, displaySchema],
		}).initialize();
		metadata = new TokenMetadataService(database, new ConfigService({ FB_PROPERTY_VALUE_LOCKS_ENABLED: false }));
		service = new TokensService(
			database.getRepository(TokenEntity),
			null as never,
			database,
			new TokenUsageService(database),
			metadata,
		);
	});

	afterEach(async () => {
		metadata?.onModuleDestroy();
		if (database?.isInitialized) await database.destroy();
	});

	it('rotates a live display token in one write: links and stores its successor, revokes the other tokens', async () => {
		const displayId = uuid();
		const presented = await insertDisplayToken(displayId, 'presented');
		const other = await insertDisplayToken(displayId, 'other');
		const successor = successorOf('successor');
		const before = Date.now();

		expect(await rotate(presented, displayId, successor)).toBe(true);

		const presentedRow = await row(presented);
		const successorRow = await row(successor.id);

		expect(presentedRow.revoked).toBe(true);
		expect(presentedRow.successorId).toBe(successor.id);
		expect(presentedRow.rotatedAt?.getTime()).toBeGreaterThanOrEqual(before - 1_000);
		expect((await row(other)).revoked).toBe(true);
		expect((await row(other)).rotatedAt).toBeNull();
		expect(successorRow.revoked).toBe(false);
		expect(successorRow.ownerType).toBe(TokenOwnerType.DISPLAY);
		expect(successorRow.tokenOwnerId).toBe(displayId);
		expect(successorRow.hashedToken).toBe(hashToken(successor.token));
		expect(successorRow.expiresAt?.getTime()).toBe(successor.expiresAt.getTime());
		expect(successorRow.name).toBe(successor.name);
		expect(await liveIds(displayId)).toEqual([successor.id]);
	});

	it('refuses a second rotation and stores nothing for it', async () => {
		const displayId = uuid();
		const presented = await insertDisplayToken(displayId, 'presented');
		const first = successorOf('first');
		const second = successorOf('second');

		expect(await rotate(presented, displayId, first)).toBe(true);
		expect(await rotate(presented, displayId, second)).toBe(false);

		expect((await row(presented)).successorId).toBe(first.id);
		expect(await database.getRepository(LongLiveTokenEntity).findOneBy({ id: second.id })).toBeNull();
		expect(await liveIds(displayId)).toEqual([first.id]);
	});

	it('refuses to rotate a display token that was revoked without rotation, and stores nothing', async () => {
		const displayId = uuid();
		const presented = await insertDisplayToken(displayId, 'presented', { revoked: true });
		const successor = successorOf('successor');

		expect(await rotate(presented, displayId, successor)).toBe(false);
		expect((await row(presented)).rotatedAt).toBeNull();
		expect(await database.getRepository(LongLiveTokenEntity).findOneBy({ id: successor.id })).toBeNull();
	});

	it('refuses to rotate a token of another display or another owner type', async () => {
		const displayId = uuid();
		const foreign = await insertDisplayToken(uuid(), 'foreign');
		const userToken = await insertDisplayToken(displayId, 'user', { ownerType: TokenOwnerType.USER });

		expect(await rotate(foreign, displayId)).toBe(false);
		expect(await rotate(userToken, displayId)).toBe(false);
		expect((await row(foreign)).revoked).toBe(false);
		expect((await row(userToken)).revoked).toBe(false);
		expect(await liveIds(displayId)).toEqual([]);
	});

	it('leaves the tokens of other displays and of users with the same owner id untouched', async () => {
		const displayId = uuid();
		const presented = await insertDisplayToken(displayId, 'presented');
		const otherDisplay = await insertDisplayToken(uuid(), 'other-display');
		const sameIdUser = await insertDisplayToken(displayId, 'same-id-user', { ownerType: TokenOwnerType.USER });

		await rotate(presented, displayId);

		expect((await row(otherDisplay)).revoked).toBe(false);
		expect((await row(sameIdUser)).revoked).toBe(false);
	});

	it('rolls everything back when storing the successor fails: only the presented token stays live', async () => {
		const displayId = uuid();
		const presented = await insertDisplayToken(displayId, 'presented');
		const existing = await insertDisplayToken(uuid(), 'existing');

		// The successor's id collides with a stored row, so its insert fails after the claim in the same transaction.
		await expect(rotate(presented, displayId, successorOf('successor', existing))).rejects.toThrow();

		const presentedRow = await row(presented);

		expect(presentedRow.revoked).toBe(false);
		expect(presentedRow.rotatedAt).toBeNull();
		expect(presentedRow.successorId).toBeNull();
		expect(await liveIds(displayId)).toEqual([presented]);
	});

	it('rolls everything back when the write is interrupted after the successor is stored', async () => {
		const displayId = uuid();
		const presented = await insertDisplayToken(displayId, 'presented');
		const other = await insertDisplayToken(displayId, 'other');
		const successor = successorOf('successor');
		const interrupt = {
			beforeUpdate(event: UpdateEvent<unknown>) {
				// The last statement of the rotation (revoking the display's other tokens) dies, e.g. a lost connection.
				if (Object.keys(event.entity ?? {}).join(',') === 'revoked') {
					throw new Error('connection lost');
				}
			},
		};

		database.subscribers.push(interrupt);

		try {
			await expect(rotate(presented, displayId, successor)).rejects.toThrow('connection lost');
		} finally {
			database.subscribers.splice(database.subscribers.indexOf(interrupt), 1);
		}

		expect(await database.getRepository(LongLiveTokenEntity).findOneBy({ id: successor.id })).toBeNull();
		expect((await row(presented)).rotatedAt).toBeNull();
		expect(await liveIds(displayId)).toEqual([presented, other].sort());
	});

	it('serialises with a re-pair: a revoke that lands first makes the rotation fail and store nothing', async () => {
		const displayId = uuid();
		const presented = await insertDisplayToken(displayId, 'presented');
		const successor = successorOf('successor');

		// What registerDisplay does before it issues the new pairing's token.
		await service.revokeByOwnerId(displayId, TokenOwnerType.DISPLAY);

		expect(await rotate(presented, displayId, successor)).toBe(false);
		expect(await database.getRepository(LongLiveTokenEntity).findOneBy({ id: successor.id })).toBeNull();
		expect(await liveIds(displayId)).toEqual([]);
	});

	it('serialises with a re-pair: a revoke that lands after the rotation also revokes the successor', async () => {
		const displayId = uuid();
		const presented = await insertDisplayToken(displayId, 'presented');
		const successor = successorOf('successor');

		const [rotated] = await Promise.all([
			rotate(presented, displayId, successor),
			service.revokeByOwnerId(displayId, TokenOwnerType.DISPLAY),
		]);

		// Whichever ran first, nothing of this display is live once both have settled.
		expect(typeof rotated).toBe('boolean');
		expect(await liveIds(displayId)).toEqual([]);
	});

	it('reports a rotated token as revoked and rotated for authentication, also when it was cached', async () => {
		const displayId = uuid();

		await database.getRepository(DisplayEntity).insert({ id: displayId });

		const presented = await insertDisplayToken(displayId, 'presented');

		const cached = await service.findAuthenticationTokenByHash(hashToken('presented'));

		expect(cached?.revoked).toBe(false);
		expect(cached?.rotatedAt).toBeNull();

		await rotate(presented, displayId);

		const after = await service.findAuthenticationTokenByHash(hashToken('presented'));

		expect(after?.revoked).toBe(true);
		expect(after?.rotatedAt).not.toBeNull();
		expect(Number.isFinite(new Date(after?.rotatedAt ?? Number.NaN).getTime())).toBe(true);
	});
});
