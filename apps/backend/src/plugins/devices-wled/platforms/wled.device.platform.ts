import { Injectable } from '@nestjs/common';

import { ExtensionLoggerService, createExtensionLogger } from '../../../common/logger/extension-logger.service';
import {
	IDevicePlatform,
	IDevicePropertyData,
	PreparedCompositeDeviceBatch,
} from '../../../modules/devices/platforms/device.platform';
import { SequentialRequests, sequentialCommandTimeoutMs } from '../../../modules/devices/platforms/sequential-requests';
import {
	DEFAULT_CONNECTION_TIMEOUT_MS,
	DEVICES_WLED_PLUGIN_NAME,
	DEVICES_WLED_TYPE,
	WLED_CHANNEL_IDENTIFIERS,
	WLED_LIGHT_PROPERTY_IDENTIFIERS,
	WLED_SEGMENT_PROPERTY_IDENTIFIERS,
	specBrightnessToWled,
} from '../devices-wled.constants';
import { WledCommandException, WledWrongDeviceException } from '../devices-wled.exceptions';
import { WledChannelEntity, WledChannelPropertyEntity, WledDeviceEntity } from '../entities/devices-wled.entity';
import { WledStateUpdateExtended } from '../interfaces/wled.interface';
import { WledClientAdapterService } from '../services/wled-client-adapter.service';

export type IWledDevicePropertyData = IDevicePropertyData & {
	device: WledDeviceEntity;
	channel: WledChannelEntity;
	property: WledChannelPropertyEntity;
};

/**
 * WLED Device Platform
 *
 * Handles property write commands by delegating to WLED device API.
 */
@Injectable()
export class WledDevicePlatform implements IDevicePlatform {
	private readonly logger: ExtensionLoggerService = createExtensionLogger(
		DEVICES_WLED_PLUGIN_NAME,
		'WledDevicePlatform',
	);

	constructor(private readonly wledAdapter: WledClientAdapterService) {}

	getType(): string {
		return DEVICES_WLED_TYPE;
	}

	/** One request per channel, sent one after another. */
	getCommandTimeoutMs(commandCount: number): number {
		return sequentialCommandTimeoutMs(DEFAULT_CONNECTION_TIMEOUT_MS, commandCount);
	}

	async process({ device, channel, property, value }: IWledDevicePropertyData): Promise<boolean> {
		return this.processBatch([{ device, channel, property, value }]);
	}

	prepareCompositeBatch(updates: Array<IWledDevicePropertyData>): Promise<PreparedCompositeDeviceBatch | null> {
		return Promise.resolve(this.prepareComposite(updates));
	}

	private prepareComposite(updates: Array<IWledDevicePropertyData>): PreparedCompositeDeviceBatch | null {
		if (!updates.length) return null;
		const device = updates[0].device;
		if (!(device instanceof WledDeviceEntity) || !device.enabled || !device.mac) return null;
		const identityCurrent = this.wledAdapter.captureDeviceIdentity(device.identifier, device.mac);
		const registered = this.wledAdapter.getDeviceByIdentifier(device.identifier);
		if (!identityCurrent || !registered?.context) return null;
		const contract = () =>
			JSON.stringify([
				registered.context?.state.mainSegment,
				registered.context?.state.segments.map(({ id, start, stop }) => [id, start, stop]),
			]);
		const layout = contract();
		const isCurrent = () => identityCurrent() && contract() === layout;
		for (const update of updates) {
			if (update.device.id !== device.id) return null;
			const identifier = update.channel.identifier;
			if (identifier === WLED_CHANNEL_IDENTIFIERS.LIGHT) {
				if (
					update.property.identifier?.startsWith('color_') &&
					(registered.context.state.mainSegment !== 0 || registered.context.state.segments[0]?.id !== 0)
				)
					return null;
			} else {
				const match = /^segment_(\d+)$/.exec(identifier ?? '');
				if (!match || registered.context.state.segments[Number(match[1])]?.id !== Number(match[1])) return null;
			}
		}
		const prepared = updates.map((update) => Object.freeze({ ...update }));
		return {
			updates: Object.freeze(prepared),
			isCurrent,
			dispatch: (isAdmitted) => this.processBatch(prepared, () => isCurrent() && isAdmitted()),
		};
	}

	async processBatch(updates: Array<IWledDevicePropertyData>, canDispatch?: () => boolean): Promise<boolean> {
		if (updates.length === 0) {
			return true;
		}

		const device = updates[0].device;

		if (!(device instanceof WledDeviceEntity)) {
			this.logger.error('Failed to update device property, invalid device provided');
			return false;
		}

		// Check if device is enabled
		if (!device.enabled) {
			return false;
		}

		// Get the WLED device from the adapter
		const registeredDevice = this.wledAdapter.getDeviceByIdentifier(device.identifier);

		if (!registeredDevice) {
			this.logger.warn(`WLED device not found in adapter: ${device.identifier}, device may be offline`, {
				resource: device.id,
			});
			return false;
		}

		if (!registeredDevice.connected) {
			this.logger.warn(`WLED device is not connected: ${device.identifier}`, { resource: device.id });
			return false;
		}

		// Group updates by channel for batch processing
		const byChannel = new Map<
			string,
			{
				channel: WledChannelEntity;
				props: Map<string, { property: WledChannelPropertyEntity; value: string | number | boolean }>;
			}
		>();

		for (const u of updates) {
			const key = u.channel.id;
			let entry = byChannel.get(key);

			if (!entry) {
				entry = {
					channel: u.channel,
					props: new Map(),
				};
				byChannel.set(key, entry);
			}

			entry.props.set(u.property.id, { property: u.property, value: u.value });
		}

		const results: boolean[] = [];
		const requests = new SequentialRequests(DEFAULT_CONNECTION_TIMEOUT_MS, this.getCommandTimeoutMs(updates.length));

		// Process each channel's property updates
		for (const { channel, props } of byChannel.values()) {
			try {
				if (canDispatch?.() === false) return false;
				// The address may have been given to another device while the previous request was on its way.
				if (this.wledAdapter.getDeviceByIdentifier(device.identifier)?.host !== registeredDevice.host) {
					this.logger.warn(`WLED device moved during the command: ${device.identifier}`, { resource: device.id });

					return false;
				}
				const success = await requests.send((timeoutMs) =>
					this.executeCommand(
						device,
						channel,
						Array.from(props.values()),
						registeredDevice.host,
						timeoutMs,
						canDispatch,
					),
				);
				results.push(success);
			} catch (error) {
				const err = error as Error;

				this.logger.error('Error processing property update', {
					resource: device.id,
					message: err.message,
					stack: err.stack,
				});

				results.push(false);

				// The rest would change that other device too.
				if (error instanceof WledWrongDeviceException) break;
			}
		}

		// Return true only if all updates succeeded
		const allSucceeded = results.every((r) => r === true);

		if (!allSucceeded) {
			this.logger.warn(`Some properties failed to update for device id=${device.id}`, { resource: device.id });
		} else {
			this.logger.log(`Successfully processed all property updates for device id=${device.id}`, {
				resource: device.id,
			});
		}

		return allSucceeded;
	}

	/**
	 * Execute command on a WLED device based on channel and properties
	 */
	private async executeCommand(
		device: WledDeviceEntity,
		channel: WledChannelEntity,
		propertyUpdates: Array<{ property: WledChannelPropertyEntity; value: string | number | boolean }>,
		host: string,
		timeoutMs: number,
		canDispatch?: () => boolean,
	): Promise<boolean> {
		const channelId = channel.identifier || '';

		// Handle different channel types
		if (channelId === WLED_CHANNEL_IDENTIFIERS.LIGHT) {
			return this.executeMainLightCommand(device, propertyUpdates, host, timeoutMs, canDispatch);
		} else if (channelId.startsWith(WLED_CHANNEL_IDENTIFIERS.SEGMENT + '_')) {
			// Extract segment ID from channel identifier (e.g., "segment_0" -> 0)
			const segmentId = parseInt(channelId.split('_')[1], 10);
			if (!isNaN(segmentId)) {
				return this.executeSegmentCommand(device, segmentId, propertyUpdates, host, timeoutMs, canDispatch);
			}
		}
		return false;
	}

	/**
	 * Execute main light channel command
	 */
	private async executeMainLightCommand(
		device: WledDeviceEntity,
		propertyUpdates: Array<{ property: WledChannelPropertyEntity; value: string | number | boolean }>,
		host: string,
		timeoutMs: number,
		canDispatch?: () => boolean,
	): Promise<boolean> {
		try {
			// Get current colors from segment 0 to avoid resetting unchanged components
			const registeredDevice = this.wledAdapter.getDevice(host);
			const currentColors = registeredDevice?.context?.state?.segments?.[0]?.colors?.[0] ?? [0, 0, 0];

			const stateUpdate = this.buildMainLightStateUpdate(propertyUpdates, currentColors);

			if (Object.keys(stateUpdate).length === 0) {
				return false;
			}

			this.logger.log(`Sending state update to ${device.identifier}: ${JSON.stringify(stateUpdate)}`, {
				resource: device.id,
			});

			return await this.wledAdapter.updateStateExtended(host, stateUpdate, canDispatch, timeoutMs);
		} catch (error) {
			if (error instanceof WledWrongDeviceException) throw error;

			throw new WledCommandException(
				device.identifier,
				'main light update',
				error instanceof Error ? error.message : String(error),
			);
		}
	}

	/**
	 * Execute segment-specific command
	 * Converts spec-compliant values to WLED format (brightness 0-100% -> 0-255)
	 */
	private async executeSegmentCommand(
		device: WledDeviceEntity,
		segmentId: number,
		propertyUpdates: Array<{ property: WledChannelPropertyEntity; value: string | number | boolean }>,
		host: string,
		timeoutMs: number,
		canDispatch?: () => boolean,
	): Promise<boolean> {
		try {
			// Get current colors from the segment to avoid resetting unchanged components
			const registeredDevice = this.wledAdapter.getDevice(host);
			const currentSegmentColors = registeredDevice?.context?.state?.segments?.find((s) => s.id === segmentId)
				?.colors?.[0] ?? [0, 0, 0];

			const segmentUpdate: Partial<{
				on: boolean;
				brightness: number;
				colors: number[][];
			}> = {};

			let hasColorUpdate = false;
			// Initialize with current colors to avoid resetting unchanged components
			const colors: number[] = [
				currentSegmentColors[0] ?? 0,
				currentSegmentColors[1] ?? 0,
				currentSegmentColors[2] ?? 0,
			];

			for (const { property, value } of propertyUpdates) {
				switch (property.identifier) {
					case WLED_SEGMENT_PROPERTY_IDENTIFIERS.ON:
						segmentUpdate.on = this.coerceBoolean(value);
						break;
					case WLED_SEGMENT_PROPERTY_IDENTIFIERS.BRIGHTNESS:
						// Convert spec brightness (0-100%) to WLED brightness (0-255)
						segmentUpdate.brightness = specBrightnessToWled(this.coerceNumber(value, 0, 100));
						break;
					case WLED_SEGMENT_PROPERTY_IDENTIFIERS.COLOR_RED:
						colors[0] = this.coerceNumber(value, 0, 255);
						hasColorUpdate = true;
						break;
					case WLED_SEGMENT_PROPERTY_IDENTIFIERS.COLOR_GREEN:
						colors[1] = this.coerceNumber(value, 0, 255);
						hasColorUpdate = true;
						break;
					case WLED_SEGMENT_PROPERTY_IDENTIFIERS.COLOR_BLUE:
						colors[2] = this.coerceNumber(value, 0, 255);
						hasColorUpdate = true;
						break;
				}
			}

			if (hasColorUpdate) {
				segmentUpdate.colors = [colors];
			}

			if (Object.keys(segmentUpdate).length === 0) {
				return false;
			}

			this.logger.log(`Sending segment ${segmentId} update to ${device.identifier}`, { resource: device.id });
			return await this.wledAdapter.updateStateExtended(
				host,
				{ segment: { id: segmentId, ...segmentUpdate } },
				canDispatch,
				timeoutMs,
			);
		} catch (error) {
			if (error instanceof WledWrongDeviceException) throw error;

			throw new WledCommandException(
				device.identifier,
				`segment ${segmentId} update`,
				error instanceof Error ? error.message : String(error),
			);
		}
	}

	/**
	 * Build WLED state update from main light property updates
	 * Converts spec-compliant values to WLED format (brightness 0-100% -> 0-255)
	 * @param currentColors Current RGB values to preserve unchanged components
	 */
	private buildMainLightStateUpdate(
		propertyUpdates: Array<{ property: WledChannelPropertyEntity; value: string | number | boolean }>,
		currentColors: number[],
	): WledStateUpdateExtended {
		const stateUpdate: WledStateUpdateExtended = {};
		const segmentUpdate: {
			id: number;
			colors?: number[][];
		} = { id: 0 };

		let hasColorUpdate = false;
		let hasSegmentUpdate = false;
		// Initialize with current colors to avoid resetting unchanged components
		const colors: number[] = [currentColors[0] ?? 0, currentColors[1] ?? 0, currentColors[2] ?? 0];

		for (const { property, value } of propertyUpdates) {
			switch (property.identifier) {
				case WLED_LIGHT_PROPERTY_IDENTIFIERS.ON:
					stateUpdate.on = this.coerceBoolean(value);
					break;

				case WLED_LIGHT_PROPERTY_IDENTIFIERS.BRIGHTNESS:
					// Convert spec brightness (0-100%) to WLED brightness (0-255)
					stateUpdate.brightness = specBrightnessToWled(this.coerceNumber(value, 0, 100));
					break;

				case WLED_LIGHT_PROPERTY_IDENTIFIERS.COLOR_RED:
					colors[0] = this.coerceNumber(value, 0, 255);
					hasColorUpdate = true;
					break;

				case WLED_LIGHT_PROPERTY_IDENTIFIERS.COLOR_GREEN:
					colors[1] = this.coerceNumber(value, 0, 255);
					hasColorUpdate = true;
					break;

				case WLED_LIGHT_PROPERTY_IDENTIFIERS.COLOR_BLUE:
					colors[2] = this.coerceNumber(value, 0, 255);
					hasColorUpdate = true;
					break;

				default:
			}
		}

		// Add color to segment update if any color property was updated
		if (hasColorUpdate) {
			segmentUpdate.colors = [colors];
			hasSegmentUpdate = true;
		}

		// Add segment update to state update if needed
		if (hasSegmentUpdate) {
			stateUpdate.segment = segmentUpdate;
		}

		return stateUpdate;
	}

	/**
	 * Coerce value to boolean
	 */
	private coerceBoolean(value: string | number | boolean): boolean {
		if (typeof value === 'boolean') {
			return value;
		}

		if (typeof value === 'number') {
			return value !== 0;
		}

		const strValue = String(value).toLowerCase();
		return strValue === 'true' || strValue === '1' || strValue === 'on';
	}

	/**
	 * Coerce value to number within range
	 */
	private coerceNumber(value: string | number | boolean, min: number, max: number): number {
		let numValue: number;

		if (typeof value === 'number') {
			numValue = value;
		} else if (typeof value === 'boolean') {
			numValue = value ? 1 : 0;
		} else {
			numValue = parseFloat(String(value));

			if (isNaN(numValue)) {
				numValue = 0;
			}
		}

		return Math.max(min, Math.min(max, Math.round(numValue)));
	}
}
