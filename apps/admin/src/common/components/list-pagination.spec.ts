import { ref } from 'vue';

import { ElPagination } from 'element-plus';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { mount } from '@vue/test-utils';

import ListPagination from './list-pagination.vue';

const isPhone = ref(false);

vi.mock('vue-i18n', () => ({
	useI18n: () => ({
		t: (key: string, params?: { from: number; to: number; total: number }) => (params ? `${params.from}-${params.to}/${params.total}` : key),
	}),
}));

vi.mock('../composables/useSizeClass', () => ({ useSizeClass: () => ({ isPhone }) }));

const render = (props: { page?: number; total: number; countOnly?: boolean; pageCount?: number }) =>
	mount(ListPagination, { props: { page: 1, size: 10, ...props } });

const range = '[data-test-id="list-pagination-range"]';

describe('ListPagination', () => {
	beforeEach(() => {
		isPhone.value = false;
	});

	it('names the rows of the page, the last page included', async () => {
		const wrapper = render({ total: 48 });

		expect(wrapper.get(range).text()).toBe('1-10/48');

		await wrapper.setProps({ page: 5 });

		expect(wrapper.get(range).text()).toBe('41-48/48');
	});

	it('names no range for an empty list', () => {
		expect(render({ total: 0 }).find(range).exists()).toBe(false);
	});

	it('passes a chosen page and page size on', () => {
		const wrapper = render({ total: 48 });

		wrapper.findComponent(ElPagination).vm.$emit('update:current-page', 3);
		wrapper.findComponent(ElPagination).vm.$emit('update:page-size', 20);

		expect(wrapper.emitted('update:page')).toEqual([[3]]);
		expect(wrapper.emitted('update:size')).toEqual([[20]]);
	});

	it('keeps only the count where every row shows at once', () => {
		const wrapper = render({ total: 11, countOnly: true });

		expect(wrapper.get(range).text()).toBe('1-11/11');
		expect(wrapper.findComponent(ElPagination).exists()).toBe(false);
	});

	it('says the total instead of a range where pages hold a varying number of rows', () => {
		const wrapper = render({ total: 11, pageCount: 2 });

		expect(wrapper.find(range).exists()).toBe(false);
		expect(wrapper.findComponent(ElPagination).props('layout')).toContain('total');
	});

	it('keeps only the pages on phone', () => {
		isPhone.value = true;

		const wrapper = render({ total: 48 });

		expect(wrapper.find(range).exists()).toBe(false);
		expect(wrapper.findComponent(ElPagination).props('layout')).toBe('prev, pager, next');
	});

	it('says the page on phone where the pages do not fit', () => {
		isPhone.value = true;

		const wrapper = render({ total: 662, page: 3 });

		expect(wrapper.findComponent(ElPagination).props('layout')).toBe('prev, slot, next');
		expect(wrapper.get('[data-test-id="list-pagination-page"]').text()).toBe('3 / 67');
	});
});
