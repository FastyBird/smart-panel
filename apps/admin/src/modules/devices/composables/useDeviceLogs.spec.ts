import { effectScope, nextTick, ref } from 'vue';

import { describe, expect, it, vi } from 'vitest';

import { flushPromises } from '@vue/test-utils';

import { useDeviceLogs } from './useDeviceLogs';

const mocks = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock('../../../common', () => ({
	useBackend: () => ({ client: { GET: mocks.get } }),
	useLogger: () => ({ error: vi.fn() }),
}));

describe('useDeviceLogs', () => {
	it.each([
		['an error answer', (): Promise<unknown> => Promise.resolve({ error: { code: 'x' } })],
		['no answer', (): Promise<unknown> => Promise.reject(new Error('offline'))],
	])('tells that the read failed with %s, until one succeeds', async (_name, answer) => {
		mocks.get.mockImplementationOnce(answer);

		const { failed, loaded, fetchLogs } = effectScope().run(() => useDeviceLogs({ deviceId: 'device-1' }))!;

		await fetchLogs();

		expect([failed.value, loaded.value]).toEqual([true, false]);

		mocks.get.mockResolvedValueOnce({ data: { data: [], metadata: { has_more: false } } });
		await fetchLogs();

		expect([failed.value, loaded.value]).toEqual([false, true]);
	});

	it('keeps the lines read before when a later read fails, but not those of another device', async () => {
		const line = {
			id: '01MB0SP97WECKFKYGCD20TJ48T',
			ts: '2026-12-29T10:00:00.000Z',
			source: 'backend',
			level: 3,
			type: 'info',
			message: 'Online',
			user: {},
			context: {},
		};

		mocks.get.mockResolvedValueOnce({ data: { data: [line], metadata: { has_more: false } } });

		const deviceId = ref('device-1');
		const { failed, logs, fetchLogs } = effectScope().run(() => useDeviceLogs({ deviceId }))!;

		await fetchLogs();

		mocks.get.mockRejectedValue(new Error('offline'));

		await fetchLogs();

		expect([failed.value, logs.value.map((log) => log.id)]).toEqual([true, ['01MB0SP97WECKFKYGCD20TJ48T']]);

		deviceId.value = 'device-2';
		await nextTick();
		await flushPromises();

		expect([failed.value, logs.value]).toEqual([true, []]);
	});
});
