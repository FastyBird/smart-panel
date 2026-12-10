<template>
	<!--
		The row-select column of a list table. Element Plus' own `type="selection"` column names every checkbox
		"Select this row" and renders no slots, so this column draws the checkboxes itself and drives the same
		table store: the table still emits `selection-change`, and `clearSelection` keeps working.
	-->
	<el-table-column
		:width="props.width ?? 40"
		:fixed="props.fixed"
		align="center"
		class-name="el-table-column--selection"
		label-class-name="el-table-column--selection"
	>
		<template #header="{ store }">
			<el-checkbox
				:model-value="isAllSelected(store)"
				:indeterminate="isIndeterminate(store)"
				:disabled="selectableRows(store).length === 0"
				:aria-label="t('application.table.selectAll')"
				data-test-id="table-select-all"
				@change="onToggleAll(store)"
			/>
		</template>

		<template #default="{ row, $index, store }">
			<el-checkbox
				:model-value="store.isSelected(row)"
				:disabled="props.selectable ? !props.selectable(row, $index) : false"
				:aria-label="t('application.table.selectRow', { name: props.itemName(row) })"
				data-test-id="table-select-row"
				@click.stop
				@change="onToggleRow(store, row)"
			/>
		</template>
	</el-table-column>
</template>

<script setup lang="ts" generic="T">
import { useI18n } from 'vue-i18n';

import { ElCheckbox, ElTableColumn } from 'element-plus';

import type { ITableSelectionStore, TableSelectionColumnProps } from './table-selection-column.types';

defineOptions({
	name: 'TableSelectionColumn',
});

const props = defineProps<TableSelectionColumnProps<T>>();

const { t } = useI18n();

const selectableRows = (store: ITableSelectionStore<T>): T[] =>
	(store.states.data.value ?? []).filter((row, index) => (props.selectable ? props.selectable(row, index) : true));

const isAllSelected = (store: ITableSelectionStore<T>): boolean => {
	const rows = selectableRows(store);

	return rows.length > 0 && rows.every((row) => store.isSelected(row));
};

const isIndeterminate = (store: ITableSelectionStore<T>): boolean => store.states.selection.value.length > 0 && !isAllSelected(store);

const onToggleAll = (store: ITableSelectionStore<T>): void => {
	// Like Element Plus: a partial selection selects the rest, a full one clears
	const selected = !isAllSelected(store);

	for (const row of selectableRows(store)) {
		if (store.isSelected(row) !== selected) {
			store.toggleRowSelection(row, selected);
		}
	}

	store.updateAllSelected();
};

const onToggleRow = (store: ITableSelectionStore<T>, row: T): void => {
	store.toggleRowSelection(row);
	store.updateAllSelected();
};
</script>
