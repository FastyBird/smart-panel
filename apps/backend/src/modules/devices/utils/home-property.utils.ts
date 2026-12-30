import { ChannelCategory, DeviceCategory, PermissionType, PropertyCategory } from '../devices.constants';
import type { ChannelEntity, ChannelPropertyEntity, DeviceEntity } from '../entities/devices.entity';
import type { PlatformRegistryService } from '../services/platform.registry.service';

import { permissionSatisfied } from './property-permissions.utils';

// A source can invalidate its lease earlier, for example on token rotation or disconnect.
export const DISPLAY_HOME_SAMPLE_MAX_AGE_MS = 30_000;

// The public surface of a display is narrower than its Devices inventory. In particular diagnostics,
// device information and microphone settings stay private even with a successful hardware probe.
export const DISPLAY_HOME_CHANNELS = [
	ChannelCategory.SCREEN,
	ChannelCategory.SPEAKER,
	ChannelCategory.INDICATOR,
	ChannelCategory.ILLUMINANCE,
	ChannelCategory.PROXIMITY,
	ChannelCategory.BATTERY,
	ChannelCategory.BUTTON,
];

export function isHomeChannel(device: DeviceEntity, channel: ChannelEntity): boolean {
	return device.category !== DeviceCategory.DISPLAY || DISPLAY_HOME_CHANNELS.includes(channel.category);
}

export function isDisplayReading(channel: ChannelEntity, property: ChannelPropertyEntity): boolean {
	return (
		DISPLAY_HOME_CHANNELS.includes(channel.category) &&
		property.category !== PropertyCategory.EVENT &&
		permissionSatisfied(PermissionType.READ_ONLY, new Set(property.permissions))
	);
}

/** Catalogue permissions survive disconnect and temporary permission loss. Only offer live controls. */
export async function isDisplayControl(
	platforms: PlatformRegistryService,
	device: DeviceEntity,
	channel: ChannelEntity,
	property: ChannelPropertyEntity,
): Promise<boolean> {
	if (
		!device.enabled ||
		device.hidden ||
		!isHomeChannel(device, channel) ||
		!permissionSatisfied(PermissionType.WRITE_ONLY, new Set(property.permissions))
	)
		return false;
	try {
		return (await platforms?.get(device)?.canWriteProperty?.(device, channel, property)) === true;
	} catch {
		// Discovery fails closed for this target without suppressing the rest of the home.
		return false;
	}
}
