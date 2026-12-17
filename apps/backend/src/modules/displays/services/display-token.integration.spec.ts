import { v4 as uuid } from 'uuid';

import { JwtService } from '@nestjs/jwt';

import { SqliteDataSource } from '../../../common/database/sqlite-data-source';
import { TokenOwnerType, TokenType } from '../../auth/auth.constants';
import { CreateLongLiveTokenDto } from '../../auth/dto/create-token.dto';
import { UpdateLongLiveTokenDto } from '../../auth/dto/update-token.dto';
import {
	AccessTokenEntity,
	LongLiveTokenEntity,
	RefreshTokenEntity,
	TokenEntity,
} from '../../auth/entities/auth.entity';
import { TokenMetadataService } from '../../auth/services/token-metadata.service';
import { TokenUsageService } from '../../auth/services/token-usage.service';
import { TokensTypeMapperService } from '../../auth/services/tokens-type-mapper.service';
import { TokensService } from '../../auth/services/tokens.service';
import { hashToken } from '../../auth/utils/token.utils';
import { UserEntity } from '../../users/entities/users.entity';
import { DISPLAY_TOKEN_LIFETIME_SECONDS } from '../displays.constants';
import { DisplayEntity } from '../entities/displays.entity';

import { DisplayTokenService } from './display-token.service';

const makeDisplay = (macAddress = 'AA:BB:CC:DD:EE:FF'): DisplayEntity =>
	Object.assign(new DisplayEntity(), { id: uuid(), macAddress, name: null });

describe('DisplayTokenService with real SQLite and JwtService', () => {
	let database: SqliteDataSource;
	let metadata: TokenMetadataService;
	let tokens: TokensService;
	let jwt: JwtService;
	let service: DisplayTokenService;

	beforeEach(async () => {
		database = await new SqliteDataSource({
			type: 'sqlite',
			database: ':memory:',
			synchronize: true,
			entities: [UserEntity, TokenEntity, AccessTokenEntity, RefreshTokenEntity, LongLiveTokenEntity],
		}).initialize();
		const mapper = new TokensTypeMapperService();

		mapper.registerMapping<LongLiveTokenEntity, CreateLongLiveTokenDto, UpdateLongLiveTokenDto>({
			type: TokenType.LONG_LIVE,
			class: LongLiveTokenEntity,
			createDto: CreateLongLiveTokenDto,
			updateDto: UpdateLongLiveTokenDto,
		});
		metadata = new TokenMetadataService(database);
		tokens = new TokensService(
			database.getRepository(TokenEntity),
			mapper,
			database,
			new TokenUsageService(database),
			metadata,
		);
		jwt = new JwtService({ secret: 'test-secret', signOptions: { expiresIn: '1h' } });
		service = new DisplayTokenService(tokens, jwt);
	});

	afterEach(async () => {
		metadata?.onModuleDestroy();
		if (database?.isInitialized) await database.destroy();
	});

	const storedRow = (id: string) => database.getRepository(LongLiveTokenEntity).findOneByOrFail({ id });

	it('issues a display token whose jti is its row id and whose row expiry is its exp', async () => {
		const display = makeDisplay();

		const issued = await service.issue(display);

		const claims = jwt.decode<{ sub: string; type: string; mac: string; jti: string; iat: number; exp: number }>(
			issued.accessToken,
		);

		expect(claims.sub).toBe(display.id);
		expect(claims.type).toBe(TokenOwnerType.DISPLAY);
		expect(claims.mac).toBe(display.macAddress);
		expect(claims.jti).toBe(issued.tokenId);
		expect(claims.exp - claims.iat).toBe(DISPLAY_TOKEN_LIFETIME_SECONDS);

		const row = await storedRow(issued.tokenId);

		expect(row.ownerType).toBe(TokenOwnerType.DISPLAY);
		expect(row.tokenOwnerId).toBe(display.id);
		expect(row.revoked).toBe(false);
		expect(row.hashedToken).toBe(hashToken(issued.accessToken));
		expect(row.expiresAt?.getTime()).toBe(claims.exp * 1000);
		expect(issued.expiresAt.getTime()).toBe(claims.exp * 1000);
	});

	it('prepares a signed display token without storing anything', async () => {
		const display = makeDisplay();

		const prepared = service.prepare(display);
		const claims = jwt.decode<{ jti: string; iat: number; exp: number }>(prepared.accessToken);

		expect(claims.jti).toBe(prepared.tokenId);
		expect(prepared.expiresAt.getTime()).toBe(claims.exp * 1000);
		expect(prepared.name).toBe(`Display Token - ${display.macAddress}`);
		expect(await database.getRepository(LongLiveTokenEntity).count()).toBe(0);
	});

	it('signs the identical display token again from its stored row', async () => {
		const display = makeDisplay();
		const issued = await service.issue(display);

		const reissued = service.reissue(display, await storedRow(issued.tokenId));

		expect(reissued).toEqual(issued);
	});

	it('returns null when the display MAC address differs from the one the token was issued for', async () => {
		const display = makeDisplay();
		const issued = await service.issue(display);

		expect(
			service.reissue(
				{ ...display, macAddress: '11:22:33:44:55:66' } as DisplayEntity,
				await storedRow(issued.tokenId),
			),
		).toBeNull();
	});

	it('returns null when the token was signed with another secret', async () => {
		const display = makeDisplay();
		const issued = await new DisplayTokenService(tokens, new JwtService({ secret: 'other-secret' })).issue(display);

		expect(service.reissue(display, await storedRow(issued.tokenId))).toBeNull();
	});

	it('returns null for a row whose expiry is not a whole second or is missing', async () => {
		const display = makeDisplay();
		const issued = await service.issue(display);
		const row = await storedRow(issued.tokenId);

		expect(
			service.reissue(display, Object.assign(row, { expiresAt: new Date(issued.expiresAt.getTime() + 1) })),
		).toBeNull();
		expect(service.reissue(display, Object.assign(row, { expiresAt: null }))).toBeNull();
	});

	it('returns null for a row of another display', async () => {
		const display = makeDisplay();
		const issued = await service.issue(display);

		expect(service.reissue({ ...display, id: uuid() } as DisplayEntity, await storedRow(issued.tokenId))).toBeNull();
	});
});
