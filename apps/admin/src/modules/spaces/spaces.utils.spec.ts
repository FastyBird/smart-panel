import { describe, expect, it } from 'vitest';

import { SpaceType } from './spaces.constants';
import { SPACES_NO_ZONE_GROUP_ID, groupSpacesByZone, paginateSpacesByGroup } from './spaces.utils';
import type { ISpace } from './store/spaces.store.types';

const space = (overrides: Partial<ISpace>): ISpace => ({
	id: 'room',
	name: 'Room',
	description: null,
	type: SpaceType.ROOM,
	category: null,
	icon: null,
	displayOrder: 0,
	parentId: null,
	suggestionsEnabled: false,
	statusWidgets: null,
	createdAt: new Date(),
	updatedAt: null,
	draft: false,
	...overrides,
});

const ground = space({ id: 'ground', name: 'Ground floor', type: SpaceType.ZONE, displayOrder: 1 });
const first = space({ id: 'first', name: 'First floor', type: SpaceType.ZONE, displayOrder: 2 });
const kitchen = space({ id: 'kitchen', name: 'Kitchen', parentId: 'ground' });
const bedroom = space({ id: 'bedroom', name: 'Bedroom', parentId: 'first' });
const living = space({ id: 'living', name: 'Living room', parentId: 'ground' });
const garage = space({ id: 'garage', name: 'Garage' });
const master = space({ id: 'master', name: 'Whole house', type: SpaceType.MASTER });

const all = [ground, first, kitchen, bedroom, living, garage, master];

describe('groupSpacesByZone', () => {
	it('puts each zone’s rooms together in zone order, keeps the list order inside a group, and the rest last', () => {
		const listed = [bedroom, garage, first, living, master, kitchen, ground];

		const { spaces, groups } = groupSpacesByZone(listed, all);

		expect(spaces.map((item) => item.id)).toEqual(['living', 'kitchen', 'bedroom', 'garage', 'first', 'master', 'ground']);
		expect(groups).toEqual([
			{ id: 'zone:ground', zone: ground, spaceIds: ['living', 'kitchen'] },
			{ id: 'zone:first', zone: first, spaceIds: ['bedroom'] },
			{ id: SPACES_NO_ZONE_GROUP_ID, zone: null, spaceIds: ['garage', 'first', 'master', 'ground'] },
		]);
	});

	it('groups rooms under a zone the list filtered out, and skips zones with no listed room', () => {
		const { spaces, groups } = groupSpacesByZone([kitchen], all);

		expect(spaces).toEqual([kitchen]);
		expect(groups).toEqual([{ id: 'zone:ground', zone: ground, spaceIds: ['kitchen'] }]);
	});

	it('treats a room whose zone is gone as in no zone', () => {
		const orphan = space({ id: 'orphan', parentId: 'removed' });

		expect(groupSpacesByZone([orphan], all).groups).toEqual([{ id: SPACES_NO_ZONE_GROUP_ID, zone: null, spaceIds: ['orphan'] }]);
	});
});

describe('paginateSpacesByGroup', () => {
	const ids = (pages: ISpace[][]): string[][] => pages.map((page) => page.map((item) => item.id));

	it('starts a group on a new page when it does not fit on the page it would start on', () => {
		const { spaces, groups } = groupSpacesByZone(all, all);

		// Ground floor (2 rooms), First floor (1 room), then the 4 spaces in no zone
		expect(ids(paginateSpacesByGroup(spaces, groups, 4))).toEqual([
			['kitchen', 'living', 'bedroom'],
			['ground', 'first', 'garage', 'master'],
		]);
	});

	it('gives a group longer than a page whole pages, and lets its last rows share a page with the next group', () => {
		const { spaces, groups } = groupSpacesByZone(all, all);

		expect(ids(paginateSpacesByGroup(spaces, groups, 3))).toEqual([['kitchen', 'living', 'bedroom'], ['ground', 'first', 'garage'], ['master']]);
	});

	it('returns one empty page for an empty list', () => {
		expect(paginateSpacesByGroup([], [], 10)).toEqual([[]]);
	});
});
