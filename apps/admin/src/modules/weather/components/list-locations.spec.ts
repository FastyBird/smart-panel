import { ref } from 'vue';

import { describe, expect, it, vi } from 'vitest';

import { mount } from '@vue/test-utils';

import type { ILocationWeatherData } from '../composables/useLocationsWeather';
import type { IWeatherLocation } from '../store/locations.store.types';

import type { IListLocationsProps } from './list-locations.types';
import ListLocations from './list-locations.vue';
import LocationsRowList from './locations-row-list.vue';

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({
		t: (key: string) => key,
		locale: { value: 'en-US' },
	}),
}));

vi.mock('../../../common', async () => {
	const actual = await vi.importActual('../../../common');

	return {
		...actual,
		useSizeClass: () => ({ isPhone: ref(true), isTabletPortrait: ref(false) }),
	};
});

vi.mock('../composables/composables', async () => {
	const actual = await vi.importActual('../composables/composables');

	return {
		...actual,
		useWeatherLocationsPlugins: () => ({ options: ref([]) }),
	};
});

const location = {
	id: 'prague',
	draft: false,
	type: 'weather-open-meteo',
	name: 'Prague',
	order: 0,
	createdAt: new Date(),
	updatedAt: null,
} as IWeatherLocation;

const weatherByLocation = { prague: { current: {} } as unknown as ILocationWeatherData };

describe('ListLocations on phone', (): void => {
	it('shows a failed refresh on a row that still shows the weather from before it', (): void => {
		const wrapper = mount(ListLocations, {
			props: {
				items: [location],
				allItems: [location],
				totalRows: 1,
				loading: false,
				filtersActive: false,
				filters: { search: undefined, types: [], primary: 'all' },
				sortBy: 'name',
				sortDir: 'ascending',
				paginateSize: 10,
				paginatePage: 1,
				primaryLocationId: null,
				weatherByLocation,
				temperatureUnit: 'celsius',
				weatherFetchCompleted: true,
				weatherFetchFailed: true,
			} as IListLocationsProps,
			global: {
				stubs: {
					ListFilterBar: true,
					LocationsTable: true,
					LocationsTableColumnWeather: true,
					LocationsRowActions: true,
					ElPagination: true,
				},
			},
		});

		expect(wrapper.findComponent(LocationsRowList).props('weatherFetchFailed')).toBe(true);
		expect(wrapper.find('[data-test-id="locations-row-weather-failed"]').exists()).toBe(true);
	});

	it('shows no failure on a row once the refresh succeeds', (): void => {
		const wrapper = mount(LocationsRowList, {
			props: {
				items: [location],
				loading: false,
				filtersActive: false,
				primaryLocationId: null,
				weatherByLocation,
				temperatureUnit: 'celsius',
				weatherFetchCompleted: true,
				weatherFetchFailed: false,
				providerName: (type: string) => type,
			},
			global: {
				stubs: {
					LocationsTableColumnWeather: true,
					LocationsRowActions: true,
				},
			},
		});

		expect(wrapper.find('[data-test-id="locations-row-weather-failed"]').exists()).toBe(false);
	});
});
