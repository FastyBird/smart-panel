import { v4 as uuid } from 'uuid';

import { ConfigService } from '@nestjs/config';

import { SqliteDataSource } from '../../../common/database/sqlite-data-source';
import { UserEntity } from '../../users/entities/users.entity';
import { TokenOwnerType } from '../auth.constants';
import { AccessTokenEntity, LongLiveTokenEntity, RefreshTokenEntity, TokenEntity } from '../entities/auth.entity';
import { hashToken } from '../utils/token.utils';

import { TokenMetadataService } from './token-metadata.service';
import { TokenUsageService } from './token-usage.service';
import { TokensService } from './tokens.service';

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

	beforeEach(async () => {
		database = await new SqliteDataSource({
			type: 'sqlite',
			database: ':memory:',
			synchronize: true,
			entities: [UserEntity, TokenEntity, AccessTokenEntity, RefreshTokenEntity, LongLiveTokenEntity],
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

	it('claims a live display token once, links its successor and revokes the display’s other tokens', async () => {
		const displayId = uuid();
		const presented = await insertDisplayToken(displayId, 'presented');
		const other = await insertDisplayToken(displayId, 'other');
		const successor = await insertDisplayToken(displayId, 'successor');
		const before = Date.now();

		const claimed = await service.claimDisplayTokenRotation({
			tokenId: presented,
			displayId,
			successorId: successor,
		});

		expect(claimed).toBe(true);

		const presentedRow = await row(presented);

		expect(presentedRow.revoked).toBe(true);
		expect(presentedRow.successorId).toBe(successor);
		expect(presentedRow.rotatedAt?.getTime()).toBeGreaterThanOrEqual(before - 1_000);
		expect((await row(other)).revoked).toBe(true);
		expect((await row(other)).rotatedAt).toBeNull();
		expect((await row(successor)).revoked).toBe(false);
	});

	it('refuses a second claim and leaves the first successor in place', async () => {
		const displayId = uuid();
		const presented = await insertDisplayToken(displayId, 'presented');
		const first = await insertDisplayToken(displayId, 'first');
		const second = await insertDisplayToken(displayId, 'second');

		expect(await service.claimDisplayTokenRotation({ tokenId: presented, displayId, successorId: first })).toBe(true);
		expect(await service.claimDisplayTokenRotation({ tokenId: presented, displayId, successorId: second })).toBe(false);

		expect((await row(presented)).successorId).toBe(first);
		expect((await row(first)).revoked).toBe(false);
		// The winner's claim revoked every other live token of the display, the loser's new one included.
		expect((await row(second)).revoked).toBe(true);
	});

	it('refuses to claim a display token that was revoked without rotation', async () => {
		const displayId = uuid();
		const presented = await insertDisplayToken(displayId, 'presented', { revoked: true });
		const successor = await insertDisplayToken(displayId, 'successor');

		expect(await service.claimDisplayTokenRotation({ tokenId: presented, displayId, successorId: successor })).toBe(
			false,
		);
		expect((await row(presented)).rotatedAt).toBeNull();
		expect((await row(successor)).revoked).toBe(false);
	});

	it('refuses to claim a token of another display or another owner type', async () => {
		const displayId = uuid();
		const foreign = await insertDisplayToken(uuid(), 'foreign');
		const userToken = await insertDisplayToken(displayId, 'user', { ownerType: TokenOwnerType.USER });
		const successor = await insertDisplayToken(displayId, 'successor');

		expect(await service.claimDisplayTokenRotation({ tokenId: foreign, displayId, successorId: successor })).toBe(
			false,
		);
		expect(await service.claimDisplayTokenRotation({ tokenId: userToken, displayId, successorId: successor })).toBe(
			false,
		);
		expect((await row(foreign)).revoked).toBe(false);
		expect((await row(userToken)).revoked).toBe(false);
	});

	it('leaves the tokens of other displays and of users with the same owner id untouched', async () => {
		const displayId = uuid();
		const presented = await insertDisplayToken(displayId, 'presented');
		const successor = await insertDisplayToken(displayId, 'successor');
		const otherDisplay = await insertDisplayToken(uuid(), 'other-display');
		const sameIdUser = await insertDisplayToken(displayId, 'same-id-user', { ownerType: TokenOwnerType.USER });

		await service.claimDisplayTokenRotation({ tokenId: presented, displayId, successorId: successor });

		expect((await row(otherDisplay)).revoked).toBe(false);
		expect((await row(sameIdUser)).revoked).toBe(false);
	});

	it('reports a claimed token as revoked and rotated for authentication, also when it was cached', async () => {
		const displayId = uuid();
		const presented = await insertDisplayToken(displayId, 'presented');
		const successor = await insertDisplayToken(displayId, 'successor');

		const cached = await service.findAuthenticationTokenByHash(hashToken('presented'));

		expect(cached?.revoked).toBe(false);
		expect(cached?.rotatedAt).toBeNull();

		await service.claimDisplayTokenRotation({ tokenId: presented, displayId, successorId: successor });

		const after = await service.findAuthenticationTokenByHash(hashToken('presented'));

		expect(after?.revoked).toBe(true);
		expect(after?.rotatedAt).not.toBeNull();
		expect(Number.isFinite(new Date(after?.rotatedAt ?? Number.NaN).getTime())).toBe(true);
	});

	it('removes an issued display token by id, and only a long-lived one', async () => {
		const displayId = uuid();
		const issued = await insertDisplayToken(displayId, 'issued');

		await service.removeIssuedDisplayToken(issued);

		expect(await database.getRepository(LongLiveTokenEntity).findOneBy({ id: issued })).toBeNull();
	});
});
