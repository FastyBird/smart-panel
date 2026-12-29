<template>
	<!-- Template 6: the Smart Panel panel, the installed and the latest version. The update itself is started on the system
	     page, which asks for a confirmation and shows its progress -->
	<el-card
		shadow="never"
		body-class="flex flex-wrap items-center gap-x-6 gap-y-3 p-4!"
		data-test-id="application-overview"
	>
		<template #header>
			<div class="flex items-center justify-between gap-3">
				<h2 class="text-card-title m-0">{{ t('statsModule.headings.applicationOverview') }}</h2>
				<status-tag
					:status="state.status"
					:label="state.label"
					data-test-id="application-overview-state"
				/>
			</div>
		</template>

		<kv-grid
			:items="items"
			:cols="4"
			class="flex-1 min-w-[260px] grid-cols-2! tp:grid-cols-4!"
		/>

		<div
			v-if="hasUpdate"
			class="flex items-center gap-4"
		>
			<a
				v-if="isAdmin && props.changelogUrl"
				:href="props.changelogUrl"
				class="text-link no-underline hover:underline"
				target="_blank"
				rel="noopener noreferrer"
				data-test-id="application-overview-notes"
			>
				{{ t('systemModule.buttons.update.releaseNotes') }}
			</a>
			<el-button
				v-if="isAdmin"
				type="primary"
				data-test-id="application-overview-update"
				@click="emit('review')"
			>
				{{ t('statsModule.buttons.reviewUpdate.title') }}
			</el-button>
		</div>
	</el-card>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElButton, ElCard } from 'element-plus';

import { KvGrid, type KvGridItem, StatusTag, type StatusTagStatus, useDayTime } from '../../../common';
import { useIsAdmin } from '../composables/useIsAdmin';
import { releaseChannel } from '../stats.utils';

import type { IApplicationOverviewProps } from './application-overview.types';

defineOptions({
	name: 'ApplicationOverview',
});

const props = defineProps<IApplicationOverviewProps>();

const emit = defineEmits<{
	(e: 'review'): void;
}>();

const { t } = useI18n();

const { isAdmin } = useIsAdmin();
const { formatDayTime } = useDayTime();

// The bundle knows its own version, so the installed one shows even when the update status cannot be read
const installed = computed<string>((): string => props.currentVersion ?? __APP_VERSION__);

const hasUpdate = computed<boolean>((): boolean => props.updating || (props.updateAvailable && !props.failed));

const state = computed<{ status: StatusTagStatus; label: string }>((): { status: StatusTagStatus; label: string } => {
	if (props.updating) {
		return { status: 'primary', label: t('systemModule.states.update.running') };
	}

	if (props.failed || props.latestVersion === null) {
		return { status: 'info', label: t('systemModule.states.update.unknown') };
	}

	return props.updateAvailable
		? { status: 'warn', label: t('systemModule.states.update.available') }
		: { status: 'ok', label: t('systemModule.states.update.upToDate') };
});

const items = computed<KvGridItem[]>((): KvGridItem[] => [
	{ label: t('statsModule.fields.applicationOverview.installed.title'), value: installed.value },
	{ label: t('statsModule.fields.applicationOverview.latest.title'), value: props.latestVersion },
	{ label: t('statsModule.fields.applicationOverview.channel.title'), value: t(`statsModule.states.channel.${releaseChannel(installed.value)}`) },
	{
		label: t('statsModule.fields.applicationOverview.lastCheck.title'),
		value: props.lastChecked ? formatDayTime(props.lastChecked) : null,
	},
]);
</script>
