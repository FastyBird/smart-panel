<template>
	<stat-tile
		icon="mdi:memory"
		:label="t('statsModule.headings.memory')"
		:value="systemInfo ? gigabytes(systemInfo.memory.used) : ''"
		unit="GB"
		:hint="systemInfo ? t('statsModule.fields.memory.total.title', { total: gigabytes(systemInfo.memory.total), unit: 'GB' }) : undefined"
		:last-updated="systemModuleSection?.memUsedPct.lastUpdated ?? null"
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
import type { IStatsMemoryProps } from './stats-memory.types';

defineOptions({
	name: 'StatsMemory',
});

const props = withDefaults(defineProps<IStatsMemoryProps>(), {
	loading: false,
});

const { t } = useI18n();
const { format } = useNumberFormat();

const gigabytes = (bytes: number): string => format(bytes / 1024 ** 3, { minimumFractionDigits: 1, maximumFractionDigits: 1 });

const isStale = computed<boolean>((): boolean => isStaleSince(props.systemModuleSection?.memUsedPct.lastUpdated));

const percentage = computed<number>((): number => {
	return Number(props.systemModuleSection?.memUsedPct.value ?? 0);
});
</script>
