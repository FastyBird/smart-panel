import { type ComponentPublicInstance } from 'vue';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { VueWrapper, flushPromises, mount } from '@vue/test-utils';

import type { ILocationWeatherData } from '../composables/useLocationsWeather';
import type { IWeatherLocation } from '../store/locations.store.types';

import type { ILocationsTableProps } from './locations-table.types';
import LocationsTable from './locations-table.vue';

type LocationsTableInstance = ComponentPublicInstance<ILocationsTableProps>;

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({
		t: (key: string, params?: Record<string, unknown>) => (params ? `${key} ${JSON.stringify(params)}` : key),
		locale: { value: 'en-US' },
	}),
}));

vi.mock('../../../common', async () => {
	const actual = await vi.importActual('../../../common');

	return {
		...actual,
		useSizeClass: () => ({ isTabletPortrait: false }),
	};
});

describe('LocationsTable', (): void => {
	let wrapper: VueWrapper<LocationsTableInstance>;

	const locationsMock: IWeatherLocation[] = [
		{
			id: 'primary-location',
			draft: false,
			type: 'weather-open-meteo',
			name: 'Prague',
			order: 0,
			createdAt: new Date(),
			updatedAt: null,
		} as IWeatherLocation,
		{
			id: 'other-location',
			draft: false,
			type: 'weather-open-meteo',
			name: 'Brno',
			order: 1,
			createdAt: new Date(),
			updatedAt: null,
		} as IWeatherLocation,
	];

	const createWrapper = (props: Partial<ILocationsTableProps> = {}): void => {
		wrapper = mount(LocationsTable, {
			props: {
				items: locationsMock,
				totalRows: locationsMock.length,
				loading: false,
				filtersActive: false,
				sortBy: 'name',
				sortDir: 'ascending',
				tableHeight: 400,
				filters: { search: undefined, types: [], primary: 'all' },
				primaryLocationId: 'primary-location',
				weatherByLocation: {},
				temperatureUnit: 'celsius',
				weatherFetchCompleted: true,
				providerName: (type: string) => type,
				...props,
			} as ILocationsTableProps,
			global: {
				// This renders live weather from the store, which the
				// selection predicate has nothing to do with.
				stubs: {
					LocationsTableColumnWeather: true,
				},
			},
		});
	};

	const selectablePredicate = (): ((row: IWeatherLocation) => boolean) => {
		const column = wrapper.findComponent({ name: 'TableSelectionColumn' });

		return column!.props('selectable') as (row: IWeatherLocation) => boolean;
	};

	afterEach((): void => {
		wrapper.unmount();
	});

	// The backend refuses to delete the primary location and says to reassign it
	// first, so offering it for selection only produces a failure the operator can
	// do nothing about - and "select all" would always report one.
	describe('protected rows', (): void => {
		it('does not let the primary location be selected', (): void => {
			createWrapper();

			expect(selectablePredicate()(locationsMock[0]!)).toBe(false);
		});

		it('lets any other location be selected', (): void => {
			createWrapper();

			expect(selectablePredicate()(locationsMock[1]!)).toBe(true);
		});

		it('selects normally when no primary location is configured', (): void => {
			createWrapper({ primaryLocationId: null });

			expect(selectablePredicate()(locationsMock[0]!)).toBe(true);
		});
	});

	// Canvas: Location (with the primary sub-line) · Now · Provider · State
	describe('columns', (): void => {
		const headers = (): string[] => wrapper.findAll('th').map((th) => th.text().trim());

		it('names the location, now, provider and state columns, without a separate primary one', async (): Promise<void> => {
			createWrapper();
			await flushPromises();

			const labels = headers();

			expect(labels).toEqual(
				expect.arrayContaining([
					'weatherModule.table.columns.location.title',
					'weatherModule.table.columns.now.title',
					'weatherModule.table.columns.type.title',
					'weatherModule.table.columns.state.title',
				])
			);
			expect(labels.some((label) => label.includes('columns.primary'))).toBe(false);
		});

		it('marks only the primary location with the sub-line', async (): Promise<void> => {
			createWrapper();
			await flushPromises();

			const subLines = wrapper.findAll('[data-test-id="location-primary"]');

			expect(subLines).toHaveLength(1);
			expect(subLines[0]!.text()).toBe('weatherModule.table.columns.location.primary');
		});

		it('says when the weather was updated, and that it failed where it did not load', async (): Promise<void> => {
			const dayTime = new Date(Date.now() - 10 * 60 * 1000);

			createWrapper({
				weatherByLocation: {
					'primary-location': { current: { dayTime }, locationName: 'Prague', country: null } as unknown as ILocationWeatherData,
				},
			});
			await flushPromises();

			const tags = wrapper.findAllComponents({ name: 'StatusTag' });

			expect(tags).toHaveLength(2);
			expect(tags[0]!.props('status')).toBe('ok');
			expect(tags[0]!.props('label')).toBe('weatherModule.table.columns.state.updated {"time":"10 minutes ago"}');
			expect(tags[1]!.props('status')).toBe('danger');
			expect(tags[1]!.props('label')).toBe('weatherModule.table.columns.weather.failed');
		});

		it('says failed, not updated, when the last refresh failed over weather loaded before it', async (): Promise<void> => {
			createWrapper({
				weatherByLocation: {
					'primary-location': {
						current: { dayTime: new Date(Date.now() - 10 * 60 * 1000) },
						locationName: 'Prague',
						country: null,
					} as unknown as ILocationWeatherData,
				},
				weatherFetchFailed: true,
			});
			await flushPromises();

			const tags = wrapper.findAllComponents({ name: 'StatusTag' });

			expect(tags).toHaveLength(2);
			expect(tags.map((tag) => tag.props('status'))).toEqual(['danger', 'danger']);
			expect(tags[0]!.props('label')).toBe('weatherModule.table.columns.weather.failed');
		});
	});
});
