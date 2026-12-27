<template>
	<el-table
		v-loading="props.loading && props.items.length > 0"
		v-table-row-activation="tableRowActivation(props.items)"
		:element-loading-text="t('automations.texts.loadingAutomations')"
		:data="props.items"
		:default-sort="
			typeof props.sortBy !== 'undefined' && props.sortDir !== null
				? { prop: props.sortBy, order: props.sortDir === 'desc' ? 'descending' : 'ascending' }
				: undefined
		"
		table-layout="fixed"
		row-key="id"
		class="flex-grow"
		:style="{ maxHeight: tableHeight + 'px' }"
		:max-height="tableHeight"
		@sort-change="onSortData"
		@row-click="onRowActivate"
	>
		<template #empty>
			<state-view
				v-if="props.loading"
				kind="loading"
			/>

			<state-view
				v-else-if="props.loadFailed"
				kind="error"
				:title="t('automations.texts.loadFailed')"
			>
				<template #action>
					<el-button
						plain
						data-test-id="retry-load"
						@click="emit('retry')"
					>
						<template #icon>
							<icon icon="mdi:refresh" />
						</template>

						{{ t('automations.buttons.retry.title') }}
					</el-button>
				</template>
			</state-view>

			<state-view
				v-else-if="noResults"
				kind="empty"
				:icon="AUTOMATION_DEFAULT_ICON"
				:title="t('automations.texts.noAutomations')"
			/>

			<state-view
				v-else-if="props.filtersActive"
				kind="empty"
				icon="mdi:filter-multiple-outline"
				:title="t('automations.texts.noFilteredAutomations')"
			>
				<template #action>
					<el-button
						plain
						@click="emit('reset-filters')"
					>
						<template #icon>
							<icon icon="mdi:filter-off-outline" />
						</template>

						{{ t('automations.buttons.resetFilters.title') }}
					</el-button>
				</template>
			</state-view>
		</template>

		<el-table-column
			:label="t('automations.fields.name')"
			prop="name"
			sortable="custom"
			:sort-orders="['ascending', 'descending']"
			:min-width="180"
		>
			<template #default="scope">
				<div class="flex items-center gap-2.5 min-w-0">
					<span
						class="icon-tile"
						aria-hidden="true"
					>
						<icon
							:icon="scope.row.icon ?? AUTOMATION_DEFAULT_ICON"
							width="20"
							height="20"
						/>
					</span>

					<div class="flex flex-col flex-1 min-w-0">
						<span class="block text-row-title truncate">{{ scope.row.name }}</span>
						<span
							v-if="scope.row.description"
							class="block text-help truncate"
						>
							{{ scope.row.description }}
						</span>
					</div>
				</div>
			</template>
		</el-table-column>

		<el-table-column
			:label="t('automations.fields.space')"
			prop="spaceId"
			:width="200"
		>
			<template #default="scope">
				<span class="block text-body truncate">{{ getSpaceLabel(scope.row.spaceId) }}</span>
			</template>
		</el-table-column>

		<el-table-column
			:label="t('automations.fields.enabled')"
			prop="enabled"
			:width="100"
			align="center"
		>
			<template #default="scope">
				<!-- The switch follows the store: it moves once the backend has accepted the change -->
				<div @click.stop>
					<el-switch
						:model-value="scope.row.enabled"
						:loading="props.updating.includes(scope.row.id)"
						:aria-label="t('automations.aria.enabled', { automation: scope.row.name })"
						data-test-id="toggle-automation"
						@change="(value: string | number | boolean): void => emit('toggle-enabled', scope.row.id, value === true)"
					/>
				</div>
			</template>
		</el-table-column>

		<el-table-column
			:label="t('automations.fields.status')"
			prop="status"
			sortable="custom"
			:sort-orders="['ascending', 'descending']"
			:width="140"
		>
			<template #default="scope">
				<el-tooltip
					:content="t(`automations.statuses.${scope.row.status}.description`)"
					placement="top"
				>
					<status-tag
						:status="AUTOMATION_STATUS_TAGS[scope.row.status as AutomationStatus]"
						:label="t(`automations.statuses.${scope.row.status}.title`)"
						data-test-id="automation-status"
					/>
				</el-tooltip>
			</template>
		</el-table-column>

		<el-table-column
			:label="t('automations.fields.lastRun')"
			prop="lastTriggeredAt"
			sortable="custom"
			:sort-orders="['ascending', 'descending']"
			:width="200"
		>
			<template #default="scope">
				<template v-if="scope.row.lastTriggeredAt">
					<el-text
						size="small"
						class="block"
					>
						{{ formatDate(scope.row.lastTriggeredAt) }}
					</el-text>
					<el-text
						v-if="scope.row.lastRunStatus"
						size="small"
						:type="AUTOMATION_RUN_STATUS_COLORS[scope.row.lastRunStatus as AutomationRunStatus]"
						class="block leading-4"
					>
						{{ t(`automations.runStatuses.${scope.row.lastRunStatus}`) }}
					</el-text>
				</template>
				<el-text
					v-else
					size="small"
					type="info"
				>
					{{ t('automations.fields.neverRun') }}
				</el-text>
			</template>
		</el-table-column>

		<el-table-column
			:width="104"
			align="right"
			fixed="right"
		>
			<template #default="scope">
				<automations-row-actions
					:automation="scope.row"
					:exporting="props.exporting?.includes(scope.row.id) ?? false"
					@edit="(id: IAutomation['id']): void => emit('edit', id)"
					@flow="(id: IAutomation['id']): void => emit('flow', id)"
					@export="(id: IAutomation['id']): void => emit('export', id)"
					@remove="(id: IAutomation['id']): void => emit('remove', id)"
				/>
			</template>
		</el-table-column>
	</el-table>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElButton, ElSwitch, ElTable, ElTableColumn, ElText, ElTooltip, vLoading } from 'element-plus';

import { Icon } from '@iconify/vue';

import { StateView, StatusTag, useListRowActivation, vTableRowActivation } from '../../../../common';
import {
	AUTOMATION_DEFAULT_ICON,
	AUTOMATION_RUN_STATUS_COLORS,
	AUTOMATION_STATUS_TAGS,
	type AutomationRunStatus,
	type AutomationStatus,
} from '../../automations.constants';
import type { AutomationsSortBy } from '../../composables/types';
import { useAutomationSpaces } from '../../composables/useAutomationSpaces';
import type { IAutomation } from '../../store/automations.store.types';

import AutomationsRowActions from './automations-row-actions.vue';
import type { IAutomationsTableProps } from './automations-table.types';

defineOptions({
	name: 'AutomationsTable',
});

const props = defineProps<IAutomationsTableProps>();

const emit = defineEmits<{
	(e: 'edit', id: IAutomation['id']): void;
	(e: 'flow', id: IAutomation['id']): void;
	(e: 'export', id: IAutomation['id']): void;
	(e: 'remove', id: IAutomation['id']): void;
	(e: 'toggle-enabled', id: IAutomation['id'], enabled: boolean): void;
	(e: 'reset-filters'): void;
	(e: 'retry'): void;
	(e: 'update:sort-by', by: AutomationsSortBy | undefined): void;
	(e: 'update:sort-dir', dir: 'asc' | 'desc' | null): void;
}>();

const { t, locale } = useI18n();

const { getSpaceName } = useAutomationSpaces();

const noResults = computed<boolean>((): boolean => props.totalRows === 0);

const tableHeight = computed<number>(() => props.tableHeight);

// "Whole home" is what an automation without a space belongs to; a space that cannot be named
// (not loaded, or gone) is still a space
const getSpaceLabel = (spaceId: IAutomation['spaceId']): string => {
	if (spaceId === null) {
		return t('automations.fields.wholeHome');
	}

	return getSpaceName(spaceId) ?? t('automations.fields.unknownSpace');
};

// In the language of the application, which is not always the one of the browser
const formatDate = (date: Date): string => {
	return new Intl.DateTimeFormat(locale.value, {
		dateStyle: 'medium',
		timeStyle: 'short',
	}).format(date);
};

const onSortData = ({ prop, order }: { prop: AutomationsSortBy; order: 'ascending' | 'descending' | null }): void => {
	emit('update:sort-by', order === null ? undefined : prop);
	emit('update:sort-dir', order === 'descending' ? 'desc' : order === 'ascending' ? 'asc' : null);
};

// An automation's primary view is its flow editor
const { onRowActivate, tableRowActivation } = useListRowActivation<IAutomation>({
	primary: (row) => (): void => emit('flow', row.id),
	edit: (row) => (): void => emit('edit', row.id),
});
</script>
