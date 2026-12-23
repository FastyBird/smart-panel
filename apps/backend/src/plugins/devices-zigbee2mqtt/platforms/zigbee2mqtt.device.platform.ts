import { Injectable, Optional } from '@nestjs/common';

import { ExtensionLoggerService, createExtensionLogger } from '../../../common/logger';
import { PropertyCategory } from '../../../modules/devices/devices.constants';
import { DeviceEntity } from '../../../modules/devices/entities/devices.entity';
import {
	IDevicePlatform,
	IDevicePropertyData,
	PreparedCompositeDeviceBatch,
	PropertyReadRequest,
} from '../../../modules/devices/platforms/device.platform';
import { NativeClimateUnit } from '../../../modules/devices/platforms/native-climate.contract';
import { SequentialRequests, sequentialCommandTimeoutMs } from '../../../modules/devices/platforms/sequential-requests';
import { sourceFingerprint } from '../contracts/sample-source.contract';
import {
	DEVICES_ZIGBEE2MQTT_PLUGIN_NAME,
	DEVICES_ZIGBEE2MQTT_TYPE,
	Z2M_PUBLISH_TIMEOUT_MS,
} from '../devices-zigbee2mqtt.constants';
import {
	Zigbee2mqttChannelEntity,
	Zigbee2mqttChannelPropertyEntity,
	Zigbee2mqttDeviceEntity,
} from '../entities/devices-zigbee2mqtt.entity';
import { Z2mSetPayload } from '../interfaces/zigbee2mqtt.interface';
import { ConfigDrivenConverter } from '../mappings/config-driven.converter';
import { Z2mBaseClientAdapter } from '../services/base-client-adapter';
import { Z2mDeviceMapperService } from '../services/device-mapper.service';
import { ZigbeeNativeClimateAdapterService } from '../services/native-climate-adapter.service';
import { Z2mVirtualPropertyService } from '../services/virtual-property.service';
import { Zigbee2mqttService } from '../services/zigbee2mqtt.service';
import { ZigbeeSampleSourcesService } from '../services/zigbee-sample-sources.service';

export type IZigbee2mqttDevicePropertyData = IDevicePropertyData & {
	device: Zigbee2mqttDeviceEntity;
	channel: Zigbee2mqttChannelEntity;
	property: Zigbee2mqttChannelPropertyEntity;
};

/**
 * Zigbee2MQTT Device Platform
 *
 * Handles property write commands via the active adapter (MQTT or WebSocket).
 */
@Injectable()
export class Zigbee2mqttDevicePlatform implements IDevicePlatform {
	private readonly logger: ExtensionLoggerService = createExtensionLogger(
		DEVICES_ZIGBEE2MQTT_PLUGIN_NAME,
		'DevicePlatform',
	);

	constructor(
		private readonly zigbee2mqttService: Zigbee2mqttService,
		private readonly virtualPropertyService: Z2mVirtualPropertyService,
		private readonly configDrivenConverter: ConfigDrivenConverter,
		private readonly deviceMapper: Z2mDeviceMapperService,
		@Optional() private readonly sampleSources?: ZigbeeSampleSourcesService,
		@Optional() private readonly nativeClimate?: ZigbeeNativeClimateAdapterService,
	) {}

	captureNativeClimateUnit(device: DeviceEntity): Promise<NativeClimateUnit | null> {
		return this.nativeClimate?.capture(device) ?? Promise.resolve(null);
	}

	getType(): string {
		return DEVICES_ZIGBEE2MQTT_TYPE;
	}

	/** One message per channel, sent one after another. */
	getCommandTimeoutMs(commandCount: number): number {
		return sequentialCommandTimeoutMs(Z2M_PUBLISH_TIMEOUT_MS, commandCount);
	}

	/**
	 * Ask Zigbee2MQTT to read the property from the device (`<device>/get`). The request is sent only after
	 * every pending command to the device was acknowledged or timed out, so the answer is not an echo.
	 * Properties without a plain Zigbee2MQTT field (virtual commands, composite colour) are not read.
	 */
	async requestPropertyRead({ device, channel, property, dispatching }: PropertyReadRequest): Promise<boolean> {
		if (
			!(device instanceof Zigbee2mqttDeviceEntity) ||
			!(channel instanceof Zigbee2mqttChannelEntity) ||
			!(property instanceof Zigbee2mqttChannelPropertyEntity) ||
			!device.enabled ||
			property.identifier.startsWith('fb_virtual_')
		)
			return false;
		const field = this.deviceMapper.getPropertySampleMapping(property, channel).field;
		if (!field || field === 'color') return false;
		const adapter = this.zigbee2mqttService.getActiveAdapter();
		const friendlyName = device.identifier;
		const current = (): boolean => this.zigbee2mqttService.getActiveAdapter() === adapter && adapter.isConnected();
		// A command may be queued between the end of a wait and this method resuming: check again without
		// yielding, then mark and send the read in the same step, before any other command can run.
		while (adapter.hasPendingCommands(friendlyName)) {
			await adapter.whenCommandsAcknowledged(friendlyName);
			if (!current()) return false;
		}
		if (!current()) return false;
		dispatching();
		return adapter.requestState(friendlyName, [field]);
	}

	async process({ device, channel, property, value }: IZigbee2mqttDevicePropertyData): Promise<boolean> {
		return this.processBatch([{ device, channel, property, value }]);
	}

	async prepareCompositeBatch(updates: Array<IDevicePropertyData>): Promise<PreparedCompositeDeviceBatch | null> {
		if (!this.sampleSources || updates.length === 0) return null;
		const adapter = this.zigbee2mqttService.getActiveAdapter();
		const exact: IZigbee2mqttDevicePropertyData[] = [];
		const groups = new Map<
			string,
			{
				device: Zigbee2mqttDeviceEntity;
				channel: Zigbee2mqttChannelEntity;
				properties: Array<{ property: Zigbee2mqttChannelPropertyEntity; value: string | number | boolean }>;
			}
		>();
		for (const update of updates) {
			const { device, channel, property, value } = update;
			if (
				!(device instanceof Zigbee2mqttDeviceEntity) ||
				!(channel instanceof Zigbee2mqttChannelEntity) ||
				!(property instanceof Zigbee2mqttChannelPropertyEntity) ||
				!device.enabled ||
				!device.identifier
			)
				return null;
			const owner = typeof channel.device === 'string' ? channel.device : channel.device?.id;
			const parent = typeof property.channel === 'string' ? property.channel : property.channel?.id;
			if (owner !== device.id || parent !== channel.id) return null;
			exact.push(Object.freeze({ device, channel, property, value }));
			const key = `${device.id}|${channel.id}`;
			const group = groups.get(key) ?? { device, channel, properties: [] };
			group.properties.push({ property, value });
			groups.set(key, group);
		}
		const prepared: Array<{ friendlyName: string; payload: Z2mSetPayload; isCurrent(): boolean }> = [];
		for (const { device, channel, properties } of groups.values()) {
			const friendlyName = device.identifier;
			const identityGuard = adapter.getSourceIdentityGuard(friendlyName);
			const mappingTag = sourceFingerprint(
				properties.map(({ property }) => this.deviceMapper.getPropertySampleMapping(property, channel)),
			);
			const { payload, complete } = this.buildPayload(channel, properties);
			if (!complete || !Object.keys(payload).length) return null;
			const source = await this.sampleSources.prepareDispatch(
				device.id,
				friendlyName,
				properties.map(({ property }) => property.id),
			);
			const isCurrent = (): boolean =>
				source.bound &&
				source.isCurrent() &&
				identityGuard() &&
				device.identifier === friendlyName &&
				this.zigbee2mqttService.getActiveAdapter() === adapter &&
				adapter.isConnected() &&
				mappingTag ===
					sourceFingerprint(
						properties.map(({ property }) => this.deviceMapper.getPropertySampleMapping(property, channel)),
					);
			if (!source.allowed || !isCurrent()) return null;
			prepared.push({ friendlyName, payload, isCurrent });
		}
		const isCurrent = (): boolean => prepared.every((command) => command.isCurrent());
		return {
			updates: Object.freeze(exact),
			isCurrent,
			dispatch: async (isAdmitted: () => boolean = () => true): Promise<boolean> => {
				const guard = (): boolean => isCurrent() && isAdmitted();
				const messages = this.messages(updates.length);
				for (const { friendlyName, payload } of prepared) {
					if (!guard()) return false;
					if (!(await messages.send((timeoutMs) => adapter.publishCommand(friendlyName, payload, guard, timeoutMs))))
						return false;
				}
				return true;
			},
		};
	}

	async processBatch(updates: Array<IZigbee2mqttDevicePropertyData>): Promise<boolean> {
		if (updates.length === 0) {
			return true;
		}

		// Check if adapter is connected
		const adapter = this.zigbee2mqttService.getActiveAdapter();

		if (!adapter.isConnected()) {
			this.logger.warn('Not connected to Zigbee2MQTT, cannot send command');
			return false;
		}

		// Group updates by device first, then by channel
		const byDevice = new Map<
			string,
			{
				device: Zigbee2mqttDeviceEntity;
				channels: Map<
					string,
					{
						channel: Zigbee2mqttChannelEntity;
						props: Map<string, { property: Zigbee2mqttChannelPropertyEntity; value: string | number | boolean }>;
					}
				>;
			}
		>();

		let invalid = false;

		for (const update of updates) {
			const device = update.device;

			if (!(device instanceof Zigbee2mqttDeviceEntity)) {
				this.logger.error('Invalid device type provided');
				invalid = true;
				continue;
			}

			const deviceKey = device.id;
			let deviceEntry = byDevice.get(deviceKey);

			if (!deviceEntry) {
				deviceEntry = {
					device,
					channels: new Map(),
				};
				byDevice.set(deviceKey, deviceEntry);
			}

			const channelKey = update.channel.id;
			let channelEntry = deviceEntry.channels.get(channelKey);

			if (!channelEntry) {
				channelEntry = {
					channel: update.channel,
					props: new Map(),
				};
				deviceEntry.channels.set(channelKey, channelEntry);
			}

			channelEntry.props.set(update.property.id, { property: update.property, value: update.value });
		}

		const results: boolean[] = [];
		const messages = this.messages(updates.length);

		// Process each device's updates
		for (const { device, channels } of byDevice.values()) {
			// Check if device is enabled
			if (!device.enabled) {
				results.push(false);
				continue;
			}

			// Device identifier = friendly_name (used for Z2M topic routing)
			const friendlyName = device.identifier;

			// Process each channel's updates for this device
			for (const { channel, props } of channels.values()) {
				try {
					const success = await this.executeCommand(
						adapter,
						device,
						channel,
						Array.from(props.values()),
						friendlyName,
						messages,
					);
					results.push(success);
				} catch (error) {
					this.logger.error('Error processing command', {
						message: error instanceof Error ? error.message : String(error),
					});
					results.push(false);
				}
			}
		}

		return !invalid && results.length > 0 && results.every((r) => r === true);
	}

	private messages(commandCount: number): SequentialRequests {
		return new SequentialRequests(Z2M_PUBLISH_TIMEOUT_MS, this.getCommandTimeoutMs(commandCount));
	}

	/**
	 * Execute command via the active adapter
	 */
	private async executeCommand(
		adapter: Z2mBaseClientAdapter,
		device: Zigbee2mqttDeviceEntity,
		channel: Zigbee2mqttChannelEntity,
		propertyUpdates: Array<{ property: Zigbee2mqttChannelPropertyEntity; value: string | number | boolean }>,
		friendlyName: string,
		messages: SequentialRequests,
	): Promise<boolean> {
		const identityGuard = adapter.getSourceIdentityGuard(friendlyName);
		const mappingTag = sourceFingerprint(
			propertyUpdates.map(({ property }) => this.deviceMapper.getPropertySampleMapping(property, channel)),
		);
		const { payload, complete } = this.buildPayload(channel, propertyUpdates);
		const source = await this.sampleSources?.prepareDispatch(
			device.id,
			friendlyName,
			propertyUpdates.map(({ property }) => property.id),
			{ allowUnbound: true },
		);
		const isCurrent = (): boolean =>
			this.zigbee2mqttService.getActiveAdapter() === adapter &&
			adapter.isConnected() &&
			(source?.isCurrent() ?? true) &&
			(!source?.bound || identityGuard()) &&
			mappingTag ===
				sourceFingerprint(
					propertyUpdates.map(({ property }) => this.deviceMapper.getPropertySampleMapping(property, channel)),
				);
		if (!isCurrent()) return false;

		// Half of a command must not reach the device when the whole of it is reported as failed.
		if (!complete || Object.keys(payload).length === 0) {
			this.logger.warn(`The command to ${friendlyName} has no complete Zigbee2MQTT form and was not sent`);

			return false;
		}

		this.logger.log(`Sending command to ${friendlyName}: ${JSON.stringify(payload)}`);

		const success = await messages.send((timeoutMs) =>
			adapter.publishCommand(friendlyName, payload, isCurrent, timeoutMs),
		);

		if (!success) {
			this.logger.warn(`Failed to send command to ${friendlyName}`);
		}

		return success;
	}

	/** `complete` is false when a property has no Zigbee2MQTT form and is therefore missing in the payload. */
	private buildPayload(
		channel: Zigbee2mqttChannelEntity,
		propertyUpdates: readonly { property: Zigbee2mqttChannelPropertyEntity; value: string | number | boolean }[],
	): { payload: Z2mSetPayload; complete: boolean } {
		// Build Z2M set payload
		const payload: Z2mSetPayload = {};
		let complete = true;

		// Track color components for batching into a single color object
		let colorHue: number | undefined;
		let colorSaturation: number | undefined;

		for (const { property, value } of propertyUpdates) {
			// Check if this is a virtual command property
			if (property.identifier.startsWith('fb_virtual_')) {
				// Extract property category from identifier (e.g., fb_virtual_command -> COMMAND)
				const categoryStr = property.identifier.replace('fb_virtual_', '').toUpperCase();
				const propertyCategory = PropertyCategory[categoryStr as keyof typeof PropertyCategory];

				if (propertyCategory) {
					// Get command translation
					const translation = this.virtualPropertyService.getCommandTranslation(
						channel.category,
						propertyCategory,
						value,
					);

					if (translation) {
						payload[translation.targetProperty] = translation.translatedValue;
						continue;
					} else {
						this.logger.warn(`No translation found for virtual command: ${property.identifier}=${value}`);
					}
				}
				// Skip virtual properties we can't translate
				complete = false;
				continue;
			}

			// Handle color properties - collect them for batching
			if (property.category === PropertyCategory.HUE) {
				colorHue = this.coerceNumber(value, 0, 360);
				continue;
			}
			if (property.category === PropertyCategory.SATURATION) {
				colorSaturation = this.coerceNumber(value, 0, 100);
				continue;
			}

			// First try device-specific transformer (registered during adoption from YAML mappings)
			const deviceSpecificTransform = this.deviceMapper.transformWriteValue(property.id, value);

			let z2mProperty: string;
			let convertedValue: string | number | boolean | Record<string, unknown>;

			if (deviceSpecificTransform) {
				// Use the device-specific transformer (e.g., for IKEA air purifier fan mode)
				z2mProperty = deviceSpecificTransform.z2mProperty;
				const transformedValue = deviceSpecificTransform.transformedValue;
				convertedValue =
					typeof transformedValue === 'object' && transformedValue !== null
						? (transformedValue as Record<string, unknown>)
						: (transformedValue as string | number | boolean);
			} else {
				// Fall back to generic write mapping from YAML
				const writeMapping = this.configDrivenConverter.getWriteMapping(channel.category, property.category);

				if (writeMapping) {
					// Use the mapping's z2mProperty and apply the write transformer
					z2mProperty = writeMapping.z2mProperty;
					const transformedValue = writeMapping.transformer.write(value);
					convertedValue =
						typeof transformedValue === 'object' && transformedValue !== null
							? (transformedValue as Record<string, unknown>)
							: (transformedValue as string | number | boolean);
				} else {
					this.logger.warn(
						`No write mapping found for channel=${channel.category} property=${property.category} (${property.identifier}), skipping`,
					);
					complete = false;
					continue;
				}
			}

			payload[z2mProperty] = convertedValue;
		}

		// Build color object if any color components were set
		if (colorHue !== undefined || colorSaturation !== undefined) {
			const colorPayload: Record<string, number> = {};
			if (colorHue !== undefined) {
				colorPayload.hue = colorHue;
			}
			if (colorSaturation !== undefined) {
				colorPayload.saturation = colorSaturation;
			}
			payload.color = colorPayload;
		}

		return { payload, complete };
	}

	/**
	 * Coerce value to number within range
	 */
	private coerceNumber(value: string | number | boolean, min: number, max: number): number {
		let numValue: number;

		if (typeof value === 'number') {
			numValue = value;
		} else if (typeof value === 'boolean') {
			numValue = value ? max : min;
		} else {
			numValue = parseFloat(String(value));
			if (isNaN(numValue)) {
				numValue = min;
			}
		}

		return Math.max(min, Math.min(max, Math.round(numValue)));
	}
}
