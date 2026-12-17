import { validate } from 'class-validator';
import WebSocket from 'ws';

import { Injectable } from '@nestjs/common';

import { ExtensionLoggerService, createExtensionLogger } from '../../../common/logger';
import { toInstance } from '../../../common/utils/transform.utils';
import { describeValidationErrors } from '../../../common/validation/validation-errors.utils';
import { ConfigService } from '../../../modules/config/services/config.service';
import { nextSampleIngress } from '../../../modules/devices/services/property-sample-ingress';
import { BaseManagedExtensionService } from '../../../modules/extensions/services/base-managed-extension.service';
import {
	ConfigChangeResult,
	ServiceState,
} from '../../../modules/extensions/services/managed-extension-service.interface';
import {
	NotificationActionType,
	NotificationKind,
	NotificationSeverity,
} from '../../../modules/notifications/notifications.constants';
import { sanitizeErrorMessage } from '../../../modules/notifications/notifications.utils';
import { NotificationsService } from '../../../modules/notifications/services/notifications.service';
import { DEVICES_HOME_ASSISTANT_PLUGIN_NAME } from '../devices-home-assistant.constants';
import {
	DevicesHomeAssistantException,
	DevicesHomeAssistantNotFoundException,
	DevicesHomeAssistantValidationException,
} from '../devices-home-assistant.exceptions';
import { HomeAssistantStateChangedEventDto } from '../dto/home-assistant-state.dto';
import { HomeAssistantConfigModel } from '../models/config.model';
import {
	HomeAssistantDeviceRegistryModel,
	HomeAssistantDeviceRegistryResultModel,
	HomeAssistantEntityRegistryModel,
	HomeAssistantEntityRegistryResultModel,
} from '../models/home-assistant.model';
import { isHaEntityId } from '../utils/ha-event.utils';

import { HaSupervisorService } from './ha-supervisor.service';
import { HomeAssistantHttpService } from './home-assistant.http.service';

export interface HomeAssistantEventIngress {
	session: string;
	receivedAt: Date;
	ingressSequence: number;
	isCurrent: () => boolean;
}

export interface HomeAssistantRegistryChange {
	entityIds?: string[];
	deviceId?: string;
}

/** HA includes the old entity ID when an entity is renamed. */
function registryChange(eventType: string, payload: unknown): HomeAssistantRegistryChange | null {
	if (!payload || typeof payload !== 'object') return null;
	const data = payload as Record<string, unknown>;
	if (eventType === 'device_registry_updated' && typeof data.device_id === 'string' && data.device_id)
		return { deviceId: data.device_id };
	if (eventType !== 'entity_registry_updated' || !isHaEntityId(data.entity_id)) return null;
	if (data.old_entity_id !== undefined && !isHaEntityId(data.old_entity_id)) return null;
	return {
		entityIds: typeof data.old_entity_id === 'string' ? [data.entity_id, data.old_entity_id] : [data.entity_id],
	};
}

export interface WsEventService {
	get event(): string;
	handleRegistryChange?(change: HomeAssistantRegistryChange | null): void;
	handle(
		event: HomeAssistantStateChangedEventDto | Record<string, unknown>,
		ingress?: HomeAssistantEventIngress,
	): Promise<void>;
}

/**
 * Home Assistant WebSocket service for real-time communication.
 *
 * This service implements the generic managed-extension contract for centralized lifecycle management.
 */
@Injectable()
export class HomeAssistantWsService extends BaseManagedExtensionService {
	private readonly logger: ExtensionLoggerService = createExtensionLogger(
		DEVICES_HOME_ASSISTANT_PLUGIN_NAME,
		'WsService',
	);

	readonly owner = { kind: 'plugin', type: DEVICES_HOME_ASSISTANT_PLUGIN_NAME } as const;
	readonly serviceId = 'connector';

	private readonly RESPONSE_TIMEOUT_MS = 10000; // 10 seconds

	private ws: WebSocket | null = null;

	private pluginConfig: HomeAssistantConfigModel | null = null;

	private nextId = 1;

	private retryCount = 0;

	private reconnectTimeout: NodeJS.Timeout | null = null;
	private pingInterval: NodeJS.Timeout | null = null;

	private eventsHandlers: Map<string, WsEventService> = new Map();

	private responses = new Map<
		number,
		{
			resolve: (value: string) => void;
			reject: (reason?: Error) => void;
			timeout: NodeJS.Timeout;
		}
	>();

	private connectionResolver: {
		resolve: () => void;
		reject: (error: Error) => void;
	} | null = null;

	/**
	 * Flag to track intentional disconnections.
	 * When true, the 'close' event handler won't schedule a reconnect.
	 */
	private intentionalDisconnect = false;

	/** Whether the `connection` notification issue is currently raised. */
	private connectionIssueActive = false;

	/**
	 * Consecutive unexpected closes since the last successful `auth_ok`, so the first blip
	 * stays silent and only a close of the reconnect attempt itself raises the issue.
	 */
	private unexpectedCloseStreak = 0;

	// Bumped every time connect() creates a socket, and again by stop(). A close handler
	// closes over the generation active when its own socket was created; a continuation that
	// resumes (after an await) checks it against the current value to tell whether it is still
	// talking about the socket that is actually active, or a stopped / superseded one.
	private socketGeneration = 0;

	private readonly nativeClimateListeners = new Set<(event: Record<string, unknown>) => void>();
	private readonly nativeSubscriptionEvents = new Set([
		'state_changed',
		'entity_registry_updated',
		'device_registry_updated',
		'core_config_updated',
	]);
	private readonly subscriptionRequests = new Map<
		number,
		{ event: string; generation: number; timeout: NodeJS.Timeout }
	>();
	private readonly acceptedNativeSubscriptions = new Set<string>();
	private nativeSubscriptionGeneration = 0;
	private registryGeneration = 0;
	private nativeSubscriptionsReady(): boolean {
		return [...this.nativeSubscriptionEvents].every((event) => this.acceptedNativeSubscriptions.has(event));
	}
	private invalidateNativeSubscriptions(): void {
		this.nativeSubscriptionGeneration++;
		for (const request of this.subscriptionRequests.values()) clearTimeout(request.timeout);
		this.subscriptionRequests.clear();
		this.acceptedNativeSubscriptions.clear();
	}

	registerNativeClimateListener(listener: (event: Record<string, unknown>) => void): () => void {
		this.nativeClimateListeners.add(listener);
		return () => this.nativeClimateListeners.delete(listener);
	}

	captureNativeClimateConnection(): {
		identity: string;
		serverIdentity: string;
		isCurrent: () => boolean;
		send: (data: Record<string, unknown>) => Promise<string>;
	} | null {
		if (this.state !== 'started' || !this.isConnected() || !this.nativeSubscriptionsReady()) return null;
		const generation = this.socketGeneration;
		const subscriptions = this.nativeSubscriptionGeneration;
		const socket = this.ws;
		const send = this.send.bind(this) as (data: Record<string, unknown>) => Promise<string>;
		return {
			identity: `${generation}:${subscriptions}`,
			serverIdentity: new URL(this.baseUrl).origin + new URL(this.baseUrl).pathname,
			isCurrent: () =>
				this.state === 'started' &&
				this.socketGeneration === generation &&
				this.ws === socket &&
				this.isConnected() &&
				this.nativeSubscriptionGeneration === subscriptions &&
				this.nativeSubscriptionsReady(),
			send,
		};
	}

	// The close-handling continuation currently in flight for the current socket, if any.
	// stop() awaits it before calling resolveAll(), so a notify() it starts is either fully
	// written (and so visible for resolveAll() to clean up) or never started, never left to
	// create an issue after resolveAll() already decided nothing was open.
	private pendingUnexpectedClose: Promise<void> | null = null;

	constructor(
		private readonly configService: ConfigService,
		private readonly homeAssistantHttpService: HomeAssistantHttpService,
		private readonly supervisorService: HaSupervisorService,
		private readonly notifications: NotificationsService,
	) {
		super();
	}

	registerEventsHandler(event: string, handler: WsEventService) {
		if (this.eventsHandlers.has(event)) {
			throw new DevicesHomeAssistantException('An event handler is already registered for this event type.');
		}

		this.logger.log(`Registered handler for event: ${event}`);

		this.eventsHandlers.set(event, handler);
	}

	/**
	 * Start the service.
	 * Called by ManagedServiceManagerService when the plugin is enabled.
	 *
	 * The service is considered 'started' only after the WebSocket connection
	 * is established AND authentication succeeds (auth_ok received).
	 */
	async start(): Promise<void> {
		await this.withLock(async () => {
			switch (this.state) {
				case 'started':
					return;
				case 'starting':
					return;
				case 'stopping':
					await this.waitUntil('stopped');
					break;
				case 'stopped':
				case 'error':
					// Both stopped and error states can be started
					break;
			}

			// Clear cached config to ensure fresh values on restart
			this.pluginConfig = null;

			if (this.apiKey === null) {
				this.logger.warn('Missing API key for Home Assistant WS service');
				this.state = 'error';

				return;
			}

			this.state = 'starting';

			this.logger.log('Starting Home Assistant WebSocket service');

			try {
				await this.connectAndAuthenticate();

				this.state = 'started';

				this.logger.log('Home Assistant WebSocket service started successfully');
			} catch (error) {
				this.logger.error('Failed to start WebSocket service', {
					message: error instanceof Error ? error.message : String(error),
				});

				this.state = 'error';

				this.disconnect();

				throw error;
			}
		});
	}

	/**
	 * Stop the service gracefully.
	 * Called by ManagedServiceManagerService when the plugin is disabled or app shuts down.
	 */
	async stop(): Promise<void> {
		await this.withLock(async () => {
			switch (this.state) {
				case 'stopped':
					return;
				case 'stopping':
					return;
				case 'starting':
					await this.waitUntil('started', 'stopped', 'error');
					// If start failed, we're already stopped/error - just return
					if (this.getState() !== 'started') {
						return;
					}
				// fallthrough
				case 'started':
				case 'error':
					// Both started and error states need cleanup
					break;
			}

			this.state = 'stopping';

			this.logger.log('Stopping Home Assistant WebSocket service');

			if (this.reconnectTimeout) {
				clearTimeout(this.reconnectTimeout);
				this.reconnectTimeout = null;
			}

			// Invalidate the current socket generation before waiting for any close-handling
			// continuation still in flight for it, so by the time that continuation next checks
			// its generation - before raising, and again before scheduling a reconnect - it
			// already sees itself as stale.
			this.socketGeneration += 1;

			if (this.pendingUnexpectedClose !== null) {
				try {
					await this.pendingUnexpectedClose;
				} catch {
					// handleUnexpectedClose is not expected to reject - notify() never throws -
					// but stop() must still finish and resolve every open issue regardless.
				}
			}

			this.disconnect();

			this.state = 'stopped';

			this.connectionIssueActive = false;
			this.unexpectedCloseStreak = 0;

			// Waiting for the continuation above (rather than only invalidating its generation)
			// means any notify() it started is guaranteed to have finished - and so be visible
			// here - before resolveAll() runs, so nothing it wrote can survive as an issue
			// resolveAll() already decided the plugin has none of.
			await this.notifications.resolveAll(DEVICES_HOME_ASSISTANT_PLUGIN_NAME);
		});
	}

	/**
	 * Handle configuration changes.
	 * Called by ManagedServiceManagerService when config updates occur.
	 *
	 * For WebSocket service, config changes (URL, API key) require a full restart
	 * to properly re-authenticate. Returns restartRequired: true to signal the
	 * manager to perform the restart, ensuring proper error handling if auth fails.
	 */
	onConfigChanged(): Promise<ConfigChangeResult> {
		// Check if config values actually changed for THIS plugin
		if (this.state === 'started' && this.pluginConfig) {
			const oldConfig = this.pluginConfig;
			const newConfig = this.configService.getPluginConfig<HomeAssistantConfigModel>(
				DEVICES_HOME_ASSISTANT_PLUGIN_NAME,
			);

			// Only restart if connection-relevant settings changed
			if (oldConfig.hostname !== newConfig.hostname || oldConfig.apiKey !== newConfig.apiKey) {
				this.logger.log('Config changed, restart required');
				return Promise.resolve({ restartRequired: true });
			}

			// Config didn't change for this plugin, no restart needed
			return Promise.resolve({ restartRequired: false });
		}

		// Clear config only if not running (no handlers active)
		this.pluginConfig = null;

		return Promise.resolve({ restartRequired: false });
	}

	/**
	 * Connect to Home Assistant and wait for successful authentication.
	 * Returns a Promise that resolves on auth_ok and rejects on error or auth_invalid.
	 */
	private connectAndAuthenticate(): Promise<void> {
		return new Promise((resolve, reject) => {
			this.connectionResolver = { resolve, reject };

			this.connect();

			// Timeout for initial connection + authentication
			const timeout = setTimeout(() => {
				if (this.connectionResolver) {
					this.connectionResolver.reject(new Error('Connection timeout - failed to authenticate within 30 seconds'));
					this.connectionResolver = null;
				}
			}, 30000);

			// Store timeout reference to clear it on success/failure
			const originalResolver = this.connectionResolver;

			this.connectionResolver = {
				resolve: () => {
					clearTimeout(timeout);
					originalResolver.resolve();
					this.connectionResolver = null;
				},
				reject: (error: Error) => {
					clearTimeout(timeout);
					originalResolver.reject(error);
					this.connectionResolver = null;
				},
			};
		});
	}

	private connect() {
		this.invalidateNativeSubscriptions();
		// Clear the intentional disconnect flag when starting a new connection
		this.intentionalDisconnect = false;

		// This socket's generation, captured by its own event handlers below. A fresh connect()
		// - a legitimate reconnect or a restart - always supersedes whatever generation came
		// before it, so any continuation still closed over the old one can tell it is stale.
		this.socketGeneration += 1;

		const generation = this.socketGeneration;

		// The Supervisor proxy exposes WS at /core/websocket, not /core/api/websocket
		const wsPath = this.supervisorService.isInSupervisorMode() ? '/websocket' : '/api/websocket';
		const url = new URL(`${this.baseUrl}${wsPath}`);

		// The HA Supervisor proxy requires Authorization on the HTTP upgrade request
		const options: WebSocket.ClientOptions = this.supervisorService.isInSupervisorMode()
			? { headers: { Authorization: `Bearer ${this.apiKey}` } }
			: {};

		this.ws = new WebSocket(url, options);

		this.ws.on('open', () => {
			this.logger.log('WebSocket connection to Home Assistant instance opened');

			this.retryCount = 0;
		});

		this.ws.on('message', (data: string) => {
			if (generation !== this.socketGeneration) return;
			void (async () => {
				await this.handleMessage(data);
			})();
		});

		this.ws.on('close', () => {
			// A replaced socket cannot stop its replacement's ping or disconnect its devices.
			// Intentional stop changes the generation too, but still owns disconnected cleanup.
			if (generation !== this.socketGeneration && !this.intentionalDisconnect) return;
			if (generation === this.socketGeneration) this.invalidateNativeSubscriptions();
			this.stopPing();

			// Reject pending connection promise if still waiting
			if (this.connectionResolver) {
				this.connectionResolver.reject(new Error('WebSocket connection closed before authentication completed'));
			}

			// Mark all HA devices as disconnected when connection is lost
			this.homeAssistantHttpService.markAllDevicesDisconnected().catch((err: Error) => {
				this.logger.warn(`Failed to mark devices as disconnected: ${err?.message ?? 'unknown error'}`);
			});

			// Only schedule reconnect for unexpected disconnections
			// Skip if this was an intentional disconnect (e.g., from onConfigChanged or stop)
			if (this.state === 'started' && !this.intentionalDisconnect) {
				this.logger.warn('WebSocket connection closed. Reconnecting...');

				this.pendingUnexpectedClose = this.handleUnexpectedClose(generation).finally(() => {
					this.pendingUnexpectedClose = null;
				});
			}
		});

		this.ws.on('error', (err) => {
			if (generation !== this.socketGeneration) return;
			this.logger.error('WebSocket connection error', {
				message: err instanceof Error ? err.message : String(err),
			});

			// Reject pending connection promise on error
			if (this.connectionResolver) {
				this.connectionResolver.reject(err instanceof Error ? err : new Error(String(err)));
			}
		});
	}

	private disconnect() {
		this.invalidateNativeSubscriptions();
		this.intentionalDisconnect = true;

		this.stopPing();

		// Reject any pending connection promise before clearing it
		// This prevents start() from hanging indefinitely if stop() is called during 'starting' state
		if (this.connectionResolver) {
			this.connectionResolver.reject(new Error('Connection aborted - service is being stopped'));
			this.connectionResolver = null;
		}

		// Reject all pending responses and clear their timeouts
		for (const [, { timeout, reject }] of this.responses) {
			clearTimeout(timeout);
			reject(new Error('Connection closed'));
		}

		this.responses.clear();

		this.ws?.close();
		this.ws = null;
	}

	isConnected(): boolean {
		return this.ws?.readyState === WebSocket.OPEN;
	}

	isHealthy(): Promise<boolean> {
		return Promise.resolve(this.state === 'started' && this.isConnected());
	}

	async getDevicesRegistry(): Promise<HomeAssistantDeviceRegistryResultModel[]> {
		if (!this.isConnected()) {
			this.logger.warn('Tried to get devices registry while socket is not open.');

			throw new DevicesHomeAssistantValidationException('Home Assistant socket connection is not open.');
		}

		try {
			const response = await this.send({
				type: 'config/device_registry/list',
			});

			const msg: object = JSON.parse(response) as object;

			const devicesRegistry = toInstance(HomeAssistantDeviceRegistryModel, msg, {
				excludeExtraneousValues: false,
			});

			const errors = await validate(devicesRegistry);

			if (errors.length) {
				this.logger.error(
					`Home Assistant devices registry response validation failed error=${describeValidationErrors(errors)}`,
				);
			} else {
				return devicesRegistry.result;
			}
		} catch (error) {
			const err = error as Error;

			this.logger.error('Failed to fetch Home Assistant devices registry', {
				message: err.message,
				stack: err.stack,
			});

			throw new DevicesHomeAssistantException(
				'An unhandled error occur. Home Assistant devices registry could not be loaded',
			);
		}

		throw new DevicesHomeAssistantNotFoundException(
			'An unhandled error occur. Home Assistant devices registry could not be loaded',
		);
	}

	async getEntitiesRegistry(): Promise<HomeAssistantEntityRegistryResultModel[]> {
		if (!this.isConnected()) {
			this.logger.warn('Tried to get entities registry while socket is not open.');

			throw new DevicesHomeAssistantValidationException('Home Assistant socket connection is not open.');
		}

		try {
			const response = await this.send({
				type: 'config/entity_registry/list',
			});

			const msg: object = JSON.parse(response) as object;

			const entitiesRegistry = toInstance(HomeAssistantEntityRegistryModel, msg, {
				excludeExtraneousValues: false,
			});

			const errors = await validate(entitiesRegistry);

			if (errors.length) {
				this.logger.error(
					`Home Assistant entities registry response validation failed error=${describeValidationErrors(errors)}`,
				);
			} else {
				return entitiesRegistry.result;
			}
		} catch (error) {
			const err = error as Error;

			this.logger.error('Failed to fetch Home Assistant entities registry', {
				message: err.message,
				stack: err.stack,
			});

			throw new DevicesHomeAssistantException(
				'An unhandled error occur. Home Assistant entities registry could not be loaded',
			);
		}

		throw new DevicesHomeAssistantNotFoundException(
			'An unhandled error occur. Home Assistant entities registry could not be loaded',
		);
	}

	send(data: Record<string, any>): Promise<string> {
		if (!this.isConnected()) {
			this.logger.warn('Tried to send message while socket is not open.');

			return Promise.reject(new DevicesHomeAssistantException('Home Assistant socket connection is not open.'));
		}

		const messageId = this.nextId++;

		return new Promise<string>((resolve, reject) => {
			const timeout = setTimeout(() => {
				this.responses.delete(messageId);

				reject(new DevicesHomeAssistantException(`Home Assistant WS response timed out (id=${messageId})`));
			}, this.RESPONSE_TIMEOUT_MS);

			this.responses.set(messageId, { resolve, reject, timeout });

			this.ws.send(JSON.stringify({ id: messageId, ...data }));
		});
	}

	private get config(): HomeAssistantConfigModel {
		if (!this.pluginConfig) {
			this.pluginConfig = this.configService.getPluginConfig<HomeAssistantConfigModel>(
				DEVICES_HOME_ASSISTANT_PLUGIN_NAME,
			);
		}

		return this.pluginConfig;
	}

	private get apiKey(): string {
		if (this.supervisorService.isInSupervisorMode()) {
			return this.supervisorService.getSupervisorToken();
		}

		return this.config.apiKey;
	}

	private get hostname(): string {
		return this.config.hostname;
	}

	private get baseUrl(): string {
		if (this.supervisorService.isInSupervisorMode()) {
			return this.supervisorService.getSupervisorWsUrl();
		}

		if (this.hostname.startsWith('http://')) {
			return this.hostname.replace(/\/+$/, '').replace(/^http:\/\//, 'ws://');
		}

		if (this.hostname.startsWith('https://')) {
			return this.hostname.replace(/\/+$/, '').replace(/^https:\/\//, 'wss://');
		}

		return `ws://${this.hostname}`;
	}

	/**
	 * Runs on every unexpected close while `started`. A single blip - one close, then a
	 * reconnect that succeeds - never reaches the notification module: `auth_ok` resets the
	 * streak to 0 before a second close could ever be counted. Only when the reconnect
	 * attempt itself also ends in a close does this raise, on the second consecutive count.
	 *
	 * `generation` is the socket this close belongs to, captured by connect() when it created
	 * that socket. stop() bumps `socketGeneration` and awaits `pendingUnexpectedClose` before it
	 * calls resolveAll(), so this checks it both before raising and again before scheduling a
	 * reconnect - the two points separated by an await where stop() could have run in between -
	 * rather than acting on behalf of a socket nothing wants any more.
	 */
	private async handleUnexpectedClose(generation: number): Promise<void> {
		if (generation !== this.socketGeneration) {
			return;
		}

		this.unexpectedCloseStreak += 1;

		if (this.unexpectedCloseStreak > 1) {
			await this.raiseConnectionIssue('WebSocket connection closed unexpectedly and the reconnect attempt also failed');
		}

		if (generation !== this.socketGeneration) {
			return;
		}

		this.scheduleReconnect();
	}

	/**
	 * Raises the `connection` issue. A no-op when it is already raised, so a run of
	 * consecutive closes or a reconnect failure following an auth failure notifies once.
	 * notify() never throws, so this needs no try/catch of its own.
	 */
	private async raiseConnectionIssue(message: string): Promise<void> {
		if (this.connectionIssueActive) {
			return;
		}

		this.connectionIssueActive = true;

		await this.notifications.notify({
			source: DEVICES_HOME_ASSISTANT_PLUGIN_NAME,
			kind: NotificationKind.ISSUE,
			key: 'connection',
			severity: NotificationSeverity.ERROR,
			title: 'Home Assistant connection lost',
			message: sanitizeErrorMessage(message),
			actions: [
				{
					type: NotificationActionType.SERVICE,
					label: 'Restart service',
					extension_kind: this.owner.kind,
					extension_type: this.owner.type,
					service_id: this.serviceId,
					operation: 'restart',
					primary: true,
				},
				{
					type: NotificationActionType.LINK,
					label: 'Open Home Assistant settings',
					url: `/extensions/${DEVICES_HOME_ASSISTANT_PLUGIN_NAME}`,
				},
			],
		});
	}

	/**
	 * Resolves the issue {@link raiseConnectionIssue} raised, once `auth_ok` is received. A
	 * no-op when nothing is open, so a plain successful (re)connect never issues a pointless
	 * resolve() call. Unlike notify(), resolve() can throw - caught and logged here so a
	 * storage hiccup on the resolve never turns a successful reconnect into a reported failure.
	 */
	private async resolveConnectionIssue(): Promise<void> {
		if (!this.connectionIssueActive) {
			return;
		}

		// Cleared only on the success path: a rejected resolve leaves the flag active so the
		// next auth_ok retries it, instead of the issue staying open forever with nothing left
		// to revisit it.
		try {
			await this.notifications.resolve(DEVICES_HOME_ASSISTANT_PLUGIN_NAME, 'connection');

			this.connectionIssueActive = false;
		} catch (error) {
			const err = error as Error;

			this.logger.error('Failed to resolve the Home Assistant connection issue', { message: err.message });
		}
	}

	private scheduleReconnect() {
		const delay = Math.min(30000, 5000 * ++this.retryCount);
		const generation = this.socketGeneration;

		this.logger.warn(`Reconnecting in ${delay / 1000}s...`);

		if (!this.reconnectTimeout) {
			this.reconnectTimeout = setTimeout(() => {
				this.reconnectTimeout = null;

				// A superseded generation means a newer connect() (a fresh reconnect through
				// another path, or a restart) already replaced the socket this timer was
				// scheduled for - connecting again here would create a second, unwanted socket
				// alongside it.
				if (generation === this.socketGeneration && this.state === 'started' && !this.intentionalDisconnect) {
					this.connect();
				}
			}, delay);
		}
	}

	private async handleMessage(data: string) {
		let msg: Record<string, unknown>;

		try {
			msg = JSON.parse(data) as Record<string, unknown>;
		} catch (error) {
			this.logger.error('Failed to parse WebSocket message', {
				message: error instanceof Error ? error.message : String(error),
			});

			return;
		}

		if (msg.type === 'result' && typeof msg.id === 'number') {
			const subscription = this.subscriptionRequests.get(msg.id);
			if (subscription) {
				clearTimeout(subscription.timeout);
				this.subscriptionRequests.delete(msg.id);
				if (subscription.generation === this.nativeSubscriptionGeneration) {
					if (msg.success === true) {
						if (this.nativeSubscriptionEvents.has(subscription.event))
							this.acceptedNativeSubscriptions.add(subscription.event);
					} else {
						this.logger.warn(`Home Assistant event subscription rejected: ${subscription.event}`);
						if (this.nativeSubscriptionEvents.has(subscription.event)) this.invalidateNativeSubscriptions();
					}
				}
			}
		}

		if ('id' in msg && msg.id && typeof msg.id === 'number' && this.responses.has(msg.id)) {
			const { resolve, timeout } = this.responses.get(msg.id);

			this.responses.delete(msg.id);
			clearTimeout(timeout);

			resolve(data);
		}

		if (!('type' in msg)) {
			return;
		}

		if (msg.type === 'auth_required') {
			this.ws?.send(
				JSON.stringify({
					type: 'auth',
					access_token: this.apiKey,
				}),
			);
		} else if (msg.type === 'auth_ok') {
			// Resolve the connection promise - service is now fully started
			if (this.connectionResolver) {
				this.connectionResolver.resolve();
			}

			this.unexpectedCloseStreak = 0;
			await this.resolveConnectionIssue();

			this.subscribeToEvents();
			this.startPing();

			// Mark all HA devices as connected now that we're authenticated
			this.homeAssistantHttpService.markAllDevicesConnected().catch((err: Error) => {
				this.logger.warn(`Failed to mark devices as connected: ${err?.message ?? 'unknown error'}`);
			});

			// Load initial states immediately after authentication
			// This ensures devices have state values without waiting for cron job
			this.homeAssistantHttpService.loadStates().catch((err: Error) => {
				this.logger.warn(`Failed to load initial states: ${err?.message ?? 'unknown error'}`);
			});
		} else if (msg.type === 'auth_invalid') {
			const errorMessage = 'message' in msg && typeof msg.message === 'string' ? msg.message : 'Authentication failed';

			this.logger.error(`Authentication failed: ${errorMessage}`);

			await this.raiseConnectionIssue(errorMessage);

			// Reject the connection promise - authentication failed
			if (this.connectionResolver) {
				this.connectionResolver.reject(new Error(errorMessage));
			}

			this.disconnect();
		} else if (msg.type === 'event') {
			if (
				'event' in msg &&
				typeof msg.event === 'object' &&
				msg.event !== null &&
				'event_type' in msg.event &&
				typeof msg.event.event_type === 'string'
			) {
				const eventType = msg.event.event_type;
				if (
					eventType === 'entity_registry_updated' ||
					eventType === 'device_registry_updated' ||
					eventType === 'core_config_updated'
				) {
					const change = registryChange(eventType, 'data' in msg.event ? msg.event.data : null);
					if (!change) this.registryGeneration++;
					this.eventsHandlers.get('state_changed')?.handleRegistryChange?.(change);
				}
				for (const listener of this.nativeClimateListeners) listener(msg.event as Record<string, unknown>);
				const handler = this.eventsHandlers.get(eventType) ?? this.eventsHandlers.get('*');

				if (handler) {
					if (eventType === 'state_changed') {
						// Use excludeExtraneousValues: false to preserve dynamic attributes like brightness, color, etc.
						// Without this, class-transformer strips the nested attributes object
						const event = toInstance(HomeAssistantStateChangedEventDto, msg.event as object, {
							excludeExtraneousValues: false,
						});

						const connection = this.captureNativeClimateConnection();
						const generation = this.registryGeneration;
						await handler.handle(
							event,
							connection
								? {
										session: `${connection.identity}:${generation}`,
										receivedAt: new Date(),
										ingressSequence: nextSampleIngress(),
										isCurrent: () => connection.isCurrent() && generation === this.registryGeneration,
									}
								: undefined,
						);
					} else {
						await handler.handle(msg.event as unknown as Record<string, unknown>);
					}
				} else {
					this.logger.debug(`[WS EVENT] Unhandled event on Home Assistant event bus: "${eventType}".`);
				}
			}
		}
	}

	private subscribeToEvents() {
		this.invalidateNativeSubscriptions();
		const socket = this.ws;
		if (!socket) return;
		const socketGeneration = this.socketGeneration;
		const subscribedEvents = new Set<string>(this.nativeSubscriptionEvents);
		for (const eventType of this.eventsHandlers.keys()) {
			if (eventType !== '*') {
				subscribedEvents.add(eventType);
			}
		}

		for (const eventType of subscribedEvents) {
			const id = this.nextId++;
			const generation = this.nativeSubscriptionGeneration;
			const timeout = setTimeout(() => {
				if (
					this.subscriptionRequests.get(id)?.timeout !== timeout ||
					generation !== this.nativeSubscriptionGeneration ||
					socketGeneration !== this.socketGeneration ||
					this.ws !== socket
				)
					return;
				this.logger.warn(`Home Assistant event subscription acknowledgement timed out: ${eventType}`);
				this.invalidateNativeSubscriptions();
				// Terminating the original socket lets its existing close handler reconnect and subscribe anew.
				socket.terminate();
			}, 10_000);
			this.subscriptionRequests.set(id, { event: eventType, generation, timeout });
			socket.send(
				JSON.stringify({
					id,
					type: 'subscribe_events',
					event_type: eventType,
				}),
			);
		}
	}

	/**
	 * Send periodic HA ping messages to detect zombie connections.
	 * HA responds with { type: 'pong', id: N } which the response
	 * handler picks up. If the ping times out (10s), the response
	 * timeout rejects and we know the connection is dead.
	 */
	private startPing() {
		this.stopPing();

		this.pingInterval = setInterval(() => {
			if (!this.isConnected()) {
				return;
			}

			this.send({ type: 'ping' }).catch(() => {
				this.logger.warn('HA WebSocket ping timed out, connection may be dead');

				// Force-close to trigger the 'close' handler → reconnect
				this.ws?.terminate();
			});
		}, 30_000);
	}

	private stopPing() {
		if (this.pingInterval) {
			clearInterval(this.pingInterval);
			this.pingInterval = null;
		}
	}

	private async waitUntil(...states: ServiceState[]): Promise<void> {
		const maxWait = 10000;
		const interval = 100;
		let elapsed = 0;

		while (!states.includes(this.state) && elapsed < maxWait) {
			await new Promise((resolve) => setTimeout(resolve, interval));

			elapsed += interval;
		}

		if (!states.includes(this.state)) {
			throw new Error(`Timeout waiting for state ${states.join(' or ')}, current state: ${this.state}`);
		}
	}
}
