import { computed, ref } from 'vue';

import { describe, expect, it, vi } from 'vitest';

import { mount } from '@vue/test-utils';

import { StateView } from '../../../../common';
import { ChannelsPropertiesFilterSchema } from '../../composables/schemas';

import ChannelsPropertiesTable from './channels-properties-table.vue';

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({ t: (key: string) => key, locale: ref('en-US') }),
}));

vi.mock('../../../../common', async () => {
	const actual = await vi.importActual('../../../../common');

	return {
		...actual,
		useBreakpoints: () => ({ isMDDevice: computed(() => true), isLGDevice: computed(() => true), isXLDevice: computed(() => true) }),
	};
});

const mountTable = (withSelection?: boolean, props: Record<string, unknown> = {}) =>
	mount(ChannelsPropertiesTable, {
		props: {
			items: [],
			totalRows: 0,
			sortBy: undefined,
			sortDir: null,
			loading: false,
			filters: ChannelsPropertiesFilterSchema.parse({ channels: [], categories: [], permissions: [], dataTypes: [] }),
			filtersActive: false,
			withFilters: false,
			...(withSelection === undefined ? {} : { withSelection }),
			...props,
		},
		global: { stubs: { TableSelectionColumn: { name: 'TableSelectionColumn', template: '<div />' }, DevicesRowActions: true } },
	});

describe('ChannelsPropertiesTable', () => {
	it('shows the selection checkboxes by default', () => {
		expect(mountTable().findComponent({ name: 'TableSelectionColumn' }).exists()).toBe(true);
	});

	// A table with no bulk actions, such as the device Properties tab, leaves them out
	it('leaves the selection checkboxes out when asked', () => {
		expect(mountTable(false).findComponent({ name: 'TableSelectionColumn' }).exists()).toBe(false);
	});

	it('tells loading, no properties yet and no results for the filters apart', async () => {
		const loading = mountTable(undefined, { loading: true }).findComponent(StateView);

		expect(loading.props('kind')).toBe('loading');

		const none = mountTable().findComponent(StateView);

		expect(none.props()).toMatchObject({ kind: 'empty', title: 'devicesModule.texts.channelsProperties.noProperties' });

		const wrapper = mountTable(undefined, { totalRows: 3, filtersActive: true });
		const filtered = wrapper.findComponent(StateView);

		expect(filtered.props()).toMatchObject({ kind: 'empty', title: 'devicesModule.texts.channelsProperties.noFilteredProperties' });

		await filtered.find('button').trigger('click');

		expect(wrapper.emitted('reset-filters')).toHaveLength(1);
	});
});
