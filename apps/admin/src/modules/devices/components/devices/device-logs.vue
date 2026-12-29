<template>
	<!-- The Logs tab: the lines of the system log that name the device, with the picked one in a drawer -->
	<section
		:aria-label="t('devicesModule.labels.logs')"
		class="flex flex-col h-full box-border bg-surface border border-solid border-light rounded-lg overflow-hidden"
		data-test-id="device-logs"
	>
		<list-filter-bar
			v-model:search="search"
			:search-placeholder="t('systemModule.fields.systemLogs.search.placeholder')"
			:quick-filters="quickFilters"
			:active-count="level === null ? 0 : 1"
			@quick-filter="onQuickFilter"
			@reset="onResetFilters"
		>
			<template #end>
				<el-switch
					v-model="innerLive"
					:active-text="t('devicesModule.labels.liveTail')"
					data-test-id="device-logs-live"
				/>

				<el-tooltip
					:content="t('application.aria.refresh')"
					placement="top"
				>
					<el-button
						:aria-label="t('application.aria.refresh')"
						plain
						class="px-2! ml-0!"
						data-test-id="device-logs-refresh"
						@click="onRefresh"
					>
						<icon icon="mdi:refresh" />
					</el-button>
				</el-tooltip>

				<el-tooltip
					:content="t('systemModule.buttons.download.title')"
					placement="top"
				>
					<el-button
						:aria-label="t('systemModule.buttons.download.title')"
						:disabled="shownLogs.length === 0"
						plain
						class="px-2! ml-0!"
						data-test-id="device-logs-download"
						@click="onDownload"
					>
						<icon icon="mdi:tray-arrow-down" />
					</el-button>
				</el-tooltip>
			</template>
		</list-filter-bar>

		<system-logs-list
			:items="shownLogs"
			:loading="isLoading"
			:has-more="hasMore"
			:filters-active="search !== '' || level !== null"
			:failed="failed"
			@open="onLogDetail"
			@load-more="onLoadMore"
			@reset-filters="onResetFilters"
			@retry="onRefresh"
		/>

		<el-drawer
			v-model="detailVisible"
			:title="t('systemModule.headings.systemLogs.detail')"
			:size="isPhone ? '100%' : '480px'"
			append-to-body
			data-test-id="device-logs-detail"
		>
			<system-log-detail
				v-if="selectedLog"
				:system-log="selectedLog"
				narrow
			/>
		</el-drawer>
	</section>
</template>

<script setup lang="ts">
import { type Ref, computed, onBeforeMount, ref, toRef, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElButton, ElDrawer, ElSwitch, ElTooltip } from 'element-plus';

import { Icon } from '@iconify/vue';
import { useVModel } from '@vueuse/core';

import { ListFilterBar, type ListFilterBarQuickFilter, useSizeClass } from '../../../../common';
import { SystemLogDetail, SystemLogsList } from '../../../../modules/system';
import type { ILogEntry } from '../../../../modules/system/store/logs-entries.store.types';
import { downloadLogs } from '../../../../modules/system/utils/system.utils';
import { SystemModuleLogEntryType } from '../../../../openapi.constants';
import { useDeviceLogs } from '../../composables/composables';

import type { IDeviceLogsProps } from './device-logs.types';

defineOptions({
	name: 'DeviceLogs',
});

// The levels the backend writes about a device
const LEVELS: SystemModuleLogEntryType[] = [
	SystemModuleLogEntryType.debug,
	SystemModuleLogEntryType.info,
	SystemModuleLogEntryType.log,
	SystemModuleLogEntryType.success,
	SystemModuleLogEntryType.warn,
	SystemModuleLogEntryType.error,
	SystemModuleLogEntryType.fail,
	SystemModuleLogEntryType.fatal,
];

const props = defineProps<IDeviceLogsProps>();

const emit = defineEmits<{
	(e: 'update:live', live: boolean): void;
}>();

const { t } = useI18n();
const { isPhone } = useSizeClass();

// Check if parent provided composable data (shared mode) or we need our own (standalone mode)
const isSharedMode = props.logs !== undefined;

// Create own composable only in standalone mode
const ownComposable = isSharedMode ? null : useDeviceLogs({ deviceId: toRef(() => props.deviceId) });

// Use props if provided, otherwise use own composable
const logs = computed(() => (isSharedMode ? props.logs!.value : ownComposable!.logs.value));
const hasMore = computed(() => (isSharedMode ? props.hasMore!.value : ownComposable!.hasMore.value));
const isLoading = computed(() => (isSharedMode ? props.isLoading!.value : ownComposable!.isLoading.value));
const failed = computed(() => (isSharedMode ? props.failed!.value : ownComposable!.failed.value));
const live = isSharedMode ? props.liveRef! : ownComposable!.live;

const doRefreshLogs = (): Promise<void> => (isSharedMode ? props.refreshLogs!() : ownComposable!.refreshLogs());
const doLoadMoreLogs = (): Promise<void> => (isSharedMode ? props.loadMoreLogs!() : ownComposable!.loadMoreLogs());
const doFetchLogs = (): Promise<void> => (isSharedMode ? props.fetchLogs!() : ownComposable!.fetchLogs());

const innerLive: Ref<boolean> = useVModel(props, 'live', emit, { defaultValue: false });

// The filters apply to the lines read so far; Load more stays, as older ones may still match
const search = ref<string>('');

const level = ref<SystemModuleLogEntryType | null>(null);

const shownLogs = computed<ILogEntry[]>((): ILogEntry[] => {
	const text = search.value.trim().toLowerCase();

	return logs.value.filter(
		(log) =>
			(level.value === null || log.type === level.value) &&
			(text === '' || [log.message, log.tag].some((part) => part?.toLowerCase().includes(text) ?? false))
	);
});

const quickFilters = computed<ListFilterBarQuickFilter[]>((): ListFilterBarQuickFilter[] => [
	{
		id: 'level',
		label: t('systemModule.fields.systemLogs.level.title'),
		value: level.value,
		options: LEVELS.map((value) => ({ value, label: t(`systemModule.levels.${value}`) })),
	},
]);

const onQuickFilter = (_id: string, value: string | null): void => {
	level.value = value as SystemModuleLogEntryType | null;
};

const onResetFilters = (): void => {
	search.value = '';
	level.value = null;
};

const selectedLog = ref<ILogEntry | null>(null);
const detailVisible = computed<boolean>({
	get: () => selectedLog.value !== null,
	set: (val) => {
		if (!val) selectedLog.value = null;
	},
});

// Sync live state between parent prop/v-model and composable's live ref
watch(
	innerLive,
	(val) => {
		live.value = val;
	},
	{ immediate: true }
);

watch(live, (val) => {
	innerLive.value = val;
});

const onLogDetail = (id: ILogEntry['id']): void => {
	const log = logs.value.find((l) => l.id === id);

	if (log) {
		selectedLog.value = log;
	}
};

const onDownload = (): void => {
	downloadLogs(shownLogs.value, `device-${props.deviceId}`);
};

const onRefresh = (): void => {
	void doRefreshLogs();
};

const onLoadMore = (): void => {
	void doLoadMoreLogs();
};

// Only fetch on mount in standalone mode - in shared mode, parent already fetched
onBeforeMount(() => {
	if (!isSharedMode) {
		void doFetchLogs();
	}
});
</script>
