<template>
	<el-table
		ref="tableEl"
		v-loading="props.loading && props.items.length > 0"
		v-table-row-activation="tableRowActivation(props.items)"
		:element-loading-text="t('weatherModule.texts.misc.loadingLocations')"
		:data="props.items"
		:default-sort="props.sortDir !== null ? { prop: props.sortBy, order: props.sortDir } : undefined"
		table-layout="fixed"
		row-key="id"
		class="flex-grow"
		:style="{ maxHeight: props.tableHeight + 'px' }"
		:max-height="props.tableHeight"
		@sort-change="onSortData"
		@selection-change="onSelectionChange"
		@row-click="onRowActivate"
	>
		<template #empty>
			<locations-empty
				:loading="props.loading"
				:filters-active="props.filtersActive"
				@reset-filters="emit('reset-filters')"
			/>
		</template>

		<table-selection-column
			fixed="left"
			:width="40"
			:item-name="selectionName"
			:selectable="isSelectable"
		/>

		<el-table-column
			:label="t('weatherModule.table.columns.location.title')"
			prop="name"
			sortable="custom"
			:sort-orders="['ascending', 'descending']"
			:min-width="200"
		>
			<template #default="scope">
				<div class="flex items-center gap-2.5 min-w-0">
					<span
						class="icon-tile"
						aria-hidden="true"
					>
						<icon
							icon="mdi:map-marker-outline"
							width="20"
							height="20"
						/>
					</span>

					<div class="flex flex-col flex-1 min-w-0">
						<span class="block text-row-title truncate">{{ scope.row.name }}</span>
						<span
							v-if="scope.row.id === props.primaryLocationId"
							class="block text-help truncate"
							data-test-id="location-primary"
						>
							{{ t('weatherModule.table.columns.location.primary') }}
						</span>
					</div>
				</div>
			</template>
		</el-table-column>

		<el-table-column
			:label="t('weatherModule.table.columns.now.title')"
			:width="120"
		>
			<template #default="scope">
				<locations-table-column-weather
					:location-id="scope.row.id"
					:weather-by-location="props.weatherByLocation"
					:temperature-unit="props.temperatureUnit"
					:fetch-completed="props.weatherFetchCompleted"
					:show-failure="false"
				/>
			</template>
		</el-table-column>

		<el-table-column
			v-if="!isTabletPortrait"
			:label="t('weatherModule.table.columns.type.title')"
			prop="type"
			sortable="custom"
			:sort-orders="['ascending', 'descending']"
			:min-width="160"
		>
			<template #default="scope">
				<span class="block text-body truncate">{{ props.providerName(scope.row.type) }}</span>
			</template>
		</el-table-column>

		<el-table-column
			:label="t('weatherModule.table.columns.state.title')"
			:width="190"
		>
			<template #default="scope">
				<!-- A failed refresh is not "Updated", even while the weather from before it is still shown -->
				<status-tag
					v-if="props.weatherByLocation[scope.row.id] && !props.weatherFetchFailed"
					status="ok"
					:label="t('weatherModule.table.columns.state.updated', { time: updatedAgo(scope.row.id) })"
				/>
				<el-tooltip
					v-else-if="props.weatherFetchCompleted"
					:content="t('weatherModule.table.columns.weather.error')"
					placement="top"
				>
					<span
						class="cursor-help"
						@click.stop
					>
						<status-tag
							status="danger"
							:label="t('weatherModule.table.columns.weather.failed')"
						/>
					</span>
				</el-tooltip>
				<span
					v-else
					class="text-help"
				>
					—
				</span>
			</template>
		</el-table-column>

		<el-table-column
			:width="96"
			align="right"
			fixed="right"
		>
			<template #default="scope">
				<locations-row-actions
					:location="scope.row"
					:primary="scope.row.id === props.primaryLocationId"
					@detail="(id: IWeatherLocation['id']) => emit('detail', id)"
					@edit="(id: IWeatherLocation['id']) => emit('edit', id)"
					@remove="(id: IWeatherLocation['id']) => emit('remove', id)"
				/>
			</template>
		</el-table-column>
	</el-table>
</template>

<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElTable, ElTableColumn, ElTooltip, vLoading } from 'element-plus';

import { Icon } from '@iconify/vue';
import { useVModel } from '@vueuse/core';

import { StatusTag, TableSelectionColumn, useListRowActivation, useSizeClass, vTableRowActivation } from '../../../common';
import { formatRelativeTime } from '../../notifications/notifications.utils';
import type { IWeatherLocationsFilter } from '../composables/types';
import type { IWeatherLocation } from '../store/locations.store.types';

import LocationsEmpty from './locations-empty.vue';
import LocationsRowActions from './locations-row-actions.vue';
import LocationsTableColumnWeather from './locations-table-column-weather.vue';
import type { ILocationsTableProps } from './locations-table.types';

defineOptions({
	name: 'LocationsTable',
});

const props = defineProps<ILocationsTableProps>();

const emit = defineEmits<{
	(e: 'detail', id: IWeatherLocation['id']): void;
	(e: 'edit', id: IWeatherLocation['id']): void;
	(e: 'remove', id: IWeatherLocation['id']): void;
	(e: 'reset-filters'): void;
	(e: 'selected-changes', selected: IWeatherLocation[]): void;
	(e: 'update:sort-by', by: 'name' | 'type'): void;
	(e: 'update:sort-dir', dir: 'ascending' | 'descending' | null): void;
	(e: 'update:filters', filters: IWeatherLocationsFilter): void;
}>();

const { t, locale } = useI18n();

// Tablet portrait keeps the location, the weather now and its state; the provider stays on the detail page
const { isTabletPortrait } = useSizeClass();

const tableEl = ref<InstanceType<typeof ElTable> | null>(null);

// "Updated 10 minutes ago" moves on while the list stays open
const now = ref<Date>(new Date());

const nowTimer = window.setInterval((): void => {
	now.value = new Date();
}, 60_000);

onBeforeUnmount((): void => {
	window.clearInterval(nowTimer);
});

// The provider's time of the current conditions
const updatedAgo = (id: IWeatherLocation['id']): string => {
	const dayTime = props.weatherByLocation[id]?.current.dayTime;

	return dayTime ? formatRelativeTime(dayTime, locale.value, now.value) : '—';
};

/**
 * The backend refuses to delete the primary location - it says to reassign the
 * primary first - so offering it for selection only produces a failure the
 * operator can do nothing about, and "select all" would always report one.
 */
const isSelectable = (row: IWeatherLocation): boolean => row.id !== props.primaryLocationId;

useVModel(props, 'filters', emit);

const onSortData = ({ prop, order }: { prop: 'name' | 'type'; order: 'ascending' | 'descending' | null }): void => {
	emit('update:sort-by', prop);
	emit('update:sort-dir', order);
};

// A row opens the record's primary view (spec section 5, list page)
const { onRowActivate, tableRowActivation } = useListRowActivation<IWeatherLocation>({
	primary: (row) => (): void => emit('detail', row.id),
	edit: (row) => (): void => emit('edit', row.id),
});

const onSelectionChange = (selected: IWeatherLocation[]): void => {
	emit('selected-changes', selected);
};

// The filter bar's Clear selection
const clearSelection = (): void => {
	tableEl.value?.clearSelection();
};

defineExpose({ clearSelection });

// The row checkbox reads "Select <name>"
const selectionName = (row: IWeatherLocation): string => row.name;
</script>
