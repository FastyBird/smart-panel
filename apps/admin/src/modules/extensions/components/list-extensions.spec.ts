import { afterEach, describe, expect, it, vi } from 'vitest';

import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';

import { ListFilterBar } from '../../../common';
import type { IExtensionsFilter } from '../composables/types';
import { ExtensionKind } from '../extensions.constants';
import type { IExtension } from '../store/extensions.store.types';

import type { IListExtensionsProps } from './list-extensions.types';
import ListExtensions from './list-extensions.vue';

enableAutoUnmount(afterEach);

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({ t: (key: string) => key }),
}));

// The cards have their own spec; here they only need to be found
vi.mock('./extensions-cards.vue', async () => {
	const { defineComponent: defineVueComponent, h } = await import('vue');

	return {
		default: defineVueComponent({
			name: 'ExtensionsCards',
			props: ['items', 'loading', 'filtersActive'],
			emits: ['detail', 'toggle-enabled', 'reset-filters'],
			setup: () => () => h('div'),
		}),
	};
});

const extension = (type: string): IExtension =>
	({
		type,
		name: type,
		kind: ExtensionKind.plugin,
		enabled: true,
		isCore: false,
		canToggleEnabled: true,
	}) as IExtension;

const EXTENSIONS = [extension('devices-shelly-ng-plugin'), extension('weather-openweathermap-plugin')];

const defaultFilters = (): IExtensionsFilter => ({ search: undefined, kind: 'all', enabled: 'all', isCore: 'all' });

const mountList = (props: Partial<IListExtensionsProps> = {}) =>
	mount(ListExtensions, {
		props: {
			items: EXTENSIONS,
			filters: defaultFilters(),
			...props,
		},
	});

const bar = (wrapper: ReturnType<typeof mountList>) => wrapper.findComponent(ListFilterBar);

describe('ListExtensions', () => {
	it('shows the extensions as cards', () => {
		const wrapper = mountList();

		expect(wrapper.findComponent({ name: 'ExtensionsCards' }).props('items')).toStrictEqual(EXTENSIONS);
	});

	it('offers kind, status and origin as quick filters, and sets the filter a choice names', async () => {
		const filters = defaultFilters();
		const wrapper = mountList({ filters });

		expect((bar(wrapper).props('quickFilters') ?? []).map((filter) => filter.id)).toEqual(['kind', 'enabled', 'isCore']);
		expect(bar(wrapper).props('activeCount')).toBe(0);

		bar(wrapper).vm.$emit('quick-filter', 'kind', ExtensionKind.module);
		bar(wrapper).vm.$emit('quick-filter', 'enabled', 'disabled');
		bar(wrapper).vm.$emit('quick-filter', 'isCore', 'core');
		await flushPromises();

		expect(filters).toMatchObject({ kind: ExtensionKind.module, enabled: 'disabled', isCore: 'core' });

		// Clearing a quick filter goes back to All
		bar(wrapper).vm.$emit('quick-filter', 'kind', null);
		await flushPromises();

		expect(filters.kind).toBe('all');
	});

	it('counts the active filters, the search left out', () => {
		const wrapper = mountList({ filters: { search: 'shelly', kind: ExtensionKind.plugin, enabled: 'enabled', isCore: 'all' } });

		expect(bar(wrapper).props('search')).toBe('shelly');
		expect(bar(wrapper).props('activeCount')).toBe(2);
	});

	it('offers no bulk selection', () => {
		const wrapper = mountList();

		expect(bar(wrapper).props('selectedCount')).toBe(0);
		expect(wrapper.find('[data-test-id="bulk-enable"]').exists()).toBe(false);
	});

	it('passes detail, the enabled switch and the filter reset on from the cards', () => {
		const wrapper = mountList();
		const cards = wrapper.findComponent({ name: 'ExtensionsCards' });

		cards.vm.$emit('detail', 'weather-openweathermap-plugin');
		cards.vm.$emit('toggle-enabled', 'devices-shelly-ng-plugin', false);
		cards.vm.$emit('reset-filters');

		expect(wrapper.emitted('detail')).toEqual([['weather-openweathermap-plugin']]);
		expect(wrapper.emitted('toggle-enabled')).toEqual([['devices-shelly-ng-plugin', false]]);
		expect(wrapper.emitted('reset-filters')).toHaveLength(1);
	});
});
