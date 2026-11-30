import { computed, type MaybeRef, unref } from 'vue';

import { storeToRefs } from 'pinia';

import { type IPlugin, injectStoresManager } from '../../../common';
import { extensionsStoreKey } from '../../extensions/store/keys';
import { ConfigApiException } from '../config.exceptions';
import type { IConfigPlugin } from '../store/config-plugins.store.types';
import { configPluginsStoreKey } from '../store/keys';

import type { IUseConfigPlugin } from './types';

interface IUseConfigPluginProps {
	type: MaybeRef<IPlugin['type']>;
}

export const useConfigPlugin = ({ type }: IUseConfigPluginProps): IUseConfigPlugin => {
	const storesManager = injectStoresManager();

	const configPluginStore = storesManager.getStore(configPluginsStoreKey);
	const extensionsStore = storesManager.getStore(extensionsStoreKey);

	const { data, semaphore } = storeToRefs(configPluginStore);

	// Create a computed ref that reactively accesses the type value
	const typeRef = computed(() => unref(type));

	const configPlugin = computed<IConfigPlugin | null>((): IConfigPlugin | null => {
		return configPluginStore.findByType(typeRef.value);
	});

	const fetchConfigPlugin = async (): Promise<void> => {
		// The plugin this read is for: the type can change while it is out, and its answer belongs to this one
		const requested = typeRef.value;

		try {
			await configPluginStore.get({ type: requested });
		} catch (error: unknown) {
			// Only a configuration the backend does not have yet gets a default; a failed read is the caller's to show, as
			// defaults or a stale copy shown as current could overwrite the real settings on save
			if (!(error instanceof ConfigApiException && error.code === 404)) {
				throw error;
			}

			// The store has dropped an older copy on the 404, and kept one written after the read went out: only a
			// plugin left without settings gets the default entry, so the form can render
			if (configPluginStore.findByType(requested) !== null) {
				return;
			}

			try {
				const extension = extensionsStore.findByType(requested);

				configPluginStore.set({ data: { type: requested, enabled: extension?.enabled ?? false } as { type: string } });
			} catch {
				// Schema validation failure — nothing we can do
			}
		}
	};


	const isLoading = computed<boolean>((): boolean => {
		const currentType = typeRef.value;
		if (currentType in data.value) {
			return false;
		}

		return semaphore.value.fetching.item.includes(currentType);
	});

	return {
		configPlugin,
		isLoading,
		fetchConfigPlugin,
	};
};
