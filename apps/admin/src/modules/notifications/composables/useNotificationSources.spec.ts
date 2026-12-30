import type { Ref } from 'vue';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useNotificationSources } from './useNotificationSources';

const mocks = vi.hoisted(() => ({
	extensions: null as unknown as Ref<{ type: string; name: string }[]>,
	fetchExtensions: vi.fn(),
}));

vi.mock('../../extensions/composables/useExtensions', async () => {
	const { ref } = await import('vue');

	mocks.extensions = ref([]);

	return { useExtensions: () => ({ extensions: mocks.extensions, fetchExtensions: mocks.fetchExtensions }) };
});

describe('useNotificationSources', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.extensions.value = [];
	});

	it('names a source after its extension, and keeps the type of one it does not know', () => {
		mocks.extensions.value = [{ type: 'devices-shelly-ng-plugin', name: 'Shelly' }];

		const { sourceName } = useNotificationSources();

		expect(sourceName('devices-shelly-ng-plugin')).toBe('Shelly');
		expect(sourceName('gone-plugin')).toBe('gone-plugin');
	});

	it('loads the extensions once, and does without the names when that fails', async () => {
		mocks.fetchExtensions.mockRejectedValue(new Error('offline'));

		await expect(useNotificationSources().fetchSources()).resolves.toBeUndefined();

		mocks.extensions.value = [{ type: 'system-module', name: 'System' }];
		await useNotificationSources().fetchSources();

		expect(mocks.fetchExtensions).toHaveBeenCalledTimes(1);
	});
});
