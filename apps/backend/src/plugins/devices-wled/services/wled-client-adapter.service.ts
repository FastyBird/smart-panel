import WebSocket from 'ws';

import { Injectable } from '@nestjs/common';

import { ExtensionLoggerService, createExtensionLogger } from '../../../common/logger';
import { nextSampleIngress } from '../../../modules/devices/services/property-sample-ingress';
import {
	DEFAULT_COMMAND_DEBOUNCE_MS,
	DEFAULT_CONNECTION_TIMEOUT_MS,
	DEVICES_WLED_PLUGIN_NAME,
} from '../devices-wled.constants';
import { WledConnectionException } from '../devices-wled.exceptions';
import {
	RegisteredWledDevice,
	WledAdapterCallbacks,
	WledDeviceContext,
	WledInfo,
	WledNightlightUpdate,
	WledSegment,
	WledState,
	WledStateObservation,
	WledStateUpdate,
	WledStateUpdateExtended,
	WledUdpSyncUpdate,
} from '../interfaces/wled.interface';

/**
 * Raw WLED API response for state
 */
interface WledApiState {
	on: boolean;
	bri: number;
	transition: number;
	ps: number;
	pl: number;
	nl: {
		on: boolean;
		dur: number;
		mode: number;
		tbri: number;
		rem: number;
	};
	udpn: {
		send: boolean;
		recv: boolean;
	};
	lor: number;
	mainseg: number;
	seg: WledApiSegment[];
}

/**
 * Raw WLED API response for segment
 */
interface WledApiSegment {
	id: number;
	start: number;
	stop: number;
	len: number;
	grp: number;
	spc: number;
	of: number;
	col: number[][];
	fx: number;
	sx: number;
	ix: number;
	pal: number;
	sel: boolean;
	rev: boolean;
	on: boolean;
	bri: number;
	mi: boolean;
}

/**
 * Raw WLED API response for info
 */
interface WledApiInfo {
	ver: string;
	vid: number;
	leds: {
		count: number;
		fps: number;
		pwr: number;
		maxpwr: number;
		maxseg: number;
	};
	name: string;
	udpport: number;
	live: boolean;
	lm: string;
	lip: string;
	ws: number;
	wifi: {
		bssid: string;
		rssi: number;
		channel: number;
	};
	fs: {
		u: number;
		t: number;
		pmt: number;
	};
	fxcount: number;
	palcount: number;
	uptime: number;
	arch: string;
	core: string;
	freeheap: number;
	brand: string;
	product: string;
	mac: string;
	ip: string;
}

/**
 * WLED Client Adapter Service
 *
 * Wraps communication with WLED devices via the HTTP JSON API.
 * Provides methods for reading state, setting state, and managing connections.
 */
@Injectable()
export class WledClientAdapterService {
	private readonly logger: ExtensionLoggerService = createExtensionLogger(DEVICES_WLED_PLUGIN_NAME, 'ClientAdapter');

	private readonly devices = new Map<string, RegisteredWledDevice>();
	/** Kept after a disconnect: how often each host changed its device, and which one it had last. */
	private readonly hostOwners = new Map<string, { owner: string; changes: number }>();
	private readonly sampleSequences = new WeakMap<RegisteredWledDevice, number>();
	private readonly sourceEpochs = new WeakMap<RegisteredWledDevice, number>();
	private readonly debounceTimers = new Map<string, NodeJS.Timeout>();
	private readonly debounceResolvers = new Map<string, Array<(result: boolean) => void>>();
	private readonly debounceUpdates = new Map<string, WledStateUpdate>();
	private readonly websockets = new Map<string, WebSocket>();
	private readonly wsReconnectTimers = new Map<string, NodeJS.Timeout>();
	private wsReconnectInterval = 5000;
	private wsEnabled = false;

	private callbacks: WledAdapterCallbacks = {};

	/**
	 * Set callbacks for adapter events
	 */
	setCallbacks(callbacks: WledAdapterCallbacks): void {
		this.callbacks = callbacks;
	}

	/**
	 * Configure WebSocket settings
	 */
	configureWebSocket(enabled: boolean, reconnectInterval: number = 5000): void {
		this.wsEnabled = enabled;
		this.wsReconnectInterval = reconnectInterval;
	}

	/**
	 * Connect to a WLED device and fetch its initial state
	 */
	async connect(host: string, identifier: string, timeout: number = DEFAULT_CONNECTION_TIMEOUT_MS): Promise<void> {
		this.logger.log(`Connecting to WLED device at ${host}`);

		try {
			const context = await this.fetchDeviceContext(host, timeout);
			this.connectWithContext(host, identifier, context);
		} catch (error) {
			this.logger.error(`Failed to connect to WLED device at ${host}`, {
				message: error instanceof Error ? error.message : String(error),
			});

			throw new WledConnectionException(host, error instanceof Error ? error.message : String(error));
		}
	}

	/** Fetch device information without registering a persistent connection. */
	async probe(host: string, timeout: number = DEFAULT_CONNECTION_TIMEOUT_MS): Promise<WledDeviceContext> {
		try {
			return await this.fetchDeviceContext(host, timeout);
		} catch (error) {
			throw new WledConnectionException(host, error instanceof Error ? error.message : String(error));
		}
	}

	/** Register an already-probed device without repeating the HTTP requests. */
	connectWithContext(host: string, identifier: string, context: WledDeviceContext): void {
		const device: RegisteredWledDevice = {
			host,
			identifier,
			connected: true,
			enabled: true,
			context,
			lastSeen: new Date(),
		};

		const owner = JSON.stringify([identifier, context.info.mac]);
		const changes = this.hostOwners.get(host)?.changes ?? 0;
		const isSameOwner = (this.hostOwners.get(host)?.owner ?? owner) === owner;

		this.hostOwners.set(host, { owner, changes: isSameOwner ? changes : changes + 1 });
		this.devices.set(host, device);
		this.logger.log(`Successfully connected to WLED device at ${host} (${context.info.name})`);
		void this.callbacks.onDeviceConnected?.({ host, info: context.info });

		if (this.wsEnabled) {
			this.connectWebSocket(host);
		}
	}

	/**
	 * Disconnect from a WLED device
	 */
	disconnect(host: string, emitEvent = true): void {
		const device = this.devices.get(host);

		if (device) {
			device.connected = false;

			// Capture identifier before deletion for the event
			const { identifier } = device;

			// Clear any pending debounce timers and resolve pending promises
			const timer = this.debounceTimers.get(host);

			if (timer) {
				clearTimeout(timer);
				this.debounceTimers.delete(host);
				this.debounceUpdates.delete(host);

				// Resolve any pending debounce promises with false
				const pendingResolvers = this.debounceResolvers.get(host) ?? [];
				this.debounceResolvers.delete(host);

				for (const resolve of pendingResolvers) {
					resolve(false);
				}
			}

			// Close WebSocket connection
			this.disconnectWebSocket(host);

			this.devices.delete(host);

			this.logger.log(`Disconnected from WLED device at ${host}`);

			if (emitEvent) {
				void this.callbacks.onDeviceDisconnected?.({
					host,
					identifier,
					reason: 'manual disconnect',
				});
			}
		}
	}

	/**
	 * Disconnect all devices
	 */
	disconnectAll(): void {
		const hosts = Array.from(this.devices.keys());

		for (const host of hosts) {
			this.disconnect(host);
		}
	}

	/**
	 * Get a registered device by host
	 */
	getDevice(host: string): RegisteredWledDevice | undefined {
		return this.devices.get(host);
	}

	/**
	 * Get a registered device by identifier
	 */
	getDeviceByIdentifier(identifier: string): RegisteredWledDevice | undefined {
		for (const device of this.devices.values()) {
			if (device.identifier === identifier) {
				return device;
			}
		}

		return undefined;
	}

	/** Captured process-local hardware/connection identity for exact composite dispatch. */
	captureDeviceIdentity(identifier: string, expectedMac: string): (() => boolean) | null {
		const device = this.getDeviceByIdentifier(identifier);
		const mac = expectedMac.replace(/:/g, '').toLowerCase();
		if (!device?.context || !/^[0-9a-f]{12}$/.test(mac)) return null;
		const epoch = this.sourceEpochs.get(device) ?? 0;
		const current = () =>
			this.devices.get(device.host) === device &&
			device.connected &&
			device.enabled &&
			(this.sourceEpochs.get(device) ?? 0) === epoch &&
			device.context?.info.mac.replace(/:/g, '').toLowerCase() === mac;
		return current() ? current : null;
	}

	/**
	 * Get all registered devices
	 */
	getRegisteredDevices(): RegisteredWledDevice[] {
		return Array.from(this.devices.values());
	}

	/**
	 * Check if a device is connected
	 */
	isConnected(host: string): boolean {
		const device = this.devices.get(host);

		return device?.connected ?? false;
	}

	/**
	 * Refresh the state of a connected device
	 */
	async refreshState(host: string, timeout: number = DEFAULT_CONNECTION_TIMEOUT_MS): Promise<WledState | null> {
		const device = this.devices.get(host);

		if (!device) {
			this.logger.warn(`Cannot refresh state: device ${host} not registered`);

			return null;
		}

		const capture = this.captureObservation(device);
		try {
			const state = await this.fetchState(host, timeout);
			if (!capture.isCurrent()) return null;
			const previousState = device.context?.state;

			if (device.context) {
				device.context.state = state;
			}

			device.lastSeen = new Date();
			device.connected = true;

			// Invoke state changed callback
			void this.callbacks.onDeviceStateChanged?.({
				host,
				state,
				previousState,
				observation: capture.observation(state, true),
			});

			return state;
		} catch (error) {
			this.logger.error(`Failed to refresh state for device ${host}`, {
				message: error instanceof Error ? error.message : String(error),
			});

			if (!capture.isCurrent()) return null;
			device.connected = false;
			this.revokeSource(device);

			// Invoke error callback
			void this.callbacks.onDeviceError?.({
				host,
				error: error instanceof Error ? error : new Error(String(error)),
			});

			return null;
		}
	}

	/**
	 * Update the state of a WLED device
	 * Supports debouncing for rapid updates
	 */
	async updateState(
		host: string,
		update: WledStateUpdate,
		debounceMs: number = DEFAULT_COMMAND_DEBOUNCE_MS,
	): Promise<boolean> {
		const device = this.devices.get(host);

		if (!device) {
			this.logger.warn(`Cannot update state: device ${host} not registered`);

			return false;
		}

		// If debounce is 0, execute immediately
		if (debounceMs <= 0) {
			return this.executeStateUpdate(host, update);
		}

		// Clear existing debounce timer (but keep pending resolvers)
		const existingTimer = this.debounceTimers.get(host);

		if (existingTimer) {
			clearTimeout(existingTimer);
		}

		// Debounce the update - collect all pending resolvers and merge updates
		return new Promise((resolve) => {
			// Add this caller's resolve to the pending list
			const resolvers = this.debounceResolvers.get(host) ?? [];
			resolvers.push(resolve);
			this.debounceResolvers.set(host, resolvers);

			// Merge this update with any pending updates
			const existingUpdate = this.debounceUpdates.get(host) ?? {};
			const mergedUpdate: WledStateUpdate = { ...existingUpdate, ...update };
			this.debounceUpdates.set(host, mergedUpdate);

			const timer = setTimeout(() => {
				this.debounceTimers.delete(host);

				// Get all pending resolvers and the merged update, then clear them
				const pendingResolvers = this.debounceResolvers.get(host) ?? [];
				const finalUpdate = this.debounceUpdates.get(host) ?? update;
				this.debounceResolvers.delete(host);
				this.debounceUpdates.delete(host);

				// Execute the merged update and resolve all pending promises
				void this.executeStateUpdate(host, finalUpdate).then((result) => {
					for (const pendingResolve of pendingResolvers) {
						pendingResolve(result);
					}
				});
			}, debounceMs);

			this.debounceTimers.set(host, timer);
		});
	}

	/**
	 * Execute a state update immediately
	 */
	private async executeStateUpdate(host: string, update: WledStateUpdate): Promise<boolean> {
		const device = this.devices.get(host);
		if (!device) return false;
		const capture = this.captureObservation(device);
		try {
			const apiPayload = { ...this.convertStateUpdateToApi(update), v: true };

			this.logger.debug(`Sending state update to ${host}: ${JSON.stringify(apiPayload)}`);

			const response = await this.post<WledApiState & { success?: boolean }>(`http://${host}/json/state`, apiPayload);

			// Another device had the host meanwhile, so the answer may be from that one.
			if (capture.isReplaced()) return false;

			// An acceptance-only response is not reported state and cannot confirm physical convergence.
			if (response.success === true) return true;

			// The device applied the update; its answer is only too old to be used as the current state.
			if (!capture.isCurrent()) return true;
			// Update local state with the response

			if (device?.context) {
				const newState = this.convertApiStateToState(response);

				device.context.state = newState;
				device.lastSeen = new Date();

				// Invoke state changed callback
				void this.callbacks.onDeviceStateChanged?.({
					host,
					state: newState,
					observation: capture.observation(newState, true),
				});
			}

			return true;
		} catch (error) {
			this.logger.error(`Failed to update state for device ${host}`, {
				message: error instanceof Error ? error.message : String(error),
			});

			// Invoke error callback
			void this.callbacks.onDeviceError?.({
				host,
				error: error instanceof Error ? error : new Error(String(error)),
			});

			return false;
		}
	}

	/**
	 * Turn the device on
	 */
	async turnOn(host: string): Promise<boolean> {
		return this.updateState(host, { on: true }, 0);
	}

	/**
	 * Turn the device off
	 */
	async turnOff(host: string): Promise<boolean> {
		return this.updateState(host, { on: false }, 0);
	}

	/**
	 * Set brightness (0-255)
	 */
	async setBrightness(host: string, brightness: number): Promise<boolean> {
		return this.updateState(host, { brightness: Math.max(0, Math.min(255, brightness)) }, 0);
	}

	/**
	 * Set color for the primary segment
	 */
	async setColor(host: string, red: number, green: number, blue: number, white?: number): Promise<boolean> {
		const color = white !== undefined ? [red, green, blue, white] : [red, green, blue];

		return this.updateState(
			host,
			{
				segment: {
					id: 0,
					colors: [color],
				},
			},
			0,
		);
	}

	/**
	 * Set effect for the primary segment
	 */
	async setEffect(host: string, effectId: number, speed?: number, intensity?: number): Promise<boolean> {
		const segmentUpdate: WledStateUpdate['segment'] = {
			id: 0,
			effect: effectId,
		};

		if (speed !== undefined) {
			(segmentUpdate as { effectSpeed?: number }).effectSpeed = speed;
		}

		if (intensity !== undefined) {
			(segmentUpdate as { effectIntensity?: number }).effectIntensity = intensity;
		}

		return this.updateState(host, { segment: segmentUpdate }, 0);
	}

	/**
	 * Set palette for the primary segment
	 */
	async setPalette(host: string, paletteId: number): Promise<boolean> {
		return this.updateState(
			host,
			{
				segment: {
					id: 0,
					palette: paletteId,
				},
			},
			0,
		);
	}

	/**
	 * Set active preset
	 */
	async setPreset(host: string, presetId: number): Promise<boolean> {
		return this.updateState(host, { preset: presetId }, 0);
	}

	/**
	 * Update nightlight settings
	 */
	async setNightlight(host: string, options: WledNightlightUpdate): Promise<boolean> {
		return this.updateStateExtended(host, { nightlight: options });
	}

	/**
	 * Update UDP sync settings
	 */
	async setUdpSync(host: string, options: WledUdpSyncUpdate): Promise<boolean> {
		return this.updateStateExtended(host, { udpSync: options });
	}

	/**
	 * Set live override mode
	 */
	async setLiveOverride(host: string, mode: number): Promise<boolean> {
		return this.updateStateExtended(host, { liveOverride: mode });
	}

	/**
	 * Update state with extended options (nightlight, sync, live override)
	 */
	async updateStateExtended(
		host: string,
		update: WledStateUpdateExtended,
		canDispatch: () => boolean = () => true,
		timeoutMs: number = DEFAULT_CONNECTION_TIMEOUT_MS,
	): Promise<boolean> {
		const device = this.devices.get(host);

		if (!device) {
			this.logger.warn(`Cannot update state: device ${host} not registered`);
			return false;
		}

		const capture = this.captureObservation(device);
		try {
			const apiPayload = { ...this.convertExtendedStateUpdateToApi(update), v: true };

			this.logger.debug(`Sending extended state update to ${host}: ${JSON.stringify(apiPayload)}`);

			if (!canDispatch() || !capture.isCurrent()) return false;
			const response = await this.post<WledApiState & { success?: boolean }>(
				`http://${host}/json/state`,
				apiPayload,
				timeoutMs,
			);

			// Another device had the host meanwhile, so the answer may be from that one.
			if (capture.isReplaced()) return false;

			// An acceptance-only response is not reported state and cannot confirm physical convergence.
			if (response.success === true) return true;

			// The device applied the update; its answer is only too old to be used as the current state.
			if (!capture.isCurrent()) return true;
			if (device.context) {
				const newState = this.convertApiStateToState(response);
				device.context.state = newState;
				device.lastSeen = new Date();

				// Invoke state changed callback
				void this.callbacks.onDeviceStateChanged?.({
					host,
					state: newState,
					observation: capture.observation(newState, true),
				});
			}

			return true;
		} catch (error) {
			this.logger.error(`Failed to update extended state for device ${host}`, {
				message: error instanceof Error ? error.message : String(error),
			});

			// Invoke error callback
			void this.callbacks.onDeviceError?.({
				host,
				error: error instanceof Error ? error : new Error(String(error)),
			});

			return false;
		}
	}

	/**
	 * Connect WebSocket for real-time updates
	 */
	private connectWebSocket(host: string): void {
		// Clear any existing reconnect timer
		const reconnectTimer = this.wsReconnectTimers.get(host);
		if (reconnectTimer) {
			clearTimeout(reconnectTimer);
			this.wsReconnectTimers.delete(host);
		}

		// Close existing WebSocket if any
		const existingWs = this.websockets.get(host);
		if (existingWs) {
			existingWs.close();
			this.websockets.delete(host);
		}

		const wsUrl = `ws://${host}/ws`;
		this.logger.debug(`Connecting WebSocket to ${wsUrl}`);

		try {
			const ws = new WebSocket(wsUrl);
			this.websockets.set(host, ws);

			ws.on('open', () => {
				if (this.websockets.get(host) !== ws) {
					return;
				}

				this.logger.log(`WebSocket connected to ${host}`);

				const device = this.devices.get(host);
				if (device) {
					device.websocket = ws as unknown as globalThis.WebSocket;
				}
			});

			ws.on('message', (data: WebSocket.Data) => {
				if (this.websockets.get(host) !== ws) {
					return;
				}

				try {
					let dataStr: string;

					if (Buffer.isBuffer(data)) {
						dataStr = data.toString('utf-8');
					} else if (data instanceof ArrayBuffer) {
						dataStr = Buffer.from(data).toString('utf-8');
					} else if (Array.isArray(data)) {
						dataStr = Buffer.concat(data).toString('utf-8');
					} else {
						dataStr = data;
					}

					const message = JSON.parse(dataStr) as { state?: WledApiState };

					// WLED sends state updates through WebSocket
					if (message.state) {
						const device = this.devices.get(host);
						if (device?.context) {
							const capture = this.captureObservation(device);
							const newState = this.convertApiStateToState(message.state);
							const previousState = device.context.state;
							device.context.state = {
								...newState,
								on: newState.on ?? previousState.on,
								brightness: newState.brightness ?? previousState.brightness,
								mainSegment: newState.mainSegment ?? previousState.mainSegment,
								segments: message.state.seg === undefined ? previousState.segments : newState.segments,
							};
							device.lastSeen = new Date();

							// Invoke state changed callback
							void this.callbacks.onDeviceStateChanged?.({
								host,
								state: newState,
								previousState,
								observation: capture.observation(newState, false),
							});
						}
					}
				} catch (error) {
					this.logger.warn(`Failed to parse WebSocket message from ${host}`, {
						message: error instanceof Error ? error.message : String(error),
					});
				}
			});

			ws.on('close', () => {
				if (this.websockets.get(host) !== ws) {
					return;
				}

				this.logger.debug(`WebSocket disconnected from ${host}`);
				this.websockets.delete(host);

				const device = this.devices.get(host);
				if (device) {
					device.websocket = undefined;
					this.revokeSource(device);
				}

				// Schedule reconnection if device is still registered and enabled
				if (device?.enabled && this.wsEnabled) {
					this.scheduleWebSocketReconnect(host);
				}
			});

			ws.on('error', (error: Error) => {
				this.logger.warn(`WebSocket error for ${host}`, {
					message: error.message,
				});
			});
		} catch (error) {
			this.logger.error(`Failed to create WebSocket for ${host}`, {
				message: error instanceof Error ? error.message : String(error),
			});
		}
	}

	/**
	 * Disconnect WebSocket
	 */
	private disconnectWebSocket(host: string): void {
		// Clear reconnect timer
		const reconnectTimer = this.wsReconnectTimers.get(host);
		if (reconnectTimer) {
			clearTimeout(reconnectTimer);
			this.wsReconnectTimers.delete(host);
		}

		// Close WebSocket
		const ws = this.websockets.get(host);
		if (ws) {
			ws.close();
			this.websockets.delete(host);
		}
	}

	/**
	 * Schedule WebSocket reconnection
	 */
	private scheduleWebSocketReconnect(host: string): void {
		const timer = setTimeout(() => {
			this.wsReconnectTimers.delete(host);

			const device = this.devices.get(host);
			if (device?.connected && this.wsEnabled) {
				this.connectWebSocket(host);
			}
		}, this.wsReconnectInterval);

		this.wsReconnectTimers.set(host, timer);
	}

	/**
	 * Fetch full device context (state, info, effects, palettes)
	 */
	private async fetchDeviceContext(host: string, timeout: number): Promise<WledDeviceContext> {
		// Fetch all data in parallel
		const [stateData, infoData, effectsData, palettesData] = await Promise.all([
			this.get<WledApiState>(`http://${host}/json/state`, timeout),
			this.get<WledApiInfo>(`http://${host}/json/info`, timeout),
			this.get<string[]>(`http://${host}/json/effects`, timeout),
			this.get<string[]>(`http://${host}/json/palettes`, timeout),
		]);

		return {
			state: this.convertApiStateToState(stateData),
			info: this.convertApiInfoToInfo(infoData),
			effects: effectsData.map((name, id) => ({ id, name })),
			palettes: palettesData.map((name, id) => ({ id, name })),
		};
	}

	/**
	 * Fetch current state
	 */
	private async fetchState(host: string, timeout: number): Promise<WledState> {
		const stateData = await this.get<WledApiState>(`http://${host}/json/state`, timeout);

		return this.convertApiStateToState(stateData);
	}

	/**
	 * Convert API state to internal state format
	 */
	private convertApiStateToState(apiState: WledApiState): WledState {
		return {
			on: apiState.on,
			brightness: apiState.bri,
			transition: apiState.transition,
			preset: apiState.ps,
			playlist: apiState.pl,
			nightlight: {
				on: apiState.nl?.on,
				duration: apiState.nl?.dur,
				mode: apiState.nl?.mode,
				targetBrightness: apiState.nl?.tbri,
				remaining: apiState.nl?.rem,
			},
			udp: {
				send: apiState.udpn?.send,
				receive: apiState.udpn?.recv,
			},
			liveOverride: apiState.lor,
			mainSegment: apiState.mainseg,
			segments: (apiState.seg ?? []).map((seg) => this.convertApiSegmentToSegment(seg)),
		};
	}

	/**
	 * Convert API segment to internal segment format
	 */
	private convertApiSegmentToSegment(apiSeg: WledApiSegment): WledSegment {
		return {
			id: apiSeg.id,
			start: apiSeg.start,
			stop: apiSeg.stop,
			length: apiSeg.len,
			grouping: apiSeg.grp,
			spacing: apiSeg.spc,
			offset: apiSeg.of,
			colors: apiSeg.col,
			effect: apiSeg.fx,
			effectSpeed: apiSeg.sx,
			effectIntensity: apiSeg.ix,
			palette: apiSeg.pal,
			selected: apiSeg.sel,
			reverse: apiSeg.rev,
			on: apiSeg.on,
			brightness: apiSeg.bri,
			mirror: apiSeg.mi,
		};
	}

	/**
	 * Convert API info to internal info format
	 */
	private convertApiInfoToInfo(apiInfo: WledApiInfo): WledInfo {
		return {
			version: apiInfo.ver,
			versionId: apiInfo.vid,
			ledInfo: {
				count: apiInfo.leds.count,
				fps: apiInfo.leds.fps,
				power: apiInfo.leds.pwr,
				maxPower: apiInfo.leds.maxpwr,
				maxSegments: apiInfo.leds.maxseg,
			},
			name: apiInfo.name,
			udpPort: apiInfo.udpport,
			isLive: apiInfo.live,
			liveModeSource: apiInfo.lm,
			lm: apiInfo.lm,
			sourceIp: apiInfo.lip,
			wifi: {
				bssid: apiInfo.wifi?.bssid ?? '',
				rssi: apiInfo.wifi?.rssi ?? 0,
				channel: apiInfo.wifi?.channel ?? 0,
			},
			fileSystem: {
				used: apiInfo.fs?.u ?? 0,
				total: apiInfo.fs?.t ?? 0,
				presetsJson: apiInfo.fs?.pmt ?? 0,
			},
			effectsCount: apiInfo.fxcount,
			palettesCount: apiInfo.palcount,
			uptime: apiInfo.uptime,
			architecture: apiInfo.arch,
			core: apiInfo.core,
			freeHeap: apiInfo.freeheap,
			brand: apiInfo.brand ?? 'WLED',
			product: apiInfo.product ?? 'WLED Controller',
			mac: apiInfo.mac,
			ip: apiInfo.ip,
		};
	}

	/**
	 * Convert state update to API format
	 */
	private convertStateUpdateToApi(update: WledStateUpdate): Record<string, unknown> {
		const apiPayload: Record<string, unknown> = {};

		if (update.on !== undefined) {
			apiPayload.on = update.on;
		}

		if (update.brightness !== undefined) {
			apiPayload.bri = update.brightness;
		}

		if (update.transition !== undefined) {
			apiPayload.transition = update.transition;
		}

		if (update.preset !== undefined) {
			apiPayload.ps = update.preset;
		}

		if (update.segment !== undefined) {
			const segments = Array.isArray(update.segment) ? update.segment : [update.segment];

			apiPayload.seg = segments.map((seg) => {
				const apiSeg: Record<string, unknown> = {};

				if (seg.id !== undefined) {
					apiSeg.id = seg.id;
				}

				if (seg.colors !== undefined) {
					apiSeg.col = seg.colors;
				}

				if (seg.effect !== undefined) {
					apiSeg.fx = seg.effect;
				}

				if (seg.effectSpeed !== undefined) {
					apiSeg.sx = seg.effectSpeed;
				}

				if (seg.effectIntensity !== undefined) {
					apiSeg.ix = seg.effectIntensity;
				}

				if (seg.palette !== undefined) {
					apiSeg.pal = seg.palette;
				}

				if (seg.on !== undefined) {
					apiSeg.on = seg.on;
				}

				if (seg.brightness !== undefined) {
					apiSeg.bri = seg.brightness;
				}

				return apiSeg;
			});
		}

		return apiPayload;
	}

	/**
	 * Convert extended state update to API format
	 */
	private convertExtendedStateUpdateToApi(update: WledStateUpdateExtended): Record<string, unknown> {
		// Start with base conversion
		const apiPayload = this.convertStateUpdateToApi(update);

		// Add nightlight settings
		if (update.nightlight) {
			const nl: Record<string, unknown> = {};

			if (update.nightlight.on !== undefined) {
				nl.on = update.nightlight.on;
			}
			if (update.nightlight.duration !== undefined) {
				nl.dur = update.nightlight.duration;
			}
			if (update.nightlight.mode !== undefined) {
				nl.mode = update.nightlight.mode;
			}
			if (update.nightlight.targetBrightness !== undefined) {
				nl.tbri = update.nightlight.targetBrightness;
			}

			apiPayload.nl = nl;
		}

		// Add UDP sync settings
		if (update.udpSync) {
			const udpn: Record<string, unknown> = {};

			if (update.udpSync.send !== undefined) {
				udpn.send = update.udpSync.send;
			}
			if (update.udpSync.receive !== undefined) {
				udpn.recv = update.udpSync.receive;
			}

			apiPayload.udpn = udpn;
		}

		// Add live override
		if (update.liveOverride !== undefined) {
			apiPayload.lor = update.liveOverride;
		}

		return apiPayload;
	}

	private revokeSource(device: RegisteredWledDevice): void {
		this.sourceEpochs.set(device, (this.sourceEpochs.get(device) ?? 0) + 1);
	}

	/** Packet order fences queued work; the stable contract survives ordinary equal-value heartbeats. */
	private captureObservation(device: RegisteredWledDevice) {
		const observedAt = new Date();
		// Arrival order is fixed at receipt, before the mapper's device lookups.
		const ingressSequence = nextSampleIngress();
		const sequence = (this.sampleSequences.get(device) ?? 0) + 1;
		this.sampleSequences.set(device, sequence);
		const epoch = this.sourceEpochs.get(device) ?? 0;
		const mac = device.context?.info.mac.replace(/:/g, '').toLowerCase() ?? '';
		const identityCurrent = () =>
			this.devices.get(device.host) === device &&
			device.enabled &&
			(this.sourceEpochs.get(device) ?? 0) === epoch &&
			device.context?.info.mac.replace(/:/g, '').toLowerCase() === mac;
		const isCurrent = () => identityCurrent() && this.sampleSequences.get(device) === sequence;
		const hostChanges = this.hostOwners.get(device.host)?.changes;
		return {
			isCurrent,
			/** Whether another device was registered at the host; a dropped connection of the same one does not count. */
			isReplaced: () => this.hostOwners.get(device.host)?.changes !== hostChanges,
			observation: (state: WledState, fullSnapshot: boolean): WledStateObservation => {
				const contract = (value: WledState) =>
					JSON.stringify([value.mainSegment, value.segments.map(({ id, start, stop }) => [id, start, stop])]);
				const layout = contract(device.context?.state ?? state);
				const sourceIsCurrent = () =>
					identityCurrent() && device.connected && !!device.context && contract(device.context.state) === layout;
				const receivedAt = new Date();
				return {
					mac,
					fullSnapshot,
					evidence: {
						sampledAt: observedAt,
						receivedAt,
						observedAt,
						ingressSequence,
						provenance: 'live',
						isCurrent: () => isCurrent() && sourceIsCurrent(),
						sourceIsCurrent,
					},
				};
			},
		};
	}

	/**
	 * HTTP GET request
	 */
	private async get<T>(url: string, timeout: number = DEFAULT_CONNECTION_TIMEOUT_MS): Promise<T> {
		const controller = new AbortController();
		const timeoutId = setTimeout(() => controller.abort(), timeout);

		try {
			const response = await fetch(url, {
				method: 'GET',
				signal: controller.signal,
				headers: {
					Accept: 'application/json',
				},
			});

			if (!response.ok) {
				throw new Error(`HTTP ${response.status}: ${response.statusText}`);
			}

			return (await response.json()) as T;
		} finally {
			clearTimeout(timeoutId);
		}
	}

	/**
	 * HTTP POST request
	 */
	private async post<T>(
		url: string,
		body: Record<string, unknown>,
		timeout: number = DEFAULT_CONNECTION_TIMEOUT_MS,
	): Promise<T> {
		const controller = new AbortController();
		const timeoutId = setTimeout(() => controller.abort(), timeout);

		try {
			const response = await fetch(url, {
				method: 'POST',
				signal: controller.signal,
				headers: {
					'Content-Type': 'application/json',
					Accept: 'application/json',
				},
				body: JSON.stringify(body),
			});

			if (!response.ok) {
				throw new Error(`HTTP ${response.status}: ${response.statusText}`);
			}

			return (await response.json()) as T;
		} finally {
			clearTimeout(timeoutId);
		}
	}
}
