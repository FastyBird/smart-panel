import { type Ref, ref } from 'vue';

import { createPinia, setActivePinia } from 'pinia';

import { type Mock, beforeEach, describe, expect, it, vi } from 'vitest';

import { deepClone, injectStoresManager, useListQuery } from '../../../common';
import { DevicesModuleDeviceCategory, DevicesModuleDeviceConnectionStatus, DevicesModuleDevicesHiddenFilter } from '../../../openapi.constants';
import { RouteNames } from '../devices.constants';
import type { IDevice } from '../store/devices.store.types';

import { defaultDevicesFilter, matchesDeviceSpace, useDevicesDataSource } from './useDevicesDataSource';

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
	types: [],
	state: 'all',
	states: [],
	categories: [],
	enabled: 'all',
	validation: 'all',
};

const DefaultPagination = { page: 1, size: 1 };

const DefaultSort = [{ by: 'name', dir: 'asc' }];

describe('useDevicesDataSource', () => {
	let mockStore: {
		findAll: Mock;
		fetch: Mock;
		semaphore: Ref;
		firstLoad: Ref;
	};
	let mockDevices: IDevice[];

	beforeEach(() => {
		setActivePinia(createPinia());

		mockDevices = [
			{
				id: '1',
				name: 'Light',
				type: 'light',
				category: DevicesModuleDeviceCategory.lighting,
				description: 'A smart light',
				draft: false,
			} as IDevice,
			{
				id: '2',
				name: 'Plug',
				type: 'plug',
				category: DevicesModuleDeviceCategory.outlet,
				description: 'Smart plug',
				draft: false,
			} as IDevice,
			{
				id: '3',
				name: 'Draft device',
				type: 'draft',
				category: DevicesModuleDeviceCategory.generic,
				description: 'Should be filtered out',
				draft: true,
			} as IDevice,
		];

		mockStore = {
			findAll: vi.fn(() => mockDevices),
			fetch: vi.fn(),
			semaphore: ref({ fetching: { items: false } }),
			firstLoad: ref(true),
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

	it('fetches devices correctly', async () => {
		const { fetchDevices } = useDevicesDataSource();

		await fetchDevices();

		expect(mockStore.fetch).toHaveBeenCalled();
		expect(useListQuery).toHaveBeenCalledWith(expect.objectContaining({ queryRoute: RouteNames.DEVICES }));
	});

	it('requests only non-hidden devices while the show-hidden toggle is off', async () => {
		const { fetchDevices, showHidden } = useDevicesDataSource();

		expect(showHidden.value).toBe(false);

		await fetchDevices();

		expect(mockStore.fetch).toHaveBeenCalledWith({ hidden: DevicesModuleDevicesHiddenFilter.false });
	});

	// The toggle decides what the backend sends, but a DEVICE_UPDATED for a device another client just
	// hid inserts it straight into the shared store, and any other consumer's unfiltered fetch
	// repopulates it wholesale. Both put a hidden device in front of a list that is explicitly not
	// showing them unless the collection applies the rule too.
	it('keeps a hidden device out of the collection even when the store already holds it', () => {
		mockDevices.push({
			id: '4',
			name: 'Replaced relay board',
			type: 'shelly-ng',
			category: DevicesModuleDeviceCategory.generic,
			description: 'Hidden by a virtual device',
			draft: false,
			hidden: true,
		} as IDevice);

		const { devices, totalRows, showHidden } = useDevicesDataSource();

		expect(devices.value.map((device) => device.id)).not.toContain('4');

		const hiddenExcludedTotal = totalRows.value;

		showHidden.value = true;

		expect(devices.value.map((device) => device.id)).toContain('4');
		expect(totalRows.value).toBe(hiddenExcludedTotal + 1);
	});

	it('requests every device once the show-hidden toggle is switched on', async () => {
		const { fetchDevices, showHidden } = useDevicesDataSource();

		showHidden.value = true;

		await fetchDevices();

		expect(mockStore.fetch).toHaveBeenCalledWith({ hidden: DevicesModuleDevicesHiddenFilter.all });
	});

	it('returns only non-draft devices', () => {
		const { devices } = useDevicesDataSource();

		expect(devices.value.length).toBe(2);
		expect(devices.value.every((d) => !d.draft)).toBe(true);
	});

	it('filters devices by search text', () => {
		const { filters, devices } = useDevicesDataSource();

		filters.value.search = 'plug';

		expect(devices.value).toEqual([mockDevices[1]]);
	});

	it('filters devices by types', () => {
		const { filters, devices } = useDevicesDataSource();

		filters.value.types = ['light'];

		expect(devices.value).toEqual([mockDevices[0]]);
	});

	it('sorts devices in ascending order by default', () => {
		const { devices } = useDevicesDataSource();

		expect(devices.value.map((d) => d.name)).toEqual(['Light', 'Plug']);
	});

	// The State cell reads Disabled for any disabled device, so the state sort must keep them together
	it('sorts disabled devices together by state, whatever their connection status', () => {
		mockDevices.splice(
			0,
			mockDevices.length,
			{ id: 'a', name: 'A', enabled: true, draft: false, status: { status: DevicesModuleDeviceConnectionStatus.connected } } as unknown as IDevice,
			{ id: 'b', name: 'B', enabled: false, draft: false, status: { status: DevicesModuleDeviceConnectionStatus.connected } } as unknown as IDevice,
			{ id: 'c', name: 'C', enabled: true, draft: false, status: { status: DevicesModuleDeviceConnectionStatus.disconnected } } as unknown as IDevice,
			{ id: 'd', name: 'D', enabled: false, draft: false, status: { status: DevicesModuleDeviceConnectionStatus.unknown } } as unknown as IDevice
		);

		const { devices, sortBy, sortDir } = useDevicesDataSource();

		sortBy.value = 'state';
		sortDir.value = 'asc';

		expect(devices.value.map((d) => d.name)).toEqual(['A', 'B', 'D', 'C']);
	});

	it('paginates devices', () => {
		const { devicesPaginated, paginateSize, paginatePage } = useDevicesDataSource();

		paginateSize.value = 1;
		paginatePage.value = 2;

		expect(devicesPaginated.value).toEqual([mockDevices[1]]);
	});

	it('tracks filtersActive correctly', () => {
		const { filters, filtersActive } = useDevicesDataSource();

		expect(filtersActive.value).toBe(false);

		filters.value.search = 'something';

		expect(filtersActive.value).toBe(true);
	});

	it('resets filters to default', () => {
		const { filters, resetFilter } = useDevicesDataSource();

		filters.value.search = 'abc';
		filters.value.types = ['x'];

		resetFilter();

		expect(filters.value).toEqual(defaultDevicesFilter);
	});

	it('handles areLoading correctly based on flags', () => {
		const { areLoading } = useDevicesDataSource();

		mockStore.semaphore.value.fetching.items = true;

		expect(areLoading.value).toBe(true);

		mockStore.firstLoad.value = true;
		mockStore.semaphore.value.fetching.items = false;

		expect(areLoading.value).toBe(false);
	});

	it('returns correct total rows', () => {
		const { totalRows } = useDevicesDataSource();

		expect(totalRows.value).toBe(2);
	});
});

describe('matchesDeviceSpace', () => {
	const kitchen = { roomId: 'room-kitchen', zoneIds: ['zone-ground'] };
	const nowhere = { roomId: null, zoneIds: [] };

	it('matches every device without a space filter', () => {
		expect(matchesDeviceSpace(kitchen, undefined)).toBe(true);
		expect(matchesDeviceSpace(nowhere, undefined)).toBe(true);
	});

	it('matches the device room and its zones', () => {
		expect(matchesDeviceSpace(kitchen, 'room-kitchen')).toBe(true);
		expect(matchesDeviceSpace(kitchen, 'zone-ground')).toBe(true);
		expect(matchesDeviceSpace(kitchen, 'room-attic')).toBe(false);
	});

	it('matches only devices in no space for none', () => {
		expect(matchesDeviceSpace(nowhere, 'none')).toBe(true);
		expect(matchesDeviceSpace(kitchen, 'none')).toBe(false);
		expect(matchesDeviceSpace({ roomId: null, zoneIds: ['zone-ground'] }, 'none')).toBe(false);
	});
});
