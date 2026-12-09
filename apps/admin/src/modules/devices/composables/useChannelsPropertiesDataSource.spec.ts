import { type Ref, ref } from 'vue';

import { createPinia, setActivePinia } from 'pinia';

import { type Mock, beforeEach, describe, expect, it, vi } from 'vitest';

import { deepClone, injectStoresManager, useListQuery } from '../../../common';
import { DevicesModuleChannelPropertyCategory, DevicesModuleChannelPropertyDataType } from '../../../openapi.constants';
import type { IChannelProperty } from '../store/channels.properties.store.types';

import { defaultChannelsPropertiesFilter, useChannelsPropertiesDataSource } from './useChannelsPropertiesDataSource';

vi.mock('../../../common', async () => {
	const actual = await vi.importActual('../../../common');

	return {
		...actual,
		injectStoresManager: vi.fn(),
		useListQuery: vi.fn(),
	};
});

const DefaultFilter = {
	search: undefined,
	channels: [],
	categories: [],
	permissions: [],
	dataTypes: [],
};

const DefaultPagination = { page: 1, size: 1 };

const DefaultSort = [{ by: 'category', dir: 'asc' }];

describe('useChannelsPropertiesDataSource', () => {
	let mockStore: {
		findAll: Mock;
		fetch: Mock;
		semaphore: Ref;
		firstLoad: Ref;
	};
	let mockProperties: IChannelProperty[];

	beforeEach(() => {
		setActivePinia(createPinia());

		mockProperties = [
			{
				id: '1',
				name: 'Power',
				category: DevicesModuleChannelPropertyCategory.power,
				channel: 'channel-1',
				draft: false,
			} as IChannelProperty,
			{
				id: '2',
				name: 'Humidity',
				category: DevicesModuleChannelPropertyCategory.humidity,
				channel: 'channel-2',
				draft: false,
			} as IChannelProperty,
			{
				id: '3',
				name: 'Draft Prop',
				category: DevicesModuleChannelPropertyCategory.generic,
				channel: 'channel-1',
				draft: true,
			} as IChannelProperty,
		];

		mockStore = {
			findAll: vi.fn(() => mockProperties),
			fetch: vi.fn(),
			semaphore: ref({ fetching: { items: [] } }),
			firstLoad: ref(['all']),
		};

		const mockFilter = ref(deepClone(DefaultFilter));
		const mockPagination = ref(deepClone(DefaultPagination));
		const mockSort = ref(deepClone(DefaultSort));

		(injectStoresManager as unknown as ReturnType<typeof vi.fn>).mockReturnValue({
			getStore: () => mockStore,
		});

		(useListQuery as unknown as ReturnType<typeof vi.fn>).mockReturnValue({
			filters: mockFilter,
			sort: mockSort,
			pagination: mockPagination,
			reset: (): void => {
				mockFilter.value = deepClone(DefaultFilter);
				mockPagination.value = deepClone(DefaultPagination);
			},
		});
	});

	it('fetches properties', async () => {
		const { fetchProperties } = useChannelsPropertiesDataSource({ channelId: 'channel-1' });

		await fetchProperties();

		expect(mockStore.fetch).toHaveBeenCalledWith({ channelId: 'channel-1' });
	});

	it('skips loading properties the channel list already delivered', async () => {
		mockStore.firstLoad.value = ['channel-1'];

		const { loadProperties, loadFailed } = useChannelsPropertiesDataSource({ channelId: 'channel-1' });

		await loadProperties();

		expect(mockStore.fetch).not.toHaveBeenCalled();
		expect(loadFailed.value).toBe(false);
	});

	it('loads properties of a channel that has none yet', async () => {
		const { loadProperties, loadFailed } = useChannelsPropertiesDataSource({ channelId: 'channel-1' });

		await loadProperties();

		expect(mockStore.fetch).toHaveBeenCalledWith({ channelId: 'channel-1' });
		expect(loadFailed.value).toBe(false);
	});

	it('keeps a failed load as an inline error instead of rejecting, and clears it on a successful retry', async () => {
		mockStore.fetch.mockRejectedValueOnce(new Error('Too many requests'));

		const { loadProperties, loadFailed } = useChannelsPropertiesDataSource({ channelId: 'channel-1' });

		await expect(loadProperties()).resolves.toBeUndefined();
		expect(loadFailed.value).toBe(true);

		mockStore.fetch.mockResolvedValueOnce([]);

		await loadProperties();

		expect(mockStore.fetch).toHaveBeenCalledTimes(2);
		expect(loadFailed.value).toBe(false);
	});

	it('clears a failed load once another request loads the channel', async () => {
		mockStore.fetch.mockRejectedValueOnce(new Error('Too many requests'));

		const { loadProperties, loadFailed } = useChannelsPropertiesDataSource({ channelId: 'channel-1' });

		await loadProperties();

		expect(loadFailed.value).toBe(true);

		// A later channels refresh delivers the properties
		mockStore.firstLoad.value = [...mockStore.firstLoad.value, 'channel-1'];

		expect(loadFailed.value).toBe(false);
		expect(mockStore.fetch).toHaveBeenCalledTimes(1);
	});

	// The Value column used to sort the whole value object, so the rows kept their order
	it('sorts by the value each row shows', () => {
		mockProperties = [
			{ id: 'a', name: 'A', channel: 'channel-1', draft: false, value: { value: 20, lastUpdated: null, trend: null } } as unknown as IChannelProperty,
			{ id: 'b', name: 'B', channel: 'channel-1', draft: false, value: { value: 5, lastUpdated: null, trend: null } } as unknown as IChannelProperty,
			{ id: 'c', name: 'C', channel: 'channel-1', draft: false, value: { value: 12, lastUpdated: null, trend: null } } as unknown as IChannelProperty,
		];

		const { properties, sortBy, sortDir } = useChannelsPropertiesDataSource({ channelId: 'channel-1' });

		sortBy.value = 'value' as never;
		sortDir.value = 'asc';

		expect(properties.value.map((item) => item.id)).toEqual(['b', 'c', 'a']);
	});

	it('returns non-draft properties', () => {
		const { properties } = useChannelsPropertiesDataSource({ channelId: 'channel-1' });

		expect(properties.value.length).toBe(1);
	});

	it('filters by search term', () => {
		const { filters, properties } = useChannelsPropertiesDataSource({ channelId: 'channel-2' });

		filters.value.search = 'humidity';

		expect(properties.value).toEqual([mockProperties[1]]);
	});

	it('respects pagination', () => {
		const { propertiesPaginated, paginateSize, paginatePage } = useChannelsPropertiesDataSource({ channelId: 'channel-1' });

		paginateSize.value = 1;
		paginatePage.value = 2;

		expect(propertiesPaginated.value.length).toBe(0);
	});

	it('filtersActive is false by default', () => {
		const { filtersActive } = useChannelsPropertiesDataSource({ channelId: 'channel-1' });

		expect(filtersActive.value).toBe(false);
	});

	it('filtersActive is true when filters are applied', () => {
		const { filters, filtersActive } = useChannelsPropertiesDataSource({ channelId: 'channel-1' });

		filters.value.categories = [DevicesModuleChannelPropertyCategory.humidity];

		expect(filtersActive.value).toBe(true);
	});

	it('resets filters', () => {
		const { filters, resetFilter } = useChannelsPropertiesDataSource({ channelId: 'channel-1' });

		filters.value.dataTypes = [DevicesModuleChannelPropertyDataType.bool];

		resetFilter();

		expect(filters.value).toEqual(defaultChannelsPropertiesFilter);
	});

	it('returns correct totalRows', () => {
		const { totalRows } = useChannelsPropertiesDataSource({ channelId: 'channel-1' });

		expect(totalRows.value).toBe(1);
	});

	it('returns areLoading true if channelId is in fetching.items', () => {
		mockStore.semaphore.value.fetching.items = ['channel-2'];

		const { areLoading } = useChannelsPropertiesDataSource({ channelId: 'channel-2' });

		expect(areLoading.value).toBe(true);
	});

	it('returns loaded true if channelId is in firstLoad', () => {
		mockStore.firstLoad.value = ['channel-1'];

		const { loaded } = useChannelsPropertiesDataSource({ channelId: 'channel-1' });

		expect(loaded.value).toBe(true);
	});
});
