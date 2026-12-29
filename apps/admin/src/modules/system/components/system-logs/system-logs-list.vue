<template>
	<state-view
		v-if="props.items.length === 0 && props.failed && !props.loading"
		kind="error"
		icon="mdi:console"
		:title="t('systemModule.texts.systemLogs.loadError')"
		data-test-id="system-logs-error"
	>
		<template #action>
			<el-button
				plain
				@click="emit('retry')"
			>
				{{ t('systemModule.buttons.retry.title') }}
			</el-button>
		</template>
	</state-view>

	<state-view
		v-else-if="props.items.length === 0 && props.loading"
		kind="loading"
		icon="mdi:console"
		:title="t('systemModule.texts.systemLogs.loadingLogs')"
	/>

	<state-view
		v-else-if="props.items.length === 0 && props.filtersActive"
		kind="empty"
		icon="mdi:filter-off-outline"
		:title="t('systemModule.texts.systemLogs.noFilteredLogs')"
		data-test-id="system-logs-no-matches"
	>
		<!-- The filters apply to the entries read so far: older ones may still match, so Load more stays -->
		<template #action>
			<el-button
				v-if="props.hasMore"
				:loading="props.loading"
				data-test-id="system-logs-no-matches-load-more"
				@click="emit('load-more')"
			>
				{{ t('systemModule.buttons.loadMore.title') }}
			</el-button>
			<el-button
				plain
				@click="emit('reset-filters')"
			>
				{{ t('systemModule.buttons.resetFilters.title') }}
			</el-button>
		</template>
	</state-view>

	<state-view
		v-else-if="props.items.length === 0 && !props.hasMore"
		kind="empty"
		icon="mdi:console"
		:title="t('systemModule.texts.systemLogs.noLogs')"
		data-test-id="system-logs-empty"
	/>

	<!-- A chronological feed, newest first, so it pages with Load more. A table from tablet up, rows on phone -->
	<div
		v-else
		class="flex flex-col flex-1 min-h-0"
	>
		<!-- A failed read keeps the entries read before; newer ones are missing then -->
		<el-alert
			v-if="props.failed"
			type="warning"
			:closable="false"
			:title="t('systemModule.texts.systemLogs.stale')"
			show-icon
			class="shrink-0 rounded-none!"
			data-test-id="system-logs-stale"
		/>

		<ul
			v-if="isPhone"
			:aria-label="t('systemModule.headings.systemLogs.list')"
			class="flex flex-col flex-1 min-h-0 overflow-y-auto m-0 p-0 list-none"
			data-test-id="system-logs-list"
		>
			<li
				v-for="entry in props.items"
				:key="entry.id"
				class="border-b border-b-solid border-light"
			>
				<button
					type="button"
					:aria-current="props.activeId === entry.id ? 'true' : undefined"
					:class="[
						'flex flex-col gap-1 w-full px-4 py-2.5 border-0 text-left font-inherit cursor-pointer',
						props.activeId === entry.id ? 'bg-primary-soft' : 'bg-transparent hover:bg-fill-light',
					]"
					:data-entry-id="entry.id"
					data-test-id="system-logs-row"
					@click="emit('open', entry.id)"
				>
					<span class="flex items-center gap-2 min-w-0 w-full">
						<status-tag
							:status="logLevelStatus(entry.type)"
							:label="t(`systemModule.levels.${entry.type}`)"
						/>
						<span class="text-help truncate">{{ t(`systemModule.sources.${entry.source}`) }}</span>
						<span class="flex-1" />
						<time
							:datetime="entry.ts"
							:title="formatFull(entry.ts)"
							class="text-caption tabular-nums shrink-0"
						>
							{{ formatRelative(entry.ts) }}
						</time>
					</span>

					<span class="text-body line-clamp-2 break-words">
						<span
							v-if="entry.tag"
							class="text-secondary"
						>
							[{{ entry.tag }}]
						</span>
						{{ entry.message ?? t('systemModule.texts.systemLogs.noMessage') }}
					</span>
				</button>
			</li>
		</ul>

		<el-table
			v-else
			v-table-row-activation="tableRowActivation(props.items)"
			:data="props.items"
			:aria-label="t('systemModule.headings.systemLogs.list')"
			:row-class-name="rowClassName"
			table-layout="fixed"
			row-key="id"
			height="100%"
			class="flex-1"
			data-test-id="system-logs-table"
			@row-click="onRowActivate"
		>
			<el-table-column
				:label="t('systemModule.fields.systemLogs.time.title')"
				:width="timeWidth"
			>
				<template #default="{ row }: { row: ILogEntry }">
					<time
						:datetime="row.ts"
						:title="formatFull(row.ts)"
						class="block text-mono text-secondary whitespace-nowrap"
					>
						{{ formatExactTime(new Date(row.ts)) }}
					</time>
				</template>
			</el-table-column>

			<el-table-column
				:label="t('systemModule.fields.systemLogs.level.title')"
				:width="110"
			>
				<template #default="{ row }: { row: ILogEntry }">
					<status-tag
						:status="logLevelStatus(row.type)"
						:label="t(`systemModule.levels.${row.type}`)"
					/>
				</template>
			</el-table-column>

			<el-table-column
				:label="t('systemModule.fields.systemLogs.source.title')"
				:width="190"
			>
				<template #default="{ row }: { row: ILogEntry }">
					<span
						:title="sourceOf(row)"
						class="block truncate text-mono"
						data-test-id="system-logs-source"
					>
						{{ sourceOf(row) }}
					</span>
				</template>
			</el-table-column>

			<el-table-column
				:label="t('systemModule.fields.systemLogs.message.title')"
				:min-width="240"
			>
				<template #default="{ row }: { row: ILogEntry }">
					<span
						:title="row.message || undefined"
						:class="['block truncate', row.message ? 'text-body' : 'text-secondary']"
						data-test-id="system-logs-message"
					>
						{{ row.message ?? t('systemModule.texts.systemLogs.noMessage') }}
					</span>
				</template>
			</el-table-column>
		</el-table>

		<div class="flex flex-wrap items-center justify-between gap-2 min-h-[36px] px-4 py-1 text-help">
			<span data-test-id="system-logs-count">
				{{ t('systemModule.texts.systemLogs.loaded', { count: props.items.length }, props.items.length) }}
			</span>
			<el-button
				v-if="props.hasMore"
				type="primary"
				link
				:loading="props.loading"
				data-test-id="system-logs-load-more"
				@click="emit('load-more')"
			>
				{{ t('systemModule.buttons.loadMore.title') }}
			</el-button>
			<span v-else>{{ t('systemModule.texts.systemLogs.noMoreEntries') }}</span>
		</div>
	</div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElAlert, ElButton, ElTable, ElTableColumn } from 'element-plus';

import { useNow } from '@vueuse/core';

import { StateView, StatusTag, useDayTime, useListRowActivation, useSizeClass, vTableRowActivation } from '../../../../common';
import { SystemModuleLogEntrySource } from '../../../../openapi.constants';
import { formatRelativeTime } from '../../../notifications/notifications.utils';
import type { ILogEntry } from '../../store/logs-entries.store.types';
import { logLevelStatus } from '../../utils/system.utils';

import type { ISystemLogsListProps } from './system-logs-list.types';

defineOptions({
	name: 'SystemLogsList',
});

const props = withDefaults(defineProps<ISystemLogsListProps>(), {
	activeId: null,
	failed: false,
});

const emit = defineEmits<{
	(e: 'open', id: ILogEntry['id']): void;
	(e: 'reset-filters'): void;
	(e: 'load-more'): void;
	(e: 'retry'): void;
}>();

const { t, locale } = useI18n();
const { formatExactTime, isToday } = useDayTime();
const { isPhone } = useSizeClass();

const { onRowActivate, tableRowActivation } = useListRowActivation<ILogEntry>({ primary: (entry) => (): void => emit('open', entry.id) });

// Room for the date only while there are entries of an earlier day
const timeWidth = computed<number>((): number => (props.items.every((entry) => isToday(new Date(entry.ts))) ? 150 : 205));

const rowClassName = ({ row }: { row: ILogEntry }): string => (row.id === props.activeId ? 'cursor-pointer current-row' : 'cursor-pointer');

// The part of the backend that wrote the line; another application is named, with its own part when the line has one
const sourceOf = (entry: ILogEntry): string => {
	const source = t(`systemModule.sources.${entry.source}`);

	return entry.source === SystemModuleLogEntrySource.backend ? (entry.tag ?? source) : [source, entry.tag].filter((part) => part).join(' · ');
};

// The relative times move on while the list stays open, live tail or not
const now = useNow({ interval: 30_000 });

const formatRelative = (iso: string): string => formatRelativeTime(new Date(iso), locale.value, now.value);

const formatFull = (iso: string): string => new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium', timeStyle: 'medium' }).format(new Date(iso));
</script>
