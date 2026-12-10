<template>
	<!-- Template 2: the filter card, then the catalogue as a grid of cards -->
	<div class="flex flex-col gap-4 flex-1 min-h-0">
		<el-card
			shadow="never"
			class="shrink-0"
			body-class="p-0!"
		>
			<list-filter-bar
				ref="filterBar"
				v-model:search="search"
				:search-placeholder="t('extensionsModule.fields.search.placeholder')"
				:quick-filters="quickFilters"
				:active-count="activeCount"
				@quick-filter="onQuickFilter"
				@reset="emit('reset-filters')"
			/>
		</el-card>

		<!-- The cards scroll in the page column; they add columns on wider screens rather than growing -->
		<div
			class="flex-1 min-h-0 overflow-y-auto"
			data-test-id="extensions-cards-scroll"
		>
			<extensions-cards
				:items="props.items"
				:loading="props.loading"
				:filters-active="props.filtersActive"
				@detail="(type: IExtension['type']) => emit('detail', type)"
				@toggle-enabled="(type: IExtension['type'], enabled: boolean) => emit('toggle-enabled', type, enabled)"
				@reset-filters="emit('reset-filters')"
			/>
		</div>
	</div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElCard } from 'element-plus';

import { useVModel } from '@vueuse/core';

import { ListFilterBar, type ListFilterBarQuickFilter } from '../../../common';
import type { IExtensionsFilter } from '../composables/types';
import { ExtensionKind } from '../extensions.constants';
import type { IExtension } from '../store/extensions.store.types';

import ExtensionsCards from './extensions-cards.vue';
import type { IListExtensionsProps } from './list-extensions.types';

defineOptions({
	name: 'ListExtensions',
});

const props = defineProps<IListExtensionsProps>();

const emit = defineEmits<{
	(e: 'detail', type: IExtension['type']): void;
	(e: 'toggle-enabled', type: IExtension['type'], enabled: boolean): void;
	(e: 'reset-filters'): void;
	(e: 'update:filters', filters: IExtensionsFilter): void;
}>();

const { t } = useI18n();

const innerFilters = useVModel(props, 'filters', emit);

const filterBar = ref<InstanceType<typeof ListFilterBar> | null>(null);

const search = computed<string>({
	get: (): string => innerFilters.value.search ?? '',
	set: (value: string): void => {
		innerFilters.value.search = value === '' ? undefined : value;
	},
});

// Kind, status and origin: three single choices, the bar's quick filters
const quickFilters = computed<ListFilterBarQuickFilter[]>((): ListFilterBarQuickFilter[] => [
	{
		id: 'kind',
		label: t('extensionsModule.filters.kind.title'),
		options: [
			{ value: ExtensionKind.module, label: t('extensionsModule.labels.module') },
			{ value: ExtensionKind.plugin, label: t('extensionsModule.labels.plugin') },
		],
		value: innerFilters.value.kind === 'all' ? null : innerFilters.value.kind,
	},
	{
		id: 'enabled',
		label: t('extensionsModule.filters.enabled.title'),
		options: [
			{ value: 'enabled', label: t('extensionsModule.labels.enabled') },
			{ value: 'disabled', label: t('extensionsModule.labels.disabled') },
		],
		value: innerFilters.value.enabled === 'all' ? null : innerFilters.value.enabled,
	},
	{
		id: 'isCore',
		label: t('extensionsModule.filters.type.title'),
		options: [
			{ value: 'core', label: t('extensionsModule.labels.core') },
			{ value: 'addon', label: t('extensionsModule.labels.addon') },
		],
		value: innerFilters.value.isCore === 'all' ? null : innerFilters.value.isCore,
	},
]);

// Active filters, the search excluded: it is visible in the bar on its own
const activeCount = computed<number>(
	(): number => [innerFilters.value.kind, innerFilters.value.enabled, innerFilters.value.isCore].filter((value) => value !== 'all').length
);

const onQuickFilter = (id: string, value: string | null): void => {
	switch (id) {
		case 'kind':
			innerFilters.value.kind = (value ?? 'all') as IExtensionsFilter['kind'];
			break;
		case 'enabled':
			innerFilters.value.enabled = (value ?? 'all') as IExtensionsFilter['enabled'];
			break;
		case 'isCore':
			innerFilters.value.isCore = (value ?? 'all') as IExtensionsFilter['isCore'];
			break;
	}
};

// The phone app bar's Search action moves focus to the search field
const focusSearch = (): void => {
	filterBar.value?.focusSearch();
};

defineExpose({ focusSearch });
</script>
