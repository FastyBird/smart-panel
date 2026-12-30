import { ChildEntity } from 'typeorm';

import { ChannelEntity, ChannelPropertyEntity, DeviceEntity } from '../../../modules/devices/entities/devices.entity';
import { MANAGED_DEVICE_OWNER } from '../../../modules/devices/services/managed-device-owner';
import { DEVICES_DISPLAY_TYPE, DISPLAY_DEVICE_OWNER } from '../devices-display.constants';

/** The existing UNIQUE(identifier, type) identifies one registration by DisplayEntity.id. */
@ChildEntity(DEVICES_DISPLAY_TYPE)
export class DisplayDeviceEntity extends DeviceEntity {
	static readonly [MANAGED_DEVICE_OWNER] = DISPLAY_DEVICE_OWNER;

	get type(): string {
		return DEVICES_DISPLAY_TYPE;
	}
}

@ChildEntity(DEVICES_DISPLAY_TYPE)
export class DisplayChannelEntity extends ChannelEntity {
	static readonly [MANAGED_DEVICE_OWNER] = DISPLAY_DEVICE_OWNER;

	get type(): string {
		return DEVICES_DISPLAY_TYPE;
	}
}

@ChildEntity(DEVICES_DISPLAY_TYPE)
export class DisplayChannelPropertyEntity extends ChannelPropertyEntity {
	static readonly [MANAGED_DEVICE_OWNER] = DISPLAY_DEVICE_OWNER;

	get strictCommandValues(): boolean {
		return true;
	}

	get type(): string {
		return DEVICES_DISPLAY_TYPE;
	}
}
