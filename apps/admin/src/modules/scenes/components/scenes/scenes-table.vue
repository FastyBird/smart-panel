<template>
	<el-table
		ref="tableEl"
		v-loading="props.loading && props.items.length > 0"
		v-table-row-activation="tableRowActivation(props.items)"
		:element-loading-text="t('scenes.texts.loadingScenes')"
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
		@selection-change="onSelectionChange"
		@row-click="onRowActivate"
	>
		<template #empty>
			<scenes-empty
				:loading="props.loading"
				:filters-active="props.filtersActive"
				@reset-filters="emit('reset-filters')"
			/>
		</template>

		<table-selection-column
			fixed="left"
			:width="40"
			:item-name="selectionName"
		/>

		<el-table-column
			:label="t('scenes.fields.scene')"
			prop="name"
			sortable="custom"
			:sort-orders="['ascending', 'descending']"
			:min-width="180"
		>
			<template #default="scope">
				<div class="flex items-center gap-2.5 min-w-0">
					<scenes-table-column-icon :scene="scope.row" />

					<div class="flex flex-col flex-1 min-w-0">
						<span class="block text-row-title truncate">{{ scope.row.name }}</span>
						<!-- The category and the last run keep their place under the name now that Actions has the column.
							Only the description gives way when the column is narrow; the last run moves to a line of its own
							and wraps there rather than being cut, and the title holds the full line -->
						<span
							class="flex flex-wrap min-w-0 gap-x-1 text-help"
							:title="subLine(scope.row)"
							data-test-id="scene-sub-line"
						>
							<span class="min-w-0 max-w-full truncate">{{ subLineLead(scope.row) }}</span>
							<span
								v-if="scope.row.lastTriggeredAt"
								class="min-w-0 max-w-full break-words"
								data-test-id="scene-last-triggered"
							>
								· {{ t('scenes.fields.lastTriggeredAt', { time: formatDate(scope.row.lastTriggeredAt) }) }}
							</span>
						</span>
					</div>
				</div>
			</template>
		</el-table-column>

		<el-table-column
			:label="t('scenes.fields.space')"
			prop="primarySpaceId"
			:width="180"
		>
			<template #default="scope">
				<span class="text-body">{{ getSpaceName(scope.row.primarySpaceId) }}</span>
			</template>
		</el-table-column>

		<el-table-column
			v-if="!isTabletPortrait"
			:label="t('scenes.fields.actions')"
			:width="130"
		>
			<template #default="scope">
				<span
					class="text-body"
					data-test-id="scene-actions-count"
				>
					{{ t('scenes.texts.actionsCount', actionsCount(scope.row.id)) }}
				</span>
			</template>
		</el-table-column>

		<el-table-column
			:label="t('scenes.fields.enabled')"
			prop="enabled"
			:width="120"
		>
			<template #default="scope">
				<status-tag
					:status="scope.row.enabled ? 'ok' : 'warn'"
					:label="scope.row.enabled ? t('scenes.filters.enabled.values.enabled') : t('scenes.filters.enabled.values.disabled')"
				/>
			</template>
		</el-table-column>

		<el-table-column
			:width="176"
			align="right"
			fixed="right"
		>
			<template #default="scope">
				<scenes-row-actions
					:scene="scope.row"
					:triggering="props.triggering.includes(scope.row.id)"
					@trigger="(id: IScene['id']) => emit('trigger', id)"
					@edit="(id: IScene['id']) => emit('edit', id)"
					@remove="(id: IScene['id']) => emit('remove', id)"
				/>
			</template>
		</el-table-column>
	</el-table>
</template>

<script setup lang="ts">
import { computed, inject, ref } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElTable, ElTableColumn, vLoading } from 'element-plus';

import { useVModel } from '@vueuse/core';

import { StatusTag, TableSelectionColumn, injectStoresManager, useListRowActivation, useSizeClass, vTableRowActivation } from '../../../../common';
import type { IScenesFilter } from '../../composables/types';
import { scenesActionsStoreKey } from '../../store/keys';
import type { IScene } from '../../store/scenes.store.types';

import ScenesEmpty from './scenes-empty.vue';
import ScenesRowActions from './scenes-row-actions.vue';
import ScenesTableColumnIcon from './scenes-table-column-icon.vue';
import type { IScenesTableProps } from './scenes-table.types';

defineOptions({
	name: 'ScenesTable',
});

const props = defineProps<IScenesTableProps>();

const emit = defineEmits<{
	(e: 'edit', id: IScene['id']): void;
	(e: 'remove', id: IScene['id']): void;
	(e: 'trigger', id: IScene['id']): void;
	(e: 'reset-filters'): void;
	(e: 'selected-changes', selected: IScene[]): void;
	(e: 'update:filters', filters: IScenesFilter): void;
	(e: 'update:sort-by', by: 'name' | 'category' | 'order' | undefined): void;
	(e: 'update:sort-dir', dir: 'asc' | 'desc' | null): void;
}>();

const { t, locale } = useI18n();

const { isTabletPortrait } = useSizeClass();

const tableEl = ref<InstanceType<typeof ElTable> | null>(null);

// Inject spaces from parent (passed through provide)
const spaces = inject<{ value: Array<{ id: string; name: string }> }>('spaces', { value: [] });

useVModel(props, 'filters', emit);

const tableHeight = computed<number>(() => props.tableHeight);

const getSpaceName = (primarySpaceId: string | null | undefined): string => {
	if (!primarySpaceId) {
		return t('scenes.fields.wholeHome');
	}
	const space = spaces.value.find((s) => s.id === primarySpaceId);
	return space?.name || t('scenes.fields.wholeHome');
};

const formatDate = (date: Date): string => {
	return new Intl.DateTimeFormat(locale.value, {
		dateStyle: 'medium',
		timeStyle: 'short',
	}).format(date);
};

const actionsStore = injectStoresManager().getStore(scenesActionsStoreKey);

// The list loads each scene with its actions, so the count needs no request of its own
const actionsCount = (id: IScene['id']): number => actionsStore.countForScene(id);

// The description, or the category when there is none
const subLineLead = (scene: IScene): string => scene.description || t(`scenes.categories.${scene.category}`);

// "Wake up gently · Last triggered 12 Mar 2026, 07:00"
const subLine = (scene: IScene): string => {
	const parts = [subLineLead(scene)];

	if (scene.lastTriggeredAt) {
		parts.push(t('scenes.fields.lastTriggeredAt', { time: formatDate(scene.lastTriggeredAt) }));
	}

	return parts.join(' · ');
};

const onSortData = ({ prop, order }: { prop: 'name' | 'category' | 'order'; order: 'ascending' | 'descending' | null }): void => {
	emit('update:sort-by', order === null ? undefined : prop);
	emit('update:sort-dir', order === 'descending' ? 'desc' : order === 'ascending' ? 'asc' : null);
};

const onSelectionChange = (selected: IScene[]): void => {
	emit('selected-changes', selected);
};

// Scenes have no detail page: a row opens the Edit drawer when the scene can be edited
const { onRowActivate, tableRowActivation } = useListRowActivation<IScene>({
	edit: (row) => (row.editable ? (): void => emit('edit', row.id) : null),
});

// The filter bar's Clear selection
const clearSelection = (): void => {
	tableEl.value?.clearSelection();
};

defineExpose({ clearSelection, getSpaceName });

// The row checkbox reads "Select <name>"
const selectionName = (row: IScene): string => row.name;
</script>
