<template>
	<!-- Template 1: one card with the filter bar, the table (a row list on phone) and the pagination -->
	<el-card
		shadow="never"
		class="flex flex-col flex-grow min-h-0 overflow-hidden"
		body-class="p-0! flex flex-col flex-grow min-h-0 overflow-hidden"
	>
		<!-- Two filters are all there are, so the bar holds both and there is no filters drawer on desktop -->
		<list-filter-bar
			ref="filterBar"
			v-model:search="search"
			:search-placeholder="t('devicesModule.fields.channels.search.placeholder')"
			:quick-filters="quickFilters"
			:active-count="activeCount"
			@quick-filter="onQuickFilter"
			@reset="emit('reset-filters')"
		/>

		<!-- The rows scroll inside the card, so the pagination below stays reachable -->
		<div
			v-if="isPhone"
			class="flex-grow min-h-0 overflow-y-auto"
			data-test-id="channels-row-list-scroll"
		>
			<channels-row-list
				:items="props.items"
				:devices="props.devices"
				:loading="props.loading"
				:filters-active="props.filtersActive"
				@detail="(id: IChannel['id']) => emit('detail', id)"
				@reset-filters="emit('reset-filters')"
			/>
		</div>

		<div
			v-else
			ref="wrapper"
			class="flex-grow min-h-0 overflow-hidden"
		>
			<channels-table
				v-model:sort-by="sortBy"
				v-model:sort-dir="sortDir"
				:items="props.items"
				:devices="props.devices"
				:properties-count="props.propertiesCount"
				:total-rows="props.totalRows"
				:loading="props.loading"
				:filters-active="props.filtersActive"
				:table-height="tableHeight"
				@detail="(id: IChannel['id']) => emit('detail', id)"
				@edit="(id: IChannel['id']) => emit('edit', id)"
				@remove="(id: IChannel['id']) => emit('remove', id)"
				@reset-filters="emit('reset-filters')"
			/>
		</div>

		<list-pagination
			v-model:page="paginatePage"
			v-model:size="paginateSize"
			:total="props.allItems.length"
		/>
	</el-card>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElCard } from 'element-plus';
import { orderBy } from 'natural-orderby';

import { useElementSize, useVModel } from '@vueuse/core';

import { ListFilterBar, type ListFilterBarQuickFilter, ListPagination, useSizeClass } from '../../../../common';
import type { IChannelsFilter } from '../../composables/types';
import type { IChannel } from '../../store/channels.store.types';

import ChannelsRowList from './channels-row-list.vue';
import ChannelsTable from './channels-table.vue';
import { type IListChannelsProps } from './list-channels.types';

defineOptions({
	name: 'ListChannels',
});

const props = defineProps<IListChannelsProps>();

const emit = defineEmits<{
	(e: 'detail', id: IChannel['id']): void;
	(e: 'edit', id: IChannel['id']): void;
	(e: 'remove', id: IChannel['id']): void;
	(e: 'reset-filters'): void;
	(e: 'update:filters', filters: IChannelsFilter): void;
	(e: 'update:paginate-size', size: number): void;
	(e: 'update:paginate-page', page: number): void;
	(e: 'update:sort-by', dir: 'name' | 'description' | 'category' | undefined): void;
	(e: 'update:sort-dir', dir: 'asc' | 'desc' | null): void;
}>();

const { t } = useI18n();

const { isPhone } = useSizeClass();

const innerFilters = useVModel(props, 'filters', emit);
const sortBy = useVModel(props, 'sortBy', emit, { eventName: 'update:sort-by' });
const sortDir = useVModel(props, 'sortDir', emit, { eventName: 'update:sort-dir' });
const paginatePage = useVModel(props, 'paginatePage', emit, { eventName: 'update:paginate-page' });
const paginateSize = useVModel(props, 'paginateSize', emit, { eventName: 'update:paginate-size' });

const wrapper = ref<HTMLElement | null>(null);

// The table scrolls inside the room the card leaves it
const { height: tableHeight } = useElementSize(wrapper);

const filterBar = ref<InstanceType<typeof ListFilterBar> | null>(null);

const search = computed<string>({
	get: (): string => innerFilters.value.search ?? '',
	set: (value: string): void => {
		innerFilters.value.search = value === '' ? undefined : value;
	},
});

const quickFilters = computed<ListFilterBarQuickFilter[]>((): ListFilterBarQuickFilter[] => [
	{
		id: 'device',
		label: t('devicesModule.table.channels.columns.device.title'),
		options: orderBy(
			props.devices.map((device) => ({ value: device.id, label: device.name })),
			[(option) => option.label],
			['asc']
		),
		value: innerFilters.value.devices[0] ?? null,
	},
	{
		id: 'category',
		label: t('devicesModule.table.channels.columns.category.title'),
		options: orderBy(
			props.categories.map((category) => ({ value: category, label: t(`devicesModule.categories.channels.${category}`) })),
			[(option) => option.label],
			['asc']
		),
		value: innerFilters.value.categories[0] ?? null,
	},
]);

// Active filters, the search excluded: it is visible in the bar on its own
const activeCount = computed<number>(
	(): number => (innerFilters.value.devices.length > 0 ? 1 : 0) + (innerFilters.value.categories.length > 0 ? 1 : 0)
);

const onQuickFilter = (id: string, value: string | null): void => {
	if (id === 'device') {
		innerFilters.value.devices = value === null ? [] : [value];
	} else if (id === 'category') {
		innerFilters.value.categories = value === null ? [] : [value as IChannel['category']];
	}
};

// The phone app bar's Search action moves focus to the search field
const focusSearch = (): void => {
	filterBar.value?.focusSearch();
};

defineExpose({ focusSearch });
</script>
