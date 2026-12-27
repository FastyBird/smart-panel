import { effectScope, nextTick, ref } from 'vue';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { flushPromises } from '@vue/test-utils';

import { useDeviceUsage } from './useDeviceUsage';

const mocks = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock('../../../common', () => ({
	useBackend: () => ({ client: { GET: mocks.get } }),
	useLogger: () => ({ warn: vi.fn() }),
}));

const answer = (scenes: unknown, pages: unknown, parts: { cards?: unknown; tiles?: unknown; 'data-source'?: unknown } = {}): void => {
	mocks.get.mockImplementation((path: string) => {
		const list = path.split('/').pop()!;
		const data = { scenes, pages, ...parts }[list] ?? [];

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

	it('finds the device in the tiles and data sources of cards, which a page comes without', async () => {
		answer(
			[],
			[
				{ id: 'p1', title: 'Tile on a card' },
				{ id: 'p2', title: 'Data source of a card' },
				{ id: 'p3', title: 'Data source of a tile on a card' },
				{ id: 'p4', title: 'Other device' },
			],
			{
				cards: [
					{ id: 'c1', page: 'p1' },
					{ id: 'c2', page: 'p2' },
					{ id: 'c3', page: 'p3' },
					{ id: 'c4', page: 'p4' },
				],
				tiles: [
					{ id: 't1', parent: { type: 'card', id: 'c1' }, device: 'device-1' },
					{ id: 't3', parent: { type: 'card', id: 'c3' } },
					{ id: 't4', parent: { type: 'card', id: 'c4' }, device: 'device-2' },
				],
				'data-source': [
					{ id: 'd2', parent: { type: 'card', id: 'c2' }, device: 'device-1' },
					{ id: 'd3', parent: { type: 'tile', id: 't3' }, device: 'device-1' },
				],
			}
		);

		const usage = effectScope().run(() => useDeviceUsage('device-1'))!;

		await flushPromises();

		expect(usage.pages.value?.map(({ id }) => id)).toEqual(['p1', 'p2', 'p3']);
	});

	it('does not count the pages when the contents of the cards could not be read', async () => {
		answer([], [{ id: 'p1', title: 'Home', device: 'device-1' }], { tiles: new Error('offline') });

		const usage = effectScope().run(() => useDeviceUsage('device-1'))!;

		await flushPromises();

		expect(usage.scenes.value).toEqual([]);
		expect(usage.pages.value).toBeNull();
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

		mocks.get.mockImplementation(() => new Promise((resolve) => first.push(resolve)));

		const id = ref('device-1');
		const usage = effectScope().run(() => useDeviceUsage(id))!;

		answer([{ id: 'new', name: 'New', device: 'device-2' }], []);
		id.value = 'device-2';
		await nextTick();
		await flushPromises();

		first.forEach((resolve) => resolve({ data: { data: [{ id: 'old', name: 'Old', title: 'Old', device: 'device-1', parent: {} }] } }));
		await flushPromises();

		expect(usage.scenes.value).toEqual([{ id: 'new', name: 'New' }]);
	});
});
