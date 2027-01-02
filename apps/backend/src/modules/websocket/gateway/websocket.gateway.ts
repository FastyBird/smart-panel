import { instanceToPlain } from 'class-transformer';
import { isArray } from 'class-validator';
import { IncomingMessage } from 'node:http';
import { Server, Socket } from 'socket.io';

import { EventEmitter2 } from '@nestjs/event-emitter';
import { SkipThrottle } from '@nestjs/throttler';
import {
	ConnectedSocket,
	MessageBody,
	OnGatewayConnection,
	OnGatewayDisconnect,
	OnGatewayInit,
	SubscribeMessage,
	WebSocketGateway,
	WebSocketServer,
} from '@nestjs/websockets';

import { createExtensionLogger } from '../../../common/logger';
import { toInstance } from '../../../common/utils/transform.utils';
import { AllowedOriginService } from '../../api/services/allowed-origin.service';
import { ClientAddressService } from '../../api/services/client-address.service';
import { createEngineCorsMiddleware } from '../../api/utils/cors.utils';
import { EventType as AuthEventType, TokenOwnerType } from '../../auth/auth.constants';
import { AuthException } from '../../auth/auth.exceptions';
import {
	DISPLAY_CREDENTIALS_CHANGED,
	DISPLAY_SNAPSHOT_PROTOCOL,
	EventType as DisplaysEventType,
} from '../../displays/displays.constants';
import { asDisplay, displayRecipients } from '../../intents/display-command';
import { UserRole, EventType as UsersEventType } from '../../users/users.constants';
import { DisplayDelivery, SCOPED_DISPLAY_ROOM } from '../display-delivery';
import { ClientUserDto } from '../dto/client-user.dto';
import { CommandMessageDto } from '../dto/command-message.dto';
import { CommandResultDto } from '../dto/command-result.dto';
import { WsClientDto, WsClientEventType } from '../dto/ws-client.dto';
import { CommandAcknowledgementTraceService } from '../services/command-acknowledgement-trace.service';
import { CommandEventRegistryService } from '../services/command-event-registry.service';
import { WsAuthService } from '../services/ws-auth.service';
import {
	ADMIN_ROOM,
	CLIENT_DEFAULT_ROOM,
	DISPLAY_INTERNAL_ROOM,
	EXCHANGE_ROOM,
	WEBSOCKET_MODULE_NAME,
	WsEventType,
} from '../websocket.constants';
import { WebsocketException, WebsocketNotAllowedException } from '../websocket.exceptions';

// Bound on the "refused origin" warning set so a flood of distinct origins can't grow it without limit.
const REFUSED_ORIGIN_WARNING_MAX_ENTRIES = 100;

interface ClientData {
	user?: ClientUserDto;
	displayExpiresAt?: number;
	scoped?: boolean;
	/** The login session of a signed-in user. Not part of `user`, which is also sent to other clients. */
	sessionId?: string | null;
	/** The client asked for the exchange room, so it joins it once its role allows it */
	exchangeRequested?: boolean;
	/** The newest role reported for the user, also while the client still waits to get it */
	latestRole?: UserRole;
}

const isAdminRole = (role: UserRole | undefined): boolean => role === UserRole.OWNER || role === UserRole.ADMIN;

/** The user's sessions and personal tokens. Ids of displays and other token owners are not user ids. */
const belongsToUser = (user: ClientUserDto, userId: string): boolean =>
	(user.type === 'user' || user.ownerType === TokenOwnerType.USER) && user.id === userId;

// No static `cors` option: allowed origins depend on `FB_CORS_ORIGIN` and on the request
// (same-origin, trusted proxy), so CORS headers and the origin check are installed on the
// engine in `afterInit`, through `AllowedOriginService`.
@SkipThrottle()
@WebSocketGateway()
export class WebsocketGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect {
	private gatewayEnabled = false;
	private displaySession?: (id: string) => string | undefined;

	/** Legacy panels apply Display.Updated themselves. A replaced socket must not apply it too. */
	registerDisplaySessionResolver(resolve: (id: string) => string | undefined): void {
		this.displaySession = resolve;
	}

	@WebSocketServer()
	private readonly server: Server;
	private readonly logger = createExtensionLogger(WEBSOCKET_MODULE_NAME, 'WebsocketGateway');

	private delivery?: DisplayDelivery;

	registerDisplayDelivery(delivery: DisplayDelivery): void {
		this.delivery = delivery;
	}

	private readonly warnedRefusedOrigins = new Set<string>();

	/** How many revocations and user changes were handled, and how many of them before each client was checked */
	private accessChanges = 0;
	private readonly accessChangesAtHandshake = new WeakMap<Socket, number>();

	constructor(
		private readonly commandEventRegistry: CommandEventRegistryService,
		private readonly eventEmitter: EventEmitter2,
		private readonly wsAuthService: WsAuthService,
		private readonly clientAddressService: ClientAddressService,
		private readonly commandAcknowledgementTrace: CommandAcknowledgementTraceService,
		private readonly allowedOriginService: AllowedOriginService,
	) {
		this.eventEmitter.onAny((event: string, payload: Record<string, any>) => {
			this.handleBusEvent(event, payload);
			// After the event is sent, so a display learns why its connection ends
			this.closeRevokedClients(event, payload);
			this.applyUserRole(event, payload);
		});
	}

	enable() {
		this.gatewayEnabled = true;
	}

	get enabled(): boolean {
		return this.gatewayEnabled;
	}

	get clientsCount(): number {
		return this.server?.of('/')?.sockets?.size ?? this.server?.engine?.clientsCount ?? 0;
	}

	getRoomClientsCount(room: string): number {
		return this.server?.of('/')?.adapter?.rooms?.get(room)?.size ?? 0;
	}

	afterInit(server?: Server): void {
		const io = server ?? this.server;

		this.installOriginPolicy(io);

		// Authenticate during the handshake, before the namespace sends its CONNECT packet.
		//
		// Refusing from handleConnection instead admits the socket first and only then kicks it,
		// because socket.io emits `connection` after CONNECT has already gone out. The client
		// therefore sees `connect` followed by `disconnect` and cannot tell a refusal from a
		// dropped link without waiting to see what happens next. Refusing here surfaces as
		// `connect_error`, which says what it means and arrives before the client is ever admitted.
		io?.use((client: Socket, next: (err?: Error) => void): void => {
			this.accessChangesAtHandshake.set(client, this.accessChanges);

			this.wsAuthService
				.validateClient(client)
				.then((isAllowed): void => {
					if (!isAllowed) {
						this.logger.warn(`Unauthorized client is trying to connect: ${client.handshake?.headers.host}`);

						next(new WebsocketNotAllowedException('Unauthorized'));

						return;
					}

					const auth = client.handshake?.auth;
					if (auth && Object.hasOwn(auth, 'display_scope')) {
						const data = client.data as ClientData;
						if (
							!this.delivery ||
							auth.display_scope !== DISPLAY_SNAPSHOT_PROTOCOL ||
							Object.keys(auth).some((key) => key !== 'token' && key !== 'display_scope') ||
							data.user?.type !== 'token' ||
							data.user.ownerType !== TokenOwnerType.DISPLAY ||
							!data.user.id ||
							!data.user.tokenId ||
							!data.displayExpiresAt
						) {
							next(new WebsocketException('Unsupported display scope'));
							return;
						}
						data.scoped = true;
					}

					next();
				})
				.catch((error: unknown): void => {
					const err = error as Error;

					this.logger.warn(
						`Unauthorized client is trying to connect: ${client.handshake?.headers.host}, ${err.message}`,
					);

					// Deliberately not forwarding err.message: the client only needs to know it was
					// refused, and the reason is already in the log. The panel gives up its pairing when
					// it reads "Unauthorized", so a check that failed for another reason, such as a
					// database error, has to say something else. The panel then tries again later.
					next(
						error instanceof WebsocketNotAllowedException || error instanceof AuthException
							? new WebsocketNotAllowedException('Unauthorized')
							: new WebsocketException('Service unavailable'),
					);
				});
		});

		this.logger.debug('Websockets gateway started');
	}

	/**
	 * Refuses an engine.io handshake (polling or websocket) whose `Origin` is not allowed,
	 * before any session exists, and gives allowed cross-origin clients their CORS headers.
	 * Clients without an `Origin` header (the panel app, server-to-server) are unaffected.
	 */
	private installOriginPolicy(io: Server | undefined): void {
		const engine = io?.engine;

		if (!engine) {
			return;
		}

		engine.opts.allowRequest = (req, callback): void => {
			const allowed = this.isHandshakeOriginAllowed(req);

			if (!allowed) {
				this.warnRefusedOrigin(req.headers.origin);
			}

			callback(allowed ? null : 'Origin not allowed', allowed);
		};

		engine.use(createEngineCorsMiddleware(this.allowedOriginService));
	}

	private isHandshakeOriginAllowed(req: IncomingMessage): boolean {
		try {
			return this.allowedOriginService.isAllowedOrigin(req.headers.origin, req);
		} catch {
			return false;
		}
	}

	private warnRefusedOrigin(origin: string | string[] | undefined): void {
		const key = String(origin);

		if (this.warnedRefusedOrigins.has(key)) {
			return;
		}

		if (this.warnedRefusedOrigins.size >= REFUSED_ORIGIN_WARNING_MAX_ENTRIES) {
			this.warnedRefusedOrigins.clear();
		}

		this.warnedRefusedOrigins.add(key);
		this.logger.warn(
			`Refused websocket handshake from origin ${JSON.stringify(key)}; add it to FB_CORS_ORIGIN to allow it`,
		);
	}

	// Only reached by clients the handshake middleware in afterInit already cleared, so this
	// admits rather than authenticates.
	async handleConnection(client: Socket): Promise<void> {
		try {
			// This is intentionally before the first await. The socket has already passed the
			// handshake guard above, so the private diagnostic can observe command packets without
			// changing authentication or admission behavior.
			this.observeAcknowledgementTrace(() => this.commandAcknowledgementTrace.attachSocket(client));
			this.logger.log(`Client connected: ${client.id}`);
			// Socket.IO has already sent CONNECT. Capture an immediate start before the first await,
			// but do not activate the session or replace an existing display until access is confirmed.
			if ((client.data as ClientData).scoped) {
				this.delivery.prepare(client);
				await client.join(SCOPED_DISPLAY_ROOM);
			}

			// A revocation or a role change during the handshake did not find this client among the connected ones.
			// Another one during the check may be missing from what the check has read, so check until there is none.
			let checkedChanges = this.accessChangesAtHandshake.get(client) ?? this.accessChanges;

			const isChecked = checkedChanges === this.accessChanges;

			while (checkedChanges !== this.accessChanges) {
				checkedChanges = this.accessChanges;

				if (!(await this.wsAuthService.validateClient(client))) {
					throw new WebsocketNotAllowedException('Unauthorized');
				}
			}

			if (!isChecked) {
				// The client may have joined rooms with the role it had before the check
				await this.updateRoleRooms(client);
			}

			if (client.disconnected) return;
			const clientData = client.data as ClientData;
			await client.join(CLIENT_DEFAULT_ROOM);
			const clientIp = this.clientAddressService.resolve(client.handshake).address;

			if (clientData.user && clientData.user.type === 'token' && clientData.user.ownerType === TokenOwnerType.DISPLAY) {
				if (clientData.scoped) {
					if (client.disconnected) return;
					this.delivery.connect(client, clientData.user.id, clientData.user.tokenId, clientData.displayExpiresAt);
				} else {
					await client.join(DISPLAY_INTERNAL_ROOM);
				}

				// Join a per-display room for targeted messaging
				if (clientData.user.id) {
					await client.join(`display-${clientData.user.id}`);
				}
			}

			// Owner/admin user principals join ADMIN_ROOM automatically. Admin-only events
			// (e.g. notifications) must not reach a plain user, a display or a long-lived
			// token, and the exchange room also admits the long-lived tokens of owners and admins.
			if (clientData.user?.type === 'user' && isAdminRole(clientData.user.role)) {
				await client.join(ADMIN_ROOM);
			}

			// Emit client connected event to exchange bus
			const wsClientDto = toInstance(WsClientDto, {
				socket_id: client.id,
				ip_address: clientIp || null,
				user: clientData.user || null,
				event_type: WsClientEventType.CONNECTED,
				timestamp: new Date().toISOString(),
			});

			this.eventEmitter.emit(WsEventType.CLIENT_CONNECTED, wsClientDto);
		} catch (error) {
			const err = error as Error;

			// Authentication is settled before we get here, so anything failing now is the
			// admission itself - joining a room or announcing the client.
			this.logger.error(`Admitting client failed: ${client.id}, ${err.message}`);

			client.disconnect();
		}
	}

	handleDisconnect(client: Socket): void {
		this.delivery?.disconnect(client);
		this.observeAcknowledgementTrace(() =>
			this.commandAcknowledgementTrace.recordSocketClose(client, 'gateway-disconnect'),
		);
		this.logger.log(`Client disconnected: ${client.id}`);

		const clientData = client.data as ClientData;
		const clientIp = this.clientAddressService.resolve(client.handshake).address;

		// Emit client disconnected event to exchange bus
		const wsClientDto = toInstance(WsClientDto, {
			socket_id: client.id,
			ip_address: clientIp || null,
			user: clientData.user || null,
			event_type: WsClientEventType.DISCONNECTED,
			timestamp: new Date().toISOString(),
		});

		this.eventEmitter.emit(WsEventType.CLIENT_DISCONNECTED, wsClientDto);
	}

	@SubscribeMessage('subscribe-exchange')
	async handleSubscribeExchange(
		@MessageBody() _message: CommandMessageDto,
		@ConnectedSocket() client: Socket,
	): Promise<boolean> {
		const clientData = client.data as ClientData;

		clientData.exchangeRequested = true;

		// The exchange room receives events from all modules. Displays do not need it: they join their own
		// rooms at connection time.
		if (clientData.scoped || !isAdminRole(clientData.user?.role)) {
			this.logger.warn(`Client ${client.id} is not allowed to subscribe to the exchange room`);

			return false;
		}

		try {
			await client.join(EXCHANGE_ROOM);

			return true;
		} catch (error) {
			const err = error as Error;

			this.logger.error('Joining exchange room failed', { message: err.message, stack: err.stack });

			return false;
		}
	}

	@SubscribeMessage('command')
	async handleCommand(
		@MessageBody() message: CommandMessageDto,
		@ConnectedSocket() client: Socket,
	): Promise<CommandResultDto> {
		const { event, payload } = message;

		this.logger.log(`Received command '${event}' from client ${client.id}`);
		this.observeAcknowledgementTrace(() => this.commandAcknowledgementTrace.recordGatewayEntry(client, message));

		if (!this.commandEventRegistry.has(event)) {
			this.logger.warn(`No subscribers for event: ${event}`);

			const result = toInstance(CommandResultDto, { status: 'error', message: `Event '${event}' is not supported.` });
			this.observeAcknowledgementTrace(() =>
				this.commandAcknowledgementTrace.recordGatewayReturn(client, message, 'error'),
			);

			return result;
		}

		try {
			const handlers = this.commandEventRegistry.get(event);

			const clientData = client.data as ClientData;

			const results = (
				await Promise.all(
					handlers.map(async ({ name, handler, requiredRoles }) => {
						try {
							if (requiredRoles && (!clientData.user || !requiredRoles.includes(clientData.user.role))) {
								this.observeAcknowledgementTrace(() =>
									this.commandAcknowledgementTrace.recordHandlerSkipped(client, message, name),
								);
								return { handler: name, success: false, reason: 'Insufficient permissions' };
							}

							this.observeAcknowledgementTrace(() =>
								this.commandAcknowledgementTrace.recordHandlerStart(client, message, name),
							);
							const run = () =>
								handler(clientData.user, payload, {
									id: client.id,
									join: async (room) => {
										// A scoped display never negotiates rooms through a command.
										if (clientData.scoped) throw new WebsocketNotAllowedException('Scoped display');
										// The role may have changed while the handler was working
										if (requiredRoles && !requiredRoles.includes(clientData.user?.role)) {
											throw new WebsocketNotAllowedException('Insufficient permissions');
										}

										await client.join(room);
									},
									leave: async (room) => {
										if (clientData.scoped) throw new WebsocketNotAllowedException('Scoped display');
										await client.leave(room);
									},
								});
							const user = clientData.user;
							const response = await (user?.ownerType === TokenOwnerType.DISPLAY && user.id
								? asDisplay({ displayId: user.id, tokenId: user.tokenId }, run)
								: run());
							this.observeAcknowledgementTrace(() =>
								this.commandAcknowledgementTrace.recordHandlerSettled(
									client,
									message,
									name,
									response === null ? 'null' : 'resolved',
								),
							);

							return response !== null ? { handler: name, ...response } : null;
						} catch (error) {
							const err = error as Error;
							this.observeAcknowledgementTrace(() =>
								this.commandAcknowledgementTrace.recordHandlerSettled(client, message, name, 'rejected'),
							);

							this.logger.error(`Error in '${name}'`, { message: err.message, stack: err.stack });

							if (error instanceof WebsocketNotAllowedException) {
								return { handler: name, success: false, reason: error.message };
							}

							return { handler: name, success: false, reason: 'Internal error' };
						}
					}),
				)
			).filter((result) => result !== null);

			const result = toInstance(
				CommandResultDto,
				{ status: 'ok', message: 'Event handled successfully', results },
				{ excludeExtraneousValues: false },
			);
			this.observeAcknowledgementTrace(() =>
				this.commandAcknowledgementTrace.recordGatewayReturn(client, message, 'ok'),
			);

			return result;
		} catch (error) {
			const err = error as Error;

			this.logger.error(`Error handling event: ${event}`, { message: err.message, stack: err.stack });

			const result = toInstance(CommandResultDto, { status: 'error', message: `Failed to handle event: ${event}` });
			this.observeAcknowledgementTrace(() =>
				this.commandAcknowledgementTrace.recordGatewayReturn(client, message, 'error'),
			);

			return result;
		}
	}

	public sendMessage(event: string, payload: Record<string, any>): void {
		if (!this.enabled) {
			return;
		}

		if (!this.server) {
			this.logger.warn('WebSocket server is not initialized.');

			return;
		}

		const message = {
			event,
			payload: this.transformPayload(payload),
			metadata: {
				timestamp: new Date().toISOString(),
			},
		};

		if (this.logger.isDebugEnabled()) this.logger.debug(`Emitting message: ${JSON.stringify(message)}`);

		if (this.delivery) {
			this.delivery.publish(message, undefined, CLIENT_DEFAULT_ROOM);
			this.server.except(SCOPED_DISPLAY_ROOM).emit('event', message);
		} else {
			this.server.emit('event', message);
		}
	}

	/**
	 * Sends an event to the sockets of one room only. For events that would be noise for everybody else,
	 * e.g. the steps of a run for the clients watching that automation; a command handler puts a socket
	 * into a room through the `CommandClient` it is given. Such an event must not also be put on the bus.
	 */
	public sendToRoom(room: string, event: string, payload: Record<string, any>): void {
		if (!this.enabled) {
			return;
		}

		if (!this.server) {
			this.logger.warn('WebSocket server is not initialized.');

			return;
		}

		const message = {
			event,
			payload: this.transformPayload(payload),
			metadata: {
				timestamp: new Date().toISOString(),
			},
		};

		this.debugMessage(`Emitting event to room ${room}`, message);

		// Even a direct send to one socket must pass through display filtering.
		if (this.delivery) {
			this.delivery.publish(message, undefined, room);
			this.server.to(room).except(SCOPED_DISPLAY_ROOM).emit('event', message);
			return;
		}
		this.server.to(room).emit('event', message);
	}

	/** The private trace must be observational even if its own bounded bookkeeping fails. */
	private observeAcknowledgementTrace(callback: () => void): void {
		try {
			callback();
		} catch {
			// Never change an existing Socket.IO command result because diagnostic capture failed.
		}
	}

	// Internal event prefixes that should NOT be forwarded to WebSocket clients
	// These are used for internal communication between adapter services
	private static readonly INTERNAL_EVENT_PREFIXES = [
		'DevicesModule.Internal.ChannelProperty.Sample',
		AuthEventType.TOKEN_REVOKED,
		DISPLAY_CREDENTIALS_CHANGED,
		'z2m.', // Zigbee2MQTT adapter
		'WledAdapter.', // WLED adapter
		'WledMdns.', // WLED mDNS discovery
		'shelly-v1:', // Shelly V1 adapter
		'shelly-ng:', // Shelly NG adapter
		'HaMdns.', // Home Assistant mDNS discovery
		'ha.adapter.', // Home Assistant adapter
		'RemoteAccessModule.Provider.Observation', // Raw observations and private metadata are accepted internally first
	];

	// Display-specific event prefixes that should be sent to a specific display only
	private static readonly DISPLAY_TARGETED_EVENT_PREFIXES = [
		'SystemModule.Display.', // Display-specific maintenance events
	];

	// Events that should only be sent to admin/exchange clients, not panel displays
	private static readonly EXCHANGE_ONLY_EVENT_PREFIXES = [
		'SystemModule.System.Update.', // Update progress is admin-only
	];

	// Events that must reach only signed-in owners and admins, not every exchange-subscribed
	// client. `subscribe-exchange` also admits the long-lived tokens of owners and admins, so
	// these are routed to ADMIN_ROOM - joined automatically at connection time by owner/admin
	// user principals - instead of the wider EXCHANGE_ROOM.
	private static readonly ADMIN_ONLY_EVENT_PREFIXES = [
		'NotificationsModule.', // Notifications are owner/admin-only
		'RemoteAccessModule.', // Provider/URL/setup state is owner/admin-only, never for USER sockets or displays
		'DevicesHomeKitPlugin.', // HomeKit pairing credentials/status are owner/admin-only
		'AutomationsModule.', // Automations are owner/admin-only, like their REST API
		'ExtensionsModule.', // Extensions are owner/admin-only, like their REST API
	];

	private static readonly SENSITIVE_PAYLOAD_KEYS = new Set([
		'pincode',
		'setupUri',
		'setup_uri',
		'qrCodeDataUri',
		'qr_code_data_uri',
		'password',
		'token',
		'secret',
	]);

	/**
	 * Recursively sanitizes payload objects before logging to redact sensitive credentials.
	 *
	 * Replaces values of sensitive keys (such as PIN codes, pairing URIs, passwords, tokens,
	 * and secrets) with `'[REDACTED]'` while preserving non-sensitive fields.
	 *
	 * @param obj - The payload data or object structure to sanitize.
	 * @returns The sanitized object with sensitive keys redacted.
	 */
	private sanitizeForLogging(obj: unknown): unknown {
		if (obj === null || typeof obj !== 'object') {
			return obj;
		}

		if (Array.isArray(obj)) {
			return obj.map((item) => this.sanitizeForLogging(item));
		}

		const sanitized: Record<string, unknown> = {};
		for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
			if (WebsocketGateway.SENSITIVE_PAYLOAD_KEYS.has(key)) {
				sanitized[key] = '[REDACTED]';
			} else if (typeof value === 'object' && value !== null) {
				sanitized[key] = this.sanitizeForLogging(value);
			} else {
				sanitized[key] = value;
			}
		}

		return sanitized;
	}

	/** Every event passes here, and serializing it costs more than sending it: do it only for an entry that is kept. */
	private debugMessage(label: string, message: unknown): void {
		if (this.logger.isDebugEnabled()) this.logger.debug(`${label}: ${this.formatMessageForLogging(message)}`);
	}

	/**
	 * Formats a message payload for safe debug logging with sensitive fields redacted.
	 *
	 * @param message - The raw message object or event payload to serialize.
	 * @returns A JSON string representation of the sanitized message.
	 */
	private formatMessageForLogging(message: unknown): string {
		return JSON.stringify(this.sanitizeForLogging(message));
	}

	/**
	 * Credentials are checked only when a client connects, so connections that are open when a display or user is
	 * deleted, or a token is revoked, have to be closed here. Only opt-in display connections close on refresh.
	 */
	private closeRevokedClients(event: string, payload: Record<string, any> | undefined): void {
		const id = payload?.id as string | undefined;

		if (!id) {
			return;
		}

		const sessionId = payload?.sessionId as string | null | undefined;
		const displayId = payload?.displayId as string | null | undefined;

		let isRevoked: (user: ClientUserDto, data: ClientData) => boolean;

		switch (event as DisplaysEventType | UsersEventType | AuthEventType | typeof DISPLAY_CREDENTIALS_CHANGED) {
			case DISPLAY_CREDENTIALS_CHANGED:
				isRevoked = (user, data) => data.scoped && user.id === id && user.tokenId !== payload.successorId;
				break;
			case DisplaysEventType.DISPLAY_DELETED:
			case DisplaysEventType.DISPLAY_TOKEN_REVOKED:
				isRevoked = (user) => user.ownerType === TokenOwnerType.DISPLAY && user.id === id;
				break;
			case UsersEventType.USER_DELETED:
				isRevoked = (user) => belongsToUser(user, id);
				break;
			case AuthEventType.TOKEN_REVOKED:
				// By session or display too: the token a connection was opened with may have been refreshed since
				isRevoked = (user, data) =>
					user.tokenId === id ||
					(!!sessionId && data.sessionId === sessionId) ||
					(!!displayId && user.ownerType === TokenOwnerType.DISPLAY && user.id === displayId);
				break;
			default:
				return;
		}

		this.accessChanges++;

		for (const client of this.server?.of('/').sockets.values() ?? []) {
			const data = client.data as ClientData;

			if (data.user && isRevoked(data.user, data)) {
				this.logger.log(`Closing the connection of client ${client.id}, its access was revoked`);

				// Let an in-flight scoped GET distinguish revocation from an ordinary reconnect.
				if (data.scoped) this.delivery?.disconnect(client, true);
				client.disconnect(true);
			}
		}
	}

	/**
	 * The role is read only when a client connects, so a changed one has to be applied to the open connections here.
	 * The connections stay open: a client does not reconnect by itself after the server closed its connection.
	 */
	private applyUserRole(event: string, payload: Record<string, any> | undefined): void {
		const id = payload?.id as string | undefined;
		const role = payload?.role as UserRole | undefined;

		if ((event as UsersEventType) !== UsersEventType.USER_UPDATED || !id || !role) {
			return;
		}

		this.accessChanges++;

		for (const client of this.server?.of('/').sockets.values() ?? []) {
			const data = client.data as ClientData;

			if (!data.user || !belongsToUser(data.user, id)) {
				continue;
			}

			data.latestRole = role;

			if (data.user.role === role) {
				continue;
			}

			this.changeClientRole(client, role).catch((error: unknown) => {
				// Without the right rooms the client could keep receiving what its role no longer allows
				this.logger.error(`Changing the role of client ${client.id} failed: ${(error as Error).message}`);

				client.disconnect(true);
			});
		}
	}

	private async changeClientRole(client: Socket, role: UserRole): Promise<void> {
		const data = client.data as ClientData;

		// A lower role applies at once. New rights are given only to credentials that would still be admitted now:
		// a connection stays open after its token expired or its user logged out.
		if (isAdminRole(role) && !isAdminRole(data.user?.role)) {
			const isValid = await this.wsAuthService.hasValidCredentials(client);

			// The role was changed again, or the connection closed, during the check
			if (data.latestRole !== role || client.disconnected) {
				return;
			}

			if (!isValid) {
				this.logger.log(`Closing the connection of client ${client.id}, its credentials are no longer valid`);

				client.disconnect(true);

				return;
			}
		}

		this.logger.log(`The role of client ${client.id} changed from ${data.user?.role} to ${role}`);

		data.user = Object.assign(new ClientUserDto(), data.user, { role });

		await this.updateRoleRooms(client);
	}

	/** Puts the client into the rooms of its current role, and stops when the role changes meanwhile. */
	private async updateRoleRooms(client: Socket): Promise<void> {
		const data = client.data as ClientData;
		const isAdmin = isAdminRole(data.user?.role);
		const isCurrent = (): boolean => isAdminRole(data.user?.role) === isAdmin;

		if (isAdmin) {
			if (data.user?.type === 'user') {
				await client.join(ADMIN_ROOM);
			}

			if (data.exchangeRequested && isCurrent()) {
				await client.join(EXCHANGE_ROOM);
			}

			return;
		}

		// Every other room, also one joined by a command, needed the previous role
		for (const room of [...client.rooms]) {
			if (room !== client.id && room !== CLIENT_DEFAULT_ROOM && room !== SCOPED_DISPLAY_ROOM && isCurrent()) {
				await client.leave(room);
			}
		}
	}

	private handleBusEvent(event: string, payload: Record<string, any>): void {
		if (!this.enabled) {
			return;
		}

		if (!this.server) {
			this.logger.warn('WebSocket server is not initialized.');

			return;
		}

		// Filter out internal adapter events that should not be sent to clients
		if (WebsocketGateway.INTERNAL_EVENT_PREFIXES.some((prefix) => event.startsWith(prefix))) {
			return;
		}

		// Invalidate assignments even when a hardware session owns settings delivery.
		const transformed = this.transformPayload(payload);
		if ((event as DisplaysEventType) === DisplaysEventType.DISPLAY_UPDATED)
			this.delivery?.assignmentChanged(transformed);

		const message = {
			event,
			payload: transformed,
			metadata: {
				timestamp: new Date().toISOString(),
			},
		};

		if ((event as DisplaysEventType) === DisplaysEventType.DISPLAY_UPDATED && this.displaySession) {
			const socketId = typeof payload?.id === 'string' ? this.displaySession(payload.id) : undefined;
			if (socketId) this.server.to(socketId).emit('event', message);
			this.server.to(EXCHANGE_ROOM).emit('event', message);
			return;
		}

		// Check if this is a display-targeted event
		const displayId = (payload as Record<string, unknown> | undefined)?.display_id as string | undefined;
		const isDisplayTargeted =
			WebsocketGateway.DISPLAY_TARGETED_EVENT_PREFIXES.some((prefix) => event.startsWith(prefix)) && displayId;

		if (isDisplayTargeted) {
			const displayRoom = `display-${displayId}`;

			this.debugMessage(`Emitting targeted event to ${displayRoom}`, message);

			// Send to the specific display and to the exchange room (admin)
			this.server.to(displayRoom).emit('event', message);
			this.server.to(EXCHANGE_ROOM).emit('event', message);

			return;
		}

		// Admin-only events: narrower than exchange-only, delivered to ADMIN_ROOM alone so
		// a long-lived token that subscribed to the exchange room still does not receive them.
		if (WebsocketGateway.ADMIN_ONLY_EVENT_PREFIXES.some((prefix) => event.startsWith(prefix))) {
			this.debugMessage('Emitting admin-only event', message);

			this.server.to(ADMIN_ROOM).emit('event', message);

			return;
		}

		// Exchange-only events (admin only, not for display panels)
		if (WebsocketGateway.EXCHANGE_ONLY_EVENT_PREFIXES.some((prefix) => event.startsWith(prefix))) {
			this.debugMessage('Emitting exchange-only event', message);

			this.server.to(EXCHANGE_ROOM).emit('event', message);

			return;
		}

		this.debugMessage('Emitting event bus message', message);

		this.delivery?.publish(message, displayRecipients.get(payload));
		this.server.to(DISPLAY_INTERNAL_ROOM).emit('event', message);
		this.server.to(EXCHANGE_ROOM).emit('event', message);
	}

	private transformPayload(payload: Record<string, any>): Record<string, any> {
		// Helper function to check and transform a single item
		const transformItem = (item: unknown): unknown => {
			// Handle null/undefined
			if (item === null || item === undefined) {
				return item;
			}

			// Handle arrays by mapping each item recursively
			if (isArray(item)) {
				return item.map(transformItem);
			}

			// Handle objects
			if (typeof item === 'object') {
				// Check if it's a class instance (not a plain Object)
				if (item.constructor?.name && item.constructor.name !== 'Object') {
					return instanceToPlain(item, {
						excludeExtraneousValues: true,
						exposeUnsetFields: false,
						ignoreDecorators: false,
						groups: ['api'],
						enableCircularCheck: true,
					});
				}

				// For plain objects, recursively transform each property
				const result: Record<string, unknown> = {};

				for (const [key, value] of Object.entries(item)) {
					result[key] = transformItem(value);
				}

				return result;
			}

			// Return primitives as-is
			return item;
		};

		return transformItem(payload) as Record<string, any>;
	}
}
