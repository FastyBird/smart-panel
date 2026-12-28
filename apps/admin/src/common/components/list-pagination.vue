<template>
	<!-- Template 1, the foot of a list card: what the page shows on the left, the pages and the page size on the right -->
	<div
		class="flex flex-wrap items-center justify-between gap-2 w-full box-border px-4 py-2.5 border-t border-t-solid border-light overflow-hidden"
		data-test-id="list-pagination"
	>
		<span
			v-if="!isPhone && !uneven && props.total > 0"
			class="text-help tabular-nums"
			data-test-id="list-pagination-range"
		>
			{{ t('application.pagination.range', { from, to, total: props.total }) }}
		</span>

		<el-pagination
			v-if="!props.countOnly"
			v-model:current-page="page"
			v-model:page-size="size"
			v-pagination-sizes-label="t('application.pagination.pageSize')"
			:layout="layout"
			:total="props.total"
			:page-count="props.pageCount ?? undefined"
			:class="isPhone ? 'mx-auto' : 'ml-auto'"
		>
			<!-- Shown on phone only, when the pages do not fit side by side -->
			<span
				class="px-3 text-body tabular-nums"
				data-test-id="list-pagination-page"
			>
				{{ page }} / {{ pages }}
			</span>
		</el-pagination>
	</div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElPagination } from 'element-plus';

import { useSizeClass } from '../composables/useSizeClass';
import { vPaginationSizesLabel } from '../directives/pagination-sizes-label.directive';

import type { ListPaginationProps } from './list-pagination.types';

defineOptions({
	name: 'ListPagination',
});

const props = withDefaults(defineProps<ListPaginationProps>(), {
	pageCount: undefined,
	countOnly: false,
});

const page = defineModel<number>('page', { required: true });
const size = defineModel<number>('size', { required: true });

const { t } = useI18n();

const { isPhone } = useSizeClass();

// Pages with a varying number of rows have no range to name, so the pager says the total instead
const uneven = computed<boolean>((): boolean => typeof props.pageCount === 'number');

const pages = computed<number>((): number => props.pageCount ?? Math.max(1, Math.ceil(props.total / size.value)));

// As many page buttons as a 360 px phone holds next to the arrows
const PHONE_PAGES = 5;

const layout = computed<string>((): string => {
	if (isPhone.value) {
		return pages.value > PHONE_PAGES ? 'prev, slot, next' : 'prev, pager, next';
	}

	return uneven.value ? 'total, prev, pager, next, sizes' : 'prev, pager, next, sizes';
});

const from = computed<number>((): number => (props.countOnly ? 1 : (page.value - 1) * size.value + 1));

const to = computed<number>((): number => (props.countOnly ? props.total : Math.min(page.value * size.value, props.total)));
</script>
