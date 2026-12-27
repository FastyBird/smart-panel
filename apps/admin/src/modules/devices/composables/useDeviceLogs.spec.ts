import { effectScope } from 'vue';

import { describe, expect, it, vi } from 'vitest';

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
});
