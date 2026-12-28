import { beforeEach, describe, expect, it, vi } from 'vitest';

import { flushPromises, shallowMount } from '@vue/test-utils';

import CamerasOverview from './cameras-overview.vue';

const mocks = vi.hoisted(() => ({
	cameras: [] as { deviceId: string }[],
	fetch: vi.fn(),
	devicesFetch: vi.fn(),
	startPolling: vi.fn(),
	release: vi.fn(),
}));

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));

vi.mock('vue-router', () => ({ RouterLink: {}, useRouter: () => ({ push: vi.fn() }) }));

vi.mock('../../../common', async () => {
	const { camerasStoreKey, relayStatusStoreKey } = await import('../store/keys');
	const { devicesStoreKey } = await import('../../devices/store/keys');

	const stores = new Map<symbol, unknown>([
		[camerasStoreKey, { fetch: mocks.fetch, findAll: () => mocks.cameras }],
		[relayStatusStoreKey, { status: null, stale: false, startPolling: mocks.startPolling }],
		[devicesStoreKey, { fetch: mocks.devicesFetch, findById: () => null }],
	]);

	return { injectStoresManager: () => ({ getStore: (key: symbol) => stores.get(key) }) };
});

vi.mock('../composables/useCamerasSnapshotInterval', () => ({ useCamerasSnapshotInterval: () => ({ intervalMs: { value: 10_000 } }) }));

vi.mock('./camera-tile.vue', () => ({ default: { render: () => null } }));

vi.mock('./relay-status-chip.vue', () => ({ default: { render: () => null } }));

describe('CamerasOverview', () => {
	beforeEach(() => {
		mocks.cameras = [{ deviceId: 'a' }];
		mocks.fetch.mockReset().mockResolvedValue([]);
		mocks.devicesFetch.mockReset().mockResolvedValue([]);
		mocks.release.mockReset();
		mocks.startPolling.mockReset().mockReturnValue(mocks.release);
	});

	it('reads the cameras again on refresh, and watches the relay once', async () => {
		const wrapper = shallowMount(CamerasOverview);
		await flushPromises();

		await wrapper.vm.refresh();

		expect(mocks.fetch).toHaveBeenCalledTimes(2);
		expect(mocks.startPolling).toHaveBeenCalledTimes(1);

		wrapper.unmount();

		expect(mocks.release).toHaveBeenCalledTimes(1);
	});

	it('fails the refresh when the cameras it shows could not be read', async () => {
		const wrapper = shallowMount(CamerasOverview);
		await flushPromises();

		mocks.fetch.mockRejectedValueOnce(new Error('offline'));

		await expect(wrapper.vm.refresh()).rejects.toThrow('offline');
	});

	it('has nothing to refresh in a home without cameras or with the module turned off', async () => {
		mocks.cameras = [];
		mocks.fetch.mockRejectedValue(new Error('Not found'));

		const wrapper = shallowMount(CamerasOverview);

		await expect(wrapper.vm.refresh()).resolves.toBeUndefined();
		expect(mocks.startPolling).not.toHaveBeenCalled();
	});
});
