import { computed, nextTick, reactive, ref } from 'vue';

import { describe, expect, it, vi } from 'vitest';

import { shallowMount } from '@vue/test-utils';

import ListPages from './list-pages.vue';

vi.mock('vue-i18n', () => ({
	useI18n: () => ({ t: (key: string) => key }),
}));

vi.mock('../../../../common', () => ({
	// The page-size label directive needs a real DOM, which the stubbed pagination has not
	vPaginationSizesLabel: {},
	ListFilterBar: {
		name: 'ListFilterBar',
		props: ['search', 'searchPlaceholder', 'quickFilters', 'activeCount', 'selectedCount'],
		emits: ['quick-filter', 'reset', 'clear-selection', 'update:search'],
		template: '<div />',
	},
	useSizeClass: () => ({ isPhone: ref(false) }),
}));

vi.mock('../../composables/usePagesPlugins', () => ({
	usePagesPlugins: () => ({
		options: computed(() => [
			{ value: 'tiles', label: 'Tiles page', disabled: false },
			{ value: 'cards', label: 'Cards page', disabled: false },
		]),
	}),
}));

vi.mock('../../../displays', () => ({
	useDisplays: () => ({
		options: computed(() => [
			{ value: 'd1', label: 'Kitchen panel' },
			{ value: 'd2', label: 'Hall tablet' },
		]),
	}),
}));

vi.mock('./list-pages-adjust.vue', () => ({ default: { name: 'ListPagesAdjust', template: '<div />' } }));
vi.mock('./pages-table.vue', () => ({ default: { name: 'PagesTable', template: '<div />' } }));
vi.mock('./pages-row-list.vue', () => ({ default: { name: 'PagesRowList', template: '<div />' } }));

type Filters = { search?: string; types: string[]; displays: string[] };

const mountList = (
	filters: Filters,
	sort: { sortBy?: 'title' | 'order'; sortDir?: 'asc' | 'desc' | null; filtersActive?: boolean; allItems?: number; reorderBusy?: boolean } = {}
) =>
	shallowMount(ListPages, {
		props: {
			items: [],
			allItems: Array.from({ length: sort.allItems ?? 0 }, (_, index) => ({ id: `p${index}` })) as never,
			reorderBusy: sort.reorderBusy ?? false,
			totalRows: 0,
			filters: filters as never,
			filtersActive: sort.filtersActive ?? false,
			paginateSize: 10,
			paginatePage: 1,
			sortBy: sort.sortBy,
			sortDir: sort.sortDir ?? null,
			loading: false,
		},
		global: { stubs: { ElCard: { template: '<div><slot /></div>' } } },
	});

describe('ListPages', () => {
	it('offers the page type and the display as quick filters', async () => {
		const filters = reactive<Filters>({ search: undefined, types: [], displays: ['d1'] });
		const wrapper = mountList(filters);
		const bar = wrapper.findComponent({ name: 'ListFilterBar' });
		const quick = (): { id: string; options: { value: string }[]; value: string | null }[] => bar.props('quickFilters');

		expect(quick().map((filter) => filter.id)).toEqual(['type', 'display']);
		expect(quick()[0]?.options.map((option) => option.value)).toEqual(['tiles', 'cards']);
		expect(quick()[1]?.options.map((option) => option.value)).toEqual(['d1', 'd2']);
		expect(quick()[1]?.value).toBe('d1');
		expect(bar.props('activeCount')).toBe(1);

		bar.vm.$emit('quick-filter', 'type', 'tiles');
		await nextTick();

		expect(filters.types).toEqual(['tiles']);
		expect(quick()[0]?.value).toBe('tiles');
		expect(bar.props('activeCount')).toBe(2);

		// Several types picked in the drawer read as All in the bar
		filters.types = ['tiles', 'cards'];
		await nextTick();

		expect(quick()[0]?.value).toBeNull();

		bar.vm.$emit('quick-filter', 'type', null);

		expect(filters.types).toEqual([]);
	});

	it('writes the display quick filter back', async () => {
		const filters = reactive<Filters>({ search: undefined, types: [], displays: [] });
		const bar = mountList(filters).findComponent({ name: 'ListFilterBar' });

		bar.vm.$emit('quick-filter', 'display', 'd2');
		await nextTick();

		expect(filters.displays).toEqual(['d2']);

		bar.vm.$emit('quick-filter', 'display', null);

		expect(filters.displays).toEqual([]);
	});

	it('lets the table reorder only the unfiltered list in its swipe order, and passes a reorder on', async () => {
		const filters = (): Filters => reactive<Filters>({ search: undefined, types: [], displays: [] });

		expect(mountList(filters(), { sortBy: 'title', sortDir: 'asc' }).findComponent({ name: 'PagesTable' }).attributes('reorderable')).toBe('false');
		expect(
			mountList(filters(), { sortBy: 'order', sortDir: 'asc', filtersActive: true }).findComponent({ name: 'PagesTable' }).attributes('reorderable')
		).toBe('false');

		const wrapper = mountList(filters(), { sortBy: 'order', sortDir: 'asc' });
		const table = wrapper.findComponent({ name: 'PagesTable' });

		expect(table.attributes('reorderable')).toBe('true');

		table.vm.$emit('reorder', 'p1', 'p2');

		expect(wrapper.emitted('reorder')).toEqual([['p1', 'p2']]);
	});

	it('shows every page in the swipe order view, so a move can cross list pages, and keeps only the total in the pager', () => {
		const filters = (): Filters => reactive<Filters>({ search: undefined, types: [], displays: [] });

		const swipe = mountList(filters(), { sortBy: 'order', sortDir: 'asc', allItems: 11 });
		const table = swipe.findComponent({ name: 'PagesTable' });

		expect(table.attributes('reorderable')).toBe('true');
		expect(table.vm.$attrs.items as unknown[]).toHaveLength(11);
		expect(swipe.findComponent({ name: 'ElPagination' }).attributes('layout')).toBe('total');

		const byTitle = mountList(filters(), { sortBy: 'title', sortDir: 'asc', allItems: 11 });

		expect(byTitle.findComponent({ name: 'PagesTable' }).vm.$attrs.items).toEqual([]);
		expect(byTitle.findComponent({ name: 'ElPagination' }).attributes('layout')).toBe('total, sizes, prev, pager, next');
	});

	it('disables the handles, saying why, while a move is saving', () => {
		const filters = (): Filters => reactive<Filters>({ search: undefined, types: [], displays: [] });

		const busy = mountList(filters(), { sortBy: 'order', sortDir: 'asc', allItems: 10, reorderBusy: true }).findComponent({ name: 'PagesTable' });

		expect(busy.attributes('reorderable')).toBe('false');
		expect(busy.attributes('reorder-disabled-hint')).toBe('dashboardModule.table.pages.reorder.saving');
	});
});
