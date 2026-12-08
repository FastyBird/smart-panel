import { computed } from 'vue';

import { storeToRefs } from 'pinia';

import { injectStoresManager } from '../../../common';
import { devicesStoreKey } from '../../devices/store/keys';
import { displaysStoreKey } from '../../displays/store/keys';
import { SpaceType } from '../spaces.constants';
import { spacesStoreKey } from '../store/keys';
import type { ISpace } from '../store/spaces.store.types';

import type { IUseSpacesListCounts } from './types';

/*
 * The Devices and Displays columns of the spaces list, counted from the devices and displays stores:
 * - a room counts the devices placed in it (`roomId`) and the displays assigned to it (`spaceId`)
 * - a zone counts the devices added to it (`zoneIds`) and everything in its rooms, as floor membership comes from the
 *   rooms; each device and display once
 * - other space types count the displays assigned to them; their devices are not a placement, so there is no count
 * A count is null while its store has not loaded, so the list shows a dash rather than a wrong zero.
 */
export const useSpacesListCounts = (): IUseSpacesListCounts => {
	const storesManager = injectStoresManager();

	const spacesStore = storesManager.getStore(spacesStoreKey);
	const devicesStore = storesManager.getStore(devicesStoreKey);
	const displaysStore = storesManager.getStore(displaysStoreKey);

	const { firstLoad: devicesLoaded } = storeToRefs(devicesStore);
	const { firstLoad: displaysLoaded } = storeToRefs(displaysStore);

	// Zone id → ids of its rooms
	const zoneRooms = computed<Map<string, Set<string>>>((): Map<string, Set<string>> => {
		const map = new Map<string, Set<string>>();

		for (const space of spacesStore.findAll()) {
			if (space.type === SpaceType.ROOM && space.parentId) {
				const rooms = map.get(space.parentId) ?? new Set<string>();

				rooms.add(space.id);
				map.set(space.parentId, rooms);
			}
		}

		return map;
	});

	const deviceCounts = computed<Map<string, number>>((): Map<string, number> => {
		const counts = new Map<string, number>();

		// Hidden devices are sources a virtual device replaced; the space detail leaves them out too
		const devices = devicesStore.findAll().filter((device) => !device.draft && !device.hidden);

		const roomOfZone = new Map<string, string>();

		for (const [zoneId, rooms] of zoneRooms.value) {
			for (const roomId of rooms) {
				roomOfZone.set(roomId, zoneId);
			}
		}

		for (const device of devices) {
			const zones = new Set<string>(device.zoneIds);

			if (device.roomId) {
				counts.set(device.roomId, (counts.get(device.roomId) ?? 0) + 1);

				const zoneId = roomOfZone.get(device.roomId);

				if (zoneId) {
					zones.add(zoneId);
				}
			}

			for (const zoneId of zones) {
				counts.set(zoneId, (counts.get(zoneId) ?? 0) + 1);
			}
		}

		return counts;
	});

	const displayCounts = computed<Map<string, number>>((): Map<string, number> => {
		const counts = new Map<string, number>();

		for (const display of displaysStore.findAll()) {
			if (display.spaceId) {
				counts.set(display.spaceId, (counts.get(display.spaceId) ?? 0) + 1);
			}
		}

		// A zone also counts the displays of its rooms
		for (const [zoneId, rooms] of zoneRooms.value) {
			let total = counts.get(zoneId) ?? 0;

			for (const roomId of rooms) {
				total += counts.get(roomId) ?? 0;
			}

			counts.set(zoneId, total);
		}

		return counts;
	});

	const deviceCount = (space: ISpace): number | null => {
		if (!devicesLoaded.value || (space.type !== SpaceType.ROOM && space.type !== SpaceType.ZONE)) {
			return null;
		}

		return deviceCounts.value.get(space.id) ?? 0;
	};

	const displayCount = (space: ISpace): number | null => {
		if (!displaysLoaded.value) {
			return null;
		}

		return displayCounts.value.get(space.id) ?? 0;
	};

	// The list loads only the spaces; the counts need the devices and displays, fetched once
	const fetchCounts = async (): Promise<void> => {
		await Promise.all([
			devicesLoaded.value ? Promise.resolve() : devicesStore.fetch(),
			displaysLoaded.value ? Promise.resolve() : displaysStore.fetch(),
		]);
	};

	return {
		deviceCount,
		displayCount,
		fetchCounts,
	};
};
