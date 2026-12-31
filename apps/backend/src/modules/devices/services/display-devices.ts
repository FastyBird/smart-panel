import type { BaseEntity } from '../../../common/entities/base.entity';
import {
	VirtualChannelPropertyEntity,
	VirtualDeviceEntity,
} from '../../../plugins/devices-virtual/entities/devices-virtual.entity';
import type { ChannelEntity, ChannelPropertyEntity, DeviceEntity } from '../entities/devices.entity';
import { clonePropertyValueState } from '../models/property-value-state.model';

import type { ValidationResponse } from './device-validation.service';

export interface DisplayDevices {
	devices: ReturnType<typeof displayDevice>[];
	validation: ValidationResponse;
	/** Selected IDs no longer eligible at hydration. Do not return their identities. */
	unavailableCount: number;
}

function identity({ id, createdAt, updatedAt }: BaseEntity) {
	return { id, createdAt, updatedAt };
}

function description(entity: DeviceEntity | ChannelEntity) {
	return {
		...identity(entity),
		type: entity.type,
		identifier: entity.identifier,
		name: entity.name,
		description: entity.description,
	};
}

function displayProperty(property: ChannelPropertyEntity, channel: string) {
	return {
		...identity(property),
		type: property.type,
		channel,
		category: property.category,
		name: property.name,
		identifier: property.identifier,
		permissions: property.permissions,
		dataType: property.dataType,
		unit: property.unit,
		format: property.format,
		invalid: property.invalid,
		step: property.step,
		value: property.value ? clonePropertyValueState(property.value) : null,
		...(property instanceof VirtualChannelPropertyEntity && {
			valueOrigin: property.valueOrigin,
			isLinked: property.isLinked,
			measurementQuantity: property.measurementQuantity,
		}),
	};
}

/** Neither plugin entities nor their relations are a display contract. Project only view and command inputs. */
export function displayDevice(device: DeviceEntity) {
	const channelIds = new Set(device.channels.map(({ id }) => id));
	return {
		...description(device),
		category: device.category,
		enabled: device.enabled,
		hidden: device.hidden,
		roomId: device.roomId,
		zoneIds: device.zoneIds.sort(),
		status: device.status,
		...(device instanceof VirtualDeviceEntity && { mode: device.mode }),
		controls: device.controls.map((control) => ({ ...identity(control), name: control.name, device: device.id })),
		channels: device.channels.map((channel) => ({
			...description(channel),
			category: channel.category,
			device: device.id,
			parent: channel.parentId !== channel.id && channelIds.has(channel.parentId) ? channel.parentId : null,
			controls: channel.controls.map((control) => ({ ...identity(control), name: control.name, channel: channel.id })),
			properties: channel.properties.map((property) => displayProperty(property, channel.id)),
		})),
	};
}
