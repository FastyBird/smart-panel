import { ref } from 'vue';

import { describe, expect, it, vi } from 'vitest';

import { SpaceType } from '../spaces.constants';
import type { ISpace } from '../store/spaces.store.types';

import { useSpacesListCounts } from './useSpacesListCounts';

const spaces = [
	{ id: 'ground', type: SpaceType.ZONE, parentId: null },
	{ id: 'kitchen', type: SpaceType.ROOM, parentId: 'ground' },
	{ id: 'hall', type: SpaceType.ROOM, parentId: 'ground' },
	{ id: 'security', type: SpaceType.ZONE, parentId: null },
	{ id: 'master', type: SpaceType.MASTER, parentId: null },
] as ISpace[];

const devices = [
	{ id: 'd1', roomId: 'kitchen', zoneIds: [], draft: false, hidden: false },
	{ id: 'd2', roomId: 'kitchen', zoneIds: ['security'], draft: false, hidden: false },
	// Added to the floor directly as well as placed in one of its rooms: counted once
	{ id: 'd3', roomId: 'hall', zoneIds: ['ground'], draft: false, hidden: false },
	{ id: 'd4', roomId: 'kitchen', zoneIds: [], draft: false, hidden: true },
	{ id: 'd5', roomId: 'kitchen', zoneIds: [], draft: true, hidden: false },
];

const displays = [
	{ id: 's1', spaceId: 'kitchen' },
	{ id: 's2', spaceId: 'ground' },
	{ id: 's3', spaceId: 'master' },
	{ id: 's4', spaceId: null },
];

const devicesLoaded = ref<boolean>(true);
const displaysLoaded = ref<boolean>(true);
const devicesFetch = vi.fn();
const displaysFetch = vi.fn();

vi.mock('pinia', async () => {
	const actual = await vi.importActual('pinia');

	return { ...actual, storeToRefs: (store: { firstLoad: unknown }) => ({ firstLoad: store.firstLoad }) };
});

vi.mock('../../../common', () => ({
	injectStoresManager: () => ({
		getStore: (key: { toString: () => string }) => {
			const name = key.toString().toLowerCase();

			if (name.includes('devices')) {
				return { firstLoad: devicesLoaded, findAll: () => devices, fetch: devicesFetch };
			}

			if (name.includes('displays')) {
				return { firstLoad: displaysLoaded, findAll: () => displays, fetch: displaysFetch };
			}

			return { findAll: () => spaces };
		},
	}),
}));

const byId = (id: string): ISpace => spaces.find((space) => space.id === id)!;

describe('useSpacesListCounts', () => {
	it('counts devices per room and per zone, a zone with its rooms, each device once', () => {
		const { deviceCount } = useSpacesListCounts();

		expect(deviceCount(byId('kitchen'))).toBe(2);
		expect(deviceCount(byId('hall'))).toBe(1);
		expect(deviceCount(byId('ground'))).toBe(3);
		expect(deviceCount(byId('security'))).toBe(1);
		// Devices are not placed in a master space
		expect(deviceCount(byId('master'))).toBeNull();
	});

	it('counts displays per space, a zone with its rooms', () => {
		const { displayCount } = useSpacesListCounts();

		expect(displayCount(byId('kitchen'))).toBe(1);
		expect(displayCount(byId('hall'))).toBe(0);
		expect(displayCount(byId('ground'))).toBe(2);
		expect(displayCount(byId('master'))).toBe(1);
	});

	it('has no count while a store loads, and fetches only what has not loaded', async () => {
		devicesLoaded.value = false;

		const { deviceCount, displayCount, fetchCounts } = useSpacesListCounts();

		expect(deviceCount(byId('kitchen'))).toBeNull();
		expect(displayCount(byId('kitchen'))).toBe(1);

		await fetchCounts();

		expect(devicesFetch).toHaveBeenCalledTimes(1);
		expect(displaysFetch).not.toHaveBeenCalled();

		devicesLoaded.value = true;
	});
});
