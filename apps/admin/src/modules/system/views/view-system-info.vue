<template>
	<app-breadcrumbs :items="breadcrumbs" />

	<view-header
		:title="t('systemModule.headings.system.system')"
		:subtitle="t('systemModule.subHeadings.system')"
		icon="mdi:wrench-outline"
		:actions="[
			{ icon: 'mdi:refresh', label: t('systemModule.buttons.refresh.title'), handler: onRefresh },
			{ icon: 'mdi:tray-arrow-down', label: t('systemModule.backups.buttons.create'), handler: onCreateBackup },
		]"
	>
		<template #actions>
			<el-button
				plain
				:loading="refreshing"
				data-test-id="system-info-refresh"
				@click="onRefresh"
			>
				<template #icon>
					<icon icon="mdi:refresh" />
				</template>

				{{ t('systemModule.buttons.refresh.title') }}
			</el-button>

			<el-button
				plain
				data-test-id="system-info-create-backup"
				@click="onCreateBackup"
			>
				<template #icon>
					<icon icon="mdi:tray-arrow-down" />
				</template>

				{{ t('systemModule.backups.buttons.create') }}
			</el-button>
		</template>
	</view-header>

	<system-tabs active="info" />

	<state-view
		v-if="systemInfo === null && failed"
		kind="error"
		icon="mdi:cellphone-information"
		:title="t('systemModule.messages.misc.systemInfoError')"
		class="flex-1"
		data-test-id="system-info-error"
	>
		<template #action>
			<el-button
				plain
				@click="onRefresh"
			>
				{{ t('systemModule.buttons.retry.title') }}
			</el-button>
		</template>
	</state-view>

	<state-view
		v-else-if="systemInfo === null"
		kind="loading"
		:title="t('systemModule.texts.system.loadingSystemInfo')"
		class="flex-1"
	/>

	<!-- A problem banner when there is one, then the cards, in two columns from tablet landscape -->
	<div
		v-else
		class="page-pad flex flex-col gap-4 flex-1 min-h-0 overflow-y-auto box-border [&>*]:shrink-0"
		data-test-id="system-info"
	>
		<system-health-banner :throttle-status="currentThrottleStatus" />

		<div class="flex flex-col tl:flex-row gap-4">
			<div class="flex flex-col gap-4 flex-1 min-w-0">
				<about-application
					:system-info="systemInfo"
					:config-path="configFailed ? null : configApp?.path"
				/>

				<system-power :throttle-status="currentThrottleStatus" />
			</div>

			<div class="flex flex-col gap-4 flex-1 min-w-0">
				<update-status />

				<system-info-detail :system-info="systemInfo" />
			</div>
		</div>

		<manage-system />
	</div>
</template>

<script setup lang="ts">
import { computed, onBeforeMount, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useMeta } from 'vue-meta';
import { type RouteLocationRaw, useRouter } from 'vue-router';

import { ElButton } from 'element-plus';

import { Icon } from '@iconify/vue';

import { AppBreadcrumbs, StateView, ViewHeader, useFlashMessage } from '../../../common';
import { useConfigApp } from '../../config';
import {
	AboutApplication,
	ManageSystem,
	SystemHealthBanner,
	SystemInfoDetail,
	SystemPower,
	SystemTabs,
	UpdateStatus,
} from '../components/components';
import { useSystemInfo, useThrottleStatus } from '../composables/composables';
import type { IThrottleStatus } from '../store/throttle-status.store.types';
import { RouteNames } from '../system.constants';

defineOptions({
	name: 'ViewSystemInfo',
});

const router = useRouter();
const { t } = useI18n();
const flashMessage = useFlashMessage();

const { systemInfo, fetchSystemInfo } = useSystemInfo();
const { configApp, fetchConfigApp } = useConfigApp();
const { throttleStatus, fetchThrottleStatus } = useThrottleStatus();

// The system information could not be read; the throttle status is optional, a board without it shows N/A
const failed = ref<boolean>(false);

const refreshing = ref<boolean>(false);

// The last throttle read failed (or the board does not report it). The store keeps the reading before it, which is no
// longer current: the banner and the Power section then say the state is not reported instead of showing it
const throttleFailed = ref<boolean>(false);

// The same for the configuration, which only its path is taken from
const configFailed = ref<boolean>(false);

const currentThrottleStatus = computed<IThrottleStatus | null>((): IThrottleStatus | null => (throttleFailed.value ? null : throttleStatus.value));

const breadcrumbs = computed<{ label: string; route: RouteLocationRaw }[]>((): { label: string; route: RouteLocationRaw }[] => {
	return [
		{
			label: t('systemModule.breadcrumbs.system.system'),
			route: router.resolve({ name: RouteNames.SYSTEM }),
		},
		{
			label: t('systemModule.breadcrumbs.system.systemInfo'),
			route: router.resolve({ name: RouteNames.SYSTEM_INFO }),
		},
	];
});

const load = async (): Promise<void> => {
	failed.value = false;

	// Only one row shows the configuration: without it that row says N/A
	const [info, throttle, config] = await Promise.allSettled([fetchSystemInfo(), fetchThrottleStatus(), fetchConfigApp()]);

	failed.value = info.status === 'rejected';
	throttleFailed.value = throttle.status === 'rejected';
	configFailed.value = config.status === 'rejected';

	// Information read before stays on screen; the failed refresh says so
	if (failed.value && systemInfo.value !== null) {
		flashMessage.error(t('systemModule.messages.misc.systemInfoError'));
	}
};

const onRefresh = (): void => {
	if (refreshing.value) {
		return;
	}

	refreshing.value = true;

	load().finally((): void => {
		refreshing.value = false;
	});
};

// The Backups tab makes the backup; `?create` opens its dialog
const onCreateBackup = (): void => {
	void router.push({ name: RouteNames.SYSTEM_BACKUPS, query: { create: '1' } });
};

// Through Refresh, so a click while the first read is on its way does not start a second one: the stores refuse a
// read while one is running, which would read as a failure
onBeforeMount((): void => {
	onRefresh();
});

useMeta({
	title: t('systemModule.meta.system.systemInfo.title'),
});
</script>
