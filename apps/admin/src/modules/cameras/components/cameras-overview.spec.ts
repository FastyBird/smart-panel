import { ref } from 'vue';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { type VueWrapper, flushPromises, shallowMount } from '@vue/test-utils';

import { CamerasApiException } from '../cameras.exceptions';

import CamerasOverview from './cameras-overview.vue';

const mocks = vi.hoisted(() => ({
	cameras: undefined as unknown as { value: { deviceId: string }[] },
	devices: {} as Record<string, { status: { online: boolean; status: string } }>,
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
		[camerasStoreKey, { fetch: mocks.fetch, findAll: () => mocks.cameras.value }],
		[relayStatusStoreKey, { status: null, stale: false, startPolling: mocks.startPolling }],
		[devicesStoreKey, { fetch: mocks.devicesFetch, findById: (id: string) => mocks.devices[id] ?? null }],
	]);

	return { injectStoresManager: () => ({ getStore: (key: symbol) => stores.get(key) }) };
});

vi.mock('../composables/useCamerasSnapshotInterval', () => ({ useCamerasSnapshotInterval: () => ({ intervalMs: { value: 10_000 } }) }));

vi.mock('./camera-tile.vue', () => ({ default: { name: 'CameraTile', props: ['camera', 'online'], render: () => null } }));

vi.mock('./relay-status-chip.vue', () => ({ default: { render: () => null } }));

const render = async () => {
	const wrapper = shallowMount(CamerasOverview, {
		global: { stubs: { ElCard: { template: '<div><slot name="header" /><slot /></div>' }, CameraTile: false } },
	});

	await flushPromises();

	return wrapper;
};

const online = (wrapper: VueWrapper): unknown[] => wrapper.findAllComponents({ name: 'CameraTile' }).map((tile) => tile.props('online'));

describe('CamerasOverview', () => {
	beforeEach(() => {
		mocks.cameras = ref([{ deviceId: 'a' }]);
		mocks.devices = {};
		mocks.fetch.mockReset().mockResolvedValue([]);
		mocks.devicesFetch.mockReset().mockResolvedValue([]);
		mocks.release.mockReset();
		mocks.startPolling.mockReset().mockReturnValue(mocks.release);
	});

	it('watches the relay as long as it is on screen', async () => {
		const wrapper = await render();

		expect(mocks.startPolling).toHaveBeenCalledTimes(1);

		wrapper.unmount();

		expect(mocks.release).toHaveBeenCalledTimes(1);
	});

	it('reads the devices and the relay state once the first camera appears', async () => {
		mocks.cameras.value = [];

		await render();

		expect(mocks.startPolling).not.toHaveBeenCalled();
		expect(mocks.devicesFetch).not.toHaveBeenCalled();

		mocks.cameras.value = [{ deviceId: 'a' }];
		await flushPromises();
		mocks.cameras.value = [{ deviceId: 'a' }, { deviceId: 'b' }];
		await flushPromises();

		expect(mocks.startPolling).toHaveBeenCalledTimes(1);
		expect(mocks.devicesFetch).toHaveBeenCalledTimes(1);
	});

	it('reads the cameras and their devices again on refresh', async () => {
		const wrapper = await render();

		await wrapper.vm.refresh();

		expect(mocks.fetch).toHaveBeenCalledTimes(2);
		expect(mocks.devicesFetch).toHaveBeenCalledTimes(2);
		expect(mocks.startPolling).toHaveBeenCalledTimes(1);
	});

	it.each([[[{ deviceId: 'a' }]], [[]]])('fails the refresh when the cameras could not be read, also when it knows none (%j)', async (known) => {
		mocks.cameras.value = known;

		const wrapper = await render();

		mocks.fetch.mockRejectedValueOnce(new Error('offline'));

		await expect(wrapper.vm.refresh()).rejects.toThrow('offline');
	});

	it('has nothing to refresh with the module turned off', async () => {
		mocks.cameras.value = [];
		mocks.fetch.mockRejectedValue(new CamerasApiException('Cameras module is disabled', 404));

		const wrapper = await render();

		await expect(wrapper.vm.refresh()).resolves.toBeUndefined();
	});

	it('stops watching the relay with the last camera, and starts again with the next one', async () => {
		const wrapper = await render();

		mocks.cameras.value = [];
		await flushPromises();

		expect(mocks.release).toHaveBeenCalledTimes(1);

		mocks.cameras.value = [{ deviceId: 'b' }];
		await flushPromises();

		expect(mocks.startPolling).toHaveBeenCalledTimes(2);

		wrapper.unmount();

		expect(mocks.release).toHaveBeenCalledTimes(2);
	});

	it('does not take a camera that has not reported its state for an offline one', async () => {
		mocks.cameras.value = [{ deviceId: 'a' }, { deviceId: 'b' }];
		mocks.devices = { a: { status: { online: false, status: 'unknown' } }, b: { status: { online: true, status: 'connected' } } };

		const wrapper = await render();

		expect(online(wrapper)).toEqual([null, true]);
		expect(wrapper.find('[data-test-id="cameras-overview-online"]').exists()).toBe(false);
	});
});
