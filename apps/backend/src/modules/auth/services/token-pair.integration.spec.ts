import { JwtService } from '@nestjs/jwt';

import { DEFAULT_TOKEN_EXPIRATION } from '../../../app.constants';
import { SqliteDataSource } from '../../../common/database/sqlite-data-source';
import { UserEntity } from '../../users/entities/users.entity';
import { UserRole } from '../../users/users.constants';
import { REFRESH_TOKEN_LIFETIME_SECONDS, TokenType } from '../auth.constants';
import { CreateAccessTokenDto, CreateRefreshTokenDto } from '../dto/create-token.dto';
import { UpdateAccessTokenDto, UpdateRefreshTokenDto } from '../dto/update-token.dto';
import { AccessTokenEntity, LongLiveTokenEntity, RefreshTokenEntity, TokenEntity } from '../entities/auth.entity';
import { hashToken } from '../utils/token.utils';

import { TokenMetadataService } from './token-metadata.service';
import { TokenPairService } from './token-pair.service';
import { TokenUsageService } from './token-usage.service';
import { TokensTypeMapperService } from './tokens-type-mapper.service';
import { TokensService } from './tokens.service';

describe('TokenPairService with real SQLite and JwtService', () => {
	let database: SqliteDataSource;
	let tokens: TokensService;
	let jwt: JwtService;
	let service: TokenPairService;
	let user: UserEntity;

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
		service = new TokenPairService(tokens, jwt);
		user = await database.getRepository(UserEntity).save({ username: 'test-owner', role: UserRole.OWNER });
	});

	afterEach(async () => {
		if (database?.isInitialized) await database.destroy();
	});

	it('issues a pair whose jti is each row id and whose iat is shared', async () => {
		const pair = await service.issue(user);

		const access = jwt.decode<{ jti: string; iat: number; exp: number }>(pair.accessToken);
		const refresh = jwt.decode<{ jti: string; iat: number; exp: number }>(pair.refreshToken);

		expect(access.jti).toBe(pair.accessTokenId);
		expect(refresh.jti).toBe(pair.refreshTokenId);
		expect(access.iat).toBe(refresh.iat);
		expect(refresh.exp - refresh.iat).toBe(REFRESH_TOKEN_LIFETIME_SECONDS);
		expect(access.exp - access.iat).toBe(3600);

		const accessRow = await database.getRepository(AccessTokenEntity).findOneBy({ id: pair.accessTokenId });
		const refreshRow = await database.getRepository(RefreshTokenEntity).findOneBy({ id: pair.refreshTokenId });

		expect(accessRow?.hashedToken).toBe(hashToken(pair.accessToken));
		expect(refreshRow?.hashedToken).toBe(hashToken(pair.refreshToken));
		expect(refreshRow?.expiresAt.getTime()).toBe(refresh.exp * 1000);
	});

	it('signs the identical pair again from the stored rows', async () => {
		const pair = await service.issue(user);
		const row = await tokens.findRefreshTokenByHash(hashToken(pair.refreshToken));

		expect(row).not.toBeNull();
		expect(service.reissue(user, row)).toEqual(pair);
	});

	it('returns null when the user role changed since the pair was issued', async () => {
		const pair = await service.issue(user);
		const row = await tokens.findRefreshTokenByHash(hashToken(pair.refreshToken));

		expect(service.reissue({ ...user, role: UserRole.USER } as UserEntity, row)).toBeNull();
	});

	it('returns null when the successor has no parent access token loaded', async () => {
		const pair = await service.issue(user);
		const row = await tokens.findRefreshTokenByHash(hashToken(pair.refreshToken));

		row.parent = undefined as never;

		expect(service.reissue(user, row)).toBeNull();
	});
});
