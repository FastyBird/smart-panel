<template>
	<stat-tile
		icon="mdi:devices"
		:label="t('statsModule.headings.devices')"
		:value="devicesModuleSection ? format(devicesModuleSection.onlineNow.value, { maximumFractionDigits: 0 }) : ''"
		:hint="hint"
		:hint-danger="offline > 0"
		:last-updated="devicesModuleSection?.onlineNow.lastUpdated ?? null"
		:stale="isStale"
		:loading="props.loading"
		:to="{ name: DevicesModuleRouteNames.DEVICES }"
	/>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

import { useNumberFormat } from '../../../common';
import { RouteNames as DevicesModuleRouteNames } from '../../devices';
import { isStaleSince } from '../stats.utils';

import StatTile from './stat-tile.vue';
import type { IStatsDevicesProps } from './stats-devices.types';

defineOptions({
	name: 'StatsDevices',
});

const props = withDefaults(defineProps<IStatsDevicesProps>(), {
	loading: false,
});

const { t } = useI18n();
const { format } = useNumberFormat();

const registered = computed<number>((): number => props.devicesModuleSection?.registeredDevices.value ?? 0);

const offline = computed<number>((): number => Math.max(0, registered.value - (props.devicesModuleSection?.onlineNow.value ?? 0)));

const hint = computed<string | undefined>((): string | undefined => {
	if (registered.value === 0) {
		return undefined;
	}

	return offline.value > 0
		? t('statsModule.fields.devices.offline', { offline: offline.value, total: registered.value })
		: t('statsModule.fields.devices.allOnline');
});

const isStale = computed<boolean>((): boolean => isStaleSince(props.devicesModuleSection?.onlineNow.lastUpdated));
</script>
