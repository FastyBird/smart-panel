import { type Ref, ref } from 'vue';

import { type Mock, beforeEach, describe, expect, it, vi } from 'vitest';

import { injectStoresManager, useListQuery, useSizeClass } from '../../../common';
import { SpaceType } from '../spaces.constants';
import type { ISpace } from '../store/spaces.store.types';

import type { SpacesViewMode } from './types';
import { useSpacesDataSource } from './useSpacesDataSource';

vi.mock('../../../common', async () => {
	const actual = await vi.importActual('../../../common');

	return {
		...actual,
		injectStoresManager: vi.fn(),
		useListQuery: vi.fn(),
		useSizeClass: vi.fn(),
	};
});

const space = (overrides: Partial<ISpace>): ISpace =>
	({
		id: 'room',
		name: 'Room',
		description: null,
		type: SpaceType.ROOM,
		displayOrder: 0,
		parentId: null,
		draft: false,
		...overrides,
	}) as ISpace;

const spaces: ISpace[] = [
	space({ id: 'ground', name: 'Ground floor', type: SpaceType.ZONE, displayOrder: 1 }),
	space({ id: 'first', name: 'First floor', type: SpaceType.ZONE, displayOrder: 2 }),
	space({ id: 'kitchen', name: 'Kitchen', parentId: 'ground' }),
	space({ id: 'living', name: 'Living room', parentId: 'ground' }),
	space({ id: 'bedroom', name: 'Bedroom', parentId: 'first' }),
];

describe('useSpacesDataSource', () => {
	let viewMode: Ref<SpacesViewMode | undefined>;
	let isPhone: Ref<boolean>;

	beforeEach(() => {
		viewMode = ref<SpacesViewMode | undefined>('zones');
		isPhone = ref<boolean>(false);

		(injectStoresManager as Mock).mockReturnValue({
			getStore: () => ({
				findAll: () => spaces,
				fetch: vi.fn(),
				semaphore: ref({ fetching: { items: false } }),
				firstLoad: ref(true),
			}),
		});

		(useListQuery as Mock).mockReturnValue({
			filters: ref({ search: undefined, types: [] }),
			sort: ref([{ by: 'name', dir: 'asc' }]),
			pagination: ref({ page: 1, size: 2 }),
			viewMode,
			reset: vi.fn(),
		});

		(useSizeClass as Mock).mockReturnValue({ isPhone });
	});

	it('cuts the By zone list into pages between groups', () => {
		const { spacesPaginated, spacesPageCount, paginatePage } = useSpacesDataSource();

		// Ground floor's two rooms fill page one; First floor's room does not start on it
		expect(spacesPaginated.value.map((item) => item.id)).toEqual(['kitchen', 'living']);
		expect(spacesPageCount.value).toBe(3);

		paginatePage.value = 2;

		expect(spacesPaginated.value.map((item) => item.id)).toEqual(['bedroom']);

		paginatePage.value = 3;

		expect(spacesPaginated.value.map((item) => item.id)).toEqual(['first', 'ground']);
	});

	it('cuts the flat list by the page size alone', () => {
		viewMode.value = 'flat';

		const { spacesPaginated, spacesPageCount, spaceGroups } = useSpacesDataSource();

		expect(spaceGroups.value).toEqual([]);
		expect(spacesPageCount.value).toBeNull();
		expect(spacesPaginated.value.map((item) => item.id)).toEqual(['bedroom', 'first']);
	});

	it('groups on phone, which has no view toggle, even when Flat was picked on a larger screen', () => {
		viewMode.value = 'flat';
		isPhone.value = true;

		const { spaceGroups, viewMode: mode } = useSpacesDataSource();

		expect(spaceGroups.value.map((group) => group.id)).toEqual(['zone:ground', 'zone:first', 'none']);
		expect(mode.value).toBe('flat');
	});
});
