<template>
	<stat-tile
		icon="mdi:timer-outline"
		:label="t('statsModule.headings.uptime')"
		:value="systemModuleSection ? formatDuration(systemModuleSection.systemUptimeSec.value) : ''"
		:hint="
			systemModuleSection
				? t('statsModule.fields.uptime.process.title', { uptime: formatDuration(systemModuleSection.processUptimeSec.value) })
				: undefined
		"
		:last-updated="systemModuleSection?.systemUptimeSec.lastUpdated ?? null"
		:stale="isStale"
		:loading="props.loading"
		:to="{ name: SystemModuleRouteNames.SYSTEM_INFO }"
	/>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

import { RouteNames as SystemModuleRouteNames } from '../../system';
import { formatDuration, isStaleSince } from '../stats.utils';

import StatTile from './stat-tile.vue';
import type { IStatsUptimeProps } from './stats-uptime.types';

defineOptions({
	name: 'StatsUptime',
});

const props = withDefaults(defineProps<IStatsUptimeProps>(), {
	loading: false,
});

const { t } = useI18n();

const isStale = computed<boolean>((): boolean => isStaleSince(props.systemModuleSection?.systemUptimeSec.lastUpdated));
</script>
