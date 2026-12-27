import { type ComputedRef, type MaybeRefOrGetter, computed, ref, toValue, watch } from 'vue';

import { MODULES_PREFIX } from '../../../app.constants';
import { useBackend, useLogger } from '../../../common';
import { DASHBOARD_MODULE_PREFIX } from '../../dashboard/dashboard.constants';
import { SCENES_MODULE_PREFIX } from '../../scenes/scenes.constants';
import type { IDevice } from '../store/devices.store.types';

export interface IDeviceUsageItem {
	id: string;
	name: string;
}

export interface IUseDeviceUsage {
	/** `null` until the list is known, or when it could not be read */
	scenes: ComputedRef<IDeviceUsageItem[] | null>;
	pages: ComputedRef<IDeviceUsageItem[] | null>;
}

/**
 * The scenes and display pages that use a device. Actions, tiles and data sources belong to plugins and each names the
 * device in a field of its own, so an item uses the device when the device's id is anywhere in it.
 */
export const useDeviceUsage = (deviceId: MaybeRefOrGetter<IDevice['id']>): IUseDeviceUsage => {
	const backend = useBackend();
	const logger = useLogger();

	const scenes = ref<IDeviceUsageItem[] | null>(null);
	const pages = ref<IDeviceUsageItem[] | null>(null);

	const load = async (id: IDevice['id']): Promise<void> => {
		scenes.value = null;
		pages.value = null;

		const [scenesResult, pagesResult] = await Promise.allSettled([
			backend.client.GET(`/${MODULES_PREFIX}/${SCENES_MODULE_PREFIX}/scenes`),
			backend.client.GET(`/${MODULES_PREFIX}/${DASHBOARD_MODULE_PREFIX}/pages`),
		]);

		// Another device was opened meanwhile
		if (id !== toValue(deviceId)) {
			return;
		}

		if (scenesResult.status === 'fulfilled' && scenesResult.value.data) {
			scenes.value = scenesResult.value.data.data.filter((scene) => uses(scene, id)).map(({ id, name }) => ({ id, name }));
		} else {
			logger.warn('Failed to read the scenes that use the device');
		}

		if (pagesResult.status === 'fulfilled' && pagesResult.value.data) {
			pages.value = pagesResult.value.data.data.filter((page) => uses(page, id)).map(({ id, title }) => ({ id, name: title }));
		} else {
			logger.warn('Failed to read the pages that use the device');
		}
	};

	watch(
		(): IDevice['id'] => toValue(deviceId),
		(id): void => {
			void load(id);
		},
		{ immediate: true }
	);

	return {
		scenes: computed(() => scenes.value),
		pages: computed(() => pages.value),
	};
};

const uses = (item: unknown, deviceId: IDevice['id']): boolean => JSON.stringify(item).includes(`"${deviceId}"`);
