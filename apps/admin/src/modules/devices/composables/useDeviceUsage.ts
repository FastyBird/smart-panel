import { type ComputedRef, type MaybeRefOrGetter, computed, ref, toValue, watch } from 'vue';

import { MODULES_PREFIX, PLUGINS_PREFIX } from '../../../app.constants';
import { useBackend, useLogger } from '../../../common';
import { PAGES_CARDS_PLUGIN_PREFIX } from '../../../plugins/pages-cards/pages-cards.contants';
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

	/**
	 * A page comes without the contents of its cards, so the tiles and data sources are read on their own and followed up
	 * to the page they are on.
	 */
	const loadPages = async (id: IDevice['id']): Promise<IDeviceUsageItem[] | null> => {
		const [pagesResponse, cardsResponse, tilesResponse, dataSourcesResponse] = await Promise.all([
			backend.client.GET(`/${MODULES_PREFIX}/${DASHBOARD_MODULE_PREFIX}/pages`),
			backend.client.GET(`/${PLUGINS_PREFIX}/${PAGES_CARDS_PLUGIN_PREFIX}/cards`),
			backend.client.GET(`/${MODULES_PREFIX}/${DASHBOARD_MODULE_PREFIX}/tiles`),
			backend.client.GET(`/${MODULES_PREFIX}/${DASHBOARD_MODULE_PREFIX}/data-source`),
		]);

		// A count without one of them could be too low
		if (!pagesResponse.data || !cardsResponse.data || !tilesResponse.data || !dataSourcesResponse.data) {
			return null;
		}

		const parts = [...tilesResponse.data.data, ...dataSourcesResponse.data.data];
		const parents = new Map<string, string | null>([
			...cardsResponse.data.data.map((card): [string, string | null] => [card.id, card.page]),
			...parts.map((part): [string, string | null] => [part.id, part.parent?.id ?? null]),
		]);

		const pageOf = (id: string): string => {
			const parent = parents.get(id);

			return parent ? pageOf(parent) : id;
		};

		const usedPages = new Set(parts.filter((part) => uses(part, id)).map((part) => pageOf(part.id)));

		return pagesResponse.data.data.filter((page) => usedPages.has(page.id) || uses(page, id)).map(({ id, title }) => ({ id, name: title }));
	};

	const load = async (id: IDevice['id']): Promise<void> => {
		scenes.value = null;
		pages.value = null;

		const [scenesResult, pagesResult] = await Promise.allSettled([
			backend.client.GET(`/${MODULES_PREFIX}/${SCENES_MODULE_PREFIX}/scenes`),
			loadPages(id),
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

		if (pagesResult.status === 'fulfilled' && pagesResult.value) {
			pages.value = pagesResult.value;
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
