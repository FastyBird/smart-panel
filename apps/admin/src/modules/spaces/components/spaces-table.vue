<template>
	<el-table
		ref="tableEl"
		v-loading="props.loading && props.items.length > 0"
		v-table-row-activation="tableRowActivation(rows)"
		:element-loading-text="t('spacesModule.texts.loadingSpaces')"
		:data="rows"
		:default-sort="
			typeof props.sortBy !== 'undefined' && props.sortDir !== null
				? { prop: props.sortBy, order: props.sortDir === 'desc' ? 'descending' : 'ascending' }
				: undefined
		"
		:span-method="spanMethod"
		:row-class-name="rowClassName"
		table-layout="fixed"
		row-key="id"
		class="spaces-table flex-grow"
		:style="{ maxHeight: tableHeight + 'px' }"
		:max-height="tableHeight"
		@row-click="onRowActivate"
		@sort-change="onSortData"
		@selection-change="onSelectionChange"
	>
		<template #empty>
			<spaces-empty
				:loading="props.loading"
				:filters-active="props.filtersActive"
				@reset-filters="emit('reset-filters')"
			/>
		</template>

		<table-selection-column
			fixed="left"
			:width="40"
			:item-name="selectionName"
			:selectable="(row: SpacesTableRow) => !isGroupRow(row) && !isFolded(row)"
		/>

		<el-table-column
			:width="56"
			align="center"
		>
			<template #default="scope">
				<!-- By zone: the group header spans the columns up to the actions -->
				<button
					v-if="isGroupRow(scope.row)"
					:aria-expanded="!collapsed.has(scope.row.id)"
					class="flex items-center gap-1.5 w-full p-0 border-0 bg-transparent text-left font-inherit cursor-pointer"
					type="button"
					data-test-id="spaces-group-header"
					@click="toggleGroup(scope.row.id)"
				>
					<icon
						:icon="collapsed.has(scope.row.id) ? 'mdi:chevron-right' : 'mdi:chevron-down'"
						width="16"
						height="16"
						aria-hidden="true"
					/>
					<span class="text-label">{{ groupTitle(scope.row) }}</span>
					<span class="text-help">· {{ groupCount(scope.row) }}</span>
				</button>

				<span
					v-else
					class="inline-flex items-center justify-center w-8 h-8 rounded-full bg-fill-light text-regular"
					aria-hidden="true"
				>
					<icon
						:icon="spaceIcon(scope.row)"
						width="20"
						height="20"
					/>
				</span>
			</template>
		</el-table-column>

		<el-table-column
			:label="t('spacesModule.table.columns.space')"
			prop="name"
			sortable="custom"
			:sort-orders="['ascending', 'descending']"
			:min-width="200"
		>
			<template #default="scope">
				<span class="block text-card-title truncate">{{ scope.row.name }}</span>
				<span
					v-if="scope.row.description"
					class="block text-help truncate"
				>
					{{ scope.row.description }}
				</span>
			</template>
		</el-table-column>

		<el-table-column
			:label="t('spacesModule.table.columns.type')"
			prop="type"
			sortable="custom"
			:sort-orders="['ascending', 'descending']"
			:width="200"
		>
			<template #default="scope">
				<spaces-table-column-plugin :space="scope.row" />
			</template>
		</el-table-column>

		<el-table-column
			v-if="!isTabletPortrait"
			:label="t('spacesModule.table.columns.parentZone')"
			:min-width="160"
		>
			<template #default="scope">
				<span :class="parentZoneName(scope.row) ? 'text-body' : 'text-muted'">{{ parentZoneName(scope.row) ?? '—' }}</span>
			</template>
		</el-table-column>

		<el-table-column
			:label="t('spacesModule.table.columns.devices')"
			:width="96"
			align="center"
		>
			<template #default="scope">
				<span
					class="text-body"
					data-test-id="spaces-devices-count"
				>
					{{ deviceCount(scope.row) ?? '—' }}
				</span>
			</template>
		</el-table-column>

		<el-table-column
			:label="t('spacesModule.table.columns.displays')"
			:width="96"
			align="center"
		>
			<template #default="scope">
				<span
					class="text-body"
					data-test-id="spaces-displays-count"
				>
					{{ displayCount(scope.row) ?? '—' }}
				</span>
			</template>
		</el-table-column>

		<!-- The flat list keeps the order column, so spaces can still be sorted the way the display lists them -->
		<el-table-column
			v-if="showOrder"
			:label="t('spacesModule.table.columns.order')"
			prop="displayOrder"
			sortable="custom"
			:sort-orders="['ascending', 'descending']"
			:width="100"
			align="center"
		>
			<template #default="scope">
				<span class="text-body">{{ scope.row.displayOrder }}</span>
			</template>
		</el-table-column>

		<el-table-column
			:width="232"
			align="right"
			fixed="right"
		>
			<template #default="scope">
				<spaces-table-column-actions
					v-if="!isGroupRow(scope.row)"
					:space="scope.row"
					@edit="(id: ISpace['id']) => emit('edit', id)"
					@remove="(id: ISpace['id']) => emit('remove', id)"
					@configure="(to: RouteLocationRaw) => emit('configure', to)"
				/>
			</template>
		</el-table-column>
	</el-table>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import type { RouteLocationRaw } from 'vue-router';

import { ElTable, ElTableColumn, vLoading } from 'element-plus';

import { Icon } from '@iconify/vue';
import { useVModel } from '@vueuse/core';

import { TableSelectionColumn, useListRowActivation, useSizeClass, vTableRowActivation } from '../../../common';
import { useSpaceConfigureRoute, useSpaces, useSpacesListCounts } from '../composables';
import type { ISpacesFilter } from '../composables/types';
import { SpaceType } from '../spaces.constants';
import { SPACES_NO_ZONE_GROUP_ID } from '../spaces.utils';
import type { ISpace } from '../store/spaces.store.types';

import SpacesEmpty from './spaces-empty.vue';
import SpacesTableColumnActions from './spaces-table-column-actions.vue';
import SpacesTableColumnPlugin from './spaces-table-column-plugin.vue';
import type { ISpacesTableGroupRow, ISpacesTableProps } from './spaces-table.types';

type SpacesTableRow = ISpace | ISpacesTableGroupRow;

defineOptions({
	name: 'SpacesTable',
});

const props = defineProps<ISpacesTableProps>();

const emit = defineEmits<{
	(e: 'edit', id: ISpace['id']): void;
	(e: 'remove', id: ISpace['id']): void;
	(e: 'configure', to: RouteLocationRaw): void;
	(e: 'reset-filters'): void;
	(e: 'update:filters', filters: ISpacesFilter): void;
	(e: 'update:sort-by', by: 'name' | 'type' | 'displayOrder' | undefined): void;
	(e: 'update:sort-dir', dir: 'asc' | 'desc' | null): void;
	(e: 'selected-changes', items: ISpace[]): void;
}>();

const { t } = useI18n();

const { isTabletPortrait } = useSizeClass();

const { spaces: allSpaces } = useSpaces();
const { deviceCount: spaceDeviceCount, displayCount: spaceDisplayCount } = useSpacesListCounts();

useVModel(props, 'filters', emit);

const tableEl = ref<InstanceType<typeof ElTable> | null>(null);

const tableHeight = computed<number>((): number => props.tableHeight ?? 400);

const isGroupRow = (row: SpacesTableRow): row is ISpacesTableGroupRow => 'kind' in row && row.kind === 'group';

const grouped = computed<boolean>((): boolean => (props.groups ?? []).length > 0);

// Order only means something in the flat list; tablet portrait has no room for it
const showOrder = computed<boolean>((): boolean => !grouped.value && !isTabletPortrait.value);

// Groups the viewer folded; a folded group keeps its header row, its rooms are hidden but stay selected
const collapsed = ref<Set<string>>(new Set<string>());

const toggleGroup = (id: string): void => {
	const next = new Set<string>(collapsed.value);

	if (next.has(id)) {
		next.delete(id);
	} else {
		next.add(id);
	}

	collapsed.value = next;
};

// Space id → its group, to put a header row above the first row of each group on this page
const groupOf = computed<Map<string, ISpacesTableGroupRow>>((): Map<string, ISpacesTableGroupRow> => {
	const map = new Map<string, ISpacesTableGroupRow>();

	for (const group of props.groups ?? []) {
		const row: ISpacesTableGroupRow = { kind: 'group', id: `group:${group.id}`, group };

		for (const id of group.spaceIds) {
			map.set(id, row);
		}
	}

	return map;
});

const rows = computed<SpacesTableRow[]>((): SpacesTableRow[] => {
	if (!grouped.value) {
		return props.items;
	}

	const result: SpacesTableRow[] = [];
	let current: ISpacesTableGroupRow | null = null;

	for (const space of props.items) {
		const group = groupOf.value.get(space.id) ?? null;

		if (group !== null && group !== current) {
			result.push(group);
			current = group;
		}

		// A folded group's rooms stay in the table, hidden, so they keep their selection
		result.push(space);
	}

	return result;
});

// Going back to By zone from the flat list opens every group again
watch(grouped, (value: boolean): void => {
	if (!value) {
		collapsed.value = new Set<string>();
	}
});

const groupTitle = (row: ISpacesTableGroupRow): string =>
	row.group.zone?.name ?? (row.group.id === SPACES_NO_ZONE_GROUP_ID ? t('spacesModule.table.groups.noZone') : row.group.id);

const groupCount = (row: ISpacesTableGroupRow): string =>
	row.group.zone === null
		? String(row.group.spaceIds.length)
		: t('spacesModule.table.groups.rooms', { count: row.group.spaceIds.length }, row.group.spaceIds.length);

// Columns between the selection and the actions: icon, space, type, devices, displays, plus parent zone and order
const middleColumns = computed<number>((): number => 5 + (isTabletPortrait.value ? 0 : 1) + (showOrder.value ? 1 : 0));

// A group header row is one cell from the icon column up to the actions
const spanMethod = ({ row, columnIndex }: { row: SpacesTableRow; columnIndex: number }): [number, number] => {
	if (!isGroupRow(row)) {
		return [1, 1];
	}

	if (columnIndex === 1) {
		return [1, middleColumns.value];
	}

	if (columnIndex > 1 && columnIndex <= middleColumns.value) {
		return [0, 0];
	}

	return [1, 1];
};

// A room hidden in a folded group: it keeps its selection, but select all leaves it out as the viewer cannot see it
const isFolded = (row: ISpace): boolean => {
	const group = groupOf.value.get(row.id);

	return grouped.value && typeof group !== 'undefined' && collapsed.value.has(group.id);
};

const rowClassName = ({ row }: { row: SpacesTableRow }): string => {
	if (isGroupRow(row)) {
		return 'spaces-table__group-row';
	}

	return isFolded(row) ? 'spaces-table__row--folded' : '';
};

const parentZoneName = (row: SpacesTableRow): string | null => {
	if (isGroupRow(row) || row.parentId === null) {
		return null;
	}

	return allSpaces.value.find((space) => space.id === row.parentId)?.name ?? null;
};

const deviceCount = (row: SpacesTableRow): number | null => (isGroupRow(row) ? null : spaceDeviceCount(row));

const displayCount = (row: SpacesTableRow): number | null => (isGroupRow(row) ? null : spaceDisplayCount(row));

const spaceIcon = (space: ISpace): string => space.icon || (space.type === SpaceType.ROOM ? 'mdi:door' : 'mdi:home-floor-1');

const onSortData = ({ prop, order }: { prop: 'name' | 'type' | 'displayOrder'; order: 'ascending' | 'descending' | null }): void => {
	emit('update:sort-by', prop);
	emit('update:sort-dir', order === 'descending' ? 'desc' : order === 'ascending' ? 'asc' : null);
};

const onSelectionChange = (selected: SpacesTableRow[]): void => {
	emit(
		'selected-changes',
		selected.filter((row): row is ISpace => !isGroupRow(row))
	);
};

const { configureRoute } = useSpaceConfigureRoute();

// A space opens its configure page when its type has one, and the Edit drawer otherwise; a group header opens nothing
const { onRowActivate, tableRowActivation } = useListRowActivation<SpacesTableRow>({
	primary: (row) => {
		if (isGroupRow(row)) {
			return null;
		}

		const to = configureRoute(row);

		return to ? (): void => emit('configure', to) : null;
	},
	edit: (row) => (isGroupRow(row) ? null : (): void => emit('edit', row.id)),
});

// The filter bar's Clear selection
const clearSelection = (): void => {
	tableEl.value?.clearSelection();
};

defineExpose({ clearSelection, spaceIcon });

// The row checkbox reads "Select <name>"
const selectionName = (row: SpacesTableRow): string => (isGroupRow(row) ? groupTitle(row) : row.name);
</script>

<style scoped>
/* A group header has no checkbox of its own; its rows are selected one by one */
.spaces-table :deep(.spaces-table__group-row .el-checkbox) {
	visibility: hidden;
}

/* Folding hides the rooms without taking them out of the table, which would drop them from the selection */
.spaces-table :deep(.spaces-table__row--folded) {
	display: none;
}

.spaces-table :deep(.spaces-table__group-row > td) {
	background-color: var(--el-fill-color-light);
}
</style>
