import { effectScope, nextTick, ref } from 'vue';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { flushPromises } from '@vue/test-utils';

import { useDeviceUsage } from './useDeviceUsage';

const mocks = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock('../../../common', () => ({
	useBackend: () => ({ client: { GET: mocks.get } }),
	useLogger: () => ({ warn: vi.fn() }),
}));

const answer = (scenes: unknown, pages: unknown): void => {
	mocks.get.mockImplementation((path: string) => {
		const data = path.endsWith('/scenes') ? scenes : pages;

		return data instanceof Error ? Promise.reject(data) : Promise.resolve({ data: { data } });
	});
};

describe('useDeviceUsage', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it('finds the device in the actions of scenes and in the tiles and data sources of pages', async () => {
		answer(
			[
				{ id: 's1', name: 'Evening', actions: [{ configuration: { device_id: 'device-1' } }] },
				{ id: 's2', name: 'Morning', actions: [{ configuration: { device_id: 'device-10' } }] },
			],
			[
				{ id: 'p1', title: 'Home', tiles: [{ data_source: [{ device: 'device-1' }] }] },
				{ id: 'p2', title: 'Garage', device: 'device-2' },
			]
		);

		const usage = effectScope().run(() => useDeviceUsage('device-1'))!;

		expect(usage.scenes.value).toBeNull();

		await flushPromises();

		expect(usage.scenes.value).toEqual([{ id: 's1', name: 'Evening' }]);
		expect(usage.pages.value).toEqual([{ id: 'p1', name: 'Home' }]);
	});

	it('keeps what could be read when the other list fails', async () => {
		answer(new Error('offline'), [{ id: 'p1', title: 'Home', device: 'device-1' }]);

		const usage = effectScope().run(() => useDeviceUsage('device-1'))!;

		await flushPromises();

		expect(usage.scenes.value).toBeNull();
		expect(usage.pages.value).toEqual([{ id: 'p1', name: 'Home' }]);
	});

	it('leaves out an answer for a device that is no longer open', async () => {
		const first: ((value: unknown) => void)[] = [];

		mocks.get.mockImplementationOnce(() => new Promise((resolve) => first.push(resolve)));
		mocks.get.mockImplementationOnce(() => new Promise((resolve) => first.push(resolve)));
		mocks.get.mockResolvedValue({ data: { data: [{ id: 'new', name: 'New', title: 'New', device: 'device-2' }] } });

		const id = ref('device-1');
		const usage = effectScope().run(() => useDeviceUsage(id))!;

		id.value = 'device-2';
		await nextTick();
		await flushPromises();

		first.forEach((resolve) => resolve({ data: { data: [{ id: 'old', name: 'Old', title: 'Old', device: 'device-1' }] } }));
		await flushPromises();

		expect(usage.scenes.value).toEqual([{ id: 'new', name: 'New' }]);
	});
});
