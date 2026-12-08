import { computed, ref } from 'vue';

import { describe, expect, it, vi } from 'vitest';

import { mount } from '@vue/test-utils';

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

const mountTable = (withSelection?: boolean) =>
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
});
