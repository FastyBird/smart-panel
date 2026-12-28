/* eslint-disable vue/one-component-per-file -- stubs of the child components */
import { computed, defineComponent, ref } from 'vue';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { mount } from '@vue/test-utils';

import type { SizeClass } from '../../../../common/composables/types';
import { DevicesModuleChannelCategory } from '../../../../openapi.constants';
import type { IDevice } from '../../store/devices.store.types';

import type { IListChannelsProps } from './list-channels.types';
import ListChannels from './list-channels.vue';

const sizeClass = ref<SizeClass>('dt');

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({ t: (key: string) => key }),
}));

vi.mock('../../../../common', async () => {
	const actual = await vi.importActual('../../../../common');

	return {
		...actual,
		useSizeClass: () => ({ isPhone: computed(() => sizeClass.value === 'phone') }),
		ListFilterBar: defineComponent({
			name: 'ListFilterBar',
			props: ['search', 'searchPlaceholder', 'quickFilters', 'activeCount'],
			emits: ['update:search', 'quick-filter', 'reset'],
			template: '<div data-test-id="filter-bar" />',
		}),
	};
});

vi.mock('./channels-table.vue', () => ({
	default: defineComponent({
		name: 'ChannelsTable',
		props: ['devices', 'propertiesCount'],
		emits: ['update:sort-by', 'detail'],
		template: '<div data-test-id="channels-table" />',
	}),
}));

vi.mock('./channels-row-list.vue', () => ({
	default: defineComponent({ name: 'ChannelsRowList', emits: ['detail'], template: '<div data-test-id="channels-row-list" />' }),
}));

const render = (overrides: Partial<IListChannelsProps> = {}) =>
	mount(ListChannels, {
		props: {
			items: [],
			allItems: [],
			devices: [
				{ id: 'device-2', name: 'Lamp' },
				{ id: 'device-1', name: 'Blinds' },
			] as IDevice[],
			propertiesCount: {},
			categories: [DevicesModuleChannelCategory.light],
			totalRows: 0,
			filters: { search: undefined, devices: [], categories: [] },
			filtersActive: false,
			paginateSize: 10,
			paginatePage: 1,
			sortBy: undefined,
			sortDir: null,
			loading: false,
			...overrides,
		},
	});

const bar = (wrapper: ReturnType<typeof render>) => wrapper.findComponent({ name: 'ListFilterBar' });

describe('ListChannels', () => {
	beforeEach(() => {
		sizeClass.value = 'dt';
	});

	it('shows the table, and a row list on phone', () => {
		expect(render().find('[data-test-id="channels-table"]').exists()).toBe(true);

		sizeClass.value = 'phone';

		const wrapper = render();

		expect(wrapper.find('[data-test-id="channels-table"]').exists()).toBe(false);
		expect(wrapper.find('[data-test-id="channels-row-list"]').exists()).toBe(true);
	});

	it('filters by a device and by a category', () => {
		const filters: IListChannelsProps['filters'] = { search: undefined, devices: [], categories: [] };
		const wrapper = render({ filters });

		const quickFilters = bar(wrapper).props('quickFilters') as { id: string; options: { value: string; label: string }[] }[];

		expect(quickFilters.map((filter) => filter.id)).toEqual(['device', 'category']);
		expect(quickFilters[0]?.options.map((option) => option.label)).toEqual(['Blinds', 'Lamp']);

		bar(wrapper).vm.$emit('quick-filter', 'device', 'device-1');
		bar(wrapper).vm.$emit('quick-filter', 'category', 'light');

		expect(filters).toMatchObject({ devices: ['device-1'], categories: ['light'] });

		bar(wrapper).vm.$emit('quick-filter', 'device', null);

		expect(filters).toMatchObject({ devices: [], categories: ['light'] });
	});

	it('counts the active filters without the search', () => {
		const wrapper = render({ filters: { search: 'lamp', devices: ['device-1'], categories: [] } });

		expect(bar(wrapper).props('search')).toBe('lamp');
		expect(bar(wrapper).props('activeCount')).toBe(1);
	});

	it('passes the sorting and the opened channel on', () => {
		const wrapper = render();
		const table = wrapper.findComponent({ name: 'ChannelsTable' });

		table.vm.$emit('update:sort-by', 'category');
		table.vm.$emit('detail', 'channel-1');

		expect(wrapper.emitted('update:sort-by')).toEqual([['category']]);
		expect(wrapper.emitted('detail')).toEqual([['channel-1']]);
	});
});
