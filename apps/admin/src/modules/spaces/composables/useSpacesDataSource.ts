import { computed, ref, watch } from 'vue';

import { storeToRefs } from 'pinia';

import { isEqual } from 'lodash';
import { orderBy } from 'natural-orderby';

import { type ISortEntry, injectStoresManager, useListQuery, useSizeClass } from '../../../common';
import { DEFAULT_PAGE, DEFAULT_PAGE_SIZE, SPACES_MODULE_NAME } from '../spaces.constants';
import { type ISpacesZoneGroup, groupSpacesByZone, paginateSpacesByGroup } from '../spaces.utils';
import { spacesStoreKey } from '../store/keys';
import type { ISpace } from '../store/spaces.store.types';

import { SpacesFilterSchema } from './schemas';
import type { ISpacesFilter, IUseSpacesDataSource, SpacesViewMode } from './types';

export const defaultSpacesFilter: ISpacesFilter = {
	search: undefined,
	types: [],
};

export const defaultSpacesSort: ISortEntry = {
	by: 'name',
	dir: 'asc',
};

// The list groups rooms under their zone unless the viewer picked the flat list
export const DEFAULT_SPACES_VIEW_MODE: SpacesViewMode = 'zones';

export const useSpacesDataSource = (): IUseSpacesDataSource => {
	const storesManager = injectStoresManager();

	const spacesStore = storesManager.getStore(spacesStoreKey);

	const { firstLoad, semaphore } = storeToRefs(spacesStore);

	const {
		filters,
		sort,
		pagination,
		viewMode: rawViewMode,
		reset: resetFilter,
	} = useListQuery<typeof SpacesFilterSchema, SpacesViewMode>({
		key: `${SPACES_MODULE_NAME}:spaces:list`,
		filters: {
			schema: SpacesFilterSchema,
			defaults: defaultSpacesFilter,
		},
		sort: {
			defaults: [defaultSpacesSort],
		},
		pagination: {
			defaults: {
				page: DEFAULT_PAGE,
				size: DEFAULT_PAGE_SIZE,
			},
		},
		// By zone or Flat, remembered per viewer with the rest of the list state
		viewMode: {
			options: ['zones', 'flat'],
			default: DEFAULT_SPACES_VIEW_MODE,
		},
		syncQuery: true,
		// Bumped from 1 → 2: the filter schema's `type: SpaceType | 'all'` was
		// replaced with `types: string[]`. Without bumping the version, existing
		// users with cached `spaces:list` state would rehydrate the old shape
		// (no `types` key) and crash on first render with "Cannot read properties
		// of undefined (reading 'length')" when the spaces filter is evaluated.
		version: 2,
	});

	const viewMode = computed<SpacesViewMode>({
		get: (): SpacesViewMode => rawViewMode.value ?? DEFAULT_SPACES_VIEW_MODE,
		set: (val: SpacesViewMode): void => {
			rawViewMode.value = val;
		},
	});

	const filtersActive = computed<boolean>((): boolean => {
		return filters.value.search !== defaultSpacesFilter.search || !isEqual(filters.value.types, defaultSpacesFilter.types);
	});

	const paginateSize = ref<number>(pagination.value.size || DEFAULT_PAGE_SIZE);

	const paginatePage = ref<number>(pagination.value.page || DEFAULT_PAGE);

	const sortBy = ref<'name' | 'type' | 'displayOrder' | undefined>(
		sort.value.length > 0 ? (sort.value[0]?.by as 'name' | 'type' | 'displayOrder') : undefined
	);

	const sortDir = ref<'asc' | 'desc' | null>(sort.value.length > 0 ? (sort.value[0]?.dir ?? null) : null);

	const spacesSorted = computed<ISpace[]>((): ISpace[] => {
		return orderBy<ISpace>(
			spacesStore
				.findAll()
				.filter(
					(space) =>
						!space.draft &&
						(!filters.value.search ||
							space.id.toLowerCase().includes(filters.value.search.toLowerCase()) ||
							space.name?.toLowerCase().includes(filters.value.search.toLowerCase()) ||
							space.description?.toLowerCase().includes(filters.value.search.toLowerCase())) &&
						(filters.value.types.length === 0 || filters.value.types.includes(space.type))
				),
			[
				(space: ISpace) => {
					switch (sortBy.value) {
						case 'name':
							return space.name;
						case 'type':
							return space.type;
						case 'displayOrder':
							return space.displayOrder;
						default:
							return space.displayOrder;
					}
				},
			],
			[sortDir.value ?? 'asc']
		);
	});

	const { isPhone } = useSizeClass();

	// The phone list has no view toggle, so it always groups; the picked mode stays for the larger screens
	const grouped = computed<{ spaces: ISpace[]; groups: ISpacesZoneGroup[] } | null>(() =>
		viewMode.value === 'zones' || isPhone.value ? groupSpacesByZone(spacesSorted.value, spacesStore.findAll()) : null
	);

	// By zone keeps each zone's rooms together, zone by zone
	const spaces = computed<ISpace[]>((): ISpace[] => grouped.value?.spaces ?? spacesSorted.value);

	const spaceGroups = computed<ISpacesZoneGroup[]>((): ISpacesZoneGroup[] => grouped.value?.groups ?? []);

	// By zone cuts the list into pages between groups, so a page shows whole groups where they fit
	const groupPages = computed<ISpace[][] | null>((): ISpace[][] | null =>
		grouped.value === null ? null : paginateSpacesByGroup(grouped.value.spaces, grouped.value.groups, paginateSize.value)
	);

	const spacesPageCount = computed<number | null>((): number | null => groupPages.value?.length ?? null);

	const spacesPaginated = computed<ISpace[]>((): ISpace[] => {
		if (groupPages.value !== null) {
			return groupPages.value[paginatePage.value - 1] ?? [];
		}

		const start = (paginatePage.value - 1) * paginateSize.value;
		const end = start + paginateSize.value;

		return spaces.value.slice(start, end);
	});

	const fetchSpaces = async (): Promise<void> => {
		await spacesStore.fetch();
	};

	const areLoading = computed<boolean>((): boolean => {
		if (semaphore.value.fetching.items) {
			return true;
		}

		if (!firstLoad.value) {
			return true;
		}

		return false;
	});

	const loaded = computed<boolean>((): boolean => {
		return firstLoad.value;
	});

	const totalRows = computed<number>(() => spacesStore.findAll().filter((space) => !space.draft).length);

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
		(): 'name' | 'type' | 'displayOrder' | undefined => sortBy.value,
		(val: 'name' | 'type' | 'displayOrder' | undefined): void => {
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
		spaces,
		spacesPaginated,
		spacesPageCount,
		spaceGroups,
		viewMode,
		totalRows,
		areLoading,
		loaded,
		fetchSpaces,
		filters,
		filtersActive,
		paginateSize,
		paginatePage,
		sortBy,
		sortDir,
		resetFilter,
	};
};
