<template>
	<el-table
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
		@row-click="onRowActivate"
	>
		<template #empty>
			<state-view
				v-if="props.loading"
				kind="loading"
				:title="t('devicesModule.texts.channels.loadingChannels')"
				icon="mdi:chip"
			/>

			<state-view
				v-else-if="props.filtersActive && !noResults"
				kind="empty"
				:title="t('devicesModule.texts.channels.noFilteredChannels')"
				icon="mdi:filter-multiple-outline"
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

			<state-view
				v-else
				kind="empty"
				:title="t('devicesModule.texts.channels.noChannels')"
				icon="mdi:chip"
			/>
		</template>

		<!-- No selection column: a channel has no bulk action -->
		<el-table-column
			:label="t('devicesModule.table.channels.columns.channel.title')"
			prop="name"
			sortable="custom"
			:sort-orders="['ascending', 'descending']"
			:min-width="220"
		>
			<template #default="scope">
				<div class="flex items-center gap-2.5 min-w-0">
					<channels-table-column-icon :channel="scope.row" />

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
			:label="t('devicesModule.table.channels.columns.device.title')"
			:min-width="200"
		>
			<template #default="scope">
				<!-- Empty while the devices are on their way -->
				<channels-table-column-device
					v-if="props.devices.length > 0"
					:device="devicesById.get(scope.row.device)"
				/>
			</template>
		</el-table-column>

		<el-table-column
			:label="t('devicesModule.table.channels.columns.category.title')"
			prop="category"
			sortable="custom"
			:sort-orders="['ascending', 'descending']"
			:width="200"
		>
			<template #default="scope">
				<span class="block text-body truncate">{{ t(`devicesModule.categories.channels.${scope.row.category}`) }}</span>
			</template>
		</el-table-column>

		<!-- Dropped on tablet portrait, where the table keeps to what fits (spec section 6) -->
		<el-table-column
			v-if="!isTabletPortrait"
			:label="t('devicesModule.table.channels.columns.properties.title')"
			:width="120"
		>
			<template #default="scope">
				<span
					class="text-help"
					data-test-id="channel-properties-count"
				>
					{{ props.propertiesCount[scope.row.id] ?? 0 }}
				</span>
			</template>
		</el-table-column>

		<el-table-column
			:width="104"
			align="right"
			fixed="right"
		>
			<template #default="scope">
				<devices-row-actions
					v-if="!isManagedDisplay(scope.row)"
					kind="channel"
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
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElButton, ElTable, ElTableColumn } from 'element-plus';

import { Icon } from '@iconify/vue';

import { StateView, useListRowActivation, useSizeClass, vTableRowActivation } from '../../../../common';
import { isManagedDisplay } from '../../managed-display';
import type { IChannel } from '../../store/channels.store.types';
import type { IDevice } from '../../store/devices.store.types';
import DevicesRowActions from '../devices-row-actions.vue';

import ChannelsTableColumnDevice from './channels-table-column-device.vue';
import ChannelsTableColumnIcon from './channels-table-column-icon.vue';
import type { IChannelsTableProps } from './channels-table.types';

defineOptions({
	name: 'ChannelsTable',
});

const props = defineProps<IChannelsTableProps>();

const emit = defineEmits<{
	(e: 'detail', id: IChannel['id']): void;
	(e: 'edit', id: IChannel['id']): void;
	(e: 'remove', id: IChannel['id']): void;
	(e: 'reset-filters'): void;
	(e: 'update:sort-by', by: 'name' | 'description' | 'category' | undefined): void;
	(e: 'update:sort-dir', dir: 'asc' | 'desc' | null): void;
}>();

const { t } = useI18n();

const { isTabletPortrait } = useSizeClass();

const noResults = computed<boolean>((): boolean => props.totalRows === 0);

const devicesById = computed<Map<IDevice['id'], IDevice>>(
	(): Map<IDevice['id'], IDevice> => new Map(props.devices.map((device) => [device.id, device]))
);

const onSortData = ({ prop, order }: { prop: 'name' | 'description' | 'category'; order: 'ascending' | 'descending' | null }): void => {
	emit('update:sort-by', prop);
	emit('update:sort-dir', order === 'descending' ? 'desc' : order === 'ascending' ? 'asc' : null);
};

// A row opens the record's primary view (spec section 5, list page)
const { onRowActivate, tableRowActivation } = useListRowActivation<IChannel>({
	primary: (row) => (): void => emit('detail', row.id),
	edit: (row) => !isManagedDisplay(row) && (() => emit('edit', row.id)),
});
</script>
