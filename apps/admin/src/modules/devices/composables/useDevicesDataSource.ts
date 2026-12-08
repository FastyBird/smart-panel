import { computed, ref, watch } from 'vue';

import { storeToRefs } from 'pinia';

import { isEqual } from 'lodash';
import { orderBy } from 'natural-orderby';

import { type ISortEntry, injectStoresManager, useListQuery } from '../../../common';
import { DevicesModuleDeviceConnectionStatus, DevicesModuleDevicesHiddenFilter } from '../../../openapi.constants';
import { DEFAULT_PAGE, DEFAULT_PAGE_SIZE, DEVICES_MODULE_NAME, RouteNames } from '../devices.constants';
import type { IDevice } from '../store/devices.store.types';
import { devicesStoreKey, devicesValidationStoreKey } from '../store/keys';

import { DevicesFilterSchema } from './schemas';
import type { IDevicesFilter, IUseDevicesDataSource } from './types';

export const defaultDevicesFilter: IDevicesFilter = {
	search: undefined,
	types: [],
	state: 'all',
	states: [],
	categories: [],
	enabled: 'all',
	validation: 'all',
	space: undefined,
};

/** The Space quick filter: no filter, devices in no space (`none`), or devices whose room or one of whose zones it is */
export const matchesDeviceSpace = (device: Pick<IDevice, 'roomId' | 'zoneIds'>, space: string | undefined): boolean => {
	if (!space) {
		return true;
	}

	if (space === 'none') {
		return device.roomId === null && (device.zoneIds ?? []).length === 0;
	}

	return device.roomId === space || (device.zoneIds ?? []).includes(space);
};

export const defaultDevicesSort: ISortEntry = {
	by: 'name',
	dir: 'asc',
};

// The State column reads Disabled for a disabled device whatever its connection status, so it sorts as one group
export const deviceStateSortValue = (device: IDevice): string =>
	device.enabled ? String(device.status?.status ?? DevicesModuleDeviceConnectionStatus.unknown) : 'disabled';

export const useDevicesDataSource = (): IUseDevicesDataSource => {
	const storesManager = injectStoresManager();

	const devicesStore = storesManager.getStore(devicesStoreKey);
	const validationStore = storesManager.getStore(devicesValidationStoreKey);

	const { firstLoad, semaphore } = storeToRefs(devicesStore);

	const {
		filters,
		sort,
		pagination,
		reset: resetFilter,
	} = useListQuery<typeof DevicesFilterSchema>({
		key: `${DEVICES_MODULE_NAME}:devices:list`,
		filters: {
			schema: DevicesFilterSchema,
			defaults: defaultDevicesFilter,
		},
		sort: {
			defaults: [defaultDevicesSort],
		},
		pagination: {
			defaults: {
				page: DEFAULT_PAGE,
				size: DEFAULT_PAGE_SIZE,
			},
		},
		syncQuery: true,
		queryRoute: RouteNames.DEVICES,
		version: 1,
	});

	const filtersActive = computed<boolean>((): boolean => {
		return (
			filters.value.search !== defaultDevicesFilter.search ||
			!isEqual(filters.value.types, defaultDevicesFilter.types) ||
			filters.value.state !== defaultDevicesFilter.state ||
			!isEqual(filters.value.states, defaultDevicesFilter.states) ||
			!isEqual(filters.value.categories, defaultDevicesFilter.categories) ||
			!isEqual(filters.value.enabled, defaultDevicesFilter.enabled) ||
			filters.value.validation !== defaultDevicesFilter.validation ||
			filters.value.space !== defaultDevicesFilter.space
		);
	});

	const paginateSize = ref<number>(pagination.value.size || DEFAULT_PAGE_SIZE);

	const paginatePage = ref<number>(pagination.value.page || DEFAULT_PAGE);

	const sortBy = ref<'name' | 'description' | 'type' | 'state' | 'category' | undefined>(
		sort.value.length > 0 ? (sort.value[0]?.by as 'name' | 'description' | 'type' | 'state' | 'category') : undefined
	);

	const sortDir = ref<'asc' | 'desc' | null>(sort.value.length > 0 ? (sort.value[0]?.dir ?? null) : null);

	// Kept out of `useListQuery`'s `filters`: unlike the other filters below, this does not narrow
	// an already-fetched batch client-side — it decides what the backend sends in the first place, so
	// it stays off by default on every visit rather than persisting/URL-syncing like a filter would.
	const showHidden = ref<boolean>(false);

	const isDeviceValid = (deviceId: string): boolean | null => {
		const result = validationStore.findById(deviceId);
		return result?.isValid ?? null;
	};

	const devices = computed<IDevice[]>((): IDevice[] => {
		return orderBy<IDevice>(
			devicesStore.findAll().filter(
				(device) =>
					!device.draft &&
					// The toggle decides what the backend sends, but it cannot decide what is already in
					// the shared store: a DEVICE_UPDATED for a device another client just hid inserts it
					// straight into the collection, and any other consumer's unfiltered fetch repopulates
					// it wholesale. Without repeating the rule here, a hidden device appears in a list
					// that is explicitly not showing hidden devices.
					(showHidden.value || !device.hidden) &&
					(!filters.value.search ||
						device.id.toLowerCase().includes(filters.value.search.toLowerCase()) ||
						device.name.toLowerCase().includes(filters.value.search.toLowerCase()) ||
						device.description?.toLowerCase().includes(filters.value.search.toLowerCase()) ||
						device.identifier?.toLowerCase().includes(filters.value.search.toLowerCase())) &&
					(filters.value.types.length === 0 || filters.value.types.includes(device.type)) &&
					(filters.value.categories.length === 0 || filters.value.categories.includes(device.category)) &&
					(filters.value.enabled === 'all' ||
						(filters.value.enabled === 'enabled' && device.enabled) ||
						(filters.value.enabled === 'disabled' && !device.enabled)) &&
					(filters.value.states.length === 0 ||
						filters.value.states.includes(device.status?.status ?? DevicesModuleDeviceConnectionStatus.unknown)) &&
					(filters.value.state === 'all' ||
						(filters.value.state === 'online' &&
							[
								DevicesModuleDeviceConnectionStatus.ready,
								DevicesModuleDeviceConnectionStatus.connected,
								DevicesModuleDeviceConnectionStatus.running,
							].includes(device.status.status)) ||
						(filters.value.state === 'offline' &&
							[
								DevicesModuleDeviceConnectionStatus.disconnected,
								DevicesModuleDeviceConnectionStatus.stopped,
								DevicesModuleDeviceConnectionStatus.lost,
								DevicesModuleDeviceConnectionStatus.unknown,
							].includes(device.status.status))) &&
					(filters.value.validation === 'all' ||
						(filters.value.validation === 'valid' && isDeviceValid(device.id) === true) ||
						(filters.value.validation === 'invalid' && isDeviceValid(device.id) === false)) &&
					matchesDeviceSpace(device, filters.value.space)
			),
			[
				(device: IDevice) =>
					sortBy.value === 'state'
						? deviceStateSortValue(device)
						: (device[sortBy.value as keyof IDevice] ?? ''),
			],
			[sortDir.value === 'asc' ? 'asc' : 'desc']
		);
	});

	const devicesPaginated = computed<IDevice[]>((): IDevice[] => {
		const start = (paginatePage.value - 1) * paginateSize.value;
		const end = start + paginateSize.value;

		return devices.value.slice(start, end);
	});

	const fetchDevices = async (): Promise<void> => {
		await devicesStore.fetch({
			hidden: showHidden.value ? DevicesModuleDevicesHiddenFilter.all : DevicesModuleDevicesHiddenFilter.false,
		});
	};

	const areLoading = computed<boolean>((): boolean => {
		return semaphore.value.fetching.items || !firstLoad.value;
	});

	const loaded = computed<boolean>((): boolean => {
		return firstLoad.value;
	});

	// Same rule as `devices` above — a count that includes rows the list is not showing would put the
	// pager out of step with what is on screen.
	const totalRows = computed<number>(() => devicesStore.findAll().filter((device) => !device.draft && (showHidden.value || !device.hidden)).length);

	watch(
		(): { page?: number; size?: number } => pagination.value,
		(val: { page?: number; size?: number }): void => {
			paginatePage.value = val.page ?? DEFAULT_PAGE;
			paginateSize.value = val.size ?? DEFAULT_PAGE_SIZE;
		},
		{ deep: true }
	);

	watch(
		(): number => paginatePage.value,
		(val: number): void => {
			pagination.value.page = val;
		}
	);

	watch(
		(): number => paginateSize.value,
		(val: number): void => {
			pagination.value.size = val;
		}
	);

	watch(
		(): 'asc' | 'desc' | null => sortDir.value,
		(val: 'asc' | 'desc' | null): void => {
			if (typeof sortBy.value === 'undefined' || val === null) {
				sort.value = [];
			} else {
				sort.value = [
					{
						by: sortBy.value,
						dir: val,
					},
				];
			}
		}
	);

	watch(
		(): 'name' | 'description' | 'type' | 'state' | 'category' | undefined => sortBy.value,
		(val: 'name' | 'description' | 'type' | 'state' | 'category' | undefined): void => {
			if (typeof val === 'undefined') {
				sort.value = [];
			} else {
				sort.value = [
					{
						by: val,
						dir: sortDir.value,
					},
				];
			}
		}
	);

	return {
		devices,
		devicesPaginated,
		totalRows,
		areLoading,
		loaded,
		fetchDevices,
		filters,
		filtersActive,
		paginateSize,
		paginatePage,
		sortBy,
		sortDir,
		resetFilter,
		showHidden,
	};
};
