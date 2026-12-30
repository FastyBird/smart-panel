import { computed } from 'vue';

import { injectStoresManager } from '../../../common';
import { DevicesModuleChannelCategory } from '../../../openapi.constants';
import type { IChannel } from '../store/channels.store.types';
import { channelsStoreKey } from '../store/keys';

import type { IUseChannelIcon } from './types';

const DEFAULT_ICON = 'mdi:chip';

const CHANNEL_CATEGORY_ICONS: Partial<Record<DevicesModuleChannelCategory, string>> = {
	[DevicesModuleChannelCategory.accelerometer]: 'mdi:axis-arrow',
	[DevicesModuleChannelCategory.air_particulate]: 'mdi:blur',
	[DevicesModuleChannelCategory.air_quality]: 'mdi:air-filter',
	[DevicesModuleChannelCategory.alarm]: 'mdi:shield-home-outline',
	[DevicesModuleChannelCategory.analog_input]: 'mdi:tune-vertical',
	[DevicesModuleChannelCategory.battery]: 'mdi:battery',
	[DevicesModuleChannelCategory.binary_input]: 'mdi:toggle-switch-outline',
	[DevicesModuleChannelCategory.button]: 'mdi:gesture-tap-button',
	[DevicesModuleChannelCategory.buzzer]: 'mdi:bullhorn-outline',
	[DevicesModuleChannelCategory.camera]: 'mdi:cctv',
	[DevicesModuleChannelCategory.carbon_dioxide]: 'mdi:molecule-co2',
	[DevicesModuleChannelCategory.carbon_monoxide]: 'mdi:molecule-co',
	[DevicesModuleChannelCategory.contact]: 'mdi:door-open',
	[DevicesModuleChannelCategory.cooler]: 'mdi:snowflake',
	[DevicesModuleChannelCategory.dehumidifier]: 'mdi:water-off-outline',
	[DevicesModuleChannelCategory.device_information]: 'mdi:information-outline',
	[DevicesModuleChannelCategory.diagnostic_temperature]: 'mdi:thermometer-lines',
	[DevicesModuleChannelCategory.door]: 'mdi:door',
	[DevicesModuleChannelCategory.doorbell]: 'mdi:doorbell',
	[DevicesModuleChannelCategory.electrical_energy]: 'mdi:chart-line',
	[DevicesModuleChannelCategory.electrical_generation]: 'mdi:solar-power-variant-outline',
	[DevicesModuleChannelCategory.electrical_power]: 'mdi:flash-outline',
	[DevicesModuleChannelCategory.fan]: 'mdi:fan',
	[DevicesModuleChannelCategory.filter]: 'mdi:air-filter',
	[DevicesModuleChannelCategory.flow]: 'mdi:waves-arrow-right',
	[DevicesModuleChannelCategory.gas]: 'mdi:gas-cylinder',
	[DevicesModuleChannelCategory.heater]: 'mdi:radiator',
	[DevicesModuleChannelCategory.humidifier]: 'mdi:air-humidifier',
	[DevicesModuleChannelCategory.humidity]: 'mdi:water-percent',
	[DevicesModuleChannelCategory.illuminance]: 'mdi:white-balance-sunny',
	[DevicesModuleChannelCategory.indicator]: 'mdi:led-outline',
	[DevicesModuleChannelCategory.leak]: 'mdi:water-alert-outline',
	[DevicesModuleChannelCategory.light]: 'mdi:lightbulb-outline',
	[DevicesModuleChannelCategory.lock]: 'mdi:lock-outline',
	[DevicesModuleChannelCategory.media_input]: 'mdi:import',
	[DevicesModuleChannelCategory.media_playback]: 'mdi:play-circle-outline',
	[DevicesModuleChannelCategory.microphone]: 'mdi:microphone-outline',
	[DevicesModuleChannelCategory.motion]: 'mdi:motion-sensor',
	[DevicesModuleChannelCategory.nitrogen_dioxide]: 'mdi:molecule',
	[DevicesModuleChannelCategory.object_detection]: 'mdi:account-search-outline',
	[DevicesModuleChannelCategory.occupancy]: 'mdi:account-outline',
	[DevicesModuleChannelCategory.outlet]: 'mdi:power-socket-eu',
	[DevicesModuleChannelCategory.ozone]: 'mdi:molecule',
	[DevicesModuleChannelCategory.pressure]: 'mdi:gauge',
	[DevicesModuleChannelCategory.projector]: 'mdi:projector',
	[DevicesModuleChannelCategory.proximity]: 'mdi:gesture',
	[DevicesModuleChannelCategory.robot_vacuum]: 'mdi:robot-vacuum',
	[DevicesModuleChannelCategory.screen]: 'mdi:monitor',
	[DevicesModuleChannelCategory.smoke]: 'mdi:smoke-detector-outline',
	[DevicesModuleChannelCategory.sound_detection]: 'mdi:ear-hearing',
	[DevicesModuleChannelCategory.speaker]: 'mdi:speaker',
	[DevicesModuleChannelCategory.sulphur_dioxide]: 'mdi:molecule',
	[DevicesModuleChannelCategory.switcher]: 'mdi:light-switch',
	[DevicesModuleChannelCategory.television]: 'mdi:television',
	[DevicesModuleChannelCategory.temperature]: 'mdi:thermometer',
	[DevicesModuleChannelCategory.thermostat]: 'mdi:thermostat',
	[DevicesModuleChannelCategory.valve]: 'mdi:pipe-valve',
	[DevicesModuleChannelCategory.volatile_organic_compounds]: 'mdi:molecule',
	[DevicesModuleChannelCategory.window_covering]: 'mdi:blinds-horizontal',
};

export const channelIcon = (category: DevicesModuleChannelCategory | null | undefined): string =>
	(category && CHANNEL_CATEGORY_ICONS[category]) || DEFAULT_ICON;

interface IUseChannelIconProps {
	id: IChannel['id'];
}

export const useChannelIcon = ({ id }: IUseChannelIconProps): IUseChannelIcon => {
	const storesManager = injectStoresManager();

	const channelsStore = storesManager.getStore(channelsStoreKey);

	const icon = computed<string>((): string => channelIcon(channelsStore.findById(id)?.category));

	return {
		icon,
	};
};
