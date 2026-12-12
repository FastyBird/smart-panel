import { EntityManager, QueryRunner } from 'typeorm';

import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';

import { DEFAULT_TOKEN_EXPIRATION } from '../../../app.constants';
import { SqliteDataSource } from '../../../common/database/sqlite-data-source';
import { UserEntity } from '../../users/entities/users.entity';
import { UserRole } from '../../users/users.constants';
import { REFRESH_TOKEN_REUSE_GRACE_MS, TokenOwnerType, TokenType } from '../auth.constants';
import { AuthException, AuthUnauthorizedException } from '../auth.exceptions';
import { CreateAccessTokenDto, CreateRefreshTokenDto } from '../dto/create-token.dto';
import { UpdateAccessTokenDto, UpdateRefreshTokenDto } from '../dto/update-token.dto';
import { AccessTokenEntity, LongLiveTokenEntity, RefreshTokenEntity, TokenEntity } from '../entities/auth.entity';
import { RefreshTokenModel } from '../models/auth.model';
import { hashToken } from '../utils/token.utils';

import { AuthService } from './auth.service';
import { TokenMetadataService } from './token-metadata.service';
import { TokenPairService } from './token-pair.service';
import { TokenUsageService } from './token-usage.service';
import { TokensTypeMapperService } from './tokens-type-mapper.service';
import { TokensService } from './tokens.service';

type SpyableLogger = Record<string, (...args: unknown[]) => void>;

/** The private `logger` of a service, so a spec can spy on it. */
const loggerOf = (service: object): SpyableLogger => (service as unknown as { logger: SpyableLogger }).logger;

jest.mock('bcrypt', () => ({ __esModule: true, default: { compare: jest.fn().mockResolvedValue(true) } }));

describe('AuthService.refreshAccessToken with real SQLite and JwtService', () => {
	let database: SqliteDataSource;
	let tokens: TokensService;
	let jwt: JwtService;
	let pairs: TokenPairService;
	let authService: AuthService;
	let user: UserEntity;

	const refreshRows = () => database.getRepository(RefreshTokenEntity).find({ where: { ownerId: user.id } });
	const liveRefreshRows = async () => (await refreshRows()).filter((row) => !row.revoked);

	const signIn = async () => {
		const { accessToken, refreshToken } = await authService.login({ username: 'test-owner', password: 'pw' });

		return { accessToken, refreshToken };
	};

	beforeEach(async () => {
		database = await new SqliteDataSource({
			type: 'sqlite',
			database: ':memory:',
			synchronize: true,
			entities: [UserEntity, TokenEntity, AccessTokenEntity, RefreshTokenEntity, LongLiveTokenEntity],
		}).initialize();

		const mapper = new TokensTypeMapperService();

		mapper.registerMapping<AccessTokenEntity, CreateAccessTokenDto, UpdateAccessTokenDto>({
			type: TokenType.ACCESS,
			class: AccessTokenEntity,
			createDto: CreateAccessTokenDto,
			updateDto: UpdateAccessTokenDto,
		});
		mapper.registerMapping<RefreshTokenEntity, CreateRefreshTokenDto, UpdateRefreshTokenDto>({
			type: TokenType.REFRESH,
			class: RefreshTokenEntity,
			createDto: CreateRefreshTokenDto,
			updateDto: UpdateRefreshTokenDto,
		});

		tokens = new TokensService(
			database.getRepository(TokenEntity),
			mapper,
			database,
			new TokenUsageService(database),
			new TokenMetadataService(database, new ConfigService({ FB_PROPERTY_VALUE_LOCKS_ENABLED: false })),
		);
		jwt = new JwtService({ secret: 'test-secret', signOptions: { expiresIn: DEFAULT_TOKEN_EXPIRATION } });
		pairs = new TokenPairService(tokens, jwt);
		user = await database
			.getRepository(UserEntity)
			.save({ username: 'test-owner', password: 'hashed', role: UserRole.OWNER });

		const usersService = {
			getOneOrThrow: jest.fn(async (id: string) => database.getRepository(UserEntity).findOneByOrFail({ id })),
			findByUsername: jest.fn().mockImplementation(() => Promise.resolve(user)),
			findByEmail: jest.fn().mockResolvedValue(null),
		};

		authService = new AuthService(
			usersService as never,
			tokens,
			jwt,
			{ notify: jest.fn().mockResolvedValue(undefined) } as never,
			pairs,
		);
	});

	afterEach(async () => {
		jest.restoreAllMocks();

		if (database?.isInitialized) await database.destroy();
	});

	it('rotates: returns a new pair, marks the presented token rotated and revokes the old access token', async () => {
		const first = await signIn();
		const result = await authService.refreshAccessToken(first.refreshToken);

		expect(result.accessToken).not.toBe(first.accessToken);
		expect(result.refreshToken).not.toBe(first.refreshToken);

		const oldRow = await tokens.findRefreshTokenByHash(hashToken(first.refreshToken));
		const newRow = await tokens.findRefreshTokenByHash(hashToken(result.refreshToken));

		expect(oldRow?.revoked).toBe(true);
		expect(oldRow?.rotatedAt).toBeInstanceOf(Date);
		expect(oldRow?.successorId).toBe(newRow?.id);
		expect(oldRow?.parent.revoked).toBe(true);

		const facts = await tokens.findAuthenticationAccessToken(user.id, hashToken(result.accessToken));

		expect(facts?.revoked).toBe(false);
		expect(facts?.refreshRevoked).toBe(false);
	});

	it('rejects the old access token after rotation even when its facts were cached', async () => {
		const first = await signIn();
		const hash = hashToken(first.accessToken);

		expect((await tokens.findAuthenticationAccessToken(user.id, hash))?.revoked).toBe(false);
		// A second read is served from the shared cache, without touching SQLite.
		// Every runner shares this prototype; createQueryRunner() returns a new runner per call.
		const query = jest.spyOn(Object.getPrototypeOf(database.createQueryRunner()) as QueryRunner, 'query');
		const repository = jest.spyOn(database, 'getRepository');
		expect((await tokens.findAuthenticationAccessToken(user.id, hash))?.revoked).toBe(false);
		expect(query).not.toHaveBeenCalled();
		expect(repository).not.toHaveBeenCalled();
		query.mockRestore();
		repository.mockRestore();

		await authService.refreshAccessToken(first.refreshToken);

		expect((await tokens.findAuthenticationAccessToken(user.id, hash))?.revoked).toBe(true);
	});

	it('answers both of two concurrent refreshes with the same pair and keeps one live pair', async () => {
		const first = await signIn();
		// eslint-disable-next-line @typescript-eslint/unbound-method
		const original = TokensService.prototype.claimRefreshRotation;
		let competitor: RefreshTokenModel | undefined;

		jest.spyOn(tokens, 'claimRefreshRotation').mockImplementationOnce(async (claim) => {
			competitor = await authService.refreshAccessToken(first.refreshToken);

			return original.call(tokens, claim) as Promise<boolean>;
		});

		const loser = await authService.refreshAccessToken(first.refreshToken);

		expect(competitor).toBeDefined();
		expect(loser).toEqual(competitor);
		expect(await liveRefreshRows()).toHaveLength(1);
		expect(await database.getRepository(AccessTokenEntity).find({ where: { revoked: false } })).toHaveLength(1);
		// the original pair (revoked) and the winner's pair only
		expect(await database.getRepository(AccessTokenEntity).count()).toBe(2);
		expect(await database.getRepository(RefreshTokenEntity).count()).toBe(2);
	});

	it('rejects a lost claim when the user role changed after the winner rotated', async () => {
		const first = await signIn();
		// eslint-disable-next-line @typescript-eslint/unbound-method
		const original = TokensService.prototype.claimRefreshRotation;
		const warn = jest.spyOn(loggerOf(authService), 'warn');

		jest.spyOn(tokens, 'claimRefreshRotation').mockImplementationOnce(async (claim) => {
			await authService.refreshAccessToken(first.refreshToken);
			await database.getRepository(UserEntity).update({ id: user.id }, { role: UserRole.USER });

			return original.call(tokens, claim) as Promise<boolean>;
		});

		await expect(authService.refreshAccessToken(first.refreshToken)).rejects.toBeInstanceOf(AuthUnauthorizedException);
		expect(warn).toHaveBeenCalledWith(
			'Rotated refresh token rejected',
			expect.objectContaining({ reason: 'reissue_mismatch' }),
		);
	});

	it('keeps one live pair when two refreshes run at once', async () => {
		const first = await signIn();
		const [a, b] = await Promise.all([
			authService.refreshAccessToken(first.refreshToken),
			authService.refreshAccessToken(first.refreshToken),
		]);

		expect(a).toEqual(b);
		expect(await liveRefreshRows()).toHaveLength(1);
		expect(await database.getRepository(RefreshTokenEntity).count()).toBe(2);
	});

	it('stamps rotatedAt inside the claim transaction, not before it is admitted', async () => {
		const first = await signIn();
		const original = database.transaction.bind(database) as (
			callback: (manager: EntityManager) => Promise<unknown>,
		) => Promise<unknown>;
		const windows: { start: number; end: number }[] = [];

		// Every transaction waits 50 ms for admission, as a queued SQLite writer would.
		jest.spyOn(database, 'transaction').mockImplementation((async (
			callback: (manager: EntityManager) => Promise<unknown>,
		) => {
			await new Promise((resolve) => setTimeout(resolve, 50));

			return original(async (manager) => {
				const window = { start: Date.now(), end: Number.POSITIVE_INFINITY };

				windows.push(window);

				try {
					return await callback(manager);
				} finally {
					window.end = Date.now();
				}
			});
		}) as never);

		await authService.refreshAccessToken(first.refreshToken);

		const rotatedAt = (await tokens.findRefreshTokenByHash(hashToken(first.refreshToken)))?.rotatedAt?.getTime();

		expect(rotatedAt).toBeDefined();
		expect(windows.some(({ start, end }) => rotatedAt >= start && rotatedAt <= end)).toBe(true);
	});

	it('keeps rotated tokens whose grace has passed as tombstones and removes their access tokens', async () => {
		const first = await signIn();
		const second = await authService.refreshAccessToken(first.refreshToken);
		const firstRow = await tokens.findRefreshTokenByHash(hashToken(first.refreshToken));

		await database
			.getRepository(RefreshTokenEntity)
			.update({ id: firstRow?.id }, { rotatedAt: new Date(Date.now() - REFRESH_TOKEN_REUSE_GRACE_MS - 1000) });

		await authService.refreshAccessToken(second.refreshToken);

		const tombstone = await database.getRepository(RefreshTokenEntity).findOneBy({ id: firstRow?.id });
		expect(tombstone?.revoked).toBe(true);
		expect(tombstone?.parentId).toBeNull();
		expect(await database.getRepository(AccessTokenEntity).findOneBy({ id: firstRow?.parent.id })).toBeNull();
	});

	it('passes the login family on through every rotation', async () => {
		const first = await signIn();
		const second = await authService.refreshAccessToken(first.refreshToken);
		const third = await authService.refreshAccessToken(second.refreshToken);
		const firstRow = await tokens.findRefreshTokenByHash(hashToken(first.refreshToken));

		expect(firstRow?.familyId).toBe(firstRow?.id);
		expect((await tokens.findRefreshTokenByHash(hashToken(second.refreshToken)))?.familyId).toBe(firstRow?.id);
		expect((await tokens.findRefreshTokenByHash(hashToken(third.refreshToken)))?.familyId).toBe(firstRow?.id);

		const otherLogin = await tokens.findRefreshTokenByHash(hashToken((await signIn()).refreshToken));

		expect(otherLogin?.familyId).toBe(otherLogin?.id);
	});

	it('treats a token issued before families existed as the root of its own family', async () => {
		const legacy = await signIn();
		const legacyRow = await tokens.findRefreshTokenByHash(hashToken(legacy.refreshToken));

		await database.getRepository(RefreshTokenEntity).update({ id: legacyRow?.id }, { familyId: null });

		const next = await authService.refreshAccessToken(legacy.refreshToken);

		expect((await tokens.findRefreshTokenByHash(hashToken(next.refreshToken)))?.familyId).toBe(legacyRow?.id);

		await authService.logout(legacy.refreshToken);

		await expect(authService.refreshAccessToken(next.refreshToken)).rejects.toBeInstanceOf(AuthUnauthorizedException);
	});

	describe('logout', () => {
		it('revokes the session: its refresh tokens and access tokens, but not other sessions', async () => {
			const first = await signIn();
			const second = await authService.refreshAccessToken(first.refreshToken);
			const other = await signIn();

			await authService.logout(second.refreshToken);

			await expect(authService.refreshAccessToken(second.refreshToken)).rejects.toBeInstanceOf(
				AuthUnauthorizedException,
			);
			const secondRow = await tokens.findRefreshTokenByHash(hashToken(second.refreshToken));
			expect(secondRow?.revoked).toBe(true);
			expect(secondRow?.parent.revoked).toBe(true);
			// The rotated predecessor can no longer be answered with the revoked successor within the grace period.
			await expect(authService.refreshAccessToken(first.refreshToken)).rejects.toBeInstanceOf(
				AuthUnauthorizedException,
			);
			await expect(authService.refreshAccessToken(other.refreshToken)).resolves.toBeDefined();
		});

		it('ends the session when given a rotated token of it', async () => {
			const first = await signIn();
			const second = await authService.refreshAccessToken(first.refreshToken);

			await authService.logout(first.refreshToken);

			await expect(authService.refreshAccessToken(second.refreshToken)).rejects.toBeInstanceOf(
				AuthUnauthorizedException,
			);
		});

		it('is a silent no-op for an invalid, foreign-signed or access token', async () => {
			const first = await signIn();
			const foreign = new JwtService({ secret: 'other-secret' }).sign({ sub: user.id });

			for (const token of ['not-a-jwt', foreign, first.accessToken]) {
				await expect(authService.logout(token)).resolves.toBeUndefined();
			}

			await expect(authService.refreshAccessToken(first.refreshToken)).resolves.toBeDefined();
		});
	});

	describe('rejecting a presented token', () => {
		it('rejects an access token that is not a refresh token row', async () => {
			const first = await signIn();

			await expect(authService.refreshAccessToken(first.accessToken)).rejects.toBeInstanceOf(AuthUnauthorizedException);
		});

		it('rejects a long-lived token row whose hash matches the presented token', async () => {
			const first = await signIn();
			const longLived = jwt.sign({ sub: user.id, role: user.role }, { expiresIn: '1d' });

			await database
				.createQueryBuilder()
				.insert()
				.into(LongLiveTokenEntity)
				.values({
					id: 'long-lived-row',
					hashedToken: hashToken(longLived),
					expiresAt: new Date(Date.now() + 86_400_000),
					revoked: false,
					ownerType: TokenOwnerType.USER,
					tokenOwnerId: user.id,
					name: 'long',
				} as never)
				.callListeners(false)
				.execute();

			expect(await tokens.findRefreshTokenByHash(hashToken(longLived))).toBeNull();
			await expect(authService.refreshAccessToken(longLived)).rejects.toBeInstanceOf(AuthUnauthorizedException);
			// the real refresh token of the session is untouched
			await expect(authService.refreshAccessToken(first.refreshToken)).resolves.toBeDefined();
		});

		it('rejects a token that is not stored at all', async () => {
			await signIn();

			const unknown = jwt.sign({ sub: user.id, role: user.role }, { expiresIn: '1d' });

			await expect(authService.refreshAccessToken(unknown)).rejects.toBeInstanceOf(AuthUnauthorizedException);
		});

		it('rejects a string that is not a JWT', async () => {
			await expect(authService.refreshAccessToken('not-a-jwt')).rejects.toBeInstanceOf(AuthUnauthorizedException);
		});

		it('rejects a stored refresh token whose subject is not the row owner', async () => {
			await signIn();

			const other = await database.getRepository(UserEntity).save({ username: 'other', role: UserRole.USER });
			// Valid signature, stored hash, but signed for another subject than the row's owner.
			const foreign = jwt.sign({ sub: other.id, role: other.role }, { expiresIn: '1d' });
			const row = (await refreshRows())[0];

			await database
				.createQueryBuilder()
				.update(RefreshTokenEntity)
				.set({ hashedToken: hashToken(foreign) })
				.where('id = :id', { id: row.id })
				.callListeners(false)
				.execute();

			expect((await tokens.findRefreshTokenByHash(hashToken(foreign)))?.owner.id).toBe(user.id);
			await expect(authService.refreshAccessToken(foreign)).rejects.toBeInstanceOf(AuthUnauthorizedException);
			expect((await database.getRepository(RefreshTokenEntity).findOneByOrFail({ id: row.id })).revoked).toBe(false);
		});
	});

	it('throws AuthException and removes the new pair when the rotation claim fails', async () => {
		const first = await signIn();

		jest.spyOn(tokens, 'claimRefreshRotation').mockRejectedValueOnce(new Error('database is locked'));

		await expect(authService.refreshAccessToken(first.refreshToken)).rejects.toBeInstanceOf(AuthException);

		const row = await tokens.findRefreshTokenByHash(hashToken(first.refreshToken));

		expect(row?.revoked).toBe(false);
		expect(row?.rotatedAt).toBeNull();
		expect(row?.successorId).toBeNull();
		expect(await database.getRepository(RefreshTokenEntity).count()).toBe(1);
		expect(await database.getRepository(AccessTokenEntity).count()).toBe(1);
		expect(await database.getRepository(AccessTokenEntity).count({ where: { revoked: false } })).toBe(1);
	});

	it('rejects without the theft-signal log when the presented row is revoked without rotation during a lost claim', async () => {
		const first = await signIn();
		// eslint-disable-next-line @typescript-eslint/unbound-method
		const original = TokensService.prototype.claimRefreshRotation;
		const warn = jest.spyOn(loggerOf(authService), 'warn');

		jest.spyOn(tokens, 'claimRefreshRotation').mockImplementationOnce(async (claim) => {
			await tokens.revokeUserCredentials(user.id);

			return original.call(tokens, claim) as Promise<boolean>;
		});

		await expect(authService.refreshAccessToken(first.refreshToken)).rejects.toBeInstanceOf(AuthUnauthorizedException);

		expect(
			warn.mock.calls.some(([message]) => String(message as string).includes('Rotated refresh token rejected')),
		).toBe(false);
		// only the original pair remains; the request's own new pair is gone
		expect(await database.getRepository(RefreshTokenEntity).count()).toBe(1);
		expect(await database.getRepository(AccessTokenEntity).count()).toBe(1);
	});

	it('revokes the loser pair when removing it fails on a lost claim', async () => {
		const first = await signIn();
		// eslint-disable-next-line @typescript-eslint/unbound-method
		const original = TokensService.prototype.claimRefreshRotation;
		let competitor: RefreshTokenModel | undefined;

		jest.spyOn(tokens, 'claimRefreshRotation').mockImplementationOnce(async (claim) => {
			competitor = await authService.refreshAccessToken(first.refreshToken);

			return original.call(tokens, claim) as Promise<boolean>;
		});
		jest.spyOn(tokens, 'remove').mockRejectedValueOnce(new Error('disk I/O error'));

		const loser = await authService.refreshAccessToken(first.refreshToken);

		expect(loser).toEqual(competitor);
		expect(await liveRefreshRows()).toHaveLength(1);
		expect(await database.getRepository(AccessTokenEntity).find({ where: { revoked: false } })).toHaveLength(1);
		// the loser's pair stays as revoked rows
		expect(await database.getRepository(RefreshTokenEntity).count()).toBe(3);
		expect(await database.getRepository(AccessTokenEntity).count()).toBe(3);
	});

	describe('when both the claim and the confirming re-read fail', () => {
		const failClaim = (commit: boolean) => {
			// eslint-disable-next-line @typescript-eslint/unbound-method
			const original = TokensService.prototype.claimRefreshRotation;

			jest.spyOn(tokens, 'claimRefreshRotation').mockImplementationOnce(async (claim) => {
				if (commit) {
					await original.call(tokens, claim);
				}

				jest.spyOn(tokens, 'findOne').mockRejectedValueOnce(new Error('disk I/O error'));

				throw new Error('connection lost');
			});
		};

		it('keeps the issued pair so a retry of a committed claim recovers it', async () => {
			const first = await signIn();

			failClaim(true);

			await expect(authService.refreshAccessToken(first.refreshToken)).rejects.toBeInstanceOf(AuthException);

			const presented = await tokens.findRefreshTokenByHash(hashToken(first.refreshToken));
			const retry = await authService.refreshAccessToken(first.refreshToken);

			expect((await tokens.findRefreshTokenByHash(hashToken(retry.refreshToken)))?.id).toBe(presented?.successorId);
			expect(await liveRefreshRows()).toHaveLength(1);
		});

		it('leaves an uncommitted claim retryable', async () => {
			const first = await signIn();

			failClaim(false);

			await expect(authService.refreshAccessToken(first.refreshToken)).rejects.toBeInstanceOf(AuthException);

			const presented = await tokens.findRefreshTokenByHash(hashToken(first.refreshToken));

			expect(presented?.revoked).toBe(false);
			expect(presented?.rotatedAt).toBeNull();
			// The kept pair was never sent (only its hashes are stored); it stays until it expires.
			expect(await database.getRepository(RefreshTokenEntity).count()).toBe(2);

			const retry = await authService.refreshAccessToken(first.refreshToken);

			expect((await tokens.findRefreshTokenByHash(hashToken(first.refreshToken)))?.successorId).toBe(
				(await tokens.findRefreshTokenByHash(hashToken(retry.refreshToken)))?.id,
			);
		});
	});

	it('returns the new pair when the claim committed but the call threw', async () => {
		const first = await signIn();
		// eslint-disable-next-line @typescript-eslint/unbound-method
		const original = TokensService.prototype.claimRefreshRotation;

		jest.spyOn(tokens, 'claimRefreshRotation').mockImplementationOnce(async (claim) => {
			await original.call(tokens, claim);

			throw new Error('connection lost after commit');
		});

		const result = await authService.refreshAccessToken(first.refreshToken);

		const oldRow = await tokens.findRefreshTokenByHash(hashToken(first.refreshToken));
		const newRow = await tokens.findRefreshTokenByHash(hashToken(result.refreshToken));

		expect(newRow?.revoked).toBe(false);
		expect(oldRow?.rotatedAt).toBeInstanceOf(Date);
		expect(oldRow?.successorId).toBe(newRow?.id);
		expect(await liveRefreshRows()).toHaveLength(1);
		expect(await database.getRepository(AccessTokenEntity).find({ where: { revoked: false } })).toHaveLength(1);
	});

	it('still returns the pair and logs ids only when cleaning up rotated tokens fails', async () => {
		const first = await signIn();
		const warn = jest.spyOn(loggerOf(authService), 'warn');

		jest.spyOn(tokens, 'removeRotatedRefreshTokens').mockRejectedValueOnce(new Error('cleanup failed'));

		const result = await authService.refreshAccessToken(first.refreshToken);

		expect(result.refreshToken).not.toBe(first.refreshToken);
		expect(await liveRefreshRows()).toHaveLength(1);

		const text = JSON.stringify(warn.mock.calls);

		expect(text).toContain(user.id);
		for (const value of [first.accessToken, first.refreshToken, result.accessToken, result.refreshToken]) {
			expect(text).not.toContain(value);
		}
	});

	it('does not log the token value when validating a token fails', async () => {
		const secret = 'secret-token-value-123';
		const error = jest.spyOn(loggerOf(tokens), 'error');

		await expect(tokens.create({ type: TokenType.ACCESS, token: secret, bogus: 'x' } as never)).rejects.toBeInstanceOf(
			Error,
		);

		expect(error).toHaveBeenCalled();
		expect(JSON.stringify(error.mock.calls)).not.toContain(secret);
	});

	describe('grace period', () => {
		const backdate = async (token: string, rotatedAt: Date) => {
			const row = await tokens.findRefreshTokenByHash(hashToken(token));

			await database
				.createQueryBuilder()
				.update(RefreshTokenEntity)
				.set({ rotatedAt })
				.where('id = :id', { id: row?.id })
				.callListeners(false)
				.execute();
		};

		const snapshot = async () =>
			(await database.getRepository(TokenEntity).find({ order: { id: 'ASC' } })).map((row) => ({
				id: row.id,
				revoked: row.revoked,
				rotatedAt: (row as RefreshTokenEntity).rotatedAt ?? null,
				successorId: (row as RefreshTokenEntity).successorId ?? null,
			}));

		const rejectionOf = async (reason: string, presentedToken: string) => {
			const presentedId = (await tokens.findRefreshTokenByHash(hashToken(presentedToken)))?.id;

			expect(warnSpy).toHaveBeenCalledTimes(1);
			expect(warnSpy.mock.calls[0][0]).toBe('Rotated refresh token rejected');
			expect(warnSpy.mock.calls[0][1]).toEqual({ tokenId: presentedId, userId: user.id, reason });
		};

		let warnSpy: jest.SpiedFunction<SpyableLogger['warn']>;

		beforeEach(() => {
			warnSpy = jest.spyOn(loggerOf(authService), 'warn');
		});

		it('returns the same pair for the rotated token inside the grace period and writes nothing', async () => {
			const first = await signIn();
			const second = await authService.refreshAccessToken(first.refreshToken);
			const before = await snapshot();
			const replay = await authService.refreshAccessToken(first.refreshToken);

			expect(replay).toEqual(second);
			expect(await snapshot()).toEqual(before);
			expect(warnSpy).not.toHaveBeenCalled();
		});

		it('accepts a replay 1 s before the grace period ends', async () => {
			const first = await signIn();
			const second = await authService.refreshAccessToken(first.refreshToken);

			await backdate(first.refreshToken, new Date(Date.now() - REFRESH_TOKEN_REUSE_GRACE_MS + 1000));

			await expect(authService.refreshAccessToken(first.refreshToken)).resolves.toEqual(second);
		});

		it('rejects a replay after the grace period as reuse and revokes the whole session', async () => {
			const first = await signIn();
			const second = await authService.refreshAccessToken(first.refreshToken);
			const third = await authService.refreshAccessToken(second.refreshToken);
			const other = await signIn();
			const presentedId = (await tokens.findRefreshTokenByHash(hashToken(first.refreshToken)))?.id;

			await backdate(first.refreshToken, new Date(Date.now() - REFRESH_TOKEN_REUSE_GRACE_MS - 1000));

			await expect(authService.refreshAccessToken(first.refreshToken)).rejects.toBeInstanceOf(
				AuthUnauthorizedException,
			);
			expect(warnSpy).toHaveBeenCalledWith(
				'Rotated refresh token reused after its grace period; revoking its session',
				{
					tokenId: presentedId,
					userId: user.id,
				},
			);
			expect(warnSpy).toHaveBeenLastCalledWith('Rotated refresh token rejected', {
				tokenId: presentedId,
				userId: user.id,
				reason: 'grace_expired',
			});

			// The live token of the session, held by whoever rotated last, is revoked with its access token.
			await expect(authService.refreshAccessToken(third.refreshToken)).rejects.toBeInstanceOf(
				AuthUnauthorizedException,
			);
			expect((await tokens.findRefreshTokenByHash(hashToken(third.refreshToken)))?.parent.revoked).toBe(true);
			// Another login session of the same user is untouched.
			await expect(authService.refreshAccessToken(other.refreshToken)).resolves.toBeDefined();
		});

		it('fails operationally and keeps the session revocable when revoking a reused session fails', async () => {
			const first = await signIn();
			const second = await authService.refreshAccessToken(first.refreshToken);

			await backdate(first.refreshToken, new Date(Date.now() - REFRESH_TOKEN_REUSE_GRACE_MS - 1000));
			jest.spyOn(tokens, 'revokeRefreshFamily').mockRejectedValueOnce(new Error('database busy'));

			const failure = await authService.refreshAccessToken(first.refreshToken).catch((error: unknown) => error);

			expect(failure).toBeInstanceOf(AuthException);
			expect(failure).not.toBeInstanceOf(AuthUnauthorizedException);

			// A retry detects the reuse again and ends the session.
			await expect(authService.refreshAccessToken(first.refreshToken)).rejects.toBeInstanceOf(
				AuthUnauthorizedException,
			);
			await expect(authService.refreshAccessToken(second.refreshToken)).rejects.toBeInstanceOf(
				AuthUnauthorizedException,
			);
		});

		it('rejects a replay after the successor was rotated', async () => {
			const first = await signIn();
			const second = await authService.refreshAccessToken(first.refreshToken);

			await authService.refreshAccessToken(second.refreshToken);

			await expect(authService.refreshAccessToken(first.refreshToken)).rejects.toBeInstanceOf(
				AuthUnauthorizedException,
			);
			await rejectionOf('successor_rotated', first.refreshToken);
		});

		it('rejects a replay after the user credentials were revoked', async () => {
			const first = await signIn();

			await authService.refreshAccessToken(first.refreshToken);
			await tokens.revokeUserCredentials(user.id);

			await expect(authService.refreshAccessToken(first.refreshToken)).rejects.toBeInstanceOf(
				AuthUnauthorizedException,
			);
			await rejectionOf('successor_invalid', first.refreshToken);
		});

		it('rejects a replay after only the successor access token was revoked', async () => {
			const first = await signIn();
			const second = await authService.refreshAccessToken(first.refreshToken);
			const successor = await tokens.findRefreshTokenByHash(hashToken(second.refreshToken));

			await database.getRepository(AccessTokenEntity).update({ id: successor?.parent.id }, { revoked: true });

			await expect(authService.refreshAccessToken(first.refreshToken)).rejects.toBeInstanceOf(
				AuthUnauthorizedException,
			);
			await rejectionOf('successor_invalid', first.refreshToken);
		});

		it('rejects a replay after the successor access token expired', async () => {
			const first = await signIn();
			const second = await authService.refreshAccessToken(first.refreshToken);
			const successor = await tokens.findRefreshTokenByHash(hashToken(second.refreshToken));

			await database
				.createQueryBuilder()
				.update(AccessTokenEntity)
				.set({ expiresAt: new Date(Date.now() - 1000) })
				.where('id = :id', { id: successor?.parent.id })
				.callListeners(false)
				.execute();

			await expect(authService.refreshAccessToken(first.refreshToken)).rejects.toBeInstanceOf(
				AuthUnauthorizedException,
			);
			await rejectionOf('successor_invalid', first.refreshToken);
		});

		it('rejects a replay after the successor refresh token expired', async () => {
			const first = await signIn();
			const second = await authService.refreshAccessToken(first.refreshToken);

			await database
				.createQueryBuilder()
				.update(RefreshTokenEntity)
				.set({ expiresAt: new Date(Date.now() - 1000) })
				.where('hashedToken = :hash', { hash: hashToken(second.refreshToken) })
				.callListeners(false)
				.execute();

			await expect(authService.refreshAccessToken(first.refreshToken)).rejects.toBeInstanceOf(
				AuthUnauthorizedException,
			);
			await rejectionOf('successor_invalid', first.refreshToken);
		});

		it('rejects a replay when the row has no successor', async () => {
			const first = await signIn();

			await authService.refreshAccessToken(first.refreshToken);
			await database
				.createQueryBuilder()
				.update(RefreshTokenEntity)
				.set({ successorId: null })
				.where('hashedToken = :hash', { hash: hashToken(first.refreshToken) })
				.callListeners(false)
				.execute();

			await expect(authService.refreshAccessToken(first.refreshToken)).rejects.toBeInstanceOf(
				AuthUnauthorizedException,
			);
			await rejectionOf('successor_invalid', first.refreshToken);
		});

		it('rejects a replay after the successor session was deleted', async () => {
			const first = await signIn();
			const second = await authService.refreshAccessToken(first.refreshToken);
			const successor = await tokens.findRefreshTokenByHash(hashToken(second.refreshToken));

			await tokens.remove(successor?.parent.id);

			await expect(authService.refreshAccessToken(first.refreshToken)).rejects.toBeInstanceOf(
				AuthUnauthorizedException,
			);
			await rejectionOf('successor_invalid', first.refreshToken);
		});

		it('rejects a replay when the user role changed', async () => {
			const first = await signIn();

			await authService.refreshAccessToken(first.refreshToken);
			await database.getRepository(UserEntity).update({ id: user.id }, { role: UserRole.USER });

			await expect(authService.refreshAccessToken(first.refreshToken)).rejects.toBeInstanceOf(
				AuthUnauthorizedException,
			);
			await rejectionOf('reissue_mismatch', first.refreshToken);
		});

		it('never logs a token value', async () => {
			const loggers = [authService, tokens, pairs].map(loggerOf);
			const spies = loggers.flatMap((logger) =>
				['log', 'debug', 'warn', 'error', 'verbose', 'fatal']
					.filter((method) => typeof logger[method] === 'function')
					.map((method) => jest.spyOn(logger, method)),
			);
			const issued: string[] = [];
			const issue = pairs.issue.bind(pairs) as TokenPairService['issue'];

			// Every pair the service issues, including candidates a lost or failed claim discards and never sends.
			jest.spyOn(pairs, 'issue').mockImplementation(async (owner) => {
				const pair = await issue(owner);

				issued.push(pair.accessToken, pair.refreshToken);

				return pair;
			});

			const first = await signIn();

			issued.push(first.accessToken, first.refreshToken);

			const second = await authService.refreshAccessToken(first.refreshToken);

			issued.push(second.accessToken, second.refreshToken);

			const replay = await authService.refreshAccessToken(first.refreshToken);

			issued.push(replay.accessToken, replay.refreshToken);

			// lost claim: a competing refresh of the same token wins first
			const third = await authService.refreshAccessToken(second.refreshToken);
			// eslint-disable-next-line @typescript-eslint/unbound-method
			const original = TokensService.prototype.claimRefreshRotation;

			jest.spyOn(tokens, 'claimRefreshRotation').mockImplementationOnce(async (claim) => {
				const competitor = await authService.refreshAccessToken(third.refreshToken);

				issued.push(competitor.accessToken, competitor.refreshToken);

				return original.call(tokens, claim) as Promise<boolean>;
			});

			const loser = await authService.refreshAccessToken(third.refreshToken);

			issued.push(third.accessToken, third.refreshToken, loser.accessToken, loser.refreshToken);

			// rejected replay
			await backdate(first.refreshToken, new Date(Date.now() - REFRESH_TOKEN_REUSE_GRACE_MS - 1000));
			await expect(authService.refreshAccessToken(first.refreshToken)).rejects.toBeInstanceOf(
				AuthUnauthorizedException,
			);
			await expect(authService.refreshAccessToken(second.refreshToken)).rejects.toBeInstanceOf(
				AuthUnauthorizedException,
			);
			// failed claim
			jest.spyOn(tokens, 'claimRefreshRotation').mockRejectedValueOnce(new Error('database is locked'));
			await expect(authService.refreshAccessToken(loser.refreshToken)).rejects.toBeInstanceOf(AuthException);
			// claim with an unknown outcome: the claim and its confirming re-read both fail
			jest.spyOn(tokens, 'claimRefreshRotation').mockImplementationOnce(() => {
				jest.spyOn(tokens, 'findOne').mockRejectedValueOnce(new Error('disk I/O error'));

				return Promise.reject(new Error('connection lost'));
			});
			await expect(authService.refreshAccessToken(loser.refreshToken)).rejects.toBeInstanceOf(AuthException);

			const forbidden = [...new Set(issued)].flatMap((token) => [token, hashToken(token)]);
			const calls = spies.flatMap((spy) => spy.mock.calls);

			expect(calls.length).toBeGreaterThan(0);
			expect(warnSpy).toHaveBeenCalled();

			for (const call of calls) {
				const text = JSON.stringify(call);

				for (const value of forbidden) {
					expect(text).not.toContain(value);
				}
			}
		});
	});

	it('rejects a token that was revoked without rotation', async () => {
		const first = await signIn();
		const row = await tokens.findRefreshTokenByHash(hashToken(first.refreshToken));

		await tokens.update<RefreshTokenEntity, UpdateRefreshTokenDto>(row.id, { type: TokenType.REFRESH, revoked: true });

		await expect(authService.refreshAccessToken(first.refreshToken)).rejects.toBeInstanceOf(AuthUnauthorizedException);
		expect(await database.getRepository(RefreshTokenEntity).count()).toBe(1);
	});

	it('answers a rotated token whose revoked flag was cleared as a replay and never rotates it again', async () => {
		const first = await signIn();
		const second = await authService.refreshAccessToken(first.refreshToken);
		const row = await tokens.findRefreshTokenByHash(hashToken(first.refreshToken));
		const warn = jest.spyOn(loggerOf(authService), 'warn');

		// An administrator PATCHes the retained rotated row with revoked=false; rotatedAt and successorId stay.
		await tokens.update<RefreshTokenEntity, UpdateRefreshTokenDto>(row.id, { type: TokenType.REFRESH, revoked: false });

		await expect(authService.refreshAccessToken(first.refreshToken)).resolves.toEqual(second);
		expect((await tokens.findOne<RefreshTokenEntity>(row.id, RefreshTokenEntity))?.successorId).toBe(row.successorId);
		expect(await database.getRepository(RefreshTokenEntity).count()).toBe(2);

		await database
			.createQueryBuilder()
			.update(RefreshTokenEntity)
			.set({ rotatedAt: new Date(Date.now() - REFRESH_TOKEN_REUSE_GRACE_MS - 1000) })
			.where('id = :id', { id: row.id })
			.callListeners(false)
			.execute();

		await expect(authService.refreshAccessToken(first.refreshToken)).rejects.toBeInstanceOf(AuthUnauthorizedException);
		expect(warn).toHaveBeenCalledWith('Rotated refresh token rejected', {
			tokenId: row.id,
			userId: user.id,
			reason: 'grace_expired',
		});
		expect(await database.getRepository(RefreshTokenEntity).count()).toBe(2);
		// Presented after its grace period, it is reuse: the session it belongs to is revoked.
		await expect(authService.refreshAccessToken(second.refreshToken)).rejects.toBeInstanceOf(AuthUnauthorizedException);
	});
});
