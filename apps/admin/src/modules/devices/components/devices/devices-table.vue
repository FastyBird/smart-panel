<template>
	<el-table
		ref="tableEl"
		v-table-row-activation="tableRowActivation(props.items)"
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
			<state-view
				v-if="props.loading"
				kind="loading"
				:title="t('devicesModule.texts.devices.loadingDevices')"
				icon="mdi:devices"
			/>

			<state-view
				v-else-if="props.filtersActive && !noResults"
				kind="empty"
				:title="t('devicesModule.texts.devices.noFilteredDevices')"
				icon="mdi:filter-multiple"
			>
				<template #action>
					<el-button
						plain
						@click="emit('reset-filters')"
					>
						<template #icon>
							<icon icon="mdi:filter-off" />
						</template>

						{{ t('devicesModule.buttons.resetFilters.title') }}
					</el-button>
				</template>
			</state-view>

			<state-view
				v-else
				kind="empty"
				:title="t('devicesModule.texts.devices.noDevices')"
				icon="mdi:devices"
			/>
		</template>

		<table-selection-column
			fixed="left"
			:width="40"
			:item-name="selectionName"
		/>

		<el-table-column
			:width="60"
			fixed="left"
			align="center"
		>
			<template #default="scope">
				<devices-table-column-icon :device="scope.row" />
			</template>
		</el-table-column>

		<el-table-column
			:label="t('devicesModule.table.devices.columns.name.title')"
			prop="name"
			sortable="custom"
			:sort-orders="['ascending', 'descending']"
			:min-width="200"
			fixed="left"
			class-name="py-0!"
		>
			<template #default="scope">
				<template v-if="scope.row.description">
					<strong class="block">{{ scope.row.name }}</strong>
					<el-text
						size="small"
						class="block leading-4"
						truncated
					>
						{{ scope.row.description }}
					</el-text>
				</template>
				<template v-else>
					{{ scope.row.name }}
				</template>

				<devices-table-column-hidden :device="scope.row" />
			</template>
		</el-table-column>

		<el-table-column
			:label="t('devicesModule.table.devices.columns.category.title')"
			prop="category"
			sortable="custom"
			:sort-orders="['ascending', 'descending']"
			:width="150"
		>
			<template #default="scope">
				<el-tooltip
					:content="t(`devicesModule.categories.devices.${scope.row.category}`)"
					placement="top"
					:show-after="500"
				>
					<el-link
						:type="innerFilters.categories.includes(scope.row.category) ? 'danger' : undefined"
						underline="never"
						class="font-400! overflow-hidden"
						@click.stop="onFilterBy('category', scope.row.category, !innerFilters.categories.includes(scope.row.category))"
					>
						<el-icon class="el-icon--left">
							<icon
								v-if="innerFilters.categories.includes(scope.row.category)"
								icon="mdi:filter-minus"
							/>
							<icon
								v-else
								icon="mdi:filter-plus"
							/>
						</el-icon>

						<el-text
							class="block leading-4 max-w-[80%]!"
							truncated
						>
							{{ t(`devicesModule.categories.devices.${scope.row.category}`) }}
						</el-text>
					</el-link>
				</el-tooltip>
			</template>
		</el-table-column>

		<!-- State folds in the Enabled and Validation columns: a disabled device reads Disabled, and a device with
			validation issues carries the Invalid tag (with its issues) under its state -->
		<el-table-column
			:label="t('devicesModule.table.devices.columns.state.title')"
			prop="state"
			sortable="custom"
			:sort-orders="['ascending', 'descending']"
			:width="150"
		>
			<template #default="scope">
				<div class="flex flex-col items-start gap-1">
					<status-tag
						v-if="!scope.row.enabled"
						status="info"
						:label="t('devicesModule.table.devices.columns.enabled.values.disabled')"
						data-test-id="device-state-disabled"
					/>
					<status-tag
						v-else
						:status="deviceStatusTag(scope.row.status?.status)"
						:label="t(`devicesModule.states.${String(scope.row.status?.status ?? DevicesModuleDeviceConnectionStatus.unknown).toLowerCase()}`)"
					/>

					<devices-table-column-validation
						:device="scope.row"
						issues-only
					/>
				</div>
			</template>
		</el-table-column>

		<!-- Integration: dropped on tablet portrait, where the table keeps to what fits (spec section 6) -->
		<el-table-column
			v-if="!isTabletPortrait"
			:label="t('devicesModule.table.devices.columns.integration.title')"
			prop="type"
			sortable="custom"
			:sort-orders="['ascending', 'descending']"
			:width="170"
		>
			<template #default="scope">
				<devices-table-column-plugin
					:device="scope.row"
					:filters="innerFilters"
					@filter-by="(value: IPluginElement['type'], add: boolean) => onFilterBy('type', value, add)"
				/>
			</template>
		</el-table-column>

		<el-table-column
			v-if="!isTabletPortrait"
			:label="t('devicesModule.table.devices.columns.lastSeen.title')"
			:width="120"
		>
			<template #default="scope">
				<span
					class="text-help"
					data-test-id="device-last-seen"
				>
					{{ lastSeen(scope.row) }}
				</span>
			</template>
		</el-table-column>

		<el-table-column
			:width="90"
			align="right"
		>
			<template #default="scope">
				<devices-row-actions
					kind="device"
					:name="scope.row.name"
					with-detail
					@detail="emit('detail', scope.row.id)"
					@edit="emit('edit', scope.row.id)"
					@remove="emit('remove', scope.row.id)"
				/>
			</template>
		</el-table-column>
	</el-table>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElButton, ElIcon, ElLink, ElTable, ElTableColumn, ElText, ElTooltip } from 'element-plus';

import { Icon } from '@iconify/vue';
import { useNow, useVModel } from '@vueuse/core';

import { type IPluginElement, StateView, StatusTag, TableSelectionColumn, useSizeClass, useListRowActivation, vTableRowActivation } from '../../../../common';
import { type DevicesModuleDeviceCategory, DevicesModuleDeviceConnectionStatus } from '../../../../openapi.constants';
import type { IDevicesFilter } from '../../composables/types';
import { formatRelativeTime } from '../../../notifications/notifications.utils';
import { deviceLastSeen } from '../../devices.last-seen';
import { deviceStatusTag } from '../../devices.status';
import type { IDevice } from '../../store/devices.store.types';

import DevicesRowActions from '../devices-row-actions.vue';

import DevicesTableColumnHidden from './devices-table-column-hidden.vue';
import DevicesTableColumnIcon from './devices-table-column-icon.vue';
import DevicesTableColumnPlugin from './devices-table-column-plugin.vue';
import DevicesTableColumnValidation from './devices-table-column-validation.vue';
import type { IDevicesTableProps } from './devices-table.types';

defineOptions({
	name: 'DevicesTable',
});

const props = defineProps<IDevicesTableProps>();

const emit = defineEmits<{
	(e: 'detail', id: IDevice['id']): void;
	(e: 'edit', id: IDevice['id']): void;
	(e: 'remove', id: IDevice['id']): void;
	(e: 'reset-filters'): void;
	(e: 'selected-changes', selected: IDevice[]): void;
	(e: 'update:filters', filters: IDevicesFilter): void;
	(e: 'update:sort-by', by: 'name' | 'description' | 'type' | 'state' | 'category' | undefined): void;
	(e: 'update:sort-dir', dir: 'asc' | 'desc' | null): void;
}>();

const { t, locale } = useI18n();

const { isTabletPortrait } = useSizeClass();

const tableEl = ref<InstanceType<typeof ElTable> | null>(null);

// The filter bar's Clear selection
const clearSelection = (): void => {
	tableEl.value?.clearSelection();
};

defineExpose({ clearSelection });

const noResults = computed<boolean>((): boolean => props.totalRows === 0);

const innerFilters = useVModel(props, 'filters', emit);

const onSortData = ({
	prop,
	order,
}: {
	prop: 'name' | 'description' | 'type' | 'state' | 'category';
	order: 'ascending' | 'descending' | null;
}): void => {
	emit('update:sort-by', prop);
	emit('update:sort-dir', order === 'descending' ? 'desc' : order === 'ascending' ? 'asc' : null);
};

const onSelectionChange = (selected: IDevice[]): void => {
	emit('selected-changes', selected);
};

// A row opens the record's primary view (spec section 5, list page)
const { onRowActivate, tableRowActivation } = useListRowActivation<IDevice>({
	primary: (row) => (): void => emit('detail', row.id),
	edit: (row) => (): void => emit('edit', row.id),
});

const onFilterBy = (column: string, data: string, add?: boolean): void => {
	if (column === 'type') {
		let filteredTypes = innerFilters.value.types;

		if (add === true) {
			filteredTypes.push(data);
		} else {
			filteredTypes = innerFilters.value.types.filter((item) => item !== data);
		}

		innerFilters.value.types = Array.from(new Set(filteredTypes));
	} else if (column === 'category') {
		let filteredCategories = innerFilters.value.categories;

		if (add === true) {
			filteredCategories.push(data as DevicesModuleDeviceCategory);
		} else {
			filteredCategories = innerFilters.value.categories.filter((item) => item !== data);
		}

		innerFilters.value.categories = Array.from(new Set(filteredCategories));
	} else if (column === 'state') {
		let filteredStates = innerFilters.value.states;

		if (add === true) {
			filteredStates.push(data as DevicesModuleDeviceConnectionStatus);
		} else {
			filteredStates = innerFilters.value.states.filter((item) => item !== data);
		}

		innerFilters.value.states = Array.from(new Set(filteredStates));
	} else if (column === 'enabled') {
		if (add === true) {
			innerFilters.value.enabled = data as 'enabled' | 'disabled';
		} else {
			innerFilters.value.enabled = 'all';
		}
	} else if (column === 'validation') {
		if (add === true) {
			innerFilters.value.validation = data as 'valid' | 'invalid';
		} else {
			innerFilters.value.validation = 'all';
		}
	}
};

// The relative Last seen times move on while the list stays open
const now = useNow({ interval: 30_000 });

// Last seen: now while online, otherwise when the connection state last changed (spec: Devices list)
const lastSeen = (device: IDevice): string => {
	const seen = deviceLastSeen(device);

	if (seen === 'now') {
		return t('devicesModule.table.devices.columns.lastSeen.now');
	}

	return seen === null ? '—' : formatRelativeTime(seen, locale.value, now.value);
};

// The row checkbox reads "Select <name>"
const selectionName = (row: IDevice): string => row.name;
</script>
