import { JwtService } from '@nestjs/jwt';

import { DEFAULT_TOKEN_EXPIRATION } from '../../../app.constants';
import { SqliteDataSource } from '../../../common/database/sqlite-data-source';
import { UserEntity } from '../../users/entities/users.entity';
import { UserRole } from '../../users/users.constants';
import { REFRESH_TOKEN_REUSE_GRACE_MS, TokenType } from '../auth.constants';
import { AuthUnauthorizedException } from '../auth.exceptions';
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
			new TokenMetadataService(database),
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
		expect((await tokens.findAuthenticationAccessToken(user.id, hash))?.revoked).toBe(false);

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

	it('removes rotated tokens whose grace has passed on the next rotation', async () => {
		const first = await signIn();
		const second = await authService.refreshAccessToken(first.refreshToken);
		const firstRow = await tokens.findRefreshTokenByHash(hashToken(first.refreshToken));

		await database
			.getRepository(RefreshTokenEntity)
			.update({ id: firstRow?.id }, { rotatedAt: new Date(Date.now() - REFRESH_TOKEN_REUSE_GRACE_MS - 1000) });

		await authService.refreshAccessToken(second.refreshToken);

		expect(await database.getRepository(RefreshTokenEntity).findOneBy({ id: firstRow?.id })).toBeNull();
		expect(await database.getRepository(AccessTokenEntity).findOneBy({ id: firstRow?.parent.id })).toBeNull();
	});

	it('rejects a long-lived token, an unknown token and a token whose subject is not the row owner', async () => {
		const first = await signIn();
		const other = await database.getRepository(UserEntity).save({ username: 'other', role: UserRole.USER });
		const foreign = jwt.sign({ sub: other.id, role: other.role });

		await expect(authService.refreshAccessToken(first.accessToken)).rejects.toBeInstanceOf(AuthUnauthorizedException);
		await expect(authService.refreshAccessToken(foreign)).rejects.toBeInstanceOf(AuthUnauthorizedException);
		await expect(authService.refreshAccessToken('not-a-jwt')).rejects.toBeInstanceOf(AuthUnauthorizedException);

		// A valid refresh token presented with a different subject: re-sign the same row's owner mismatch.
		const row = await tokens.findRefreshTokenByHash(hashToken(first.refreshToken));

		await database.getRepository(RefreshTokenEntity).update({ id: row?.id }, { ownerId: other.id });

		await expect(authService.refreshAccessToken(first.refreshToken)).rejects.toBeInstanceOf(AuthUnauthorizedException);
	});

	it('rejects a token that was revoked without rotation', async () => {
		const first = await signIn();
		const row = await tokens.findRefreshTokenByHash(hashToken(first.refreshToken));

		await tokens.update<RefreshTokenEntity, UpdateRefreshTokenDto>(row.id, { type: TokenType.REFRESH, revoked: true });

		await expect(authService.refreshAccessToken(first.refreshToken)).rejects.toBeInstanceOf(AuthUnauthorizedException);
		expect(await database.getRepository(RefreshTokenEntity).count()).toBe(1);
	});
});
