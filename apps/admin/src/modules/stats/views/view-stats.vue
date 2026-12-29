<template>
	<!-- The overview is the home page: the breadcrumbs are Home alone -->
	<app-breadcrumbs :items="[]" />

	<view-header
		:title="t('statsModule.headings.stats')"
		:subtitle="t('statsModule.subHeadings.stats')"
		icon="mdi:monitor-dashboard"
		:actions="[{ icon: 'mdi:refresh', label: t('statsModule.buttons.refresh.title'), handler: onRefresh, loading: refreshing }]"
	>
		<template #actions>
			<el-button
				:loading="refreshing"
				data-test-id="overview-refresh"
				@click="onRefresh"
			>
				<template #icon>
					<icon icon="mdi:refresh" />
				</template>

				{{ t('statsModule.buttons.refresh.title') }}
			</el-button>
		</template>
	</view-header>

	<!-- Template 6: stat tiles, then the panels two to one -->
	<div
		class="page-pad flex flex-col gap-4 flex-1 min-h-0 overflow-y-auto box-border [&>*]:shrink-0"
		data-test-id="overview"
	>
		<!-- Two tiles per row on phone; from tablet portrait the row takes as many 150 px tiles as fit -->
		<div
			class="grid grid-cols-2 tp:grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-4"
			data-test-id="overview-tiles"
		>
			<stats-devices
				:devices-module-section="devicesModuleSection"
				:loading="isLoadingStats"
			/>

			<stats-devices-communication
				:devices-module-section="devicesModuleSection"
				:loading="isLoadingStats"
			/>

			<stats-spaces
				:loading="isLoadingStats"
				:failed="spacesFailed"
			/>

			<stats-dashboard
				:dashboard-module-section="dashboardModuleSection"
				:loading="isLoadingStats"
				:failed="pagesFailed || displaysFailed"
			/>

			<stats-cpu
				:system-module-section="systemModuleSection"
				:system-info="systemInfo"
				:loading="isLoadingStats || isLoadingSystemInfo"
			/>

			<stats-memory
				:system-module-section="systemModuleSection"
				:system-info="systemInfo"
				:loading="isLoadingStats || isLoadingSystemInfo"
			/>

			<stats-uptime
				:system-module-section="systemModuleSection"
				:loading="isLoadingStats"
			/>
		</div>

		<cameras-overview ref="camerasPanel" />

		<div class="grid grid-cols-1 tl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] gap-4 items-start">
			<div class="flex flex-col gap-4 min-w-0">
				<application-overview
					:current-version="currentVersion"
					:latest-version="latestVersion"
					:update-available="updateAvailable"
					:updating="isUpdating"
					:failed="updateReadFailed"
					:last-checked="lastChecked"
					:changelog-url="changelogUrl"
					@review="openSystemInfo"
				/>

				<application-logs
					:system-logs="recentLogs"
					:loading="loadingLogs"
					:failed="logsFailed"
				/>
			</div>

			<div class="flex flex-col gap-4 min-w-0">
				<system-information
					:system-info="systemInfo"
					:last-backup="lastBackup"
					:displays-online="displaysOnline"
					:displays-total="displaysLoaded && !displaysFailed ? displays.length : null"
					:loading="isLoadingSystemInfo"
				/>

				<quick-links v-if="isAdmin" />
			</div>
		</div>
	</div>
</template>

<script setup lang="ts">
import { type Ref, computed, onBeforeMount, ref, useTemplateRef } from 'vue';
import { useI18n } from 'vue-i18n';
import { useMeta } from 'vue-meta';
import { useRouter } from 'vue-router';

import { ElButton } from 'element-plus';

import { Icon } from '@iconify/vue';

import { AppBreadcrumbs, ViewHeader, injectStoresManager, useFlashMessage, useLogger } from '../../../common';
import { CamerasOverview } from '../../cameras/components/components';
import { usePages } from '../../dashboard';
import { useDisplays } from '../../displays';
import { useSpaces } from '../../spaces';
import { type ILogEntry, RouteNames as SystemModuleRouteNames, useBackups, useSystemInfo, useUpdateStatus } from '../../system';
import { logsEntriesStoreKey } from '../../system/store/keys';
import {
	ApplicationLogs,
	ApplicationOverview,
	QuickLinks,
	StatsCpu,
	StatsDashboard,
	StatsDevices,
	StatsDevicesCommunication,
	StatsMemory,
	StatsSpaces,
	StatsUptime,
	SystemInformation,
} from '../components/components';
import { useIsAdmin } from '../composables/useIsAdmin';
import { useStats } from '../composables/useStats';
import type { IDashboardModuleSection, IDevicesModuleSection, ISystemModuleSection } from '../schemas/sections.types';
import { RECENT_LOGS_COUNT } from '../stats.constants';

const router = useRouter();

const { t } = useI18n();
const logger = useLogger();

const { isAdmin } = useIsAdmin();

const { stats, fetchStats, isLoading: isLoadingStats } = useStats();
const { systemInfo, fetchSystemInfo, isLoading: isLoadingSystemInfo } = useSystemInfo();
const { displays, isLoaded: displaysLoaded, fetchDisplays } = useDisplays();
const { fetchPages } = usePages();
const { fetchSpaces } = useSpaces();
const { backups, failed: backupsFailed, fetchBackups } = useBackups();
const {
	currentVersion,
	latestVersion,
	updateAvailable,
	lastChecked,
	changelogUrl,
	isUpdating,
	readFailed: updateReadFailed,
	fetchStatus: fetchUpdateStatus,
} = useUpdateStatus();

// The entries come from the store, not from the data source of the log screen: that one applies the filters set there
const logsStore = injectStoresManager().getStore(logsEntriesStoreKey);

const systemModuleSection = computed<ISystemModuleSection | undefined>((): ISystemModuleSection | undefined => {
	return stats.value?.['system-module'];
});

const dashboardModuleSection = computed<IDashboardModuleSection | undefined>((): IDashboardModuleSection | undefined => {
	return stats.value?.['dashboard-module'];
});

const devicesModuleSection = computed<IDevicesModuleSection | undefined>((): IDevicesModuleSection | undefined => {
	return stats.value?.['devices-module'];
});

const displaysOnline = computed<number>((): number => displays.value.filter((display) => display.online).length);

const recentLogs = computed<ILogEntry[]>((): ILogEntry[] =>
	[...logsStore.findAll()].sort((a, b): number => Date.parse(b.ts) - Date.parse(a.ts)).slice(0, RECENT_LOGS_COUNT)
);

const loadingLogs = ref<boolean>(true);

const logsFailed = ref<boolean>(false);

const fetchLogs = async (): Promise<void> => {
	loadingLogs.value = true;

	try {
		await logsStore.fetch();

		logsFailed.value = false;
	} catch (error: unknown) {
		logsFailed.value = true;

		throw error;
	} finally {
		loadingLogs.value = false;
	}
};

// The stores keep what they read before, so a figure taken from them needs to know whether the last read failed
const trackFailure = async (read: Promise<unknown>, failed: Ref<boolean>): Promise<void> => {
	try {
		await read;

		failed.value = false;
	} catch (error: unknown) {
		failed.value = true;

		throw error;
	}
};

const spacesFailed = ref<boolean>(false);

const pagesFailed = ref<boolean>(false);

const displaysFailed = ref<boolean>(false);

const backupsRead = ref<boolean>(false);

const lastBackup = computed<Date | null | undefined>((): Date | null | undefined => {
	if (!backupsRead.value || backupsFailed.value) {
		return undefined;
	}

	const newest = Math.max(...backups.value.map((backup) => Date.parse(backup.created_at)));

	return Number.isFinite(newest) ? new Date(newest) : null;
});

const flashMessage = useFlashMessage();

const refreshing = ref<boolean>(false);

const camerasPanel = useTemplateRef<InstanceType<typeof CamerasOverview>>('camerasPanel');

// Everything the page shows apart from the cameras, whose panel reads them when it is mounted
const load = async (): Promise<boolean> => {
	const reads = [
		fetchStats(),
		fetchSystemInfo(),
		fetchLogs(),
		trackFailure(fetchDisplays(), displaysFailed),
		trackFailure(fetchPages(), pagesFailed),
		trackFailure(fetchSpaces(), spacesFailed),
		fetchUpdateStatus(),
	];

	if (isAdmin.value) {
		reads.push(
			fetchBackups().then((): void => {
				backupsRead.value = true;
			})
		);
	}

	const results = await Promise.allSettled(reads);

	for (const result of results) {
		if (result.status === 'rejected') {
			logger.error('The overview could not be loaded in full', result.reason);
		}
	}

	// The update status and the backups report a failed read by their flag, not by a rejection
	return results.every((result) => result.status === 'fulfilled') && !updateReadFailed.value && !backupsFailed.value;
};

const onRefresh = async (): Promise<void> => {
	if (refreshing.value) {
		return;
	}

	refreshing.value = true;

	try {
		const [loaded, camerasLoaded] = await Promise.all([
			load(),
			camerasPanel.value?.refresh().then(
				(): boolean => true,
				(): boolean => false
			) ?? true,
		]);

		if (!loaded || !camerasLoaded) {
			flashMessage.error(t('statsModule.texts.refreshFailed'));
		}
	} finally {
		refreshing.value = false;
	}
};

const openSystemInfo = (): void => {
	router.push({ name: SystemModuleRouteNames.SYSTEM_INFO });
};

onBeforeMount((): void => {
	void load();
});

useMeta({
	title: t('statsModule.meta.stats.title'),
});
</script>
