<template>
	<stat-tile
		icon="mdi:view-dashboard-outline"
		:label="t('statsModule.headings.dashboard')"
		:value="dashboardModuleSection ? String(dashboardModuleSection.registeredPages.value) : ''"
		:hint="hint"
		:last-updated="dashboardModuleSection?.registeredPages.lastUpdated ?? null"
		:stale="isStale"
		:loading="props.loading"
		:to="{ name: DashboardModuleRouteNames.PAGES }"
	/>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

import { RouteNames as DashboardModuleRouteNames, usePages } from '../../dashboard';
import { pageDisplayIds } from '../../dashboard/dashboard.utils';
import { useDisplays } from '../../displays';
import { isStaleSince } from '../stats.utils';

import StatTile from './stat-tile.vue';
import type { IStatsDashboardProps } from './stats-dashboard.types';

defineOptions({
	name: 'StatsDashboard',
});

const props = withDefaults(defineProps<IStatsDashboardProps>(), {
	loading: false,
	failed: false,
});

const { t } = useI18n();

const { pages, loaded: pagesLoaded } = usePages();
const { displays, isLoaded: displaysLoaded } = useDisplays();

// The displays that show at least one of the pages; a page with no displays picked shows on all of them
const hint = computed<string | undefined>((): string | undefined => {
	// The pages known before stay in use while they are read again
	if (props.failed || (!pagesLoaded.value && pages.value.length === 0) || !displaysLoaded.value) {
		return undefined;
	}

	const known = displays.value.map((display) => display.id);
	const chosen = pages.value.map((page) => pageDisplayIds(page, known));
	const count = known.filter((id) => chosen.some((ids) => ids.length === 0 || ids.includes(id))).length;

	return t('statsModule.fields.dashboard.displays', { count }, count);
});

const isStale = computed<boolean>((): boolean => isStaleSince(props.dashboardModuleSection?.registeredPages.lastUpdated));
</script>
