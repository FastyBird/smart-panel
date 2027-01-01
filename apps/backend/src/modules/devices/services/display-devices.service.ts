import { DataSource, SelectQueryBuilder } from 'typeorm';

import { Injectable } from '@nestjs/common';

import { DEVICES_VIRTUAL_PLUGIN_NAME } from '../../../plugins/devices-virtual/devices-virtual.constants';
import {
	VirtualChannelPropertyEntity,
	VirtualDeviceEntity,
} from '../../../plugins/devices-virtual/entities/devices-virtual.entity';
import { VirtualDewPointConfigEntity } from '../../../plugins/devices-virtual/entities/virtual-dew-point.entity';
import { VirtualTransformConfigEntity } from '../../../plugins/devices-virtual/entities/virtual-transform.entity';
import { transformContractErrors } from '../../../plugins/devices-virtual/services/virtual-transform-contract.utils';
import { ConfigService } from '../../config/services/config.service';
import type { DisplayContentScope } from '../../dashboard/services/display-content-scope';
import { ChannelCategory, DEVICES_MODULE_NAME, PermissionType, PropertyCategory } from '../devices.constants';
import { ChannelPropertyEntity, DeviceEntity } from '../entities/devices.entity';
import { resolvePropertyUnit } from '../utils/property-metadata.utils';
import { permissionSatisfied } from '../utils/property-permissions.utils';

import { DeviceConnectionStateService } from './device-connection-state.service';
import { DeviceValidationResult, DeviceValidationService } from './device-validation.service';
import { DisplayDevices, displayDevice } from './display-devices';
import { PropertyValueSourceRegistryService } from './property-value-source.registry.service';
import { PropertyValueService } from './property-value.service';

// Match the catalog's small hydration batches. Bound each independent fan-out, including cold value lookups.
export const DISPLAY_DEVICE_BATCH_SIZE = 8;
export const DISPLAY_DEVICE_BATCH_ROW_LIMIT = 500;
const MASTER_DEVICE_LIMIT = 500;

async function bounded<T>(query: SelectQueryBuilder<T>): Promise<T[]> {
	const { entities, raw } = await query
		.callListeners(false)
		.limit(DISPLAY_DEVICE_BATCH_ROW_LIMIT + 1)
		.getRawAndEntities();
	if (raw.length > DISPLAY_DEVICE_BATCH_ROW_LIMIT) throw new RangeError('Display device batch exceeds row limit');
	return entities;
}

type MeasurementProperty = ChannelPropertyEntity & {
	measurementQuantity?: string;
	dewPoint?: VirtualDewPointConfigEntity;
	transform?: VirtualTransformConfigEntity;
};

/** The same unit and quantity rules as the per-property subscribers, with both contracts joined by output ID. */
function measurement(property: MeasurementProperty) {
	const { dewPoint, transform } = property;
	property.unit = resolvePropertyUnit(property);
	if (!(property instanceof VirtualChannelPropertyEntity) || !property.isDerived) return;
	if (dewPoint) {
		property.unit = '°C';
		property.measurementQuantity = 'dew_point';
	} else if (
		transform &&
		transformContractErrors(transform, property, null).every((error) => error === 'operator_unavailable')
	) {
		property.unit = transform.unit;
		property.measurementQuantity = transform.quantity;
	}
}

/** Temperature channels may also carry derived quantities. Master always reports ambient Celsius. */
function ambientCelsius(property: MeasurementProperty): number | null {
	const { measurementQuantity, unit, value: state } = property;
	if (measurementQuantity != null && measurementQuantity !== 'temperature') return null;
	if (typeof state?.value !== 'number' || !Number.isFinite(state.value) || state.producer?.quality === 'unavailable') {
		return null;
	}
	switch (unit?.trim().toLowerCase()) {
		case '°c':
		case 'c':
		case 'celsius':
			return state.value;
		case '°f':
		case 'f':
		case 'fahrenheit':
			return ((state.value - 32) / 9) * 5;
		default:
			return null;
	}
}

function canReadValue(property: ChannelPropertyEntity): boolean {
	return permissionSatisfied(PermissionType.READ_ONLY, new Set(property.permissions));
}

function acceptsInput(property: ChannelPropertyEntity): boolean {
	// Match ChannelInputOccurrencesService. Writable state is not an input occurrence grant.
	return property.permissions.some((p) => p === PermissionType.EVENT_ONLY || p === PermissionType.READ_ONLY);
}

function observable(
	property: ChannelPropertyEntity,
	active: (device: DeviceEntity) => boolean,
	permitted: (property: ChannelPropertyEntity) => boolean,
): boolean {
	if (!permitted(property)) return false;
	if (!(property instanceof VirtualChannelPropertyEntity) || !property.isProjecting) return true;
	const source = property.sourceProperty;
	if (!source || typeof source.channel !== 'object') return false;
	const owner = source.channel?.device;
	return !!owner && typeof owner !== 'string' && active(owner) && permitted(source);
}

/** Live routing only. Source IDs invalidate a projection but never admit source observations. */
export interface DisplayDeviceWatch {
	readable: Set<string>;
	inputs: Set<string>;
	dependencies: Set<string>;
}

@Injectable()
export class DisplayDevicesService {
	constructor(
		private readonly db: DataSource,
		private readonly config: ConfigService,
		private readonly validation: DeviceValidationService,
		private readonly connections: DeviceConnectionStateService,
		private readonly values: PropertyValueService,
		private readonly sources: PropertyValueSourceRegistryService,
	) {}

	/** Server selection only. The caller binds the authenticated assignment and revision across the whole read. */
	async read(
		deviceIds: Readonly<DisplayContentScope['deviceIds']>,
		watch?: DisplayDeviceWatch,
	): Promise<DisplayDevices> {
		const ids = [...new Set(deviceIds)];
		if (!Array.isArray(deviceIds) || ids.some((id) => typeof id !== 'string' || !id)) {
			throw new TypeError('Expected resolved display device IDs');
		}
		ids.sort();
		const devices: DisplayDevices['devices'] = [];
		const results: DeviceValidationResult[] = [];
		if (ids.length && this.config.getModuleConfig(DEVICES_MODULE_NAME).enabled === true) {
			for (let i = 0; i < ids.length; i += DISPLAY_DEVICE_BATCH_SIZE) {
				const batch = await this.load(ids.slice(i, i + DISPLAY_DEVICE_BATCH_SIZE), false, watch);
				for (const device of batch) {
					results.push(this.validate(device));
					devices.push(displayDevice(device));
				}
			}
		}

		return {
			devices,
			validation: { devices: results, summary: this.validation.calculateSummary(results) },
			unavailableCount: ids.length - devices.length,
		};
	}

	private selected(ids: string[]) {
		return this.db
			.createQueryBuilder(DeviceEntity, 'device')
			.select('device.id')
			.where('device.id IN (:...ids)', { ids })
			.andWhere('device.hidden = :hidden AND device.enabled = :enabled', { hidden: false, enabled: true })
			.orderBy('device.id');
	}

	/** Master needs counts and reported room temperatures, never other rooms' controls or full graphs. */
	async readMaster(roomIds: string[]) {
		const rooms = new Map(
			roomIds.map((spaceId) => [
				spaceId,
				{ spaceId, totalDevices: 0, onlineDevices: 0, temperature: null as number | null },
			]),
		);
		const summary = { totalDevices: 0, onlineDevices: 0, rooms: [...rooms.values()] };
		if (!this.config.getModuleConfig(DEVICES_MODULE_NAME).enabled) return summary;
		const ids = await this.masterDeviceIds();
		for (let i = 0; i < ids.length; i += DISPLAY_DEVICE_BATCH_SIZE) {
			const batch = await this.load(ids.slice(i, i + DISPLAY_DEVICE_BATCH_SIZE), true);
			for (const device of batch) {
				summary.totalDevices++;
				if (device.status.online) summary.onlineDevices++;
				const room = rooms.get(device.roomId);
				if (!room) continue;
				room.totalDevices++;
				if (!device.status.online) continue;
				room.onlineDevices++;
				for (const channel of device.channels) {
					for (const property of channel.properties) {
						room.temperature ??= ambientCelsius(property);
					}
				}
			}
		}
		return summary;
	}

	private isActive(device: DeviceEntity, enabled: Map<string, boolean>): boolean {
		if (!device.enabled) return false;
		// Built-in device integrations use their discriminator plus "-plugin", except Virtual.
		const plugin = device instanceof VirtualDeviceEntity ? DEVICES_VIRTUAL_PLUGIN_NAME : device.type + '-plugin';
		if (!enabled.has(plugin)) enabled.set(plugin, this.config.getPluginConfig(plugin).enabled === true);
		return enabled.get(plugin) === true;
	}

	private async masterDeviceIds(): Promise<string[]> {
		// Check integration membership in bounded pages before loading any channels or live state.
		const enabled = new Map<string, boolean>();
		const ids: string[] = [];
		let after: string | undefined;
		while (true) {
			const query = this.db
				.createQueryBuilder(DeviceEntity, 'device')
				.select(['device.id', 'device.type', 'device.enabled'])
				.where('device.hidden = :hidden AND device.enabled = :enabled', { hidden: false, enabled: true })
				.orderBy('device.id')
				.callListeners(false)
				.limit(MASTER_DEVICE_LIMIT + 1);
			if (after) query.andWhere('device.id > :after', { after });
			const page = await query.getMany();
			for (const device of page) {
				if (!this.isActive(device, enabled)) continue;
				if (ids.length === MASTER_DEVICE_LIMIT) throw new RangeError('Master summary exceeds device limit');
				ids.push(device.id);
			}
			if (page.length <= MASTER_DEVICE_LIMIT) return ids;
			after = page[page.length - 1].id;
		}
	}

	private structure(ids: string[], summary: boolean) {
		// Select the discriminators for provider-specific behavior, never device credentials or eager relations.
		const graph = this.selected(ids)
			.addSelect([
				'device.type',
				'device.name',
				'device.identifier',
				'device.category',
				'device.description',
				'device.roomId',
				'device.enabled',
				'device.hidden',
				'device.createdAt',
				'device.updatedAt',
			])
			.leftJoinAndSelect('device.channels', 'channel', summary ? 'channel.category = :temperatureChannel' : undefined, {
				temperatureChannel: ChannelCategory.TEMPERATURE,
			})
			.leftJoinAndSelect(
				'channel.properties',
				'property',
				summary ? 'property.category = :temperatureProperty' : undefined,
				{ temperatureProperty: PropertyCategory.TEMPERATURE },
			)
			.addOrderBy('channel.id')
			.addOrderBy('property.id');
		if (this.db.hasMetadata(VirtualDeviceEntity)) graph.addSelect('device.mode');
		if (this.db.hasMetadata(VirtualChannelPropertyEntity)) {
			// A virtual device can legitimately replace a hidden physical one. Recheck access
			// to the backing series without loading the source's controls or exposing its IDs.
			graph
				.leftJoin('property.sourceProperty', 'source')
				.leftJoin('source.channel', 'sourceChannel')
				.leftJoin('sourceChannel.device', 'sourceDevice')
				.addSelect([
					'source.id',
					'source.type',
					'source.permissions',
					'sourceChannel.id',
					'sourceDevice.id',
					'sourceDevice.type',
					'sourceDevice.enabled',
				]);
		}
		if (this.db.hasMetadata(VirtualDewPointConfigEntity)) {
			graph.leftJoinAndMapOne(
				'property.dewPoint',
				VirtualDewPointConfigEntity,
				'dew',
				'dew.outputPropertyId = property.id',
			);
		}
		if (this.db.hasMetadata(VirtualTransformConfigEntity)) {
			graph.leftJoinAndMapOne(
				'property.transform',
				VirtualTransformConfigEntity,
				'transform',
				'transform.outputPropertyId = property.id',
			);
		}
		return bounded(graph);
	}

	/** A ring can arrive before a stream is ready. Check its inputs without reading any values. */
	async doorbellInputs(ids: string[]) {
		const enabled = new Map<string, boolean>();
		const active = (device: DeviceEntity) => this.isActive(device, enabled);
		const inputs = new Map<string, { deviceId: string; channelId: string }>();
		for (let i = 0; i < ids.length; i += DISPLAY_DEVICE_BATCH_SIZE) {
			for (const device of await this.structure(ids.slice(i, i + DISPLAY_DEVICE_BATCH_SIZE), false)) {
				if (!active(device)) continue;
				for (const channel of device.channels) {
					if (channel.category !== ChannelCategory.DOORBELL) continue;
					for (const property of channel.properties) {
						if (observable(property, active, acceptsInput))
							inputs.set(property.id, { deviceId: device.id, channelId: channel.id });
					}
				}
			}
		}
		return inputs;
	}

	private async load(ids: string[], summary = false, watch?: DisplayDeviceWatch) {
		const enabled = new Map<string, boolean>();
		const active = (device: DeviceEntity) => this.isActive(device, enabled);
		const devices = (await this.structure(ids, summary)).filter(active);
		if (!devices.length) return [];

		if (!summary) await this.attachControlsAndZones(devices);
		const readable: ChannelPropertyEntity[] = [];
		for (const device of devices) {
			for (const channel of device.channels) {
				channel.device = device;
				for (const property of channel.properties) {
					property.channel = channel;
					measurement(property);
					property.value = null;
					if (watch && property instanceof VirtualChannelPropertyEntity && property.isProjecting) {
						const source = property.sourceProperty;
						if (source && typeof source.channel === 'object' && source.channel) {
							watch.dependencies.add(source.id);
							watch.dependencies.add(source.channel.id);
							const owner = source.channel.device;
							if (owner) watch.dependencies.add(typeof owner === 'string' ? owner : owner.id);
						}
					}
					if (watch && observable(property, active, acceptsInput)) watch.inputs.add(property.id);
					if (observable(property, active, canReadValue)) {
						readable.push(property);
						watch?.readable.add(property.id);
					}
				}
			}
		}

		await this.attachState(devices, readable);
		return devices;
	}

	private async attachControlsAndZones(devices: DeviceEntity[]) {
		// Independent sets avoid multiplying properties by zones and by both levels of controls.
		const selected = devices.map(({ id }) => id);
		const zones = await bounded(this.selected(selected).leftJoinAndSelect('device.deviceZones', 'zone'));
		const controls = await bounded(
			this.selected(selected).leftJoinAndSelect('device.controls', 'control').addOrderBy('control.id'),
		);
		const channels = await bounded(
			this.selected(selected)
				.leftJoin('device.channels', 'channel')
				.addSelect('channel.id')
				.leftJoinAndSelect('channel.controls', 'control')
				.addOrderBy('channel.id')
				.addOrderBy('control.id'),
		);
		for (const [index, device] of devices.entries()) {
			if (zones[index]?.id !== device.id || controls[index]?.id !== device.id || channels[index]?.id !== device.id) {
				throw new Error('Display device selection changed during read');
			}
			device.deviceZones = zones[index].deviceZones;
			device.controls = controls[index].controls;
			const byChannel = new Map(channels[index].channels.map((channel) => [channel.id, channel.controls]));
			if (byChannel.size !== device.channels.length) throw new Error('Display channel set changed during read');
			for (const channel of device.channels) {
				if (!byChannel.has(channel.id)) throw new Error('Display channel changed during read');
				channel.controls = byChannel.get(channel.id);
			}
		}
	}

	private async attachState(devices: DeviceEntity[], readable: ChannelPropertyEntity[]) {
		const statuses = await this.connections.readLatestManyStrict(devices);
		for (const device of devices) {
			const status = statuses.get(device.id);
			if (!status) throw new Error('Incomplete display device status read');
			device.status = {
				online: status.online,
				status: status.status,
				lastChanged: status.lastChanged && new Date(status.lastChanged),
			};
		}
		const states = await this.values.readLatestManyStrict(readable);
		for (const property of readable) {
			const state = states.get(property.id);
			if (state === undefined) throw new Error('Incomplete display property value read');
			// A persisted value alone cannot replace a live runtime producer after restart.
			property.value = !state?.producer && this.sources.requiresLiveValue(property) ? null : state;
		}
	}

	private validate(device: DeviceEntity) {
		// Keep the original links for parent-scoped counts. Only the output may drop invalid references.
		const result = this.validation.validateDevice(device, { redactForeignParents: true });
		const owned = new Map(
			device.channels.map((channel) => [channel.id, new Set(channel.properties.map(({ id }) => id))]),
		);
		if (
			result.deviceId !== device.id ||
			result.issues.some(
				({ channelId, propertyId }) =>
					(channelId !== undefined && !owned.has(channelId)) ||
					(propertyId !== undefined && !owned.get(channelId)?.has(propertyId)),
			)
		)
			throw new Error('Invalid display validation reference');
		return result;
	}
}
