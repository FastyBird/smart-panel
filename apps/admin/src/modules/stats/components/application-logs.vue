<template>
	<!-- Template 6: the Recent log panel, the newest application log lines; the whole log is one link away -->
	<el-card
		shadow="never"
		body-class="p-0!"
		data-test-id="application-logs"
	>
		<template #header>
			<div class="flex items-center justify-between gap-3">
				<h2 class="text-card-title m-0">{{ t('statsModule.headings.logs') }}</h2>
				<router-link
					v-if="isAdmin"
					:to="{ name: SystemModuleRouteNames.SYSTEM_LOGS }"
					class="text-link no-underline hover:underline"
					data-test-id="application-logs-open"
				>
					{{ t('statsModule.buttons.viewAll.title') }}
				</router-link>
			</div>
		</template>

		<state-view
			v-if="props.systemLogs.length === 0"
			:kind="props.loading ? 'loading' : props.failed ? 'error' : 'empty'"
			icon="mdi:console"
			:title="t(props.loading ? 'statsModule.texts.loadingLogs' : props.failed ? 'statsModule.texts.logsFailed' : 'statsModule.texts.noLogs')"
		/>

		<ul
			v-else
			class="m-0 p-0 list-none"
			data-test-id="application-logs-list"
		>
			<!-- On phone the message takes a line of its own under the time, the level and the source -->
			<li
				v-for="line in props.systemLogs"
				:key="line.id"
				class="grid grid-cols-[auto_auto_minmax(0,1fr)] tp:grid-cols-[64px_80px_120px_minmax(0,1fr)] items-center gap-x-2 gap-y-1 px-4 py-2 border-0 border-b border-solid border-light last:border-b-0 text-help"
				data-test-id="application-logs-row"
			>
				<time
					:datetime="line.ts"
					:title="formatDayTime(new Date(line.ts))"
					class="text-mono whitespace-nowrap"
				>
					{{ formatTime(new Date(line.ts)) }}
				</time>

				<status-tag
					:status="logLevelStatus(line.type)"
					:label="t(`systemModule.levels.${line.type}`)"
					class="justify-self-start"
				/>

				<span
					:title="line.tag || undefined"
					class="truncate"
				>
					{{ line.tag }}
				</span>

				<span
					:title="line.message || undefined"
					class="col-span-3 tp:col-span-1 truncate text-default"
				>
					{{ line.message }}
				</span>
			</li>
		</ul>
	</el-card>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { RouterLink } from 'vue-router';

import { ElCard } from 'element-plus';

import { StateView, StatusTag, useDayTime } from '../../../common';
import { RouteNames as SystemModuleRouteNames } from '../../system';
import { logLevelStatus } from '../../system/utils/system.utils';
import { useIsAdmin } from '../composables/useIsAdmin';

import type { IApplicationLogsProps } from './application-logs.types';

defineOptions({
	name: 'ApplicationLogs',
});

const props = withDefaults(defineProps<IApplicationLogsProps>(), {
	loading: false,
	failed: false,
});

const { t } = useI18n();

const { isAdmin } = useIsAdmin();
const { formatDayTime, formatTime } = useDayTime();
</script>
