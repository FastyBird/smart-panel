import { computed, type Ref } from 'vue';

import { storeToRefs } from 'pinia';

import { injectStoresManager } from '../../../common';
import { servicesStoreKey } from '../store/keys';
import type { IService } from '../store/services.store.types';

interface IUseServices {
	services: Ref<IService[]>;
	areLoading: Ref<boolean>;
	/** Whether the services were read at least once: until then an empty list says nothing */
	loaded: Ref<boolean>;
	fetchServices: () => Promise<void>;
}

export const useServices = (): IUseServices => {
	const storesManager = injectStoresManager();

	const servicesStore = storesManager.getStore(servicesStoreKey);

	const { data, semaphore, firstLoad } = storeToRefs(servicesStore);

	const services = computed<IService[]>(() => {
		return Object.values(data.value);
	});

	const areLoading = computed<boolean>(() => {
		return semaphore.value.fetching.items;
	});

	const loaded = computed<boolean>(() => {
		return firstLoad.value;
	});

	const fetchServices = async (): Promise<void> => {
		await servicesStore.fetch();
	};

	return {
		services,
		areLoading,
		loaded,
		fetchServices,
	};
};
