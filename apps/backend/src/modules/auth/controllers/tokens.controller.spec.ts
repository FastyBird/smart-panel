import { EventEmitter2 } from '@nestjs/event-emitter';
import { JwtService } from '@nestjs/jwt';

import { UsersService } from '../../users/services/users.service';
import { UserRole } from '../../users/users.constants';
import { EventType, TokenOwnerType, TokenType } from '../auth.constants';
import { UpdateLongLiveTokenDto } from '../dto/update-token.dto';
import { LongLiveTokenEntity, RefreshTokenEntity } from '../entities/auth.entity';
import { TokensTypeMapperService } from '../services/tokens-type-mapper.service';
import { TokensService } from '../services/tokens.service';

import { TokensController } from './tokens.controller';

describe('TokensController', () => {
	const userToken = Object.assign(new LongLiveTokenEntity(), {
		id: 'user-token',
		ownerType: TokenOwnerType.USER,
	});
	const mcpToken = Object.assign(new LongLiveTokenEntity(), {
		id: 'mcp-token',
		ownerType: TokenOwnerType.MCP,
	});
	const tokensService = {
		findAll: jest.fn(),
		findOne: jest.fn(),
		remove: jest.fn(),
		update: jest.fn(),
		findSessionId: jest.fn(),
	};
	const eventEmitter = { emit: jest.fn() };
	const admin = { auth: { type: 'user', id: 'admin', role: UserRole.ADMIN } } as never;
	const controller = new TokensController(
		tokensService as unknown as TokensService,
		{ getMapping: () => ({ updateDto: UpdateLongLiveTokenDto }) } as unknown as TokensTypeMapperService,
		{} as JwtService,
		{} as UsersService,
		eventEmitter as unknown as EventEmitter2,
	);

	beforeEach(() => jest.clearAllMocks());

	it('omits MCP credentials from the administrator token list', async () => {
		tokensService.findAll.mockResolvedValue([userToken, mcpToken]);

		const response = await controller.findAll({
			auth: { type: 'user', id: 'admin', role: UserRole.ADMIN },
		} as never);

		expect(response.data).toEqual([userToken]);
	});

	it('does not expose an MCP credential through the generic token detail endpoint', async () => {
		tokensService.findOne.mockResolvedValue(mcpToken);

		await expect(controller.findOne(mcpToken.id)).rejects.toThrow('Requested token does not exist');
	});

	it('announces a deleted token', async () => {
		tokensService.findOne.mockResolvedValue(userToken);
		tokensService.findSessionId.mockResolvedValue('session-1');

		await controller.remove(userToken.id, admin);

		expect(tokensService.remove).toHaveBeenCalledWith(userToken.id);
		expect(eventEmitter.emit).toHaveBeenCalledWith(EventType.TOKEN_REVOKED, {
			id: userToken.id,
			sessionId: 'session-1',
			displayId: null,
		});
	});

	it('names the display of a deleted display token', async () => {
		tokensService.findSessionId.mockResolvedValue(null);
		tokensService.findOne.mockResolvedValue(
			Object.assign(new LongLiveTokenEntity(), {
				id: 'display-token',
				ownerType: TokenOwnerType.DISPLAY,
				tokenOwnerId: 'd-1',
			}),
		);

		await controller.remove('display-token', admin);

		expect(eventEmitter.emit).toHaveBeenCalledWith(EventType.TOKEN_REVOKED, {
			id: 'display-token',
			sessionId: null,
			displayId: 'd-1',
		});
	});

	it('does not announce a deleted token that was already revoked, for example by a refresh', async () => {
		tokensService.findOne.mockResolvedValue(Object.assign(new RefreshTokenEntity(), { id: 'old', revoked: true }));

		await controller.remove('old', admin);

		expect(tokensService.remove).toHaveBeenCalledWith('old');
		expect(eventEmitter.emit).not.toHaveBeenCalled();
	});

	it.each([true, false])('announces an updated token only when it is revoked (%s)', async (revoked) => {
		tokensService.findOne.mockResolvedValue(userToken);
		tokensService.update.mockResolvedValue(Object.assign(new LongLiveTokenEntity(), { id: userToken.id, revoked }));

		await controller.update(userToken.id, { data: { type: TokenType.LONG_LIVE, revoked } }, admin);

		expect(eventEmitter.emit).toHaveBeenCalledTimes(revoked ? 1 : 0);
	});
});
