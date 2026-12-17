import { Injectable } from '@nestjs/common';

import { ChannelCategory, PropertyCategory } from '../../../modules/devices/devices.constants';
import { ChannelEntity, ChannelPropertyEntity } from '../../../modules/devices/entities/devices.entity';
import { DeviceConnectionStateService } from '../../../modules/devices/services/device-connection-state.service';
import { PropertyMetadataService } from '../../../modules/devices/services/property-metadata.service';
import { PropertyValueService } from '../../../modules/devices/services/property-value.service';
import { SpaceOccupancyEntity } from '../entities/space-occupancy.entity';
import { OccupancyObservation, OccupancyStatus } from '../occupancy/space-occupancy.types';

import { SpaceStateReadService } from './space-state-read.service';

/** Only this `object_detection` type counts as presence; vehicles, animals, packages, faces and plates never do. */
const OCCUPANCY_OBJECT_TYPE = 'person';

/**
 * `object_type` is a classification the plugin writes once, so it is read from the current value, not as an aged
 * sample. A channel without a person type is no candidate, so a selected one reads as missing (unknown, never vacant).
 */
function isOccupancyChannel(channel: ChannelEntity): boolean {
	if (channel.category === ChannelCategory.MOTION || channel.category === ChannelCategory.OCCUPANCY) return true;
	if (channel.category !== ChannelCategory.OBJECT_DETECTION) return false;
	const objectType = (channel.properties ?? []).find((property) => property.category === PropertyCategory.OBJECT_TYPE);
	return objectType?.value?.value === OCCUPANCY_OBJECT_TYPE;
}

function channelLabel(channel: ChannelEntity): string {
	return (
		channel.name ??
		(channel.category === ChannelCategory.OBJECT_DETECTION
			? `${channel.category} (${OCCUPANCY_OBJECT_TYPE})`
			: channel.category)
	);
}

export interface OccupancySensor {
	propertyId: string;
	deviceId: string;
	label: string;
}

@Injectable()
export class SpaceOccupancyInputsService {
	constructor(
		private readonly reads: SpaceStateReadService,
		private readonly metadata: PropertyMetadataService,
		private readonly values: PropertyValueService,
		private readonly connectivity: DeviceConnectionStateService,
	) {}

	private async candidates(
		spaceId: string,
	): Promise<{ sensor: OccupancySensor; property: ChannelPropertyEntity; eventDriven: boolean }[]> {
		const devices = await this.reads.findDevicesBySpace(spaceId);
		return devices
			.filter((device) => device.enabled && !device.hidden)
			.flatMap((device) =>
				(device.channels ?? [])
					.filter((channel) => isOccupancyChannel(channel))
					.flatMap((channel) =>
						(channel.properties ?? [])
							.filter((property) => property.category === PropertyCategory.DETECTED)
							.map((property) => ({
								property,
								eventDriven: channel.category === ChannelCategory.OBJECT_DETECTION,
								sensor: {
									propertyId: property.id,
									deviceId: device.id,
									label: `${device.name} · ${channelLabel(channel)}`,
								},
							})),
					),
			);
	}

	async list(spaceId: string): Promise<OccupancySensor[]> {
		return (await this.candidates(spaceId)).map(({ sensor }) => sensor);
	}

	async capture(row: SpaceOccupancyEntity): Promise<OccupancyObservation> {
		const generation = this.metadata.getGeneration();
		const available = new Map((await this.candidates(row.spaceId)).map((item) => [item.sensor.propertyId, item]));
		const selected = row.sensorPropertyIds.map((id) => available.get(id));
		const read = () => {
			if (this.metadata.getGeneration() !== generation || !selected.length) return OccupancyStatus.UNKNOWN;
			const values = selected.map((item) => {
				if (!item || !this.connectivity.isCurrentlyOnline(item.sensor.deviceId)) return null;
				// A camera writes its detection only when it starts and ends, so a person in view or a quiet room
				// leaves an old sample that is still true. Its age does not count while the camera is online; the
				// online check above and the sample's quality still apply.
				const maxAgeMs = item.eventDriven ? Number.MAX_SAFE_INTEGER : row.maximumAgeSeconds * 1000;
				const sample = this.values.readQualifiedSampleSnapshot(item.property, maxAgeMs, new Date());
				if (!sample || sample.quality !== 'good') return null;
				return sample.value === true || sample.value === 1 || sample.value === 'true'
					? true
					: sample.value === false || sample.value === 0 || sample.value === 'false'
						? false
						: null;
			});
			return values.some((value) => value === true)
				? OccupancyStatus.OCCUPIED
				: values.every((value) => value === false)
					? OccupancyStatus.VACANT
					: OccupancyStatus.UNKNOWN;
		};
		const status = read();
		return { status, isCurrent: () => read() === status };
	}
}
