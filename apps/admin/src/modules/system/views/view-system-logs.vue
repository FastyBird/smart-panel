<template>
	<!-- On phone an open entry is a page of its own -->
	<router-view
		v-if="isPhone && detailId"
		v-slot="{ Component }"
	>
		<component
			:is="Component"
			:key="detailId"
			@show-source="onShowSource"
		/>
	</router-view>

	<template v-else>
		<app-breadcrumbs :items="breadcrumbs" />

		<view-header
			:title="t('systemModule.headings.system.system')"
			:subtitle="t('systemModule.subHeadings.systemLogs.list')"
			icon="mdi:wrench-outline"
			:actions="[
				{
					icon: live ? 'mdi:pause' : 'mdi:play-outline',
					label: live ? t('systemModule.buttons.pauseLiveTail.title') : t('systemModule.buttons.liveTail.title'),
					handler: () => (live = !live),
				},
				{ icon: 'mdi:refresh', label: t('systemModule.buttons.refresh.title'), handler: onRefresh },
			]"
		>
			<template #actions>
				<el-button
					plain
					data-test-id="system-logs-refresh"
					@click="onRefresh"
				>
					<template #icon>
						<icon icon="mdi:refresh" />
					</template>

					{{ t('systemModule.buttons.refresh.title') }}
				</el-button>
			</template>
		</view-header>

		<system-tabs active="logs" />

		<!-- The table, with the open entry in a card beside it on desktop and in a drawer over it on tablet -->
		<div class="page-pad flex items-start gap-4 flex-1 min-h-0 box-border">
			<section
				:aria-label="t('systemModule.headings.systemLogs.list')"
				class="flex flex-col flex-1 self-stretch min-w-0 min-h-0 bg-surface border border-solid border-light rounded-lg overflow-hidden"
			>
				<list-filter-bar
					v-model:search="search"
					:search-placeholder="t('systemModule.fields.systemLogs.search.placeholder')"
					:active-count="activeCount"
					@reset="onResetFilters"
				>
					<template #filters>
						<system-logs-filters v-model:filters="filters" />
					</template>

					<template #end>
						<!-- On phone the live tail is an action of the app bar -->
						<el-switch
							v-if="!isPhone"
							v-model="live"
							:active-text="t('systemModule.buttons.liveTail.title')"
							data-test-id="system-logs-live"
						/>

						<el-button
							plain
							:disabled="systemLogs.length === 0"
							data-test-id="system-logs-download"
							@click="onDownload"
						>
							<template #icon>
								<icon icon="mdi:tray-arrow-down" />
							</template>

							{{ t('systemModule.buttons.download.title') }}
						</el-button>
					</template>
				</list-filter-bar>

				<system-logs-list
					:items="systemLogs"
					:active-id="detailId"
					:loading="areLoading && !loadFailed"
					:filters-active="filtersActive"
					:has-more="hasMore"
					:failed="loadFailed"
					@open="onOpen"
					@load-more="onLoadMore"
					@reset-filters="onResetFilters"
					@retry="onRefresh"
				/>
			</section>

			<aside
				v-if="isDesktop && detailId"
				:aria-label="t('systemModule.headings.systemLogs.detail')"
				class="flex flex-col w-[320px] shrink-0 max-h-full bg-surface border border-solid border-light rounded-lg overflow-hidden"
				data-test-id="system-logs-detail"
			>
				<header class="flex items-center gap-2 pl-4 pr-2 py-2 border-0 border-b border-solid border-light">
					<h2 class="flex-1 m-0 text-card-title">{{ t('systemModule.headings.systemLogs.detail') }}</h2>
					<el-button
						text
						circle
						:aria-label="t('systemModule.buttons.close.title')"
						data-test-id="system-logs-detail-close"
						@click="onClose"
					>
						<template #icon>
							<icon icon="mdi:close" />
						</template>
					</el-button>
				</header>

				<router-view v-slot="{ Component }">
					<component
						:is="Component"
						:key="detailId"
						in-pane
						@show-source="onShowSource"
					/>
				</router-view>
			</aside>
		</div>

		<el-drawer
			v-if="!isPhone && !isDesktop"
			:model-value="detailId !== null"
			:title="t('systemModule.headings.systemLogs.detail')"
			body-class="flex flex-col p-0!"
			size="480px"
			append-to-body
			data-test-id="system-logs-drawer"
			@close="onClose"
		>
			<router-view v-slot="{ Component }">
				<component
					:is="Component"
					:key="detailId ?? undefined"
					in-pane
					@show-source="onShowSource"
				/>
			</router-view>
		</el-drawer>
	</template>
</template>

<script setup lang="ts">
import { computed, onBeforeMount } from 'vue';
import { useI18n } from 'vue-i18n';
import { useMeta } from 'vue-meta';
import { type RouteLocationRaw, useRoute, useRouter } from 'vue-router';

import { ElButton, ElDrawer, ElSwitch } from 'element-plus';

import { Icon } from '@iconify/vue';

import { AppBreadcrumbs, ListFilterBar, ViewHeader, useFlashMessage, useSizeClass } from '../../../common';
import { SystemLogsFilters, SystemLogsList, SystemTabs } from '../components/components';
import { useSystemLogsDataSource } from '../composables/useSystemLogsDataSource';
import type { ILogEntry } from '../store/logs-entries.store.types';
import { RouteNames } from '../system.constants';
import { downloadLogs } from '../utils/system.utils';

import type { IViewSystemLogsProps } from './view-system-logs.types';

defineOptions({
	name: 'ViewSystemLogs',
});

// The open entry's id comes with the route too; the view reads it from the route, as the child route may be any
defineProps<IViewSystemLogsProps>();

const route = useRoute();
const router = useRouter();
const { t } = useI18n();
const flashMessage = useFlashMessage();

const { isDesktop, isPhone } = useSizeClass();

const {
	fetchSystemLogs,
	loadMoreSystemLogs,
	systemLogs,
	hasMore,
	filters,
	live,
	filtersActive,
	areLoading,
	failed: loadFailed,
	resetFilter,
	refreshSystemLogs,
} = useSystemLogsDataSource();

const detailId = computed<ILogEntry['id'] | null>((): ILogEntry['id'] | null =>
	route.name === RouteNames.SYSTEM_LOG_DETAIL && typeof route.params.id === 'string' ? route.params.id : null
);

const search = computed<string>({
	get: (): string => filters.value.search ?? '',
	set: (value: string): void => {
		filters.value.search = value === '' ? undefined : value;
	},
});

// The drawer's filters, the search left out: it is visible in the bar on its own
const activeCount = computed<number>(
	(): number => (filters.value.levels.length > 0 ? 1 : 0) + (filters.value.sources.length > 0 ? 1 : 0) + (filters.value.tag ? 1 : 0)
);

const breadcrumbs = computed<{ label: string; route: RouteLocationRaw }[]>((): { label: string; route: RouteLocationRaw }[] => [
	{
		label: t('systemModule.breadcrumbs.system.system'),
		route: router.resolve({ name: RouteNames.SYSTEM }),
	},
	{
		label: t('systemModule.breadcrumbs.systemLogs.list'),
		route: router.resolve({ name: RouteNames.SYSTEM_LOGS }),
	},
]);

// The query carries the list's filters, so the list reads the same when the entry is left again
const onOpen = (id: ILogEntry['id']): void => {
	void router.push({ name: RouteNames.SYSTEM_LOG_DETAIL, params: { id }, query: route.query });
};

const onClose = (): void => {
	void router.push({ name: RouteNames.SYSTEM_LOGS, query: route.query });
};

// The logs of the part that wrote the open entry, whatever filters the entry was found with. Beside or over the list the
// entry stays open; on phone the list takes its place
const onShowSource = (entry: ILogEntry): void => {
	filters.value.search = undefined;
	filters.value.levels = [];
	filters.value.sources = [entry.source];
	filters.value.tag = entry.tag;

	if (isPhone.value) {
		onClose();
	}
};

// The entries read so far that match the filters
const onDownload = (): void => {
	downloadLogs(systemLogs.value, 'smart-panel');
};

const onResetFilters = (): void => {
	resetFilter();
};

const reportError = (): void => {
	flashMessage.error(t('systemModule.messages.misc.requestError'));
};

// The data source keeps whether the last read failed, the live tail's reads included; the view only tells about the
// reads someone asked for
const read = (request: () => Promise<void>): void => {
	request().catch(reportError);
};

const onLoadMore = (): void => {
	read(loadMoreSystemLogs);
};

const onRefresh = (): void => {
	read(refreshSystemLogs);
};

onBeforeMount((): void => {
	read(fetchSystemLogs);
});

useMeta({
	title: t('systemModule.meta.systemLogs.list.title'),
});
</script>
