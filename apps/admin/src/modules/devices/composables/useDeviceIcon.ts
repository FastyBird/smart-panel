import { computed } from 'vue';

import { injectStoresManager } from '../../../common';
import { DevicesModuleDeviceCategory } from '../../../openapi.constants';
import type { IDevice } from '../store/devices.store.types';
import { devicesStoreKey } from '../store/keys';

import type { IUseDeviceIcon } from './types';

const DEVICE_CATEGORY_ICONS: Record<DevicesModuleDeviceCategory, string> = {
	[DevicesModuleDeviceCategory.generic]: 'mdi:devices',
	[DevicesModuleDeviceCategory.air_conditioner]: 'mdi:air-conditioner',
	[DevicesModuleDeviceCategory.air_dehumidifier]: 'mdi:water-off-outline',
	[DevicesModuleDeviceCategory.air_humidifier]: 'mdi:air-humidifier',
	[DevicesModuleDeviceCategory.air_purifier]: 'mdi:air-purifier',
	[DevicesModuleDeviceCategory.av_receiver]: 'mdi:audio-video',
	[DevicesModuleDeviceCategory.alarm]: 'mdi:shield-home-outline',
	[DevicesModuleDeviceCategory.camera]: 'mdi:cctv',
	[DevicesModuleDeviceCategory.display]: 'mdi:tablet-dashboard',
	[DevicesModuleDeviceCategory.door]: 'mdi:door',
	[DevicesModuleDeviceCategory.doorbell]: 'mdi:doorbell',
	[DevicesModuleDeviceCategory.fan]: 'mdi:fan',
	[DevicesModuleDeviceCategory.game_console]: 'mdi:gamepad-variant-outline',
	[DevicesModuleDeviceCategory.heating_unit]: 'mdi:radiator',
	[DevicesModuleDeviceCategory.input_controller]: 'mdi:gesture-tap-button',
	[DevicesModuleDeviceCategory.lighting]: 'mdi:lightbulb-outline',
	[DevicesModuleDeviceCategory.lock]: 'mdi:lock-outline',
	[DevicesModuleDeviceCategory.media]: 'mdi:play-circle-outline',
	[DevicesModuleDeviceCategory.outlet]: 'mdi:power-socket-eu',
	[DevicesModuleDeviceCategory.projector]: 'mdi:projector',
	[DevicesModuleDeviceCategory.pump]: 'mdi:pump',
	[DevicesModuleDeviceCategory.robot_vacuum]: 'mdi:robot-vacuum',
	[DevicesModuleDeviceCategory.sensor]: 'mdi:gauge',
	[DevicesModuleDeviceCategory.set_top_box]: 'mdi:set-top-box',
	[DevicesModuleDeviceCategory.speaker]: 'mdi:speaker',
	[DevicesModuleDeviceCategory.sprinkler]: 'mdi:sprinkler',
	[DevicesModuleDeviceCategory.streaming_service]: 'mdi:cast',
	[DevicesModuleDeviceCategory.switcher]: 'mdi:light-switch',
	[DevicesModuleDeviceCategory.television]: 'mdi:television',
	[DevicesModuleDeviceCategory.terminal]: 'mdi:console',
	[DevicesModuleDeviceCategory.thermostat]: 'mdi:thermostat',
	[DevicesModuleDeviceCategory.valve]: 'mdi:pipe-valve',
	[DevicesModuleDeviceCategory.water_heater]: 'mdi:water-boiler',
	[DevicesModuleDeviceCategory.window_covering]: 'mdi:blinds-horizontal',
};

/** The icon of a device category, for a list that has the devices at hand */
export const getDeviceCategoryIcon = (category: DevicesModuleDeviceCategory): string => DEVICE_CATEGORY_ICONS[category] ?? 'mdi:devices';

interface IUseDeviceIconProps {
	id: IDevice['id'];
}

export const useDeviceIcon = ({ id }: IUseDeviceIconProps): IUseDeviceIcon => {
	const storesManager = injectStoresManager();

	const devicesStore = storesManager.getStore(devicesStoreKey);

	const icon = computed<string>((): string => {
		const device = devicesStore.findById(id);

		return device ? getDeviceCategoryIcon(device.category) : 'mdi:devices';
	});

	return {
		icon,
	};
};
