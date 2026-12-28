<template>
	<stat-tile
		icon="mdi:refresh"
		:label="t('statsModule.headings.devicesCommunication')"
		:value="devicesModuleSection ? format(devicesModuleSection.updatesToday.value, { maximumFractionDigits: 0 }) : ''"
		:hint="t('statsModule.fields.devicesCommunication.today')"
		:last-updated="devicesModuleSection?.updatesToday.lastUpdated ?? null"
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
import type { IStatsDevicesCommunicationProps } from './stats-devices-communication.types';

defineOptions({
	name: 'StatsDevicesCommunication',
});

const props = withDefaults(defineProps<IStatsDevicesCommunicationProps>(), {
	loading: false,
});

const { t } = useI18n();
const { format } = useNumberFormat();

const isStale = computed<boolean>((): boolean => isStaleSince(props.devicesModuleSection?.updatesToday.lastUpdated));
</script>
