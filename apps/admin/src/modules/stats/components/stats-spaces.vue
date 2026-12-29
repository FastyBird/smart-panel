<template>
	<stat-tile
		icon="mdi:home-group"
		:label="t('statsModule.headings.spaces')"
		:value="props.failed ? '—' : firstLoadFinished ? String(totalCount) : ''"
		:hint="hint"
		:loading="props.loading || (!firstLoadFinished && !props.failed)"
		:to="{ name: SpacesModuleRouteNames.SPACES }"
	/>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

import { SpaceType, RouteNames as SpacesModuleRouteNames, useSpaces } from '../../spaces';

import StatTile from './stat-tile.vue';
import type { IStatsSpacesProps } from './stats-spaces.types';

defineOptions({
	name: 'StatsSpaces',
});

const props = withDefaults(defineProps<IStatsSpacesProps>(), {
	loading: false,
	failed: false,
});

const { t } = useI18n();

const { spaces, firstLoadFinished } = useSpaces();

const nonDraftSpaces = computed(() => spaces.value.filter((space) => !space.draft));

const totalCount = computed<number>(() => nonDraftSpaces.value.length);

const countOf = (type: SpaceType): number => nonDraftSpaces.value.filter((space) => space.type === type).length;

const hint = computed<string | undefined>((): string | undefined => {
	if (props.failed || !firstLoadFinished.value) {
		return undefined;
	}

	const rooms = countOf(SpaceType.ROOM);
	const zones = countOf(SpaceType.ZONE);

	return `${t('statsModule.fields.spaces.rooms', { count: rooms }, rooms)} · ${t('statsModule.fields.spaces.zones', { count: zones }, zones)}`;
});
</script>
