/*
eslint-disable @typescript-eslint/unbound-method,
@typescript-eslint/no-unsafe-member-access,
@typescript-eslint/no-unsafe-assignment
*/
/*
Reason: The mocking and test setup requires dynamic assignment and
handling of Jest mocks, which ESLint rules flag unnecessarily.
*/
import { EventEmitter } from 'node:events';
import { Server, Socket } from 'socket.io';

import { Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test, TestingModule } from '@nestjs/testing';

import { ExtensionLoggerService } from '../../../common/logger';
import { AllowedOriginService } from '../../api/services/allowed-origin.service';
import { ClientAddressService } from '../../api/services/client-address.service';
import { TrustedProxyRegistryService } from '../../api/services/trusted-proxy-registry.service';
import { EventType as AuthEventType, TokenOwnerType } from '../../auth/auth.constants';
import { DisplayLiveService } from '../../display-snapshot/services/display-live.service';
import { EventType as DisplaysEventType } from '../../displays/displays.constants';
import { EventType as ExtensionsEventType } from '../../extensions/extensions.constants';
import { UserRole, EventType as UsersEventType } from '../../users/users.constants';
import { ClientUserDto } from '../dto/client-user.dto';
import { CommandMessageDto } from '../dto/command-message.dto';
import { CommandAcknowledgementTraceService } from '../services/command-acknowledgement-trace.service';
import { CommandEventRegistryService } from '../services/command-event-registry.service';
import { WsAuthService } from '../services/ws-auth.service';
import { ADMIN_ROOM, DISPLAY_INTERNAL_ROOM, EXCHANGE_ROOM } from '../websocket.constants';
import { WebsocketNotAllowedException } from '../websocket.exceptions';

import { WebsocketGateway } from './websocket.gateway';

describe('WebsocketGateway', () => {
	let module: TestingModule | undefined;
	let gateway: WebsocketGateway;
	let eventRegistry: CommandEventRegistryService;
	let wsAuthService: WsAuthService;
	let eventEmitter: EventEmitter2;

	const mockServer = {
		emit: jest.fn(),
		use: jest.fn(),
		to: jest.fn().mockReturnValue({ emit: jest.fn() }),
	} as unknown as Server;

	/** Runs the handshake middleware the gateway registered and reports what it passed to next(). */
	const runHandshakeMiddleware = async (socket: Socket): Promise<Error | undefined> => {
		gateway.afterInit();

		const middleware = (mockServer.use as jest.Mock).mock.calls[0][0] as (
			socket: Socket,
			next: (err?: Error) => void,
		) => void;

		return new Promise<Error | undefined>((resolve) => {
			middleware(socket, (err?: Error) => resolve(err));
		});
	};

	const mockClientUser: ClientUserDto = {
		id: null,
		role: UserRole.USER,
		type: 'token',
		ownerType: TokenOwnerType.DISPLAY,
		tokenId: 'mock-token-id',
	};

	const mockSocket = {
		id: 'test-socket-id',
		rooms: new Set<string>(),
		join: jest.fn().mockResolvedValue(undefined),
		leave: jest.fn().mockResolvedValue(undefined),
		emit: jest.fn(),
		disconnect: jest.fn(),
		data: {
			user: mockClientUser,
		},
		request: {
			headers: {},
			socket: {
				remoteAddress: '127.0.0.1',
			},
		},
		handshake: {
			headers: {},
			address: '127.0.0.1',
		},
	} as unknown as Socket;

	beforeEach(async () => {
		module = await Test.createTestingModule({
			providers: [
				WebsocketGateway,
				{
					provide: CommandAcknowledgementTraceService,
					useValue: {
						attachSocket: jest.fn(),
						recordGatewayEntry: jest.fn(),
						recordHandlerStart: jest.fn(),
						recordHandlerSettled: jest.fn(),
						recordHandlerSkipped: jest.fn(),
						recordGatewayReturn: jest.fn(),
						recordSocketClose: jest.fn(),
					},
				},
				{
					provide: CommandEventRegistryService,
					useValue: {
						has: jest.fn(),
						get: jest.fn(),
					},
				},
				{
					provide: EventEmitter2,
					useValue: {
						onAny: jest.fn(),
						emit: jest.fn(),
					},
				},
				{
					provide: WsAuthService,
					useValue: {
						validateClient: jest.fn(),
						hasValidCredentials: jest.fn().mockResolvedValue(true),
					},
				},
				TrustedProxyRegistryService,
				ClientAddressService,
				{
					provide: AllowedOriginService,
					useValue: {
						isAllowedOrigin: jest.fn((origin: string | undefined) => !origin || origin === 'http://allowed.example'),
					},
				},
			],
		}).compile();

		gateway = module.get<WebsocketGateway>(WebsocketGateway);
		eventRegistry = module.get<CommandEventRegistryService>(CommandEventRegistryService);
		wsAuthService = module.get<WsAuthService>(WsAuthService);
		eventEmitter = module.get<EventEmitter2>(EventEmitter2);

		jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
		jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
		jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

		// Assign mock server
		(gateway as any).server = mockServer;

		// Enable gateway
		gateway.enable();
	});

	afterEach(async () => {
		const moduleToClose = module;
		module = undefined;
		await moduleToClose?.close();
		jest.clearAllMocks();
	});

	it('should be defined', () => {
		expect(gateway).toBeDefined();
		expect(eventRegistry).toBeDefined();
	});

	describe('afterInit', () => {
		it('should not throw when the gateway starts', () => {
			expect(() => gateway.afterInit()).not.toThrow();
		});

		it('should register a handshake middleware', () => {
			gateway.afterInit();

			expect(mockServer.use).toHaveBeenCalledTimes(1);
		});
	});

	describe('origin policy', () => {
		type AllowRequest = (
			req: { headers: Record<string, string | undefined> },
			callback: (err: string | null | undefined, success: boolean) => void,
		) => void;

		const buildEngineServer = () => {
			const engine = { opts: {} as { allowRequest?: AllowRequest }, use: jest.fn() };

			return { server: { use: jest.fn(), engine } as unknown as Server, engine };
		};

		const runAllowRequest = (allowRequest: AllowRequest, origin?: string): Promise<[unknown, boolean]> =>
			new Promise((resolve) => {
				allowRequest({ headers: origin === undefined ? {} : { origin } }, (err, success) => resolve([err, success]));
			});

		it('installs an allowRequest check and a CORS middleware on the engine', () => {
			const { server, engine } = buildEngineServer();

			gateway.afterInit(server);

			expect(typeof engine.opts.allowRequest).toBe('function');
			expect(engine.use).toHaveBeenCalledTimes(1);
		});

		it('admits a handshake without an Origin header or from an allowed origin', async () => {
			const { server, engine } = buildEngineServer();

			gateway.afterInit(server);

			await expect(runAllowRequest(engine.opts.allowRequest)).resolves.toEqual([null, true]);
			await expect(runAllowRequest(engine.opts.allowRequest, 'http://allowed.example')).resolves.toEqual([null, true]);
		});

		it('refuses a handshake from a disallowed origin', async () => {
			const { server, engine } = buildEngineServer();

			gateway.afterInit(server);

			const [err, success] = await runAllowRequest(engine.opts.allowRequest, 'https://evil.example');

			expect(success).toBe(false);
			expect(err).toBe('Origin not allowed');
		});
	});

	describe('handshake authentication', () => {
		it('should admit a client with valid credentials', async () => {
			jest.spyOn(wsAuthService, 'validateClient').mockResolvedValue(true);

			await expect(runHandshakeMiddleware(mockSocket)).resolves.toBeUndefined();

			expect(mockSocket.disconnect).not.toHaveBeenCalled();
		});

		it('should refuse a client with no credentials before it is admitted', async () => {
			jest.spyOn(wsAuthService, 'validateClient').mockResolvedValue(false);

			const error = await runHandshakeMiddleware(mockSocket);

			expect(error).toBeInstanceOf(Error);
			// The panel classifies an auth failure by matching the message, so the wording is
			// part of the contract rather than cosmetic.
			expect(error?.message.toLowerCase()).toContain('unauthorized');

			// Refusing during the handshake means the socket is never admitted, so there is
			// nothing to disconnect and no room to leave.
			expect(mockSocket.disconnect).not.toHaveBeenCalled();
			expect(mockSocket.join).not.toHaveBeenCalled();
		});

		it('should refuse a client whose token validation throws', async () => {
			jest
				.spyOn(wsAuthService, 'validateClient')
				.mockRejectedValue(new WebsocketNotAllowedException('Invalid or expired token'));

			const error = await runHandshakeMiddleware(mockSocket);

			expect(error?.message).toBe('Unauthorized');
			expect(mockSocket.join).not.toHaveBeenCalled();
		});

		it('should not call a client unauthorized when its token could not be checked', async () => {
			jest.spyOn(wsAuthService, 'validateClient').mockRejectedValue(new Error('SQLITE_BUSY: token table is locked'));

			const error = await runHandshakeMiddleware(mockSocket);

			// The panel tries again on this wording, and goes back to pairing on "unauthorized"
			expect(error?.message).toBe('Service unavailable');
			expect(mockSocket.join).not.toHaveBeenCalled();
		});
	});

	describe('handleConnection', () => {
		it('should log when a client connects and join the default room', async () => {
			const logSpy = jest.spyOn(Logger.prototype, 'log');

			await gateway.handleConnection(mockSocket);

			expect(logSpy).toHaveBeenCalledWith(
				`[WebsocketGateway] Client connected: ${mockSocket.id}`,
				expect.objectContaining({ tag: 'websocket-module' }),
			);
			expect(mockSocket.join).toHaveBeenCalledWith('default-room');
		});

		it('should not re-authenticate a client the handshake already cleared', async () => {
			const validateSpy = jest.spyOn(wsAuthService, 'validateClient');

			await gateway.handleConnection(mockSocket);

			expect(validateSpy).not.toHaveBeenCalled();
			expect(eventEmitter.emit).toHaveBeenCalled();
		});
	});

	describe('a revocation during the handshake', () => {
		afterEach(() => {
			mockSocket.data = { user: mockClientUser };
		});

		const connectWhile = async (event: string, payload: object = {}): Promise<void> => {
			await runHandshakeMiddleware(mockSocket);

			const onAny = (eventEmitter.onAny as jest.Mock).mock.calls[0][0] as (event: string, payload: object) => void;

			(gateway as any).server = { of: () => ({ sockets: new Map() }), to: () => ({ emit: jest.fn() }) };
			onAny(event, { id: 'd-1', ...payload });

			await gateway.handleConnection(mockSocket);
		};

		it.each([true, false])('holds one early scoped start until access is rechecked (allowed: %s)', async (allowed) => {
			const live = new DisplayLiveService(gateway, null, null, null);
			live.onModuleInit();
			const transport = Object.assign(new EventEmitter(), {
				id: 'scoped',
				rooms: new Set<string>(),
				data: { user: { ...mockClientUser, id: 'panel' }, displayExpiresAt: Date.now() + 60_000 },
				handshake: { ...mockSocket.handshake, auth: { display_scope: '1' } },
				join: jest.fn(),
				disconnect: jest.fn(),
			});
			const socket = transport as unknown as Socket;
			let decide: (allowed: boolean) => void;
			const recheck = new Promise<boolean>((resolve) => {
				decide = resolve;
			});
			jest.spyOn(wsAuthService, 'validateClient').mockResolvedValueOnce(true).mockReturnValueOnce(recheck);
			expect(await runHandshakeMiddleware(socket)).toBeUndefined();
			const onAny = (eventEmitter.onAny as jest.Mock).mock.calls[0][0] as (event: string, payload: object) => void;
			(gateway as any).server = { of: () => ({ sockets: new Map() }), to: () => ({ emit: jest.fn() }) };
			onAny(DisplaysEventType.DISPLAY_DELETED, { id: 'other' });
			const admission = gateway.handleConnection(socket);
			await Promise.resolve();
			expect(wsAuthService.validateClient).toHaveBeenCalledTimes(2);
			const start = jest.fn();
			const duplicate = jest.fn();
			const status = jest.fn();
			transport.emit('display-scope-start', {}, start);
			transport.emit('display-scope-start', {}, duplicate);
			transport.emit('display-scope-status', {}, status);
			expect(start).not.toHaveBeenCalled();
			decide(allowed);
			await admission;
			try {
				expect(duplicate).toHaveBeenCalledWith(false);
				expect(status).toHaveBeenCalledWith(false);
				if (allowed) {
					expect(start).toHaveBeenCalledTimes(1);
					expect(start).toHaveBeenCalledWith({ protocol: '1', stream_id: expect.any(String) });
				} else {
					expect(start).not.toHaveBeenCalled();
					expect(transport.disconnect).toHaveBeenCalled();
				}
			} finally {
				gateway.handleDisconnect(socket);
				live.onModuleDestroy();
			}
		});

		it('checks the client again and disconnects it when its access is gone', async () => {
			jest
				.spyOn(wsAuthService, 'validateClient')
				.mockResolvedValueOnce(true)
				.mockRejectedValueOnce(new WebsocketNotAllowedException('Token revoked'));

			await connectWhile(DisplaysEventType.DISPLAY_DELETED);

			expect(mockSocket.disconnect).toHaveBeenCalled();
			expect(mockSocket.join).not.toHaveBeenCalled();
		});

		it('admits the client when the revocation was about another one', async () => {
			jest.spyOn(wsAuthService, 'validateClient').mockResolvedValue(true);

			await connectWhile(DisplaysEventType.DISPLAY_DELETED);

			expect(wsAuthService.validateClient).toHaveBeenCalledTimes(2);
			expect(mockSocket.disconnect).not.toHaveBeenCalled();
			expect(mockSocket.join).toHaveBeenCalledWith('default-room');
		});

		it('checks the client again when a user was changed, also during that check', async () => {
			const role = (name: UserRole) => () => {
				mockSocket.data = { user: { id: 'u-1', role: name, type: 'user' } };

				return Promise.resolve(true);
			};

			jest
				.spyOn(wsAuthService, 'validateClient')
				.mockImplementationOnce(role(UserRole.ADMIN))
				.mockImplementationOnce(() => {
					// Changed after this check has read the role
					const onAny = (eventEmitter.onAny as jest.Mock).mock.calls[0][0] as (event: string, payload: object) => void;

					onAny(UsersEventType.USER_UPDATED, { id: 'u-1', role: UserRole.USER });

					return role(UserRole.ADMIN)();
				})
				.mockImplementationOnce(role(UserRole.USER));

			await connectWhile(UsersEventType.USER_UPDATED, { role: UserRole.ADMIN });

			expect(wsAuthService.validateClient).toHaveBeenCalledTimes(3);
			expect(mockSocket.join).toHaveBeenCalledWith('default-room');
			expect(mockSocket.join).not.toHaveBeenCalledWith('admin-room');
		});

		it('does not check the client again after other events', async () => {
			jest.spyOn(wsAuthService, 'validateClient').mockResolvedValue(true);

			await connectWhile(DisplaysEventType.DISPLAY_UPDATED);

			expect(wsAuthService.validateClient).toHaveBeenCalledTimes(1);
		});
	});

	describe('a changed user role', () => {
		const createSocket = (id: string, user: ClientUserDto) => {
			const rooms = new Set([id]);

			return {
				id,
				data: { user },
				rooms,
				join: jest.fn((room: string) => Promise.resolve(void rooms.add(room))),
				leave: jest.fn((room: string) => Promise.resolve(void rooms.delete(room))),
				disconnect: jest.fn(),
				handshake: { headers: {}, address: '127.0.0.1' },
				request: { headers: {}, socket: { remoteAddress: '127.0.0.1' } },
			};
		};
		type TestSocket = ReturnType<typeof createSocket>;

		const open = async (role: UserRole): Promise<Record<'session' | 'token' | 'other' | 'display', TestSocket>> => {
			const opened = {
				session: createSocket('session', { id: 'u-1', role, type: 'user' }),
				token: createSocket('token', { id: 'u-1', role, type: 'token', ownerType: TokenOwnerType.USER, tokenId: 't' }),
				other: createSocket('other', { id: 'u-2', role, type: 'user' }),
				// The same id as the user's, to show that ids of another kind do not match
				display: createSocket('display', {
					id: 'u-1',
					role: UserRole.USER,
					type: 'token',
					ownerType: TokenOwnerType.DISPLAY,
				}),
			};
			const sockets = new Map(Object.entries(opened));

			(gateway as any).server = { of: () => ({ sockets }), to: () => ({ emit: jest.fn() }) };

			for (const socket of sockets.values()) {
				await gateway.handleConnection(socket as unknown as Socket);
				await gateway.handleSubscribeExchange(
					{ event: 'subscribe-exchange', payload: {} },
					socket as unknown as Socket,
				);
			}

			return opened;
		};

		const changeRole = async (role: UserRole): Promise<void> => {
			const onAny = (eventEmitter.onAny as jest.Mock).mock.calls[0][0] as (event: string, payload: object) => void;

			onAny(UsersEventType.USER_UPDATED, { id: 'u-1', role });
			await new Promise((resolve) => setImmediate(resolve));
		};

		const adminRooms = ['default-room', 'admin-room', EXCHANGE_ROOM];

		it('takes a lowered role out of every room that needed the previous one', async () => {
			const { session, token, other, display } = await open(UserRole.ADMIN);

			await session.join('automation-1');
			await changeRole(UserRole.USER);

			expect(session.data.user).toEqual({ id: 'u-1', role: UserRole.USER, type: 'user' });
			expect(token.data.user.role).toBe(UserRole.USER);
			expect([...session.rooms]).toEqual(['session', 'default-room']);
			expect([...token.rooms]).toEqual(['token', 'default-room']);
			expect([...other.rooms]).toEqual(['other', ...adminRooms]);
			expect([...display.rooms]).toEqual(['display', 'default-room', 'display-room', 'display-u-1']);
			expect(session.disconnect).not.toHaveBeenCalled();
		});

		it('puts a raised role into the rooms it was refused before', async () => {
			const { session, token, other, display } = await open(UserRole.USER);

			expect([...session.rooms]).toEqual(['session', 'default-room']);

			await changeRole(UserRole.ADMIN);

			expect(session.data.user.role).toBe(UserRole.ADMIN);
			expect([...session.rooms]).toEqual(['session', ...adminRooms]);
			// A personal token never receives the admin-only events
			expect([...token.rooms]).toEqual(['token', 'default-room', EXCHANGE_ROOM]);
			expect([...other.rooms]).toEqual(['other', 'default-room']);
			expect(display.data.user.role).toBe(UserRole.USER);
		});

		it('closes the connection instead of raising the role when its credentials are no longer valid', async () => {
			const { session, token } = await open(UserRole.USER);

			jest
				.spyOn(wsAuthService, 'hasValidCredentials')
				.mockImplementation((client) => Promise.resolve(client.id === 'session'));
			await changeRole(UserRole.ADMIN);

			expect(session.data.user.role).toBe(UserRole.ADMIN);
			expect(token.data.user.role).toBe(UserRole.USER);
			expect([...token.rooms]).toEqual(['token', 'default-room']);
			expect(token.disconnect).toHaveBeenCalledWith(true);
		});

		it.each([
			['raised and lowered', UserRole.USER, UserRole.ADMIN, ['default-room']],
			['lowered and raised', UserRole.ADMIN, UserRole.USER, adminRooms],
		])('ends with the last role when it is %s at once', async (_case, role, between, rooms) => {
			const { session } = await open(role);

			void changeRole(between);
			await changeRole(role);

			expect(session.data.user.role).toBe(role);
			expect([...session.rooms].sort()).toEqual(['session', ...rooms].sort());
		});

		it('takes a client out of the exchange room it joined while its lowered role was read', async () => {
			const socket = createSocket('new', { id: 'u-1', role: UserRole.ADMIN, type: 'user' });
			const client = socket as unknown as Socket;

			jest.spyOn(wsAuthService, 'validateClient').mockImplementation(async () => {
				await gateway.handleSubscribeExchange({ event: 'subscribe-exchange', payload: {} }, client);
				expect([...socket.rooms]).toContain(EXCHANGE_ROOM);
				socket.data.user = { ...socket.data.user, role: UserRole.USER };

				return true;
			});
			(gateway as unknown as { accessChangesAtHandshake: WeakMap<Socket, number> }).accessChangesAtHandshake.set(
				client,
				-1,
			);

			await gateway.handleConnection(client);

			expect([...socket.rooms]).toEqual(['new', 'default-room']);
		});

		it('keeps the rooms when the role changes between admin and owner', async () => {
			const { session } = await open(UserRole.ADMIN);

			await changeRole(UserRole.OWNER);

			expect(session.data.user.role).toBe(UserRole.OWNER);
			expect([...session.rooms]).toEqual(['session', ...adminRooms]);
		});

		it('closes the connection when its rooms can not be changed', async () => {
			const { session } = await open(UserRole.ADMIN);

			session.leave.mockRejectedValue(new Error('adapter failed'));
			await changeRole(UserRole.USER);

			expect(session.disconnect).toHaveBeenCalledWith(true);
		});

		it('refuses commands, and the room of a command that was already running', async () => {
			const { session } = await open(UserRole.ADMIN);
			const handler = jest.fn(
				async (_user: unknown, _payload: unknown, client: { join: (r: string) => Promise<void> }) => {
					await changeRole(UserRole.USER);
					await client.join('automation-1');

					return { success: true };
				},
			);

			jest.spyOn(eventRegistry, 'has').mockReturnValue(true);
			jest
				.spyOn(eventRegistry, 'get')
				.mockReturnValue([{ name: 'watch', handler, requiredRoles: [UserRole.OWNER, UserRole.ADMIN] }]);

			const send = () => gateway.handleCommand({ event: 'watch', payload: {} }, session as unknown as Socket);
			const refused = [{ handler: 'watch', success: false, reason: 'Insufficient permissions' }];

			expect((await send()).results).toEqual(refused);
			expect((await send()).results).toEqual(refused);
			expect(handler).toHaveBeenCalledTimes(1);
			expect([...session.rooms]).toEqual(['session', 'default-room']);
		});
	});

	describe('handleDisconnect', () => {
		it('should log when a client disconnects', () => {
			const logSpy = jest.spyOn(Logger.prototype, 'log');

			gateway.handleDisconnect(mockSocket);

			expect(logSpy).toHaveBeenCalledWith(
				`[WebsocketGateway] Client disconnected: ${mockSocket.id}`,
				expect.objectContaining({ tag: 'websocket-module' }),
			);
		});
	});

	describe('handleCommand', () => {
		it('should warn and emit an error if no handlers exist for the event', async () => {
			jest.spyOn(eventRegistry, 'has').mockReturnValue(false);

			const mockMessage: CommandMessageDto = { event: 'unknown.event', payload: {} };

			const result = await gateway.handleCommand(mockMessage, mockSocket);

			expect(eventRegistry.has).toHaveBeenCalledWith(mockMessage.event);
			expect(result).toEqual({
				status: 'error',
				message: `Event '${mockMessage.event}' is not supported.`,
			});
		});

		it('should call all registered handlers and emit a success response', async () => {
			const mockHandler = {
				name: 'HandlerName',
				handler: jest.fn().mockResolvedValue({ success: true, result: 'handler result' }),
			};
			jest.spyOn(eventRegistry, 'has').mockReturnValue(true);
			jest.spyOn(eventRegistry, 'get').mockReturnValue([mockHandler]);

			const mockMessage: CommandMessageDto = { event: 'DevicesModule.Property.Updated', payload: { id: '1' } };

			const result = await gateway.handleCommand(mockMessage, mockSocket);

			expect(eventRegistry.get).toHaveBeenCalledWith(mockMessage.event);
			expect(mockHandler.handler).toHaveBeenCalledWith(mockClientUser, mockMessage.payload, {
				id: mockSocket.id,
				join: expect.any(Function) as unknown,
				leave: expect.any(Function) as unknown,
			});
			expect(result).toEqual({
				status: 'ok',
				message: 'Event handled successfully',
				results: [{ handler: mockHandler.name, success: true, result: 'handler result' }],
			});
		});

		it('should log an error and emit an error response if a handler throws', async () => {
			const mockHandler = { name: 'HandlerName', handler: jest.fn().mockRejectedValue(new Error('Handler error')) };
			jest.spyOn(eventRegistry, 'has').mockReturnValue(true);
			jest.spyOn(eventRegistry, 'get').mockReturnValue([mockHandler]);

			const mockMessage: CommandMessageDto = { event: 'DevicesModule.Property.Updated', payload: { id: '1' } };

			const result = await gateway.handleCommand(mockMessage, mockSocket);

			expect(result).toEqual({
				status: 'ok',
				message: 'Event handled successfully',
				results: [
					{
						handler: mockHandler.name,
						reason: 'Internal error',
						success: false,
					},
				],
			});
		});
	});

	describe('command client', () => {
		it('lets a handler put the socket of its command into a room and take it out again', async () => {
			const socket = {
				...mockSocket,
				join: jest.fn().mockResolvedValue(undefined),
				leave: jest.fn().mockResolvedValue(undefined),
			};
			const mockHandler = {
				name: 'HandlerName',
				handler: jest.fn(
					async (
						_user: ClientUserDto,
						_payload: unknown,
						client: { id: string; join(room: string): Promise<void>; leave(room: string): Promise<void> },
					) => {
						await client.join('automation-1');
						await client.leave('automation-2');

						return { success: true };
					},
				),
			};
			jest.spyOn(eventRegistry, 'has').mockReturnValue(true);
			jest.spyOn(eventRegistry, 'get').mockReturnValue([mockHandler]);

			await gateway.handleCommand(
				{ event: 'AutomationsModule.WatchAutomation', payload: {} },
				socket as unknown as typeof mockSocket,
			);

			expect(socket.join).toHaveBeenCalledWith('automation-1');
			expect(socket.leave).toHaveBeenCalledWith('automation-2');
		});
	});

	describe('sendToRoom', () => {
		it('emits the event to the sockets of that room only', () => {
			const room = { emit: jest.fn() };
			(mockServer.to as jest.Mock).mockReturnValueOnce(room);

			gateway.sendToRoom('automation-1', 'AutomationsModule.Run.Step', { run_id: 'r', step: { seq: 1 } });

			expect(mockServer.to).toHaveBeenCalledTimes(1);
			expect(mockServer.to).toHaveBeenCalledWith('automation-1');
			expect(mockServer.emit).not.toHaveBeenCalled();
			expect(room.emit).toHaveBeenCalledWith('event', {
				event: 'AutomationsModule.Run.Step',
				payload: { run_id: 'r', step: { seq: 1 } },
				metadata: { timestamp: expect.any(String) as unknown },
			});
		});
	});

	describe('sendMessage', () => {
		it('should emit a message to the clients', () => {
			const event = 'DevicesModule.Property.Updated';
			const payload = { id: '1', value: 'test' };

			gateway.sendMessage(event, payload);

			// Check that the emit call was made correctly
			expect(mockServer.emit).toHaveBeenCalledWith('event', {
				event,
				payload,
				metadata: { timestamp: expect.any(String) },
			});
		});
	});

	describe('event bus routing', () => {
		/** Invokes the callback the gateway registered with `eventEmitter.onAny()` in its constructor. */
		const emitBusEvent = (event: string, payload: Record<string, any> = {}): void => {
			const onAnyCallback = (eventEmitter.onAny as jest.Mock).mock.calls[0][0] as (
				busEvent: string,
				busPayload: Record<string, any>,
			) => void;

			onAnyCallback(event, payload);
		};

		it.each(['SampleAccepted', 'SampleInvalidated'])('keeps internal %s sample evidence off WebSocket', (event) => {
			emitBusEvent(`DevicesModule.Internal.ChannelProperty.${event}`, { propertyId: 'source', provenance: 'live' });
			expect(mockServer.to).not.toHaveBeenCalled();
			expect(mockServer.emit).not.toHaveBeenCalled();
		});

		it('broadcasts explicit producer quality changes to exchange and panel clients', () => {
			emitBusEvent('DevicesModule.ChannelProperty.ValueStateChanged', {
				id: 'output',
				value: { value: null, producer: { quality: 'unavailable', reasons: ['expired'] } },
			});
			expect(mockServer.to).toHaveBeenCalledWith(EXCHANGE_ROOM);
			expect(mockServer.to).toHaveBeenCalledWith(DISPLAY_INTERNAL_ROOM);
		});

		it('never forwards unaccepted remote-access observations or their administrative metadata', () => {
			emitBusEvent('RemoteAccessModule.Provider.Observation', {
				status: { type: 'remote-access-tailscale', state: 'connected' },
				metadata: { requirements: [], control: { operation: 'login' } },
			});
			expect(mockServer.to).not.toHaveBeenCalled();
			expect(mockServer.emit).not.toHaveBeenCalled();
		});

		it('routes RemoteAccessModule.* events to the admin room only, never to the wider exchange room', () => {
			emitBusEvent('RemoteAccessModule.Provider.Status', {
				type: 'remote-access-tailscale',
				state: 'connected',
			});

			expect(mockServer.to).toHaveBeenCalledWith(ADMIN_ROOM);
			expect(mockServer.to).not.toHaveBeenCalledWith(EXCHANGE_ROOM);
			expect(mockServer.to).not.toHaveBeenCalledWith(DISPLAY_INTERNAL_ROOM);
		});

		it('still broadcasts an ordinary event to both the exchange room and display panels', () => {
			emitBusEvent('DevicesModule.Property.Updated', { id: '1', value: 'test' });

			expect(mockServer.to).toHaveBeenCalledWith(EXCHANGE_ROOM);
			expect(mockServer.to).toHaveBeenCalledWith(DISPLAY_INTERNAL_ROOM);
		});
	});

	describe('clients whose access was revoked', () => {
		const display = (id: string, tokenId: string) =>
			({ id, role: UserRole.USER, type: 'token', ownerType: TokenOwnerType.DISPLAY, tokenId }) as ClientUserDto;

		const clients: Record<string, ClientUserDto | undefined> = {
			'display-1': display('d-1', 't-1'),
			'display-2': display('d-2', 't-2'),
			'user-1': { id: 'u-1', role: UserRole.ADMIN, type: 'user' },
			'user-1-token': {
				id: 'u-1',
				role: UserRole.ADMIN,
				type: 'token',
				ownerType: TokenOwnerType.USER,
				tokenId: 't-3',
			},
			'user-2': { id: 'u-2', role: UserRole.USER, type: 'user' },
			anonymous: undefined,
		};

		it.each([
			[DisplaysEventType.DISPLAY_DELETED, 'd-1', ['display-1']],
			[DisplaysEventType.DISPLAY_TOKEN_REVOKED, 'd-2', ['display-2']],
			[UsersEventType.USER_DELETED, 'u-1', ['user-1', 'user-1-token']],
			// An id of another kind closes nothing
			[UsersEventType.USER_DELETED, 'd-1', []],
			[AuthEventType.TOKEN_REVOKED, 't-3', ['user-1-token']],
			[AuthEventType.TOKEN_REVOKED, 't-1', ['display-1']],
			// A session token is matched by its session: the token the connection was opened with may be refreshed since
			[AuthEventType.TOKEN_REVOKED, 'session-token', ['user-1']],
			[AuthEventType.TOKEN_REVOKED, 'refreshed-display-token', ['display-2']],
			[DisplaysEventType.DISPLAY_UPDATED, 'd-1', []],
		])('on %s of %s closes %j', (event, id, expected) => {
			const log: string[] = [];
			const sockets = new Map(
				Object.entries(clients).map(([name, user]) => [
					name,
					{
						id: name,
						data: { user, sessionId: user?.type === 'user' ? `session-of-${name}` : undefined },
						disconnect: (close: boolean) => log.push(`${name}:${close}`),
					},
				]),
			);

			(gateway as any).server = {
				of: () => ({ sockets }),
				to: () => ({ emit: () => log.push('event') }),
			};

			const onAny = (eventEmitter.onAny as jest.Mock).mock.calls[0][0] as (event: string, payload: object) => void;

			onAny(event, {
				id,
				sessionId: id === 'session-token' ? 'session-of-user-1' : null,
				displayId: id === 'refreshed-display-token' ? 'd-2' : null,
			});

			// The event goes out first, and the internal token event not at all
			const sent = event === AuthEventType.TOKEN_REVOKED ? [] : ['event', 'event'];

			expect(log).toEqual([...sent, ...expected.map((name) => `${name}:true`)]);
		});
	});

	describe('admin-only event routing (ADMIN_ROOM)', () => {
		interface FakeSocket {
			id: string;
			data: { user: ClientUserDto };
			join: jest.Mock;
			emit: jest.Mock;
			handshake: { headers: Record<string, string>; address: string };
			request: { headers: Record<string, string>; socket: { remoteAddress: string } };
		}

		let roomMembers: Map<string, Set<FakeSocket>>;
		let fakeServer: { to: jest.Mock; emit: jest.Mock };
		let ownerSocket: FakeSocket;
		let adminSocket: FakeSocket;
		let adminTokenSocket: FakeSocket;
		let userSocket: FakeSocket;
		let displaySocket: FakeSocket;

		const createFakeSocket = (id: string, user: ClientUserDto): FakeSocket => {
			const socket: FakeSocket = {
				id,
				data: { user },
				join: jest.fn(),
				emit: jest.fn(),
				handshake: { headers: {}, address: '127.0.0.1' },
				request: { headers: {}, socket: { remoteAddress: '127.0.0.1' } },
			};

			socket.join.mockImplementation((room: string) => {
				if (!roomMembers.has(room)) {
					roomMembers.set(room, new Set());
				}

				roomMembers.get(room)?.add(socket);

				return Promise.resolve();
			});

			return socket;
		};

		const emitBusEvent = (event: string, payload: Record<string, unknown>): void => {
			const busHandler = (eventEmitter.onAny as jest.Mock).mock.calls[0][0] as (
				event: string,
				payload: Record<string, unknown>,
			) => void;

			busHandler(event, payload);
		};

		beforeEach(async () => {
			roomMembers = new Map();

			// A minimal room-aware fake: `to(room).emit(...)` reaches exactly the fake
			// sockets whose `join` recorded that room, mirroring the socket.io adapter
			// closely enough to prove delivery without a real transport.
			fakeServer = {
				emit: jest.fn(),
				to: jest.fn((room: string) => ({
					emit: (event: string, message: unknown) => {
						for (const socket of roomMembers.get(room) ?? []) {
							socket.emit(event, message);
						}
					},
				})),
			};

			(gateway as any).server = fakeServer;

			ownerSocket = createFakeSocket('owner-socket', { id: 'owner-1', role: UserRole.OWNER, type: 'user' });
			adminSocket = createFakeSocket('admin-socket', { id: 'admin-1', role: UserRole.ADMIN, type: 'user' });
			userSocket = createFakeSocket('user-socket', { id: 'user-1', role: UserRole.USER, type: 'user' });
			adminTokenSocket = createFakeSocket('admin-token-socket', {
				id: 'admin-1',
				role: UserRole.ADMIN,
				type: 'token',
				ownerType: TokenOwnerType.USER,
				tokenId: 'admin-token',
			});
			displaySocket = createFakeSocket('display-socket', {
				id: null,
				role: UserRole.USER,
				type: 'token',
				ownerType: TokenOwnerType.DISPLAY,
				tokenId: 'display-token',
			});

			for (const socket of [ownerSocket, adminSocket, adminTokenSocket, userSocket, displaySocket]) {
				await gateway.handleConnection(socket as unknown as Socket);
			}

			// Every socket asks for the exchange room; only those with an owner or admin role get it.
			for (const socket of [ownerSocket, adminSocket, adminTokenSocket, userSocket, displaySocket]) {
				await gateway.handleSubscribeExchange(
					{ event: 'subscribe-exchange', payload: {} },
					socket as unknown as Socket,
				);
			}
		});

		it('joins owner and admin user principals to ADMIN_ROOM, but not a plain user or a display', () => {
			expect(ownerSocket.join).toHaveBeenCalledWith('admin-room');
			expect(adminSocket.join).toHaveBeenCalledWith('admin-room');
			expect(adminTokenSocket.join).not.toHaveBeenCalledWith('admin-room');
			expect(userSocket.join).not.toHaveBeenCalledWith('admin-room');
			expect(displaySocket.join).not.toHaveBeenCalledWith('admin-room');
		});

		it('admits only clients with an owner or admin role to the exchange room', async () => {
			const subscribe = (socket: FakeSocket) =>
				gateway.handleSubscribeExchange({ event: 'subscribe-exchange', payload: {} }, socket as unknown as Socket);

			await expect(subscribe(ownerSocket)).resolves.toBe(true);
			await expect(subscribe(adminSocket)).resolves.toBe(true);
			await expect(subscribe(adminTokenSocket)).resolves.toBe(true);
			await expect(subscribe(userSocket)).resolves.toBe(false);
			await expect(subscribe(displaySocket)).resolves.toBe(false);

			const anonymousSocket = createFakeSocket('anonymous-socket', undefined);
			await expect(subscribe(anonymousSocket)).resolves.toBe(false);

			for (const socket of [userSocket, displaySocket, anonymousSocket]) {
				expect(socket.join).not.toHaveBeenCalledWith(EXCHANGE_ROOM);
			}
		});

		it('delivers an ordinary event to a display once, and not to a plain user', () => {
			emitBusEvent('DevicesModule.Device.Updated', { id: 'd-1' });

			expect(ownerSocket.emit).toHaveBeenCalledTimes(1);
			expect(displaySocket.emit).toHaveBeenCalledTimes(1);
			expect(userSocket.emit).not.toHaveBeenCalled();
		});

		it('delivers a NotificationsModule event to an owner socket and an admin socket only', () => {
			emitBusEvent('NotificationsModule.Notification.Created', {
				id: 'n-1',
				kind: 'issue',
				severity: 'error',
				source: 'system-module',
			});

			expect(ownerSocket.emit).toHaveBeenCalledTimes(1);
			expect(adminSocket.emit).toHaveBeenCalledTimes(1);
			// The admin's long-lived token is in the exchange room, but it never joined
			// ADMIN_ROOM, so EXCHANGE_ROOM membership alone does not deliver it.
			expect(adminTokenSocket.emit).not.toHaveBeenCalled();
			expect(userSocket.emit).not.toHaveBeenCalled();
			expect(displaySocket.emit).not.toHaveBeenCalled();
		});

		it('delivers an AutomationsModule event to an owner socket and an admin socket only', () => {
			emitBusEvent('AutomationsModule.Automation.Updated', {
				id: 'a-1',
				name: 'Motion light',
				revision: 2,
				graph: { version: 1, nodes: [], edges: [] },
			});

			expect(ownerSocket.emit).toHaveBeenCalledTimes(1);
			expect(adminSocket.emit).toHaveBeenCalledTimes(1);
			// The REST API is owner/admin-only, so the bus event must not hand the same
			// automation to a USER-role socket or a display either.
			expect(userSocket.emit).not.toHaveBeenCalled();
			expect(displaySocket.emit).not.toHaveBeenCalled();
		});

		it('delivers an ExtensionsModule event to an owner socket and an admin socket only', () => {
			emitBusEvent(ExtensionsEventType.EXTENSION_UPDATED, {
				type: 'devices-shelly-ng-plugin',
				kind: 'plugin',
				enabled: false,
			});

			expect(ownerSocket.emit).toHaveBeenCalledTimes(1);
			expect(adminSocket.emit).toHaveBeenCalledTimes(1);
			// The extensions REST API is owner/admin-only, so the bus event must not reach a
			// USER-role socket or a display either.
			expect(userSocket.emit).not.toHaveBeenCalled();
			expect(displaySocket.emit).not.toHaveBeenCalled();
		});

		it('delivers a DevicesHomeKitPlugin event to an owner socket and an admin socket only and redacts credentials from logs', () => {
			const loggerDebugSpy = jest.spyOn((gateway as any).logger, 'debug');

			emitBusEvent('DevicesHomeKitPlugin.Bridge.StatusChanged', {
				running: true,
				paired: false,
				pincode: '031-45-154',
				setupUri: 'X-HM://0024R932WSP01',
				qrCodeDataUri: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
			});

			expect(ownerSocket.emit).toHaveBeenCalledTimes(1);
			expect(adminSocket.emit).toHaveBeenCalledTimes(1);
			expect(userSocket.emit).not.toHaveBeenCalled();
			expect(displaySocket.emit).not.toHaveBeenCalled();

			expect(loggerDebugSpy).toHaveBeenCalled();
			const loggedMessage = loggerDebugSpy.mock.calls.find(
				(call) => typeof call[0] === 'string' && call[0].includes('Emitting admin-only event:'),
			)?.[0] as string;

			expect(loggedMessage).toBeDefined();
			expect(loggedMessage).toContain('[REDACTED]');
			expect(loggedMessage).not.toContain('031-45-154');
			expect(loggedMessage).not.toContain('X-HM://0024R932WSP01');
			expect(loggedMessage).not.toContain('PHN2Zz48L3N2Zz4=');
		});

		it('does not serialize an event for a debug entry that is not kept', () => {
			const debug = jest.spyOn((gateway as any).logger, 'debug');
			const serialize = jest.spyOn(gateway as any, 'formatMessageForLogging');
			const toJSON = jest.fn(() => ({}));

			ExtensionLoggerService.setDebugEnabled(false);

			try {
				emitBusEvent('DevicesModule.ChannelProperty.ValueSet', { toJSON });
				emitBusEvent('DevicesHomeKitPlugin.Bridge.StatusChanged', { running: true });
				emitBusEvent('SystemModule.System.Update.Progress', { progress: 50 });
				gateway.sendMessage('event', { toJSON });
			} finally {
				ExtensionLoggerService.setDebugEnabled(true);
			}

			expect(serialize).not.toHaveBeenCalled();
			expect(toJSON).not.toHaveBeenCalled();
			expect(debug).not.toHaveBeenCalled();
			expect(displaySocket.emit).toHaveBeenCalledTimes(1);

			emitBusEvent('SystemModule.System.Update.Progress', { progress: 60 });

			expect(serialize).toHaveBeenCalledTimes(1);
			expect(debug).toHaveBeenCalledTimes(1);
		});

		it('still delivers a SystemModule.System.Update event to every exchange-subscribed socket', () => {
			emitBusEvent('SystemModule.System.Update.Progress', { progress: 50 });

			expect(ownerSocket.emit).toHaveBeenCalledTimes(1);
			expect(adminSocket.emit).toHaveBeenCalledTimes(1);
			expect(adminTokenSocket.emit).toHaveBeenCalledTimes(1);
			// Neither was admitted to the exchange room.
			expect(userSocket.emit).not.toHaveBeenCalled();
			expect(displaySocket.emit).not.toHaveBeenCalled();
		});
	});
});
