import { DataSource, UpdateEvent } from 'typeorm';

import { ConfigService } from '@nestjs/config';

import { UserEntity } from '../../users/entities/users.entity';
import { UserRole } from '../../users/users.constants';
import { TokenOwnerType } from '../auth.constants';
import { AccessTokenEntity, LongLiveTokenEntity, RefreshTokenEntity, TokenEntity } from '../entities/auth.entity';

import { TokenMetadataService, tokenMetadataCapacity } from './token-metadata.service';

describe('Bounded runtime token metadata', () => {
	let service: TokenMetadataService;
	let query: jest.Mock;
	let accessQuery: jest.Mock;
	let access: AccessTokenEntity;
	let database: DataSource;
	let row: LongLiveTokenEntity;

	beforeEach(() => {
		row = Object.assign(new LongLiveTokenEntity(), {
			id: 'token',
			hashedToken: 'hash',
			ownerType: TokenOwnerType.DISPLAY,
			tokenOwnerId: 'display',
			revoked: false,
			expiresAt: new Date(Date.now() + 60_000),
		});
		query = jest.fn().mockResolvedValue(row);
		access = Object.assign(new AccessTokenEntity(), {
			id: 'access',
			revoked: false,
			expiresAt: null,
			owner: Object.assign(new UserEntity(), { id: 'user', role: UserRole.ADMIN }),
			children: [Object.assign(new RefreshTokenEntity(), { revoked: false })],
		});
		accessQuery = jest.fn().mockResolvedValue(access);
		const builder = {
			leftJoinAndSelect: jest.fn().mockReturnThis(),
			select: jest.fn().mockReturnThis(),
			where: jest.fn().mockReturnThis(),
			andWhere: jest.fn().mockReturnThis(),
			getOne: accessQuery,
		};
		database = {
			subscribers: [],
			getRepository: () => ({
				findOne: query,
				existsBy: () => Promise.resolve(true),
				createQueryBuilder: () => builder,
			}),
		} as unknown as DataSource;
		service = new TokenMetadataService(database, new ConfigService({ FB_PROPERTY_VALUE_LOCKS_ENABLED: false }));
	});
	afterEach(() => service.onModuleDestroy());

	it('coalesces cold reads and detaches facts including expiry dates', async () => {
		const [first, second] = await Promise.all([service.findByHash('hash'), service.findByHash('hash')]);
		expect(query).toHaveBeenCalledTimes(1);
		first.revoked = true;
		first.expiresAt.setFullYear(1990);
		expect(second.revoked).toBe(false);
		expect(second.expiresAt.getTime()).toBe(row.expiresAt.getTime());
		expect((await service.findByHash('hash')).revoked).toBe(false);
	});

	it('discards an in-flight grant after revocation and does not retain rejected facts', async () => {
		let finish!: (row: LongLiveTokenEntity) => void;
		query.mockImplementationOnce(() => new Promise<LongLiveTokenEntity>((resolve) => (finish = resolve)));
		const pending = service.findByHash('hash');
		service.beforeUpdate({
			metadata: { inheritanceTree: [TokenEntity, LongLiveTokenEntity] },
			entity: { revoked: true },
			queryRunner: { isTransactionActive: false },
		} as unknown as UpdateEvent<LongLiveTokenEntity>);
		query.mockResolvedValue({ ...row, revoked: true });
		finish(row);
		expect((await pending).revoked).toBe(true);
		expect((await service.findByHash('hash')).revoked).toBe(true);
		expect(query).toHaveBeenCalledTimes(3);
	});

	it('does not let an obsolete rejected read remove a newer coalesced lookup', async () => {
		let rejectOld!: (error: Error) => void;
		let finishNew!: (row: LongLiveTokenEntity) => void;
		query
			.mockImplementationOnce(() => new Promise((_, reject) => (rejectOld = reject)))
			.mockImplementationOnce(() => new Promise((resolve) => (finishNew = resolve)));
		const old = expect(service.findByHash('hash')).rejects.toThrow('database unavailable');
		service.invalidate();
		const current = service.findByHash('hash');
		rejectOld(new Error('database unavailable'));
		await old;
		const coalesced = service.findByHash('hash');
		finishNew(row);
		await Promise.all([current, coalesced]);
		expect(query).toHaveBeenCalledTimes(2);
	});

	it('never retains negative lookups', async () => {
		query.mockResolvedValue(null);
		for (let i = 0; i < 3; i++) expect(await service.findByHash('missing')).toBeNull();
		expect(query).toHaveBeenCalledTimes(3);
	});

	it('limits retained facts with LRU eviction', async () => {
		for (let i = 0; i < tokenMetadataCapacity; i++) await service.findByHash(`hash-${i}`);
		await service.findByHash('hash-0'); // Keep the first credential hot.
		await service.findByHash('overflow');
		query.mockClear();
		await service.findByHash('hash-0');
		expect(query).not.toHaveBeenCalled();
		await service.findByHash('hash-1');
		expect(query).toHaveBeenCalledTimes(1);
	});

	it('bounds pending coalescing while falling back to fresh reads on overflow', async () => {
		let finish!: (row: LongLiveTokenEntity) => void;
		const delayed = new Promise<LongLiveTokenEntity>((resolve) => (finish = resolve));
		query.mockReturnValue(delayed);
		const requests = Array.from({ length: tokenMetadataCapacity }, (_, i) => service.findByHash(`hash-${i}`));
		requests.push(service.findByHash('overflow'), service.findByHash('overflow'), service.findByHash('hash-0'));
		expect(query).toHaveBeenCalledTimes(tokenMetadataCapacity + 2);
		finish(row);
		await Promise.all(requests);
		query.mockClear();
		await service.findByHash('overflow');
		expect(query).toHaveBeenCalledTimes(1);
	});

	it('invalidates combined usage/security updates rather than treating them as telemetry', async () => {
		await service.findByHash('hash');
		service.afterUpdate({
			metadata: { inheritanceTree: [TokenEntity, LongLiveTokenEntity] },
			entity: { lastUsedAt: new Date(), revoked: true },
			queryRunner: { isTransactionActive: false },
		} as unknown as UpdateEvent<LongLiveTokenEntity>);
		query.mockResolvedValue({ ...row, revoked: true });
		expect((await service.findByHash('hash')).revoked).toBe(true);
	});

	it('unregisters itself and prevents pending reads from refilling after shutdown', async () => {
		let finish!: (row: LongLiveTokenEntity) => void;
		query.mockImplementationOnce(() => new Promise<LongLiveTokenEntity>((resolve) => (finish = resolve)));
		const pending = service.findByHash('hash');
		const unrelated = {};
		database.subscribers.push(unrelated);
		service.onModuleDestroy();
		finish(row);
		await pending;
		expect(database.subscribers).toEqual([unrelated]);
		query.mockClear();
		await service.findByHash('hash');
		expect(query).toHaveBeenCalledTimes(1);
	});
	it('shares the capacity limit between long-lived and access-token facts', async () => {
		for (let i = 0; i < tokenMetadataCapacity; i++) await service.findByHash(`hash-${i}`);
		await service.findAccessToken('user', 'access-hash');
		await service.findAccessToken('user', 'access-hash');
		expect(accessQuery).toHaveBeenCalledTimes(1);
		query.mockClear();
		await service.findByHash('hash-0');
		expect(query).toHaveBeenCalledTimes(1);
	});

	it('discards an in-flight access role when its user is updated', async () => {
		let finish!: (value: AccessTokenEntity) => void;
		accessQuery.mockImplementationOnce(() => new Promise<AccessTokenEntity>((resolve) => (finish = resolve)));
		const pending = service.findAccessToken('user', 'access-hash');
		service.beforeUpdate({
			metadata: { inheritanceTree: [UserEntity] },
			entity: { role: UserRole.USER },
			queryRunner: { isTransactionActive: false },
		} as unknown as UpdateEvent<UserEntity>);
		accessQuery.mockResolvedValue(
			Object.assign(new AccessTokenEntity(), access, { owner: { id: 'user', role: UserRole.USER } }),
		);
		finish(access);
		expect((await pending).owner.role).toBe(UserRole.USER);
		expect((await service.findAccessToken('user', 'access-hash')).owner.role).toBe(UserRole.USER);
		expect(accessQuery).toHaveBeenCalledTimes(2);
	});

	it('propagates access lookup failures and retries without retaining a missing credential', async () => {
		accessQuery.mockRejectedValueOnce(new Error('database unavailable'));
		await expect(service.findAccessToken('user', 'access-hash')).rejects.toThrow('database unavailable');
		expect((await service.findAccessToken('user', 'access-hash')).owner.role).toBe(UserRole.ADMIN);
		expect(accessQuery).toHaveBeenCalledTimes(2);
	});
});
