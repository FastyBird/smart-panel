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
import { computed, onBeforeMount } from 'vue';
import { useI18n } from 'vue-i18n';

import { RouteNames as DashboardModuleRouteNames, usePages } from '../../dashboard';
import { useDisplays } from '../../displays';
import { isStaleSince } from '../stats.utils';

import StatTile from './stat-tile.vue';
import type { IStatsDashboardProps } from './stats-dashboard.types';

defineOptions({
	name: 'StatsDashboard',
});

const props = withDefaults(defineProps<IStatsDashboardProps>(), {
	loading: false,
});

const { t } = useI18n();

const { pages, loaded: pagesLoaded, fetchPages } = usePages();
const { displays, isLoaded: displaysLoaded } = useDisplays();

// The displays that show at least one of the pages; a page with no displays picked shows on all of them
const hint = computed<string | undefined>((): string | undefined => {
	if (!pagesLoaded.value || !displaysLoaded.value) {
		return undefined;
	}

	const count = displays.value.filter((display) => pages.value.some((page) => !page.displays?.length || page.displays.includes(display.id))).length;

	return t('statsModule.fields.dashboard.displays', { count }, count);
});

const isStale = computed<boolean>((): boolean => isStaleSince(props.dashboardModuleSection?.registeredPages.lastUpdated));

onBeforeMount((): void => {
	// Only the note needs the pages: without them the tile keeps its figure
	fetchPages().catch((): void => undefined);
});
</script>
