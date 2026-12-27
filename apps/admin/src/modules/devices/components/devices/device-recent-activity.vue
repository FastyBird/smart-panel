<template>
	<el-card
		shadow="never"
		body-class="px-4! py-3!"
		data-test-id="device-recent-activity"
	>
		<template #header>
			<div class="flex items-center justify-between gap-3">
				<h2 class="text-card-title m-0">{{ t('devicesModule.headings.devices.recentActivity') }}</h2>
				<el-button
					v-if="props.logs.length > 0"
					link
					type="primary"
					data-test-id="device-recent-activity-all"
					@click="emit('show-logs')"
				>
					{{ t('devicesModule.buttons.showLogs.title') }}
				</el-button>
			</div>
		</template>

		<ul
			v-if="entries.length > 0"
			class="flex flex-col gap-3 m-0 p-0 list-none"
		>
			<li
				v-for="entry in entries"
				:key="entry.id"
				class="flex gap-2.5 min-w-0"
			>
				<span
					:class="['w-2 h-2 mt-[7px] rounded-full shrink-0', DOTS[logLevelStatus(entry.type)]]"
					aria-hidden="true"
				/>
				<span class="flex flex-col min-w-0">
					<span class="text-body text-default line-clamp-2 break-words">
						{{ entry.message ?? t('devicesModule.texts.devices.activityWithoutMessage') }}
					</span>
					<time
						:datetime="entry.ts"
						class="text-help"
					>
						{{ formatRelativeTime(new Date(entry.ts), locale, now) }}
					</time>
				</span>
			</li>
		</ul>

		<p
			v-if="entries.length === 0 || props.failed"
			:class="['text-help m-0', { 'mt-3': entries.length > 0 }]"
		>
			{{ emptyText }}
		</p>
	</el-card>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElButton, ElCard } from 'element-plus';

import { useNow } from '@vueuse/core';

import type { StatusTagStatus } from '../../../../common';
import { formatRelativeTime } from '../../../notifications/notifications.utils';
import type { ILogEntry } from '../../../system/store/logs-entries.store.types';
import { logLevelStatus } from '../../../system/utils/system.utils';

import type { IDeviceRecentActivityProps } from './device-recent-activity.types';

defineOptions({
	name: 'DeviceRecentActivity',
});

const DOTS: Record<StatusTagStatus, string> = {
	ok: 'bg-[var(--el-color-success)]',
	warn: 'bg-[var(--el-color-warning)]',
	danger: 'bg-[var(--el-color-danger)]',
	critical: 'bg-[var(--el-color-danger)]',
	info: 'bg-[var(--el-color-info)]',
	primary: 'bg-[var(--el-color-primary)]',
};

const props = withDefaults(defineProps<IDeviceRecentActivityProps>(), {
	loaded: false,
	failed: false,
});

const emit = defineEmits<{
	(e: 'show-logs'): void;
}>();

const { t, locale } = useI18n();

const now = useNow({ interval: 30_000 });

const entries = computed<ILogEntry[]>((): ILogEntry[] => props.logs.slice(0, 3));

const emptyText = computed<string>((): string => {
	if (props.failed) {
		return t('devicesModule.texts.devices.activityNotLoaded');
	}

	return props.loaded ? t('devicesModule.texts.devices.noActivity') : t('devicesModule.texts.devices.loadingActivity');
});
</script>
