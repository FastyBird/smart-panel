<template>
	<el-table
		v-loading="props.loading && props.items.length > 0"
		v-table-row-activation="tableRowActivation(props.items)"
		:element-loading-text="t('devicesModule.texts.channelsProperties.loadingProperties')"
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
		@row-click="onRowActivate"
		@sort-change="onSortData"
	>
		<template #empty>
			<state-view
				v-if="props.loading"
				kind="loading"
			/>

			<state-view
				v-else-if="noResults"
				kind="empty"
				icon="mdi:tune"
				:title="t('devicesModule.texts.channelsProperties.noProperties')"
			/>

			<state-view
				v-else-if="props.filtersActive"
				kind="empty"
				icon="mdi:filter-multiple-outline"
				:title="t('devicesModule.texts.channelsProperties.noFilteredProperties')"
			>
				<template #action>
					<el-button
						plain
						@click="emit('reset-filters')"
					>
						<template #icon>
							<icon icon="mdi:filter-off-outline" />
						</template>

						{{ t('devicesModule.buttons.resetFilters.title') }}
					</el-button>
				</template>
			</state-view>
		</template>

		<el-table-column
			:label="t('devicesModule.table.channelsProperties.columns.name.title')"
			prop="name"
			sortable="custom"
			:sort-orders="['ascending', 'descending']"
			:min-width="200"
		>
			<template #default="scope">
				<div class="flex items-center gap-2.5 min-w-0">
					<channels-properties-table-column-icon :property="scope.row" />

					<div class="flex flex-col flex-1 min-w-0">
						<span class="block text-row-title truncate">{{ propertyLabel(scope.row) }}</span>
						<!-- A name that says nothing new needs no category under it -->
						<span
							v-if="scope.row.name && scope.row.name.toLowerCase() !== categoryLabel(scope.row.category).toLowerCase()"
							class="block text-help truncate"
						>
							{{ categoryLabel(scope.row.category) }}
						</span>
					</div>
				</div>
			</template>
		</el-table-column>

		<el-table-column
			v-if="props.withChannelColumn"
			:label="t('devicesModule.table.channelsProperties.columns.channel.title')"
			prop="channel"
			:min-width="150"
		>
			<template #default="scope">
				<channels-properties-table-column-channel :property="scope.row" />
			</template>
		</el-table-column>

		<el-table-column
			:label="t('devicesModule.table.channelsProperties.columns.dataType.title')"
			prop="dataType"
			sortable="custom"
			:sort-orders="['ascending', 'descending']"
			:min-width="150"
		>
			<template #default="scope">
				<channels-properties-table-column-data-type :property="scope.row" />
			</template>
		</el-table-column>

		<el-table-column
			:label="t('devicesModule.table.channelsProperties.columns.permissions.title')"
			prop="permissions"
			:min-width="120"
		>
			<template #default="scope">
				<display-property-permission
					v-if="isManagedDisplay(scope.row)"
					:property="scope.row"
				/>
				<span
					v-else
					class="block text-help truncate"
				>
					{{ scope.row.permissions.map((permission: string) => t(`devicesModule.permissions.${permission}`)).join(', ') }}
				</span>
			</template>
		</el-table-column>

		<el-table-column
			:label="t('devicesModule.table.channelsProperties.columns.range.title')"
			prop="format"
			:min-width="120"
		>
			<template #default="scope">
				<span
					class="block text-help truncate"
					:title="range(scope.row)"
				>
					{{ range(scope.row) }}
				</span>
				<span
					v-if="constraints(scope.row)"
					class="block text-caption truncate"
					:title="constraints(scope.row)"
				>
					{{ constraints(scope.row) }}
				</span>
			</template>
		</el-table-column>

		<el-table-column
			:label="t('devicesModule.table.channelsProperties.columns.value.title')"
			prop="value"
			sortable="custom"
			:sort-orders="['ascending', 'descending']"
			:min-width="130"
		>
			<template #default="scope">
				<channels-properties-table-column-value :property="scope.row" />
			</template>
		</el-table-column>

		<el-table-column
			:width="90"
			align="right"
		>
			<template #default="scope">
				<devices-row-actions
					v-if="!isManagedDisplay(scope.row)"
					kind="property"
					:name="propertyLabel(scope.row)"
					@edit="emit('edit', scope.row.id)"
					@remove="emit('remove', scope.row.id)"
				/>
			</template>
		</el-table-column>
	</el-table>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElButton, ElTable, ElTableColumn, vLoading } from 'element-plus';

import { Icon } from '@iconify/vue';

import { StateView, useListRowActivation, useNumberFormat, vTableRowActivation } from '../../../../common';
import { DevicesModuleChannelPropertyDataType } from '../../../../openapi.constants';
import { useChannelPropertyLabel } from '../../composables/composables';
import { isManagedDisplay } from '../../managed-display';
import type { IChannelProperty } from '../../store/channels.properties.store.types';
import DevicesRowActions from '../devices-row-actions.vue';

import ChannelsPropertiesTableColumnChannel from './channels-properties-table-column-channel.vue';
import ChannelsPropertiesTableColumnDataType from './channels-properties-table-column-data-type.vue';
import ChannelsPropertiesTableColumnIcon from './channels-properties-table-column-icon.vue';
import ChannelsPropertiesTableColumnValue from './channels-properties-table-column-value.vue';
import type { IChannelsPropertiesTableProps } from './channels-properties-table.types';
import DisplayPropertyPermission from './display-property-permission.vue';

defineOptions({
	name: 'ChannelsPropertiesTable',
});

const props = withDefaults(defineProps<IChannelsPropertiesTableProps>(), {
	withChannelColumn: false,
});

const emit = defineEmits<{
	(e: 'edit', id: IChannelProperty['id']): void;
	(e: 'remove', id: IChannelProperty['id']): void;
	(e: 'reset-filters'): void;
	(e: 'update:sort-by', by: 'name' | 'category' | undefined): void;
	(e: 'update:sort-dir', dir: 'asc' | 'desc' | null): void;
}>();

const { t } = useI18n();
const { categoryLabel, propertyLabel } = useChannelPropertyLabel();
const { format } = useNumberFormat();

const noResults = computed<boolean>((): boolean => props.totalRows === 0);

const onSortData = ({ prop, order }: { prop: 'name' | 'category'; order: 'ascending' | 'descending' | null }): void => {
	emit('update:sort-by', prop);
	emit('update:sort-dir', order === 'descending' ? 'desc' : order === 'ascending' ? 'asc' : null);
};

// Properties have no detail page: a row opens the Edit drawer
const { onRowActivate, tableRowActivation } = useListRowActivation<IChannelProperty>({
	edit: (row) => !isManagedDisplay(row) && (() => emit('edit', row.id)),
});

// The limits of a number or the options of an enumeration, as the property defines them
const range = (property: IChannelProperty): string => {
	if (!Array.isArray(property.format) || property.format.length === 0) {
		return '—';
	}

	if (property.dataType === DevicesModuleChannelPropertyDataType.enum) {
		return property.format.filter((item) => item !== null).join(', ');
	}

	// A limit may come as a string as well
	const [min, max] = property.format.map((item) => {
		const limit = item === null || item === '' ? NaN : Number(item);

		return Number.isFinite(limit) ? format(limit, { maximumFractionDigits: 10 }) : null;
	});

	if (min && max) {
		return `${min} – ${max}`;
	}

	return min ? `≥ ${min}` : max ? `≤ ${max}` : '—';
};

// What else limits the value: its step, and the value that stands for a missing reading
const constraints = (property: IChannelProperty): string =>
	[
		property.step ? t('devicesModule.texts.channelsProperties.step', { step: format(property.step, { maximumFractionDigits: 10 }) }) : '',
		property.invalid !== null && property.invalid !== undefined && property.invalid !== ''
			? t('devicesModule.texts.channelsProperties.invalid', { value: property.invalid })
			: '',
	]
		.filter(Boolean)
		.join(' · ');
</script>
