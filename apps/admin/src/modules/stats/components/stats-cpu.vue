<template>
	<stat-tile
		icon="mdi:cpu-64-bit"
		:label="t('statsModule.headings.cpu')"
		:value="systemModuleSection ? format(systemModuleSection.cpuLoad1m.value, { maximumFractionDigits: 0 }) : ''"
		unit="%"
		:hint="temperature"
		:last-updated="systemModuleSection?.cpuLoad1m.lastUpdated ?? null"
		:stale="isStale"
		:progress="percentage"
		:loading="props.loading"
		:to="{ name: SystemModuleRouteNames.SYSTEM_INFO }"
	/>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

import { useNumberFormat } from '../../../common';
import { RouteNames as SystemModuleRouteNames } from '../../system';
import { isStaleSince } from '../stats.utils';

import StatTile from './stat-tile.vue';
import type { IStatsCpuProps } from './stats-cpu.types';

defineOptions({
	name: 'StatsCpu',
});

const props = withDefaults(defineProps<IStatsCpuProps>(), {
	loading: false,
});

const { t } = useI18n();
const { format } = useNumberFormat();

const isStale = computed<boolean>((): boolean => isStaleSince(props.systemModuleSection?.cpuLoad1m.lastUpdated));

// A board without a sensor reports no temperature: the tile then has no note
const temperature = computed<string | undefined>((): string | undefined => {
	const value = props.systemInfo?.temperature.cpu;

	return value === null || value === undefined ? undefined : `${format(value, { maximumFractionDigits: 1 })} °C`;
});

const percentage = computed<number>((): number => {
	return Number(props.systemModuleSection?.cpuLoad1m.value ?? 0);
});
</script>
