import { v4 as uuid } from 'uuid';

import { NotFoundException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';

import { SqliteDataSource } from '../../../common/database/sqlite-data-source';
import { REFRESH_TOKEN_REUSE_GRACE_MS, TokenOwnerType, TokenType } from '../../auth/auth.constants';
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
import { DisplayEntity } from '../entities/displays.entity';

import { DisplayTokenService } from './display-token.service';
import { DisplaysService } from './displays.service';
import { RegistrationService } from './registration.service';

type LoggerMethod = 'log' | 'warn' | 'error' | 'debug' | 'verbose';

const LOGGER_METHODS: LoggerMethod[] = ['log', 'warn', 'error', 'debug', 'verbose'];

describe('Display token refresh with real SQLite and JwtService', () => {
	let database: SqliteDataSource;
	let metadata: TokenMetadataService;
	let tokens: TokensService;
	let displayTokens: DisplayTokenService;
	let service: RegistrationService;
	let display: DisplayEntity;
	let displays: Map<string, DisplayEntity>;
	let logged: { method: LoggerMethod; args: unknown[] }[];

	const spyOnLogger = (owner: object) => {
		const logger = (owner as { logger: Record<LoggerMethod, (...args: unknown[]) => void> }).logger;

		for (const method of LOGGER_METHODS) {
			jest.spyOn(logger, method).mockImplementation((...args: unknown[]) => {
				logged.push({ method, args });
			});
		}
	};

	const row = (id: string) => database.getRepository(LongLiveTokenEntity).findOneByOrFail({ id });

	const rowOf = (token: string) =>
		database.getRepository(LongLiveTokenEntity).findOneByOrFail({ hashedToken: hashToken(token) });

	const liveTokens = (displayId: string) =>
		database.getRepository(LongLiveTokenEntity).findBy({
			ownerType: TokenOwnerType.DISPLAY,
			tokenOwnerId: displayId,
			revoked: false,
		});

	const countTokens = () => database.getRepository(LongLiveTokenEntity).count();

	const backdateRotation = async (token: string, agoMs: number) => {
		await database
			.getRepository(LongLiveTokenEntity)
			.update({ hashedToken: hashToken(token) }, { rotatedAt: new Date(Date.now() - agoMs) });
	};

	const warnedReasons = () =>
		logged
			.filter((entry) => entry.method === 'warn')
			.map((entry) => (typeof entry.args[0] === 'string' ? entry.args[0] : ''))
			.join('\n');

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
		displayTokens = new DisplayTokenService(tokens, new JwtService({ secret: 'test-secret' }));

		displays = new Map();
		display = Object.assign(new DisplayEntity(), { id: uuid(), macAddress: 'AA:BB:CC:DD:EE:FF', name: null });
		displays.set(display.id, display);

		const displaysService = {
			getOneOrThrow: jest.fn((id: string) => {
				const found = displays.get(id);

				if (!found) {
					return Promise.reject(new NotFoundException('Requested display does not exist'));
				}

				return Promise.resolve(found);
			}),
		} as unknown as DisplaysService;

		service = new RegistrationService(displaysService, tokens, displayTokens, null as never);

		logged = [];
		spyOnLogger(service);
		spyOnLogger(tokens);
	});

	afterEach(async () => {
		jest.restoreAllMocks();
		metadata?.onModuleDestroy();
		if (database?.isInitialized) await database.destroy();
	});

	it('rotates the presented token: the new token is live and the old one is linked to it', async () => {
		const old = (await displayTokens.issue(display)).accessToken;

		const result = await service.refreshDisplayToken(display.id, old);

		expect(result.accessToken).not.toBe(old);

		const oldRow = await rowOf(old);
		const newRow = await rowOf(result.accessToken);

		expect(oldRow.revoked).toBe(true);
		expect(oldRow.rotatedAt).toBeInstanceOf(Date);
		expect(oldRow.successorId).toBe(newRow.id);
		expect(newRow.revoked).toBe(false);
		expect(newRow.tokenOwnerId).toBe(display.id);
		expect(result.expiresAt.getTime()).toBe(newRow.expiresAt?.getTime());
		expect((await liveTokens(display.id)).map((token) => token.id)).toEqual([newRow.id]);
	});

	it('answers a repeated refresh within the grace period with the identical token and stores nothing new', async () => {
		const old = (await displayTokens.issue(display)).accessToken;
		const first = await service.refreshDisplayToken(display.id, old);
		const rows = await countTokens();

		const second = await service.refreshDisplayToken(display.id, old);

		expect(second).toEqual(first);
		expect(await countTokens()).toBe(rows);
		expect((await liveTokens(display.id)).length).toBe(1);
	});

	it('accepts a repeat at the very end of the grace period', async () => {
		const old = (await displayTokens.issue(display)).accessToken;
		const first = await service.refreshDisplayToken(display.id, old);

		await backdateRotation(old, REFRESH_TOKEN_REUSE_GRACE_MS - 2_000);

		await expect(service.refreshDisplayToken(display.id, old)).resolves.toEqual(first);
	});

	it('rejects a repeated refresh after the grace period', async () => {
		const old = (await displayTokens.issue(display)).accessToken;
		const first = await service.refreshDisplayToken(display.id, old);

		await backdateRotation(old, REFRESH_TOKEN_REUSE_GRACE_MS + 1_000);

		await expect(service.refreshDisplayToken(display.id, old)).rejects.toThrow(UnauthorizedException);
		expect(warnedReasons()).toContain('reason=grace_expired');
		expect((await rowOf(first.accessToken)).revoked).toBe(false);
	});

	it('rejects a repeated refresh after the display was paired again or unregistered', async () => {
		const old = (await displayTokens.issue(display)).accessToken;

		await service.refreshDisplayToken(display.id, old);
		// What registerDisplay (re-pairing) and the self-unregister route do to the display's tokens.
		await tokens.revokeByOwnerId(display.id, TokenOwnerType.DISPLAY);

		await expect(service.refreshDisplayToken(display.id, old)).rejects.toThrow(UnauthorizedException);
		expect(warnedReasons()).toContain('reason=successor_invalid');
	});

	it('rejects a repeated refresh after the successor was revoked', async () => {
		const old = (await displayTokens.issue(display)).accessToken;
		const first = await service.refreshDisplayToken(display.id, old);

		await tokens.revoke((await rowOf(first.accessToken)).id);

		await expect(service.refreshDisplayToken(display.id, old)).rejects.toThrow(UnauthorizedException);
		expect(warnedReasons()).toContain('reason=successor_invalid');
	});

	it('rejects a repeated refresh after the successor was rotated itself', async () => {
		const old = (await displayTokens.issue(display)).accessToken;
		const first = await service.refreshDisplayToken(display.id, old);

		await service.refreshDisplayToken(display.id, first.accessToken);

		await expect(service.refreshDisplayToken(display.id, old)).rejects.toThrow(UnauthorizedException);
		expect(warnedReasons()).toContain('reason=successor_rotated');
	});

	it('rejects a repeated refresh when the successor cannot be signed again identically', async () => {
		const old = (await displayTokens.issue(display)).accessToken;

		await service.refreshDisplayToken(display.id, old);
		display.macAddress = '11:22:33:44:55:66';

		await expect(service.refreshDisplayToken(display.id, old)).rejects.toThrow(UnauthorizedException);
		expect(warnedReasons()).toContain('reason=reissue_mismatch');
	});

	it('rejects a repeated refresh after the display was deleted', async () => {
		const old = (await displayTokens.issue(display)).accessToken;

		await service.refreshDisplayToken(display.id, old);
		displays.delete(display.id);

		await expect(service.refreshDisplayToken(display.id, old)).rejects.toThrow(NotFoundException);
	});

	it('rejects a revoked token that was never rotated', async () => {
		const old = (await displayTokens.issue(display)).accessToken;

		await tokens.revokeByOwnerId(display.id, TokenOwnerType.DISPLAY);

		await expect(service.refreshDisplayToken(display.id, old)).rejects.toThrow(UnauthorizedException);
		expect(await countTokens()).toBe(1);
	});

	it('rejects a token of another display and an unknown token', async () => {
		const other = Object.assign(new DisplayEntity(), { id: uuid(), macAddress: '00:00:00:00:00:01', name: null });

		displays.set(other.id, other);

		const foreign = (await displayTokens.issue(other)).accessToken;

		await expect(service.refreshDisplayToken(display.id, foreign)).rejects.toThrow(UnauthorizedException);
		await expect(service.refreshDisplayToken(display.id, 'not-a-stored-token')).rejects.toThrow(UnauthorizedException);
		expect((await rowOf(foreign)).revoked).toBe(false);
	});

	it('gives two concurrent refreshes the identical token and leaves one live token', async () => {
		const old = (await displayTokens.issue(display)).accessToken;

		const [first, second] = await Promise.all([
			service.refreshDisplayToken(display.id, old),
			service.refreshDisplayToken(display.id, old),
		]);

		expect(second).toEqual(first);

		const live = await liveTokens(display.id);

		expect(live.map((token) => token.hashedToken)).toEqual([hashToken(first.accessToken)]);
		expect(await countTokens()).toBe(2);
	});

	it('drops its own token and answers with the winner’s when it loses the claim', async () => {
		const old = (await displayTokens.issue(display)).accessToken;
		let winner: { accessToken: string; expiresAt: Date } | undefined;
		let loserTokenId: string | undefined;

		jest.spyOn(tokens, 'claimDisplayTokenRotation').mockImplementationOnce(async (attempt) => {
			loserTokenId = attempt.successorId;
			// Another request rotates the same token between this request's issue and its claim.
			winner = await service.refreshDisplayToken(display.id, old);

			// The one-off implementation is used up, so this runs the real claim.
			return tokens.claimDisplayTokenRotation(attempt);
		});

		const loser = await service.refreshDisplayToken(display.id, old);

		expect(winner).toBeDefined();
		expect(loser).toEqual(winner);
		expect(loserTokenId).toBeDefined();
		expect(await database.getRepository(LongLiveTokenEntity).findOneBy({ id: loserTokenId })).toBeNull();
		expect((await liveTokens(display.id)).length).toBe(1);
	});

	it('revokes its own token when it loses the claim and cannot remove it', async () => {
		const old = (await displayTokens.issue(display)).accessToken;
		let loserTokenId: string | undefined;

		jest.spyOn(tokens, 'claimDisplayTokenRotation').mockImplementationOnce(async (attempt) => {
			// The winner rotates before this request has even stored its token's claim attempt.
			await service.refreshDisplayToken(display.id, old);
			loserTokenId = attempt.successorId;
			// Undo what the winner's claim did to this request's token, as if it had been stored after that claim.
			await database.getRepository(LongLiveTokenEntity).update({ id: attempt.successorId }, { revoked: false });

			// The one-off implementation is used up, so this runs the real claim.
			return tokens.claimDisplayTokenRotation(attempt);
		});
		jest.spyOn(tokens, 'removeIssuedDisplayToken').mockRejectedValueOnce(new Error('database is locked'));

		await service.refreshDisplayToken(display.id, old);

		expect((await row(loserTokenId ?? '')).revoked).toBe(true);
		expect((await liveTokens(display.id)).length).toBe(1);
		expect(warnedReasons()).toContain(`id=${loserTokenId}`);
	});

	it('never logs a token value', async () => {
		const old = (await displayTokens.issue(display)).accessToken;
		const first = await service.refreshDisplayToken(display.id, old);

		await service.refreshDisplayToken(display.id, old);
		await Promise.all([
			service.refreshDisplayToken(display.id, first.accessToken),
			service.refreshDisplayToken(display.id, first.accessToken),
		]);
		await backdateRotation(old, REFRESH_TOKEN_REUSE_GRACE_MS + 1_000);
		await expect(service.refreshDisplayToken(display.id, old)).rejects.toThrow(UnauthorizedException);
		await expect(service.refreshDisplayToken(display.id, 'not-a-stored-token')).rejects.toThrow(UnauthorizedException);

		const current = (await liveTokens(display.id))[0];
		const secrets = [old, first.accessToken, hashToken(old), hashToken(first.accessToken), current.hashedToken];
		const output = JSON.stringify(logged);

		expect(logged.length).toBeGreaterThan(0);

		for (const secret of secrets) {
			expect(output).not.toContain(secret);
		}
	});
});
