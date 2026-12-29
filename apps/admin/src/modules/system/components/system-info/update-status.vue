<template>
	<!-- The Software update card: what is installed, what is available, and the one action that fits: check, or install what
	     was found -->
	<el-card
		shadow="never"
		body-class="flex flex-wrap items-center gap-x-4 gap-y-3 p-4!"
		data-test-id="update-status"
	>
		<template #header>
			<div class="flex items-center justify-between gap-3">
				<h2 class="text-card-title m-0">{{ t('systemModule.headings.update.title') }}</h2>
				<status-tag
					:status="state.status"
					:label="state.label"
					data-test-id="update-status-state"
				/>
			</div>
		</template>

		<div class="flex flex-col gap-0.5 flex-[1_1_240px] min-w-0">
			<span
				class="text-card-title"
				data-test-id="update-status-title"
			>
				{{ state.title }}
			</span>
			<span
				class="text-help"
				data-test-id="update-status-info"
			>
				{{ info }}
			</span>
		</div>

		<a
			v-if="canInstall && changelogUrl"
			:href="changelogUrl"
			class="text-link no-underline hover:underline"
			target="_blank"
			rel="noopener noreferrer"
			data-test-id="update-status-notes"
		>
			{{ t('systemModule.buttons.update.releaseNotes') }}
		</a>

		<el-button
			v-if="!canInstall"
			:loading="loading"
			data-test-id="update-status-check"
			@click="onCheckForUpdates"
		>
			<template #icon>
				<icon icon="mdi:refresh" />
			</template>
			{{ t('systemModule.buttons.update.checkForUpdates') }}
		</el-button>
		<el-button
			v-else
			type="primary"
			data-test-id="update-status-install"
			@click="onOpenUpdateDialog"
		>
			<template #icon>
				<icon icon="mdi:tray-arrow-down" />
			</template>
			{{ isUpdating ? t('systemModule.buttons.update.showProgress') : t('systemModule.buttons.update.installUpdate') }}
		</el-button>
	</el-card>

	<el-dialog
		v-model="showUpdateDialog"
		:title="t('systemModule.headings.update.title')"
		:close-on-click-modal="!isUpdating && !waitingForRestart"
		:close-on-press-escape="!isUpdating && !waitingForRestart"
		:show-close="!isUpdating && !waitingForRestart"
	>
		<div class="mb-4">
			{{ t('systemModule.messages.update.confirmInstall', { version: latestVersion }) }}
		</div>

		<el-alert
			v-if="updateType === 'major'"
			type="warning"
			:title="t('systemModule.messages.update.majorUpdateWarning', { version: latestVersion })"
			class="mb-4"
			:closable="false"
		/>

		<template v-if="isUpdating || status === 'failed' || status === 'complete'">
			<el-progress
				:percentage="progressPercent || 0"
				:status="status === 'failed' ? 'exception' : status === 'complete' ? 'success' : undefined"
				class="mb-2"
			/>
			<el-text
				v-if="waitingForRestart"
				class="block mb-4"
			>
				{{ t('systemModule.texts.update.waitingForRestart') }}
			</el-text>
			<el-text
				v-else-if="phase"
				class="block mb-4"
			>
				{{ phase }}
			</el-text>
		</template>

		<el-alert
			v-if="status === 'complete'"
			type="success"
			:title="t('systemModule.messages.update.updateComplete')"
			class="mb-4"
			:closable="false"
		/>

		<el-alert
			v-if="error"
			type="error"
			:title="t(error)"
			class="mb-4"
			:closable="false"
		/>

		<template #footer>
			<el-button
				v-if="!isUpdating && status !== 'complete'"
				@click="showUpdateDialog = false"
			>
				{{ t('systemModule.buttons.cancel.title') }}
			</el-button>
			<el-button
				v-if="!isUpdating && status !== 'complete'"
				type="primary"
				@click="onInstallUpdate"
			>
				<template #icon>
					<icon icon="mdi:download-outline" />
				</template>
				{{ t('systemModule.buttons.update.installUpdate') }}
			</el-button>
			<el-button
				v-if="status === 'complete'"
				@click="showUpdateDialog = false"
			>
				{{ t('systemModule.buttons.close.title') }}
			</el-button>
		</template>
	</el-dialog>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElAlert, ElButton, ElCard, ElDialog, ElNotification, ElProgress, ElText } from 'element-plus';

import { Icon } from '@iconify/vue';

import { StatusTag, type StatusTagStatus, isApiRequestTimeout, useDayTime } from '../../../../common';
import { useUpdateStatus } from '../../composables/composables';

defineOptions({
	name: 'UpdateStatus',
});

const { t } = useI18n();
const { formatDayTime } = useDayTime();

const showUpdateDialog = ref<boolean>(false);

const {
	currentVersion,
	latestVersion,
	updateAvailable,
	updateType,
	changelogUrl,
	lastChecked,
	status,
	phase,
	progressPercent,
	error,
	loading,
	readFailed,
	waitingForRestart,
	isUpdating,
	fetchStatus,
	checkForUpdates,
	installUpdate,
} = useUpdateStatus();

watch(showUpdateDialog, (visible, wasVisible): void => {
	if (wasVisible && !visible && status.value === 'complete') {
		// The update replaces hashed admin assets. Load the new bundle before
		// navigating to a lazy-loaded page from this pre-update browser session.
		window.location.reload();
	}
});

// Install only for an update the last read confirmed: after a failed read Check stays, to read again. While an update
// runs the backend restarts and its reads fail, so Install stays then to reopen the progress
const canInstall = computed<boolean>((): boolean => isUpdating.value || (updateAvailable.value && latestVersion.value !== null && !readFailed.value));

// "Up to date" only once the backend answered with both versions: without the installed one the state is being
// checked or could not be read, and without the latest one the backend could not look it up (it then answers with
// `latest_version: null` and no update), so whether there is one is not known. A failed read after a good one keeps
// the versions read before, which are no longer current: it outweighs an update found before, too
const state = computed<{ status: StatusTagStatus; label: string; title: string }>((): { status: StatusTagStatus; label: string; title: string } => {
	if (isUpdating.value) {
		return { status: 'primary', label: t('systemModule.states.update.running'), title: t('systemModule.texts.update.installing') };
	}

	if (readFailed.value || currentVersion.value === null || latestVersion.value === null) {
		return {
			status: 'info',
			label: t('systemModule.states.update.unknown'),
			title: loading.value ? t('systemModule.texts.update.checking') : t('systemModule.texts.update.noVersionInfo'),
		};
	}

	if (updateAvailable.value) {
		return {
			status: 'warn',
			label: t('systemModule.states.update.available'),
			title: t('systemModule.texts.update.available', { version: latestVersion.value }),
		};
	}

	return { status: 'ok', label: t('systemModule.states.update.upToDate'), title: t('systemModule.texts.update.upToDate') };
});

// Only what the backend told: this page can come from an older version than the one that runs
const info = computed<string>((): string =>
	[
		`${t('systemModule.labels.update.currentVersion')}: ${currentVersion.value ?? t('application.value.notAvailable')}`,
		lastChecked.value ? `${t('systemModule.labels.update.lastChecked')}: ${formatDayTime(lastChecked.value)}` : null,
	]
		.filter((part) => part !== null)
		.join(' · ')
);

const onOpenUpdateDialog = (): void => {
	if (!isUpdating.value) {
		status.value = 'idle';
		phase.value = null;
		progressPercent.value = null;
		error.value = null;
	}

	showUpdateDialog.value = true;
};

const onCheckForUpdates = async (): Promise<void> => {
	try {
		await checkForUpdates();
	} catch {
		ElNotification.error(t('systemModule.messages.update.checkFailed'));
	}
};

const onInstallUpdate = async (): Promise<void> => {
	try {
		await installUpdate(updateType.value === 'major');

		ElNotification.success(t('systemModule.messages.update.updateStarted'));
	} catch (err: unknown) {
		// The backend may have started the update; the dialog keeps showing it as running until the status reports a result
		if (isApiRequestTimeout(err)) {
			ElNotification.warning(t('systemModule.messages.update.installUnconfirmed'));

			return;
		}

		ElNotification.error(t('systemModule.messages.update.installFailed'));
	}
};

onMounted((): void => {
	void fetchStatus();
});
</script>
