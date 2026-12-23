import { randomUUID } from 'crypto';
import { Device, DeviceId, DeviceOptions, MdnsDeviceDiscoverer, Shellies } from 'shellies-ds9';

import { Injectable, Optional } from '@nestjs/common';

import { ExtensionLoggerService, createExtensionLogger } from '../../../common/logger';
import { withTimeout } from '../../../common/utils/http.utils';
import { ConfigService } from '../../../modules/config/services/config.service';
import { ConnectionState } from '../../../modules/devices/devices.constants';
import { DeviceConnectivityService } from '../../../modules/devices/services/device-connectivity.service';
import { DevicesService } from '../../../modules/devices/services/devices.service';
import { BaseManagedExtensionService } from '../../../modules/extensions/services/base-managed-extension.service';
import {
	ConfigChangeResult,
	ServiceState,
} from '../../../modules/extensions/services/managed-extension-service.interface';
import {
	ManagedRuntimeAdmission,
	ManagedServiceManagerService,
} from '../../../modules/extensions/services/managed-service-manager.service';
import { DelegatesManagerService } from '../delegates/delegates-manager.service';
import {
	DEVICES_SHELLY_NG_PLUGIN_NAME,
	DEVICES_SHELLY_NG_TYPE,
	shellyNgRequestTimeoutSeconds,
} from '../devices-shelly-ng.constants';
import { ShellyNgDeviceEntity } from '../entities/devices-shelly-ng.entity';
import { ShellyNgConfigModel } from '../models/config.model';

import { DatabaseDiscovererService } from './database-discoverer.service';
import { DeviceManagerService } from './device-manager.service';
import { installGuardedShellyRpcFactory } from './guarded-shelly-rpc';
import { PollPlacementDiagnosticsService } from './poll-placement-diagnostics.service';
import { ShellyWsServerService } from './shelly-ws-server.service';

/**
 * Shelly NG device discovery and synchronization service.
 *
 * This service implements the generic managed-extension contract for centralized lifecycle management.
 */
@Injectable()
export class ShellyNgService extends BaseManagedExtensionService {
	private readonly logger: ExtensionLoggerService = createExtensionLogger(
		DEVICES_SHELLY_NG_PLUGIN_NAME,
		'ShellyService',
	);

	readonly owner = { kind: 'plugin', type: DEVICES_SHELLY_NG_PLUGIN_NAME } as const;
	readonly serviceId = 'connector';

	private shellies?: Shellies;

	private guardedLifecycleGeneration = Symbol('Shelly guarded lifecycle');

	private mdnsDiscoverer?: MdnsDeviceDiscoverer;

	private pluginConfig: ShellyNgConfigModel | null = null;

	private pendingRestart: Promise<void> | null = null;
	private restartTimer: NodeJS.Timeout | null = null;
	private healthCheckTimer: NodeJS.Timeout | null = null;
	private healthCheckRunning = false;
	private statusPollTimer: NodeJS.Timeout | null = null;
	private readonly statusPollTimers: Set<NodeJS.Timeout> = new Set();
	private readonly statusPollInFlight: Set<string> = new Set();
	private statusPollGeneration = 0;
	private statusPollActive = 0;

	private static readonly STATUS_POLL_CONCURRENCY = 10;
	private static readonly STATUS_POLL_TIMEOUT_MS = 10_000;

	/**
	 * Global sequential queue for processing discovered devices.
	 * SQLite uses a single QueryRunner, so concurrent device provisioning
	 * causes query serialization issues. Processing one device at a time
	 * eliminates cross-device contention.
	 */
	private readonly discoveryQueue: Device[] = [];
	private processingDiscovery = false;
	private discoveryGeneration = 0;
	private delegateInsertion: ReturnType<DelegatesManagerService['insert']> | null = null;

	constructor(
		private readonly configService: ConfigService,
		private readonly databaseDiscovererService: DatabaseDiscovererService,
		private readonly delegatesRegistryService: DelegatesManagerService,
		private readonly deviceManagerService: DeviceManagerService,
		private readonly devicesService: DevicesService,
		private readonly deviceConnectivityService: DeviceConnectivityService,
		private readonly managedServiceManager: ManagedServiceManagerService,
		private readonly wsServer: ShellyWsServerService,
		@Optional()
		private readonly pollPlacementDiagnostics: PollPlacementDiagnosticsService = new PollPlacementDiagnosticsService(),
	) {
		super();
	}

	/**
	 * Start the service.
	 * Called by ManagedServiceManagerService when the plugin is enabled.
	 */
	async start(): Promise<void> {
		// Capture ONLY the original manager invocation before the lifecycle queue can wait.
		const admission = this.managedServiceManager.captureCurrentStartAdmission(this);
		const generation = this.guardedLifecycleGeneration;
		await this.withLock(async () => {
			if (generation !== this.guardedLifecycleGeneration || (admission && !admission.isCurrent())) return;
			switch (this.state) {
				case 'started':
					return;
				case 'starting':
					return;
				case 'stopping':
					await this.waitUntil('stopped');
					// Clear cached config to ensure fresh values on restart
					this.pluginConfig = null;
					await this.startWithGuardedAdmission(admission, generation);
					return;
				case 'stopped':
				case 'error':
					// Both stopped and error states can be started
					// Clear cached config to ensure fresh values on restart
					this.pluginConfig = null;
					await this.startWithGuardedAdmission(admission, generation);
					return;
			}
		});
	}

	/**
	 * Stop the service gracefully.
	 * Called by ManagedServiceManagerService when the plugin is disabled or app shuts down.
	 */
	async stop(): Promise<void> {
		this.revokeCurrentAuthority();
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
					await this.doStop();
					return;
				case 'error':
					// Clean up and transition to stopped state
					await this.doStop();
					return;
			}
		});
	}

	/** Fail closed synchronously, including a stop queued behind an earlier start. */
	revokeCurrentAuthority(): void {
		this.guardedLifecycleGeneration = Symbol('Shelly guarded lifecycle');
		this.delegatesRegistryService.revokeGuardedSessionAdmission();
	}

	private async startWithGuardedAdmission(runtime: ManagedRuntimeAdmission | null, generation: symbol): Promise<void> {
		const gate = this.delegatesRegistryService.beginGuardedSessionAdmission(runtime);
		try {
			await this.initialize();
			await this.doStart();
			if (this.state === 'started' && generation === this.guardedLifecycleGeneration && runtime?.isCurrent()) {
				gate.open();
			} else {
				gate.revoke();
			}
		} catch (error) {
			gate.revoke();
			throw error;
		}
	}

	isHealthy(): Promise<boolean> {
		return Promise.resolve(
			this.state === 'started' &&
				typeof this.shellies !== 'undefined' &&
				this.healthCheckTimer !== null &&
				this.statusPollTimer !== null &&
				this.wsServer.isRunning(),
		);
	}

	/**
	 * Handle configuration changes.
	 * Called by ManagedServiceManagerService when config updates occur.
	 *
	 * For Shelly NG service, config changes (mDNS interface, WebSocket settings)
	 * require a full restart to apply. Returns restartRequired: true to signal
	 * the manager to perform the restart, ensuring proper runtime tracking.
	 */
	onConfigChanged(): Promise<ConfigChangeResult> {
		// Check if config values actually changed for THIS plugin
		if (this.state === 'started' && this.pluginConfig) {
			const oldConfig = this.pluginConfig;
			const newConfig = this.configService.getPluginConfig<ShellyNgConfigModel>(DEVICES_SHELLY_NG_PLUGIN_NAME);

			// Compare relevant settings that would require restart
			const mdnsChanged =
				oldConfig.mdns.enabled !== newConfig.mdns.enabled || oldConfig.mdns.interface !== newConfig.mdns.interface;

			const websocketsChanged =
				oldConfig.websockets.requestTimeout !== newConfig.websockets.requestTimeout ||
				oldConfig.websockets.pingInterval !== newConfig.websockets.pingInterval ||
				JSON.stringify(oldConfig.websockets.reconnectInterval) !==
					JSON.stringify(newConfig.websockets.reconnectInterval);

			if (mdnsChanged || websocketsChanged) {
				this.logger.log('Config changed, restart required');
				return Promise.resolve({ restartRequired: true });
			}

			// Hot-reload status poll interval without full restart
			if (oldConfig.statusPollInterval !== newConfig.statusPollInterval) {
				this.pluginConfig = newConfig;
				this.startStatusPoll();
			}

			// Config didn't change for this plugin, no restart needed
			return Promise.resolve({ restartRequired: false });
		}

		// Clear config only if not running (no handlers active)
		this.pluginConfig = null;

		return Promise.resolve({ restartRequired: false });
	}

	/**
	 * Restart the service through the ManagedServiceManagerService.
	 * Used by entity subscribers when device configuration changes.
	 *
	 * Delegates to the manager to ensure runtime tracking (lastStartedAt,
	 * startCount, etc.) is properly updated.
	 */
	async restart(): Promise<void> {
		const success = await this.managedServiceManager.restartService(this.owner.kind, this.owner.type, this.serviceId);

		if (!success) {
			this.logger.debug('Restart skipped (plugin may be disabled)');
		}
	}

	/**
	 * Debounced restart to avoid rapid stop/start loops that disconnect devices.
	 */
	async requestRestart(delayMs: number = 750): Promise<void> {
		if (this.pendingRestart !== null) {
			return this.pendingRestart;
		}

		this.pendingRestart = new Promise((resolve) => {
			if (this.restartTimer) {
				clearTimeout(this.restartTimer);
			}

			this.restartTimer = setTimeout(() => {
				this.restartTimer = null;

				void this.restart()
					.catch((): void => {
						// restart errors are logged inside restart(); swallow to resolve promise
					})
					.finally(() => {
						this.pendingRestart = null;
						resolve();
					});
			}, delayMs);
		});

		return this.pendingRestart;
	}

	private async doStart(): Promise<void> {
		if (typeof this.shellies !== 'undefined') {
			this.state = 'started';

			return;
		}

		this.state = 'starting';

		this.logger.log('Starting Shelly NG plugin service');

		try {
			const devices = await this.devicesService.findAll<ShellyNgDeviceEntity>(DEVICES_SHELLY_NG_TYPE);

			const deviceOptions = new Map<DeviceId, Partial<DeviceOptions>>();

			for (const d of devices) {
				deviceOptions.set(d.identifier, {
					exclude: !d.enabled,
					password: d.password ?? undefined,
				});
			}

			this.shellies = new Shellies({
				websocket: {
					requestTimeout: shellyNgRequestTimeoutSeconds(this.config.websockets.requestTimeout),
					pingInterval: this.config.websockets.pingInterval,
					reconnectInterval: this.config.websockets.reconnectInterval,
					clientId: 'fb-smart-panel-' + randomUUID(),
				},
				autoLoadStatus: true,
				autoLoadConfig: true,
				deviceOptions,
			});

			installGuardedShellyRpcFactory(this.shellies.websocket);

			this.shellies
				.on('add', this.handleAddedDevice)
				.on('remove', this.handleRemovedDevice)
				.on('exclude', this.handleExcludedDevice)
				.on('unknown', this.handleUnknownDevice)
				.on('error', this.handleError);

			// Re-attach external 'add' subscribers (wizard discovery sessions) that registered
			// while we were stopped/restarting. `subscribeToAddedDevice` keeps them in the set
			// across connector lifecycles.
			for (const handler of this.addSubscribers) {
				this.shellies.on('add', handler);
			}

			this.shellies.registerDiscoverer(this.databaseDiscovererService);

			await this.databaseDiscovererService.run();

			if (this.config.mdns.enabled) {
				const discoverer = new MdnsDeviceDiscoverer({
					interface: this.config.mdns.interface ?? undefined,
				});

				this.mdnsDiscoverer = discoverer;
				this.shellies.registerDiscoverer(discoverer);

				discoverer.on('error', (error: Error): void => {
					// mDNS is a shared multicast bus: we receive every announcement on the network,
					// not just Shelly ones, and any speaker with a quirky encoder produces packets
					// the decoder rejects. There is nothing to act on and nothing wrong with this
					// plugin, so it belongs at debug - kept rather than dropped because it is still
					// the first thing worth looking at when discovery misbehaves.
					if (/bad label|cannot decode/i.test(error.message)) {
						this.logger.debug('Ignoring malformed mDNS packet from another device on the network', {
							message: error.message,
						});
					} else {
						this.logger.error('An error occurred in the mDNS device discovery service', {
							message: error.message,
							stack: error.stack,
						});
					}
				});

				try {
					await discoverer.start();

					this.logger.log('mDNS device discovery started');
				} catch (error) {
					const err = error as Error;

					this.logger.error('Failed to start the mDNS device discovery service', {
						message: err.message,
						stack: err.stack,
					});
				}
			}

			this.startHealthCheck();
			this.startStatusPoll();
			this.wsServer.start();

			this.state = 'started';
		} catch (e) {
			try {
				await this.doStop();
			} catch (cleanupError) {
				this.logger.error('Failed to clean up Shelly discovery after startup failure', {
					message: String(cleanupError),
				});
			}
			this.state = 'error';
			throw e;
		}
	}

	private async doStop(): Promise<void> {
		// Internal failure cleanup must close the current gate before mDNS/insertion drains.
		this.delegatesRegistryService.revokeGuardedSessionAdmission();
		this.stopHealthCheck();
		this.stopStatusPoll();
		this.wsServer.stop();

		if (!this.shellies) {
			this.state = 'stopped';
			return;
		}

		this.state = 'stopping';

		if (!this.shellies) {
			return;
		}

		this.shellies
			.off('add', this.handleAddedDevice)
			.off('remove', this.handleRemovedDevice)
			.off('exclude', this.handleExcludedDevice)
			.off('unknown', this.handleUnknownDevice)
			.off('error', this.handleError);

		this.shellies.removeAllListeners();

		// Discoverers retain their registered Shellies instance. Disconnect them before
		// clear(), otherwise a later announcement can create clients in a stopped instance.
		this.shellies.unregisterDiscoverer(this.databaseDiscovererService);
		const mdnsDiscoverer = this.mdnsDiscoverer;
		this.mdnsDiscoverer = undefined;

		if (mdnsDiscoverer) {
			this.shellies.unregisterDiscoverer(mdnsDiscoverer);
		}

		this.shellies.clear();

		this.shellies = undefined;

		this.discoveryQueue.length = 0;
		this.discoveryGeneration++;
		this.processingDiscovery = false;

		if (mdnsDiscoverer) {
			try {
				await withTimeout(mdnsDiscoverer.stop(), 5_000, 'mDNS discovery stop');
			} catch (error) {
				this.logger.error('Failed to stop mDNS device discovery', { message: String(error) });
			}
		}

		// Generation checks stop work before insert(), but cannot cancel an insertion
		// already populating handler maps. Drain it before clearing those maps; the
		// service lifecycle lock also keeps restart from admitting a new insertion.
		// processDiscoveryQueue reports any rejection; cleanup must still continue.
		await this.delegateInsertion?.catch(() => {});
		await this.delegatesRegistryService.detach();

		// Mark all managed devices as UNKNOWN since the plugin is no longer running
		try {
			const devices = await this.devicesService.findAll<ShellyNgDeviceEntity>(DEVICES_SHELLY_NG_TYPE);

			for (const device of devices) {
				await this.deviceConnectivityService.setConnectionState(device.id, {
					state: ConnectionState.UNKNOWN,
				});
			}
		} catch (error) {
			const err = error as Error;

			this.logger.error('Failed to reset device connection states during stop', {
				message: err.message,
				stack: err.stack,
			});
		}

		this.state = 'stopped';
	}

	private get config(): ShellyNgConfigModel {
		if (!this.pluginConfig) {
			this.pluginConfig = this.configService.getPluginConfig<ShellyNgConfigModel>(DEVICES_SHELLY_NG_PLUGIN_NAME);
		}

		return this.pluginConfig;
	}

	/**
	 * Handles 'add' events from the shellies-ng library.
	 * Enqueues device for sequential processing to avoid SQLite contention.
	 */
	protected handleAddedDevice = (device: Device): void => {
		this.discoveryQueue.push(device);

		if (!this.processingDiscovery) {
			void this.processDiscoveryQueue();
		}
	};

	/**
	 * Drains the discovery queue one device at a time.
	 */
	private async processDiscoveryQueue(): Promise<void> {
		if (this.processingDiscovery) {
			return;
		}

		this.processingDiscovery = true;

		const generation = this.discoveryGeneration;

		try {
			while (this.discoveryQueue.length > 0 && this.discoveryGeneration === generation) {
				const device = this.discoveryQueue.shift();

				if (!device) {
					continue;
				}

				try {
					await this.processDiscoveredDevice(device, generation);
				} catch (err) {
					const error = err as Error;

					// Network errors during discovery are transient — device may be temporarily unreachable
					if (/network error|fetch failed|ECONNREFUSED|ETIMEDOUT|EHOSTUNREACH/i.test(error.message)) {
						this.logger.warn(`Discovered device=${device.id} is unreachable, will retry on next discovery`, {
							resource: device.id,
							message: error.message,
						});
					} else {
						this.logger.error(`Failed to process discovered device=${device.id}`, {
							resource: device.id,
							message: error.message,
							stack: error.stack,
						});
					}
				}
			}
		} finally {
			// Only clear the flag if this is still the active generation.
			// If doStop() incremented the generation and reset the flag,
			// a stale finally must not overwrite the new processor's state.
			if (this.discoveryGeneration === generation) {
				this.processingDiscovery = false;
			}
		}
	}

	/**
	 * Processes a single discovered device: looks it up in the database,
	 * provisions channels/properties if needed, and attaches the delegate.
	 *
	 * If a delegate already exists for this device and is disconnected
	 * (e.g., device rebooted and reappeared on mDNS), triggers immediate
	 * reconnection instead of waiting for backoff.
	 */
	private async processDiscoveredDevice(device: Device, generation: number): Promise<void> {
		if (!this.isCurrentDiscovery(device, generation)) {
			return;
		}

		const sysDevice = await this.devicesService.findOneBy<ShellyNgDeviceEntity>(
			'identifier',
			device.id,
			DEVICES_SHELLY_NG_TYPE,
		);

		if (!this.isCurrentDiscovery(device, generation)) {
			return;
		}

		if (sysDevice !== null) {
			await this.deviceManagerService.createOrUpdate(sysDevice.id);
		}

		if (!this.isCurrentDiscovery(device, generation)) {
			return;
		}

		// Check if we already have a delegate — mDNS may re-discover a known device
		// after a reboot (possibly with a new IP address). Re-insert with force=true
		// to recreate the delegate with the current hostname from mDNS, ensuring
		// the WebSocket connects to the right address.
		const existingDelegate = this.delegatesRegistryService.get(device.id);

		const force = existingDelegate && !existingDelegate.connected;

		if (force) {
			this.logger.log(
				`mDNS re-discovered disconnected device=${device.id}, re-creating delegate with current address`,
				{
					resource: device.id,
				},
			);
		}

		const insertion = force
			? this.delegatesRegistryService.insert(device, true)
			: this.delegatesRegistryService.insert(device);
		this.delegateInsertion = insertion;

		try {
			await insertion;
		} finally {
			if (this.delegateInsertion === insertion) {
				this.delegateInsertion = null;
			}
		}
	}

	/**
	 * Discovery can replace a canonical device while an older instance waits in this queue or
	 * in a database/provisioning call. The removed instance's RPC handler is already destroyed;
	 * matching the connector generation alone would attach it again. Compare object ownership,
	 * not connection state: a currently owned transport may legitimately be reconnecting.
	 */
	private isCurrentDiscovery(device: Device, generation: number): boolean {
		return this.discoveryGeneration === generation && this.shellies?.get(device.id) === device;
	}

	/**
	 * Handles 'remove' events from the shellies-ng library
	 */
	protected handleRemovedDevice = (device: Device): void => {
		this.delegatesRegistryService.remove(device.id).catch((err: Error): void => {
			this.logger.error(`Failed to remove Shelly device delegate for device=${device.id}`, {
				resource: device.id,
				message: err.message,
				stack: err.stack,
			});
		});
	};

	/**
	 * Handles 'exclude' events from the shellies-ng library
	 */
	protected handleExcludedDevice = (deviceId: DeviceId): void => {
		this.delegatesRegistryService.remove(deviceId).catch((err: Error): void => {
			this.logger.error(`Failed to remove excluded Shelly device delegate for device=${deviceId}`, {
				resource: deviceId,
				message: err.message,
				stack: err.stack,
			});
		});
	};

	/**
	 * Handles 'unknown' events from the shellies-ng library
	 */
	protected handleUnknownDevice = (deviceId: DeviceId, model: string): void => {
		this.logger.log(`Discovered device=${deviceId} with unknown model=${model}`, { resource: deviceId });
	};

	/**
	 * Handles 'error' events from the shellies-ng library
	 */
	protected handleError = (deviceId: DeviceId, error: Error): void => {
		this.logger.error(`An error occurred for device=${deviceId}`, {
			resource: deviceId,
			message: error.message,
			stack: error.stack,
		});
	};

	/**
	 * External subscribers (currently the wizard) that want to be notified when the
	 * main lib discovers new devices. Tracked here separately from the connector's
	 * own internal handlers so they can be re-attached automatically across
	 * stop/start cycles — a wizard scan opened while the connector is restarting
	 * will pick up events as soon as the new `shellies` instance comes up.
	 */
	private readonly addSubscribers: Set<(device: Device) => void> = new Set();

	/**
	 * Snapshot of every device the main mDNS/lib has currently discovered.
	 *
	 * Used by `ShellyNgDiscoveryService` so the wizard can read the existing
	 * known-device list instead of running a parallel `MdnsDeviceDiscoverer`.
	 * Running two browsers + two RPC inspect loops on the same LAN was causing
	 * relay glitches on some Plus/Pro firmware.
	 */
	getKnownDevices(): Device[] {
		if (typeof this.shellies === 'undefined') {
			return [];
		}

		return Array.from(this.shellies.values());
	}

	/**
	 * Subscribe to new devices the lib discovers for as long as the returned
	 * unsubscribe is not invoked. Used by the wizard to pick up devices that
	 * power on during a scan session without needing its own mDNS browser.
	 *
	 * The handler is also kept across connector stop/start cycles, so a wizard
	 * scan window that opened during a restart still receives events once the
	 * lib comes up.
	 */
	subscribeToAddedDevice(handler: (device: Device) => void): () => void {
		this.addSubscribers.add(handler);
		this.shellies?.on('add', handler);

		return () => {
			this.addSubscribers.delete(handler);
			this.shellies?.off('add', handler);
		};
	}

	private async initialize(): Promise<void> {
		const devices = await this.devicesService.findAll<ShellyNgDeviceEntity>(DEVICES_SHELLY_NG_TYPE);

		for (const device of devices) {
			await this.deviceConnectivityService.setConnectionState(device.id, {
				state: ConnectionState.UNKNOWN,
			});
		}
	}

	/**
	 * Starts the periodic health-check that pings connected devices and
	 * force-reconnects any that fail to respond.
	 */
	private startHealthCheck(): void {
		this.stopHealthCheck();

		// Run every 90 seconds. This is deliberately longer than the ping interval
		// (30s) + request timeout (10s) = 40s, so the library's built-in ping/pong
		// has time to detect most failures first. The health check acts as a safety
		// net for cases where the library's reconnection gets stuck.
		const HEALTH_CHECK_INTERVAL_MS = 90_000;

		this.healthCheckTimer = setInterval(() => {
			if (this.state !== 'started' || this.healthCheckRunning) {
				return;
			}

			this.healthCheckRunning = true;

			this.delegatesRegistryService
				.checkHealth()
				.catch((err: Error) => {
					this.logger.error('Health check failed', {
						message: err.message,
						stack: err.stack,
					});
				})
				.finally(() => {
					this.healthCheckRunning = false;
				});
		}, HEALTH_CHECK_INTERVAL_MS);
	}

	private stopHealthCheck(): void {
		if (this.healthCheckTimer) {
			clearInterval(this.healthCheckTimer);
			this.healthCheckTimer = null;
		}
	}

	/**
	 * Starts fixed-slot Shelly.GetStatus polling. Delegates retain their stable position for a
	 * complete interval; a busy slot is skipped rather than queued, preventing catch-up bursts.
	 */
	private startStatusPoll(): void {
		// Keep a just-armed diagnostic alive during initial startup, but invalidate
		// an existing candidate when polling is hot-reloaded in a running service.
		this.stopStatusPoll(this.state === 'started');

		const intervalSec = this.config.statusPollInterval;

		if (intervalSec <= 0) {
			this.logger.log('Status polling disabled (interval = 0)');

			return;
		}

		this.scheduleStatusPollCycle(intervalSec * 1000, this.statusPollGeneration);
	}

	private stopStatusPoll(invalidateDiagnostics = true): void {
		this.statusPollGeneration++;
		if (invalidateDiagnostics) {
			this.pollPlacementDiagnostics.invalidate('poll-scheduler-stopped');
		}
		this.delegatesRegistryService.invalidateStatusPolls();

		for (const timer of this.statusPollTimers) {
			clearTimeout(timer);
		}

		this.statusPollTimers.clear();
		this.statusPollTimer = null;
	}

	private scheduleStatusPollCycle(intervalMs: number, generation: number): void {
		if ((this.state !== 'started' && this.state !== 'starting') || generation !== this.statusPollGeneration) {
			return;
		}

		const delegates = this.delegatesRegistryService.getConnectedDelegateIds().slice().sort();
		const cycleSequence = this.pollPlacementDiagnostics.observeCycle(
			generation,
			intervalMs,
			delegates,
			this.statusPollActive,
			ShellyNgService.STATUS_POLL_CONCURRENCY,
			Array.from(this.statusPollInFlight),
			this.state === 'starting' ? 'starting' : 'started',
		);

		for (const [index, delegateId] of delegates.entries()) {
			const delay = Math.floor((index * intervalMs) / delegates.length);

			this.scheduleStatusPollTimeout(() => this.runStatusPollSlot(delegateId, generation, cycleSequence), delay);
		}

		if (cycleSequence !== null) this.pollPlacementDiagnostics.completeCycleRegistration(cycleSequence);

		this.statusPollTimer = this.scheduleStatusPollTimeout(
			() => this.scheduleStatusPollCycle(intervalMs, generation),
			intervalMs,
		);
	}

	private scheduleStatusPollTimeout(callback: () => void, delayMs: number): NodeJS.Timeout {
		const timer = setTimeout(() => {
			this.statusPollTimers.delete(timer);
			callback();
		}, delayMs);

		this.statusPollTimers.add(timer);

		return timer;
	}

	private runStatusPollSlot(delegateId: string, generation: number, cycleSequence: number | null): void {
		if (
			this.state !== 'started' ||
			generation !== this.statusPollGeneration ||
			this.statusPollActive >= ShellyNgService.STATUS_POLL_CONCURRENCY ||
			this.statusPollInFlight.has(delegateId)
		) {
			this.pollPlacementDiagnostics.observeSlot(
				delegateId,
				generation,
				cycleSequence ?? -1,
				'skipped',
				this.state !== 'started'
					? 'lifecycle-inactive'
					: generation !== this.statusPollGeneration
						? 'generation-changed'
						: this.statusPollActive >= ShellyNgService.STATUS_POLL_CONCURRENCY
							? 'global-cap'
							: 'delegate-in-flight',
			);
			return;
		}

		if (cycleSequence !== null) {
			this.pollPlacementDiagnostics.observeSlot(delegateId, generation, cycleSequence, 'dispatch-attempt');
		}
		this.statusPollActive++;
		this.statusPollInFlight.add(delegateId);

		void this.delegatesRegistryService
			.pollDevice(delegateId, ShellyNgService.STATUS_POLL_TIMEOUT_MS)
			.catch((err: Error) => {
				if (generation === this.statusPollGeneration) {
					this.logger.error(`Status poll failed for device=${delegateId}`, {
						message: err.message,
						stack: err.stack,
					});
				}
			})
			.finally(() => {
				this.statusPollActive--;
				this.statusPollInFlight.delete(delegateId);
			});
	}

	private async waitUntil(...states: ServiceState[]): Promise<void> {
		const maxWait = 10_000;
		const interval = 25;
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
