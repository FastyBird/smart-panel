import { computed } from 'vue';

import { injectStoresManager } from '../../../common';
import { DevicesModuleChannelPropertyCategory } from '../../../openapi.constants';
import type { IChannelProperty } from '../store/channels.properties.store.types';
import { channelsPropertiesStoreKey } from '../store/keys';

import type { IUseChannelPropertyIcon } from './types';

const DEFAULT_ICON = 'mdi:tune';

// Categories without an icon of their own (a mode, a type, an identifier) keep the default one
const PROPERTY_CATEGORY_ICONS: Partial<Record<DevicesModuleChannelPropertyCategory, string>> = {
	[DevicesModuleChannelPropertyCategory.active]: 'mdi:play-circle-outline',
	[DevicesModuleChannelPropertyCategory.alarm_state]: 'mdi:shield-home-outline',
	[DevicesModuleChannelPropertyCategory.angle]: 'mdi:angle-acute',
	[DevicesModuleChannelPropertyCategory.aqi]: 'mdi:air-filter',
	[DevicesModuleChannelPropertyCategory.average_power]: 'mdi:flash-outline',
	[DevicesModuleChannelPropertyCategory.brightness]: 'mdi:brightness-6',
	[DevicesModuleChannelPropertyCategory.child_lock]: 'mdi:account-lock-outline',
	[DevicesModuleChannelPropertyCategory.color_blue]: 'mdi:palette-outline',
	[DevicesModuleChannelPropertyCategory.color_green]: 'mdi:palette-outline',
	[DevicesModuleChannelPropertyCategory.color_red]: 'mdi:palette-outline',
	[DevicesModuleChannelPropertyCategory.color_white]: 'mdi:palette-outline',
	[DevicesModuleChannelPropertyCategory.color_temperature]: 'mdi:thermometer-lines',
	[DevicesModuleChannelPropertyCategory.concentration]: 'mdi:molecule',
	[DevicesModuleChannelPropertyCategory.connection_type]: 'mdi:lan-connect',
	[DevicesModuleChannelPropertyCategory.consumption]: 'mdi:chart-line',
	[DevicesModuleChannelPropertyCategory.current]: 'mdi:current-ac',
	[DevicesModuleChannelPropertyCategory.defrost_active]: 'mdi:snowflake-melt',
	[DevicesModuleChannelPropertyCategory.detected]: 'mdi:record-circle-outline',
	[DevicesModuleChannelPropertyCategory.direction]: 'mdi:swap-horizontal',
	[DevicesModuleChannelPropertyCategory.distance]: 'mdi:ruler',
	[DevicesModuleChannelPropertyCategory.duration]: 'mdi:timer-outline',
	[DevicesModuleChannelPropertyCategory.event]: 'mdi:bell-ring-outline',
	[DevicesModuleChannelPropertyCategory.fault]: 'mdi:alert-circle-outline',
	[DevicesModuleChannelPropertyCategory.floor_temperature]: 'mdi:thermometer',
	[DevicesModuleChannelPropertyCategory.frequency]: 'mdi:sine-wave',
	[DevicesModuleChannelPropertyCategory.grid_export]: 'mdi:transmission-tower-export',
	[DevicesModuleChannelPropertyCategory.grid_import]: 'mdi:transmission-tower-import',
	[DevicesModuleChannelPropertyCategory.hue]: 'mdi:palette-outline',
	[DevicesModuleChannelPropertyCategory.humidity]: 'mdi:water-percent',
	[DevicesModuleChannelPropertyCategory.illuminance]: 'mdi:white-balance-sunny',
	[DevicesModuleChannelPropertyCategory.in_use]: 'mdi:power-plug-outline',
	[DevicesModuleChannelPropertyCategory.last_event]: 'mdi:history',
	[DevicesModuleChannelPropertyCategory.level]: 'mdi:gauge',
	[DevicesModuleChannelPropertyCategory.life_remaining]: 'mdi:air-filter',
	[DevicesModuleChannelPropertyCategory.link_quality]: 'mdi:wifi',
	[DevicesModuleChannelPropertyCategory.locked]: 'mdi:lock-outline',
	[DevicesModuleChannelPropertyCategory.mute]: 'mdi:volume-off',
	[DevicesModuleChannelPropertyCategory.object_type]: 'mdi:shape-outline',
	[DevicesModuleChannelPropertyCategory.obstruction]: 'mdi:alert-outline',
	[DevicesModuleChannelPropertyCategory.on]: 'mdi:power',
	[DevicesModuleChannelPropertyCategory.over_current]: 'mdi:alert-outline',
	[DevicesModuleChannelPropertyCategory.over_power]: 'mdi:alert-outline',
	[DevicesModuleChannelPropertyCategory.over_voltage]: 'mdi:alert-outline',
	[DevicesModuleChannelPropertyCategory.percentage]: 'mdi:percent-outline',
	[DevicesModuleChannelPropertyCategory.position]: 'mdi:arrow-up-down',
	[DevicesModuleChannelPropertyCategory.power]: 'mdi:flash-outline',
	[DevicesModuleChannelPropertyCategory.pressure]: 'mdi:gauge',
	[DevicesModuleChannelPropertyCategory.production]: 'mdi:solar-power-variant-outline',
	[DevicesModuleChannelPropertyCategory.saturation]: 'mdi:palette-outline',
	[DevicesModuleChannelPropertyCategory.siren]: 'mdi:bullhorn-outline',
	[DevicesModuleChannelPropertyCategory.sound_type]: 'mdi:waveform',
	[DevicesModuleChannelPropertyCategory.source]: 'mdi:import',
	[DevicesModuleChannelPropertyCategory.speed]: 'mdi:speedometer',
	[DevicesModuleChannelPropertyCategory.swing]: 'mdi:arrow-oscillating',
	[DevicesModuleChannelPropertyCategory.tampered]: 'mdi:shield-alert-outline',
	[DevicesModuleChannelPropertyCategory.temperature]: 'mdi:thermometer',
	[DevicesModuleChannelPropertyCategory.tilt]: 'mdi:angle-acute',
	[DevicesModuleChannelPropertyCategory.timer]: 'mdi:timer-outline',
	[DevicesModuleChannelPropertyCategory.triggered]: 'mdi:bell-ring-outline',
	[DevicesModuleChannelPropertyCategory.unit]: 'mdi:ruler',
	[DevicesModuleChannelPropertyCategory.value]: 'mdi:numeric',
	[DevicesModuleChannelPropertyCategory.voltage]: 'mdi:sine-wave',
	[DevicesModuleChannelPropertyCategory.volume]: 'mdi:volume-high',
	[DevicesModuleChannelPropertyCategory.water_tank_empty]: 'mdi:water-off-outline',
	[DevicesModuleChannelPropertyCategory.water_tank_full]: 'mdi:water-alert-outline',
	[DevicesModuleChannelPropertyCategory.water_tank_level]: 'mdi:water-outline',
};

export const channelPropertyIcon = (category: DevicesModuleChannelPropertyCategory | null | undefined): string =>
	(category && PROPERTY_CATEGORY_ICONS[category]) || DEFAULT_ICON;

interface IUseChannelPropertyIconProps {
	id: IChannelProperty['id'];
}

export const useChannelPropertyIcon = ({ id }: IUseChannelPropertyIconProps): IUseChannelPropertyIcon => {
	const storesManager = injectStoresManager();

	const propertiesStore = storesManager.getStore(channelsPropertiesStoreKey);

	const icon = computed<string>((): string => channelPropertyIcon(propertiesStore.findById(id)?.category));

	return {
		icon,
	};
};
