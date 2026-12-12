import { DeleteResult, ObjectLiteral, QueryRunner, Repository, UpdateResult } from 'typeorm';
import { v4 as uuid } from 'uuid';

import { ConfigService } from '@nestjs/config';

import { SqliteDataSource } from '../../../common/database/sqlite-data-source';
import { UserEntity } from '../../users/entities/users.entity';
import { AccessTokenEntity, LongLiveTokenEntity, RefreshTokenEntity, TokenEntity } from '../entities/auth.entity';
import { hashToken } from '../utils/token.utils';

import { TokenMetadataService } from './token-metadata.service';
import { TokenUsageService } from './token-usage.service';
import { TokensService } from './tokens.service';

describe('Refresh rotation store operations with real SQLite', () => {
	let database: SqliteDataSource;
	let metadata: TokenMetadataService;
	let service: TokensService;
	let owner: UserEntity;

	const insertPair = async (ownerId: string, name: string, rotatedAt: Date | null = null) => {
		const accessId = uuid();
		const refreshId = uuid();
		await database
			.createQueryBuilder()
			.insert()
			.into(AccessTokenEntity)
			.values({ id: accessId, ownerId, hashedToken: hashToken(`${name}-access`) })
			.callListeners(false)
			.execute();
		await database
			.createQueryBuilder()
			.insert()
			.into(RefreshTokenEntity)
			.values({
				id: refreshId,
				ownerId,
				parentId: accessId,
				hashedToken: hashToken(`${name}-refresh`),
				revoked: rotatedAt !== null,
				rotatedAt,
				successorId: rotatedAt ? uuid() : null,
			})
			.callListeners(false)
			.execute();
		return { accessId, refreshId };
	};

	const exists = async (type: typeof AccessTokenEntity | typeof RefreshTokenEntity, id: string) =>
		(await database.getRepository(type).findOneBy({ id })) !== null;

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
		owner = await database.getRepository(UserEntity).save({ username: 'test-owner' });
	});

	afterEach(async () => {
		jest.restoreAllMocks();
		metadata?.onModuleDestroy();
		if (database?.isInitialized) await database.destroy();
	});

	it('finds a refresh token by its hash with its owner and parent', async () => {
		const { accessId, refreshId } = await insertPair(owner.id, 'a');

		const found = await service.findRefreshTokenByHash(hashToken('a-refresh'));

		expect(found).toBeInstanceOf(RefreshTokenEntity);
		expect(found?.id).toBe(refreshId);
		expect(found?.owner.id).toBe(owner.id);
		expect(found?.parent.id).toBe(accessId);
		expect(await service.findRefreshTokenByHash(hashToken('unknown'))).toBeNull();
	});

	it('does not return an access or long-lived token with the same hash', async () => {
		await insertPair(owner.id, 'a');
		await database
			.createQueryBuilder()
			.insert()
			.into(LongLiveTokenEntity)
			.values({ id: uuid(), tokenOwnerId: owner.id, hashedToken: hashToken('ll'), name: 'test' })
			.callListeners(false)
			.execute();

		expect(await service.findRefreshTokenByHash(hashToken('a-access'))).toBeNull();
		expect(await service.findRefreshTokenByHash(hashToken('ll'))).toBeNull();
	});

	it('claims an unrotated refresh token once and revokes its access token in the same write', async () => {
		const { accessId, refreshId } = await insertPair(owner.id, 'a');
		const successorId = uuid();
		const before = Date.now();

		const claimed = await service.claimRefreshRotation({
			refreshTokenId: refreshId,
			parentAccessTokenId: accessId,
			successorId,
		});

		expect(claimed).toBe(true);
		const refresh = await database.getRepository(RefreshTokenEntity).findOneByOrFail({ id: refreshId });
		expect(refresh.revoked).toBe(true);
		expect(refresh.rotatedAt?.getTime()).toBeGreaterThanOrEqual(before);
		expect(refresh.rotatedAt?.getTime()).toBeLessThanOrEqual(Date.now());
		expect(refresh.successorId).toBe(successorId);
		expect((await database.getRepository(AccessTokenEntity).findOneByOrFail({ id: accessId })).revoked).toBe(true);
	});

	it('refuses a second claim and leaves the first successor in place', async () => {
		const { accessId, refreshId } = await insertPair(owner.id, 'a');
		const first = uuid();
		const claim = { refreshTokenId: refreshId, parentAccessTokenId: accessId };

		expect(await service.claimRefreshRotation({ ...claim, successorId: first })).toBe(true);
		const rotatedAt = (await database.getRepository(RefreshTokenEntity).findOneByOrFail({ id: refreshId })).rotatedAt;
		await new Promise((resolve) => setTimeout(resolve, 5));
		expect(await service.claimRefreshRotation({ ...claim, successorId: uuid() })).toBe(false);

		const refresh = await database.getRepository(RefreshTokenEntity).findOneByOrFail({ id: refreshId });
		expect(refresh.successorId).toBe(first);
		expect(refresh.rotatedAt?.getTime()).toBe(rotatedAt?.getTime());
	});

	it('rolls the refresh update back when revoking the parent access token fails', async () => {
		const { accessId, refreshId } = await insertPair(owner.id, 'a');
		// eslint-disable-next-line @typescript-eslint/unbound-method
		const originalUpdate = Repository.prototype.update;
		const refreshUpdated = jest.fn();

		const update = jest.spyOn(Repository.prototype, 'update').mockImplementation(function (
			this: Repository<ObjectLiteral>,
			...args: Parameters<Repository<ObjectLiteral>['update']>
		) {
			if (this.target === AccessTokenEntity) {
				return Promise.reject(new Error('disk I/O error'));
			}

			refreshUpdated();

			return originalUpdate.apply(this, args) as Promise<UpdateResult>;
		});

		await expect(
			service.claimRefreshRotation({ refreshTokenId: refreshId, parentAccessTokenId: accessId, successorId: uuid() }),
		).rejects.toThrow('disk I/O error');
		expect(refreshUpdated).toHaveBeenCalledTimes(1);

		update.mockRestore();

		const refresh = await database.getRepository(RefreshTokenEntity).findOneByOrFail({ id: refreshId });
		expect(refresh.revoked).toBe(false);
		expect(refresh.rotatedAt).toBeNull();
		expect(refresh.successorId).toBeNull();
		expect((await database.getRepository(AccessTokenEntity).findOneByOrFail({ id: accessId })).revoked).toBe(false);

		const successorId = uuid();
		expect(
			await service.claimRefreshRotation({ refreshTokenId: refreshId, parentAccessTokenId: accessId, successorId }),
		).toBe(true);
		expect((await database.getRepository(RefreshTokenEntity).findOneByOrFail({ id: refreshId })).successorId).toBe(
			successorId,
		);
	});

	it('refuses to claim a refresh token that was revoked without rotation', async () => {
		const { accessId, refreshId } = await insertPair(owner.id, 'a');
		await database.getRepository(RefreshTokenEntity).update(refreshId, { revoked: true });

		const claimed = await service.claimRefreshRotation({
			refreshTokenId: refreshId,
			parentAccessTokenId: accessId,
			successorId: uuid(),
		});

		expect(claimed).toBe(false);
		const refresh = await database.getRepository(RefreshTokenEntity).findOneByOrFail({ id: refreshId });
		expect(refresh.rotatedAt).toBeNull();
		expect(refresh.successorId).toBeNull();
		expect((await database.getRepository(AccessTokenEntity).findOneByOrFail({ id: accessId })).revoked).toBe(false);
	});

	it('refuses to claim a rotated refresh token whose revoked flag was cleared', async () => {
		const { accessId, refreshId } = await insertPair(owner.id, 'a', new Date('2026-01-01T10:00:00.000Z'));
		const before = await database.getRepository(RefreshTokenEntity).findOneByOrFail({ id: refreshId });
		await database.getRepository(RefreshTokenEntity).update(refreshId, { revoked: false });

		const claimed = await service.claimRefreshRotation({
			refreshTokenId: refreshId,
			parentAccessTokenId: accessId,
			successorId: uuid(),
		});

		expect(claimed).toBe(false);
		const refresh = await database.getRepository(RefreshTokenEntity).findOneByOrFail({ id: refreshId });
		expect(refresh.successorId).toBe(before.successorId);
		expect(refresh.rotatedAt?.getTime()).toBe(before.rotatedAt?.getTime());
		expect((await database.getRepository(AccessTokenEntity).findOneByOrFail({ id: accessId })).revoked).toBe(false);
	});

	it('marks the old access token revoked for authentication after a claim, also when it was cached', async () => {
		const { accessId, refreshId } = await insertPair(owner.id, 'a');
		const accessHash = hashToken('a-access');

		expect((await service.findAuthenticationAccessToken(owner.id, accessHash))?.revoked).toBe(false);
		// A second read is served from the shared cache, without touching SQLite.
		// Every runner shares this prototype; createQueryRunner() returns a new runner per call.
		const query = jest.spyOn(Object.getPrototypeOf(database.createQueryRunner()) as QueryRunner, 'query');
		const repository = jest.spyOn(database, 'getRepository');
		expect((await service.findAuthenticationAccessToken(owner.id, accessHash))?.revoked).toBe(false);
		expect(query).not.toHaveBeenCalled();
		expect(repository).not.toHaveBeenCalled();
		query.mockRestore();
		repository.mockRestore();

		await service.claimRefreshRotation({
			refreshTokenId: refreshId,
			parentAccessTokenId: accessId,
			successorId: uuid(),
		});

		expect((await service.findAuthenticationAccessToken(owner.id, accessHash))?.revoked).toBe(true);
	});

	it('keeps rotated refresh tokens older than the cut-off as tombstones and removes only their access tokens', async () => {
		const now = Date.now();
		const old = await insertPair(owner.id, 'old', new Date(now - 120_000));
		const fresh = await insertPair(owner.id, 'fresh', new Date(now));
		const unrotated = await insertPair(owner.id, 'unrotated');
		const other = await database.getRepository(UserEntity).save({ username: 'other-owner' });
		const foreign = await insertPair(other.id, 'foreign', new Date(now - 120_000));

		const removed = await service.removeRotatedRefreshTokens(owner.id, new Date(now - 60_000));

		expect(removed).toBe(1);
		expect(await exists(AccessTokenEntity, old.accessId)).toBe(false);
		const tombstone = await database.getRepository(RefreshTokenEntity).findOneByOrFail({ id: old.refreshId });
		expect(tombstone.parentId).toBeNull();
		expect(tombstone.revoked).toBe(true);
		expect(tombstone.rotatedAt).toBeInstanceOf(Date);
		expect(await service.findRefreshTokenByHash(hashToken('old-refresh'))).not.toBeNull();
		for (const kept of [fresh, unrotated, foreign]) {
			expect(await exists(RefreshTokenEntity, kept.refreshId)).toBe(true);
			expect(await exists(AccessTokenEntity, kept.accessId)).toBe(true);
		}

		// A second pass has nothing left to detach.
		expect(await service.removeRotatedRefreshTokens(owner.id, new Date(now - 60_000))).toBe(0);
	});

	it("removes the owner's rotated tombstones once they expire, never live or foreign tokens", async () => {
		const now = Date.now();
		const expired = await insertPair(owner.id, 'expired', new Date(now - 120_000));
		const live = await insertPair(owner.id, 'live');
		const other = await database.getRepository(UserEntity).save({ username: 'other-owner' });
		const foreign = await insertPair(other.id, 'foreign', new Date(now - 120_000));
		const past = new Date(now - 1_000);

		for (const id of [expired.refreshId, live.refreshId, foreign.refreshId]) {
			await database.getRepository(RefreshTokenEntity).update({ id }, { expiresAt: past });
		}

		await service.removeRotatedRefreshTokens(owner.id, new Date(now - 60_000));

		expect(await exists(RefreshTokenEntity, expired.refreshId)).toBe(false);
		expect(await exists(RefreshTokenEntity, live.refreshId)).toBe(true);
		expect(await exists(RefreshTokenEntity, foreign.refreshId)).toBe(true);
	});

	it('leaves an expired rotated row still linked to its access token for the global sweep', async () => {
		const now = Date.now();
		// Rotated inside the grace period, so the owner pass does not detach it, but already expired.
		const linked = await insertPair(owner.id, 'linked-expired', new Date(now));

		await database
			.getRepository(RefreshTokenEntity)
			.update({ id: linked.refreshId }, { expiresAt: new Date(now - 1_000) });

		expect(await service.removeRotatedRefreshTokens(owner.id, new Date(now - 60_000))).toBe(0);
		expect(await exists(RefreshTokenEntity, linked.refreshId)).toBe(true);
		expect(await exists(AccessTokenEntity, linked.accessId)).toBe(true);

		expect(await service.removeExpiredRotatedRefreshTokens()).toBe(1);
		expect(await exists(RefreshTokenEntity, linked.refreshId)).toBe(false);
		expect(await exists(AccessTokenEntity, linked.accessId)).toBe(false);
	});

	it('revokes a whole refresh token family and its access tokens, and nothing else', async () => {
		const root = await insertPair(owner.id, 'root', new Date());
		const child = await insertPair(owner.id, 'child');
		const unrelated = await insertPair(owner.id, 'unrelated');
		await database.getRepository(RefreshTokenEntity).update({ id: child.refreshId }, { familyId: root.refreshId });

		expect(await service.revokeRefreshFamily(root.refreshId)).toBe(2);

		for (const member of [root, child]) {
			expect((await database.getRepository(RefreshTokenEntity).findOneByOrFail({ id: member.refreshId })).revoked).toBe(
				true,
			);
			expect((await database.getRepository(AccessTokenEntity).findOneByOrFail({ id: member.accessId })).revoked).toBe(
				true,
			);
		}
		expect(
			(await database.getRepository(RefreshTokenEntity).findOneByOrFail({ id: unrelated.refreshId })).revoked,
		).toBe(false);
		expect((await database.getRepository(AccessTokenEntity).findOneByOrFail({ id: unrelated.accessId })).revoked).toBe(
			false,
		);
		expect(await service.revokeRefreshFamily('unknown-family')).toBe(0);
	});

	it('keeps the access-token link of a rotated refresh token when removing its access token fails', async () => {
		const now = Date.now();
		const old = await insertPair(owner.id, 'old', new Date(now - 120_000));
		const deleteSpy = jest.spyOn(Repository.prototype, 'delete').mockRejectedValueOnce(new Error('database busy'));

		expect(await service.removeRotatedRefreshTokens(owner.id, new Date(now - 60_000))).toBe(0);

		const kept = await database.getRepository(RefreshTokenEntity).findOneByOrFail({ id: old.refreshId });
		expect(kept.parentId).toBe(old.accessId);
		expect(await exists(AccessTokenEntity, old.accessId)).toBe(true);

		deleteSpy.mockRestore();

		// The next pass retries it.
		expect(await service.removeRotatedRefreshTokens(owner.id, new Date(now - 60_000))).toBe(1);
		expect(await exists(AccessTokenEntity, old.accessId)).toBe(false);
		expect(await exists(RefreshTokenEntity, old.refreshId)).toBe(true);
	});

	it('removes expired rotated tombstones of every owner with their access tokens, never live tokens', async () => {
		const now = Date.now();
		const other = await database.getRepository(UserEntity).save({ username: 'other-owner' });
		const detached = await insertPair(owner.id, 'detached', new Date(now - 120_000));
		const linked = await insertPair(other.id, 'linked', new Date(now - 120_000));
		const unexpired = await insertPair(owner.id, 'unexpired', new Date(now - 120_000));
		const expiredLive = await insertPair(owner.id, 'expired-live');
		const past = new Date(now - 1_000);

		await database.getRepository(RefreshTokenEntity).update({ id: detached.refreshId }, { parentId: null as never });
		await database.getRepository(AccessTokenEntity).delete({ id: detached.accessId });
		for (const id of [detached.refreshId, linked.refreshId, expiredLive.refreshId]) {
			await database.getRepository(RefreshTokenEntity).update({ id }, { expiresAt: past });
		}

		expect(await service.removeExpiredRotatedRefreshTokens()).toBe(2);

		expect(await exists(RefreshTokenEntity, detached.refreshId)).toBe(false);
		expect(await exists(RefreshTokenEntity, linked.refreshId)).toBe(false);
		expect(await exists(AccessTokenEntity, linked.accessId)).toBe(false);
		for (const kept of [unexpired, expiredLive]) {
			expect(await exists(RefreshTokenEntity, kept.refreshId)).toBe(true);
			expect(await exists(AccessTokenEntity, kept.accessId)).toBe(true);
		}
		expect(await service.removeExpiredRotatedRefreshTokens()).toBe(0);
	});

	it('sweeps expired tombstones in bounded batches, keeping finished batches when a later one fails', async () => {
		const now = Date.now();
		const pairs: { accessId: string; refreshId: string }[] = [];

		for (let index = 0; index < 5; index++) {
			pairs.push(await insertPair(owner.id, `batched-${index}`, new Date(now - 120_000)));
		}
		await database
			.getRepository(RefreshTokenEntity)
			.update({ ownerId: owner.id }, { expiresAt: new Date(now - 1_000) });

		const transactionSpy = jest.spyOn(database, 'transaction');
		const realDelete = Object.getOwnPropertyDescriptor(Repository.prototype, 'delete')?.value as (
			this: Repository<ObjectLiteral>,
			criteria: unknown,
		) => Promise<DeleteResult>;
		let deletes = 0;
		// Batch 1 deletes its refresh rows, then its access tokens; batch 2 fails on its refresh rows.
		const deleteSpy = jest.spyOn(Repository.prototype, 'delete').mockImplementation(function (
			this: Repository<ObjectLiteral>,
			criteria: unknown,
		) {
			deletes++;

			return deletes === 3 ? Promise.reject(new Error('database busy')) : Reflect.apply(realDelete, this, [criteria]);
		});

		await expect(service.removeExpiredRotatedRefreshTokens(new Date(), 2)).rejects.toThrow('database busy');

		deleteSpy.mockRestore();

		const remaining = await database.getRepository(RefreshTokenEntity).countBy({ ownerId: owner.id });
		expect(remaining).toBe(3);

		transactionSpy.mockClear();

		// 3 rows left in batches of 2: a full batch, then a short one that ends the sweep.
		expect(await service.removeExpiredRotatedRefreshTokens(new Date(), 2)).toBe(3);
		expect(transactionSpy).toHaveBeenCalledTimes(2);

		for (const pair of pairs) {
			expect(await exists(RefreshTokenEntity, pair.refreshId)).toBe(false);
			expect(await exists(AccessTokenEntity, pair.accessId)).toBe(false);
		}

		transactionSpy.mockRestore();
	});

	it('revokes a successor stored by a concurrent rotation, whose claim then fails', async () => {
		const root = await insertPair(owner.id, 'root', new Date());
		const live = await insertPair(owner.id, 'live');
		// A rotation of `live` has stored its successor but not claimed `live` yet.
		const successor = await insertPair(owner.id, 'successor');
		for (const member of [live, successor]) {
			await database.getRepository(RefreshTokenEntity).update({ id: member.refreshId }, { familyId: root.refreshId });
		}

		expect(await service.revokeRefreshFamily(root.refreshId)).toBe(3);

		expect(
			(await database.getRepository(RefreshTokenEntity).findOneByOrFail({ id: successor.refreshId })).revoked,
		).toBe(true);
		expect((await database.getRepository(AccessTokenEntity).findOneByOrFail({ id: successor.accessId })).revoked).toBe(
			true,
		);
		expect(
			await service.claimRefreshRotation({
				refreshTokenId: live.refreshId,
				parentAccessTokenId: live.accessId,
				successorId: successor.refreshId,
			}),
		).toBe(false);
	});

	it('marks a cached access token of the family revoked for authentication', async () => {
		const root = await insertPair(owner.id, 'root');
		const accessHash = hashToken('root-access');

		expect((await service.findAuthenticationAccessToken(owner.id, accessHash))?.revoked).toBe(false);

		await service.revokeRefreshFamily(root.refreshId);

		expect((await service.findAuthenticationAccessToken(owner.id, accessHash))?.revoked).toBe(true);
	});
});
