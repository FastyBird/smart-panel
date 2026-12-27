<template>
	<el-table
		ref="tableEl"
		v-loading="props.loading && props.items.length > 0"
		v-table-row-activation="tableRowActivation(props.items)"
		:element-loading-text="t('dashboardModule.texts.pages.loadingPages')"
		:data="props.items"
		:default-sort="
			typeof props.sortBy !== 'undefined' && props.sortDir !== null
				? { prop: props.sortBy, order: props.sortDir === 'desc' ? 'descending' : 'ascending' }
				: undefined
		"
		table-layout="fixed"
		row-key="id"
		class="pages-table flex-grow"
		:style="{ maxHeight: tableHeight + 'px' }"
		:max-height="tableHeight"
		:row-class-name="rowClassName"
		@dragover="onDragOver"
		@drop="onDrop"
		@sort-change="onSortData"
		@selection-change="onSelectionChange"
		@row-click="onRowActivate"
	>
		<template #empty>
			<pages-empty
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

		<!-- The order is the swipe order on the display: drag a row by its handle, or focus the handle and use the arrow keys -->
		<el-table-column
			:label="t('dashboardModule.table.pages.columns.order.title')"
			prop="order"
			sortable="custom"
			:sort-orders="['ascending', 'descending']"
			:width="96"
			align="center"
		>
			<template #default="scope">
				<el-tooltip
					:content="
						props.reorderable
							? t('dashboardModule.table.pages.reorder.hint')
							: (props.reorderDisabledHint ?? t('dashboardModule.table.pages.reorder.disabled'))
					"
					placement="top"
				>
					<button
						:aria-label="t('dashboardModule.table.pages.reorder.handle', { page: scope.row.title, order: scope.row.order })"
						:aria-disabled="!props.reorderable"
						:draggable="props.reorderable"
						:class="[
							'pages-table__handle inline-flex items-center justify-center p-0 border-0 rounded bg-transparent text-regular',
							props.reorderable ? 'cursor-grab' : 'cursor-not-allowed opacity-40',
						]"
						type="button"
						data-test-id="pages-drag-handle"
						@click.stop
						@dragstart="onDragStart($event, scope.row)"
						@dragend="onDragEnd"
						@keydown.up.prevent="onMoveBy(scope.row, -1)"
						@keydown.down.prevent="onMoveBy(scope.row, 1)"
					>
						<icon
							icon="mdi:drag-vertical"
							width="18"
							height="18"
							aria-hidden="true"
						/>
					</button>
				</el-tooltip>
			</template>
		</el-table-column>

		<el-table-column
			:label="t('dashboardModule.table.pages.columns.title.title')"
			prop="title"
			sortable="custom"
			:sort-orders="['ascending', 'descending']"
			:min-width="200"
		>
			<template #default="scope">
				<div class="flex items-center gap-2.5 min-w-0">
					<pages-table-column-icon :page="scope.row" />

					<div class="flex flex-col flex-1 min-w-0">
						<span class="block text-row-title truncate">{{ scope.row.title }}</span>
					</div>
				</div>
			</template>
		</el-table-column>

		<el-table-column
			:label="t('dashboardModule.table.pages.columns.type.title')"
			prop="type"
			sortable="custom"
			:sort-orders="['ascending', 'descending']"
			:width="180"
		>
			<template #default="scope">
				<pages-table-column-plugin :page="scope.row" />
			</template>
		</el-table-column>

		<el-table-column
			v-if="!isTabletPortrait"
			:label="t('dashboardModule.table.pages.columns.display.title')"
			prop="display"
			:min-width="200"
		>
			<template #default="scope">
				<span
					:class="['block truncate', shownOn(scope.row).kind === 'some' ? 'text-body' : 'text-muted']"
					data-test-id="pages-shown-on"
				>
					{{ shownOnLabel(scope.row) }}
				</span>
			</template>
		</el-table-column>

		<el-table-column
			:label="t('dashboardModule.table.pages.columns.state.title')"
			:width="140"
		>
			<template #default="scope">
				<status-tag
					v-if="shownOn(scope.row).kind !== 'unknown'"
					status="ok"
					:label="t('dashboardModule.table.pages.columns.state.shown')"
					data-test-id="pages-state"
				/>
				<span
					v-else
					class="text-muted"
				>
					—
				</span>
			</template>
		</el-table-column>

		<el-table-column
			:width="isTabletPortrait ? 96 : 210"
			align="right"
			fixed="right"
		>
			<template #default="scope">
				<pages-row-actions
					:page="scope.row"
					:compact="isTabletPortrait"
					@configure="(to: string | RouteLocationRaw) => emit('configure', to)"
					@detail="(id: IPage['id']) => emit('detail', id)"
					@edit="(id: IPage['id']) => emit('edit', id)"
					@remove="(id: IPage['id']) => emit('remove', id)"
				/>
			</template>
		</el-table-column>
	</el-table>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import type { RouteLocationRaw } from 'vue-router';

import { ElTable, ElTableColumn, ElTooltip, vLoading } from 'element-plus';

import { Icon } from '@iconify/vue';
import { useVModel } from '@vueuse/core';

import { StatusTag, TableSelectionColumn, useListRowActivation, useSizeClass, vTableRowActivation } from '../../../../common';
import { useDisplays } from '../../../displays';
import type { IPagesFilter } from '../../composables/types';
import { pageDisplayIds } from '../../dashboard.utils';
import type { IPage } from '../../store/pages.store.types';

import PagesEmpty from './pages-empty.vue';
import PagesRowActions from './pages-row-actions.vue';
import PagesTableColumnIcon from './pages-table-column-icon.vue';
import PagesTableColumnPlugin from './pages-table-column-plugin.vue';
import type { IPagesTableProps } from './pages-table.types';

defineOptions({
	name: 'PagesTable',
});

const props = defineProps<IPagesTableProps>();

const emit = defineEmits<{
	(e: 'configure', to: string | RouteLocationRaw): void;
	(e: 'detail', id: IPage['id']): void;
	(e: 'edit', id: IPage['id']): void;
	(e: 'remove', id: IPage['id']): void;
	(e: 'reset-filters'): void;
	(e: 'selected-changes', selected: IPage[]): void;
	(e: 'update:filters', filters: IPagesFilter): void;
	(e: 'update:sort-by', by: 'title' | 'type' | 'order' | undefined): void;
	(e: 'update:sort-dir', dir: 'asc' | 'desc' | null): void;
	(e: 'reorder', id: IPage['id'], targetId: IPage['id']): void;
}>();

const { t } = useI18n();

// Tablet portrait keeps the title, type, order and state; the displays a page shows on are on its detail page
const { isTabletPortrait } = useSizeClass();

const tableEl = ref<InstanceType<typeof ElTable> | null>(null);

const tableHeight = computed<number>((): number => props.tableHeight ?? 400);

useVModel(props, 'filters', emit);

const { displays, isLoaded: displaysLoaded } = useDisplays();

type ShownOn = { kind: 'all' } | { kind: 'some'; names: string[] } | { kind: 'unknown' };

/*
 * Where a page shows: no displays chosen means every display. Removing a display drops it from the pages it was
 * chosen on, so chosen IDs no longer in the displays list are gone and a page left with none shows on every display.
 * Until the displays load, a page with chosen displays reads as unknown.
 */
const shownOn = (page: IPage): ShownOn => {
	const ids = pageDisplayIds(page, displaysLoaded.value ? displays.value.map((display) => display.id) : null);

	if (ids.length === 0) {
		return { kind: 'all' };
	}

	if (!displaysLoaded.value) {
		return { kind: 'unknown' };
	}

	return { kind: 'some', names: displays.value.filter((display) => ids.includes(display.id)).map((display) => display.name || display.macAddress) };
};

const shownOnLabel = (page: IPage): string => {
	const shown = shownOn(page);

	switch (shown.kind) {
		case 'all':
			return t('dashboardModule.table.pages.columns.display.all');
		case 'some':
			return shown.names.join(', ');
		default:
			return '—';
	}
};

// Drag and drop reorder, by the handle only. The rows are the drop targets
const draggedId = ref<IPage['id'] | null>(null);
const dropTargetId = ref<IPage['id'] | null>(null);

const rowAt = (event: DragEvent): IPage | null => {
	const target = event.target instanceof Element ? event.target.closest('tr.el-table__row') : null;

	if (target === null || tableEl.value === null) {
		return null;
	}

	const rows = Array.from((tableEl.value.$el as HTMLElement).querySelectorAll('.el-table__body tr.el-table__row'));

	return props.items[rows.indexOf(target)] ?? null;
};

const onDragStart = (event: DragEvent, page: IPage): void => {
	if (!props.reorderable) {
		event.preventDefault();

		return;
	}

	draggedId.value = page.id;

	if (event.dataTransfer) {
		event.dataTransfer.effectAllowed = 'move';
		event.dataTransfer.setData('text/plain', page.id);
	}
};

const onDragOver = (event: DragEvent): void => {
	if (draggedId.value === null || !props.reorderable) {
		return;
	}

	const row = rowAt(event);

	if (row === null) {
		return;
	}

	event.preventDefault();

	if (event.dataTransfer) {
		event.dataTransfer.dropEffect = 'move';
	}

	dropTargetId.value = row.id === draggedId.value ? null : row.id;
};

const onDrop = (event: DragEvent): void => {
	if (draggedId.value === null) {
		return;
	}

	event.preventDefault();

	// A filter, sort or page size changed while dragging: the rows no longer show the whole swipe order
	if (!props.reorderable) {
		onDragEnd();

		return;
	}

	const row = rowAt(event);

	if (row !== null && row.id !== draggedId.value) {
		emit('reorder', draggedId.value, row.id);
	}

	onDragEnd();
};

const onDragEnd = (): void => {
	draggedId.value = null;
	dropTargetId.value = null;
};

// Reordering turned off mid-drag (a filter, sort or page size change) cancels the drag
watch(
	() => props.reorderable,
	(reorderable) => {
		if (!reorderable) {
			onDragEnd();
		}
	}
);

// Arrow up and down on a focused handle move the page one place
const onMoveBy = (page: IPage, step: -1 | 1): void => {
	if (!props.reorderable) {
		return;
	}

	const index = props.items.findIndex((item) => item.id === page.id);
	const target = props.items[index + step];

	if (index !== -1 && target) {
		emit('reorder', page.id, target.id);
	}
};

const rowClassName = ({ row }: { row: IPage }): string => {
	if (row.id === dropTargetId.value) {
		// The page lands above the target when it moves up, below it when it moves down
		const from = props.items.findIndex((item) => item.id === draggedId.value);
		const to = props.items.findIndex((item) => item.id === row.id);

		return from !== -1 && from < to ? 'pages-table__drop-target pages-table__drop-target--after' : 'pages-table__drop-target';
	}

	return row.id === draggedId.value ? 'pages-table__dragged' : '';
};

const onSortData = ({ prop, order }: { prop: 'title' | 'type' | 'order'; order: 'ascending' | 'descending' | null }): void => {
	emit('update:sort-by', order === null ? undefined : prop);
	emit('update:sort-dir', order === 'descending' ? 'desc' : order === 'ascending' ? 'asc' : null);
};

const onSelectionChange = (selected: IPage[]): void => {
	emit('selected-changes', selected);
};

// A row opens the record's primary view (spec section 5, list page)
const { onRowActivate, tableRowActivation } = useListRowActivation<IPage>({
	primary: (row) => (): void => emit('detail', row.id),
	edit: (row) => (): void => emit('edit', row.id),
});

// The filter bar's Clear selection
const clearSelection = (): void => {
	tableEl.value?.clearSelection();
};

defineExpose({ clearSelection });

// The row checkbox reads "Select <name>"
const selectionName = (row: IPage): string => row.title;
</script>

<style scoped>
.pages-table :deep(.pages-table__drop-target > td) {
	box-shadow: inset 0 2px 0 var(--el-color-primary);
}

.pages-table :deep(.pages-table__drop-target--after > td) {
	box-shadow: inset 0 -2px 0 var(--el-color-primary);
}

/* The row being dragged gets a fill, not a fade: faded text drops below the contrast floor (spec section 2) */
.pages-table :deep(.pages-table__dragged > td.el-table__cell) {
	background-color: var(--el-fill-color);
}

/* 32 px with a mouse, 40 px on touch screens like every other icon button (spec section 6) */
.pages-table__handle {
	width: 32px;
	height: 32px;
}

.pages-table__handle:focus-visible {
	outline: var(--fb-focus-ring-width) solid var(--fb-focus-ring-color);
	outline-offset: var(--fb-focus-ring-offset);
}

@media (pointer: coarse) {
	.pages-table__handle {
		width: 40px;
		height: 40px;
	}
}
</style>
