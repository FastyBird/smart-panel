<template>
	<!-- Template 3: the summary card above the tabs -->
	<el-card
		shadow="never"
		body-class="flex flex-wrap items-center gap-4 p-4!"
		data-test-id="display-summary"
	>
		<div
			class="flex items-center justify-center shrink-0 w-14 h-14 rounded-lg bg-fill-light text-regular"
			aria-hidden="true"
		>
			<icon
				icon="mdi:monitor"
				width="32"
				height="32"
			/>
		</div>

		<div class="flex flex-col gap-1 min-w-[200px]">
			<div class="flex flex-wrap items-center gap-2">
				<span class="text-section">{{ props.display.name || props.display.macAddress }}</span>
				<status-tag
					:status="DISPLAY_STATUS_TAG[displayStatus(props.display)]"
					:label="t(`displaysModule.states.${displayStatus(props.display)}`)"
					data-test-id="display-summary-status"
				/>
			</div>
			<span
				class="text-help"
				data-test-id="display-summary-assignment"
			>
				{{ assignment }}
			</span>
		</div>

		<!-- As many columns as fit: a form docked next to the page leaves room for two -->
		<kv-grid
			:items="items"
			class="flex-1 min-w-[260px] gap-x-4! grid-cols-[repeat(auto-fit,minmax(145px,1fr))]!"
		/>
	</el-card>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElCard } from 'element-plus';

import { Icon } from '@iconify/vue';

import { KvGrid, type KvGridItem, StatusTag } from '../../../common';
import { usePages } from '../../dashboard/composables/composables';
import { useSpaces } from '../../spaces/composables';
import type { IDisplay } from '../store/displays.store.types';

import { DISPLAY_STATUS_TAG, displayStatus, isLocalAddress } from './displays-status';

defineOptions({
	name: 'DisplaySummary',
});

const props = defineProps<{ display: IDisplay }>();

const { t } = useI18n();

const { findById: findSpaceById } = useSpaces();
const { pages } = usePages();

// An explicit home page names it; otherwise the display opens the overview of its space
const homePage = computed<string>((): string => {
	if (props.display.homeMode === 'explicit' && props.display.homePageId) {
		return pages.value.find((page) => page.id === props.display.homePageId)?.title ?? t('displaysModule.detail.summary.selectedPage');
	}

	return t('displaysModule.detail.summary.spaceOverview');
});

const assignment = computed<string>((): string => {
	const space = props.display.spaceId ? findSpaceById(props.display.spaceId)?.name : undefined;

	return space
		? t('displaysModule.detail.summary.assigned', { space, page: homePage.value })
		: t('displaysModule.detail.summary.unassigned', { page: homePage.value });
});

const resolution = computed<string>((): string => {
	const { screenWidth: width, screenHeight: height } = props.display;
	const orientation = width === height ? 'square' : width > height ? 'landscape' : 'portrait';

	return `${width} × ${height} · ${t(`displaysModule.detail.info.orientation.${orientation}`)}`;
});

const items = computed<KvGridItem[]>((): KvGridItem[] => {
	const { version, build, pixelRatio, currentIpAddress } = props.display;
	const isLocal = currentIpAddress !== null && isLocalAddress(currentIpAddress);

	return [
		{
			label: t('displaysModule.detail.info.version'),
			value: build ? t('displaysModule.detail.info.versionWithBuild', { version, build }) : version,
		},
		{ label: t('displaysModule.detail.info.resolution'), value: resolution.value },
		{ label: t('displaysModule.detail.info.pixelRatio'), value: pixelRatio },
		{
			label: t('displaysModule.detail.info.currentIpAddress'),
			value: isLocal ? t('displaysModule.table.columns.local') : currentIpAddress,
			mono: currentIpAddress !== null && !isLocal,
		},
	];
});
</script>
