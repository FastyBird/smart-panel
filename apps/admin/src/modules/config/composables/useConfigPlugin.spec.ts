import { type Ref, ref } from 'vue';

import { createPinia, setActivePinia } from 'pinia';

import { type Mock, beforeEach, describe, expect, it, vi } from 'vitest';

import { injectStoresManager } from '../../../common';
import { extensionsStoreKey } from '../../extensions/store/keys';
import { ConfigApiException } from '../config.exceptions';
import type { IConfigPlugin } from '../store/config-plugins.store.types';

import { useConfigPlugin } from './useConfigPlugin';

const mockPlugin: IConfigPlugin = {
	type: 'custom-plugin',
	enabled: true,
};

vi.mock('../../../common', () => ({
	injectStoresManager: vi.fn(),
}));

describe('useConfigPlugin', () => {
	let get: Mock;
	let findByType: Mock;

	let mockStore: {
		get: Mock;
		findByType: Mock;
		$id: string;
		data: Ref;
		semaphore: Ref;
	};

	beforeEach(() => {
		setActivePinia(createPinia());

		get = vi.fn();
		findByType = vi.fn().mockReturnValue(mockPlugin);

		mockStore = {
			get,
			findByType,
			$id: 'configPlugin',
			data: ref({}),
			semaphore: ref({
				fetching: { items: false, item: [] },
			}),
		};

		(injectStoresManager as unknown as ReturnType<typeof vi.fn>).mockReturnValue({
			getStore: () => mockStore,
		});
	});

	it('should return a config', () => {
		mockStore.data.value = { [mockPlugin.type]: mockPlugin };

		const { configPlugin } = useConfigPlugin({ type: 'custom-plugin' });

		expect(configPlugin.value).toEqual(mockPlugin);
	});

	it('returns isLoading true if data is null and getting is true', () => {
		mockStore.semaphore.value.fetching.item.push(mockPlugin.type);

		const { isLoading } = useConfigPlugin({ type: 'custom-plugin' });

		expect(isLoading.value).toBe(true);
	});

	it('returns isLoading false if data is present', () => {
		mockStore.semaphore.value.getting = [];

		const { isLoading } = useConfigPlugin({ type: 'custom-plugin' });

		expect(isLoading.value).toBe(false);
	});

	it('calls fetchConfigPlugin and triggers store.get', async () => {
		const { fetchConfigPlugin } = useConfigPlugin({ type: 'custom-plugin' });

		await fetchConfigPlugin();

		expect(get).toHaveBeenCalled();
	});

	it('replaces whatever copy is held with a default entry when the backend has no configuration', async () => {
		get.mockRejectedValue(new ConfigApiException('Not found', 404));

		const set = vi.fn();
		const unset = vi.fn();
		const extensions = { findByType: vi.fn().mockReturnValue({ enabled: true }) };

		(injectStoresManager as unknown as ReturnType<typeof vi.fn>).mockReturnValue({
			getStore: (key: symbol) => (key === extensionsStoreKey ? extensions : { ...mockStore, set, unset }),
		});

		const { fetchConfigPlugin } = useConfigPlugin({ type: 'custom-plugin' });

		await expect(fetchConfigPlugin()).resolves.toBeUndefined();

		// The cached copy (mockPlugin) is dropped first, so none of its stale settings survive into the default
		expect(unset).toHaveBeenCalledWith({ type: 'custom-plugin' });
		expect(set).toHaveBeenCalledWith({ data: { type: 'custom-plugin', enabled: true } });
		expect(unset.mock.invocationCallOrder[0]).toBeLessThan(set.mock.invocationCallOrder[0]);
	});

	it('passes a failed read on to the caller instead of seeding defaults', async () => {
		const failure = new ConfigApiException('Server error', 500);

		get.mockRejectedValue(failure);
		findByType.mockReturnValue(null);

		const { fetchConfigPlugin } = useConfigPlugin({ type: 'custom-plugin' });

		await expect(fetchConfigPlugin()).rejects.toBe(failure);
	});
});
