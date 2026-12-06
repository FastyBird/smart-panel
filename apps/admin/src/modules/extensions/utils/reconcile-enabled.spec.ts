import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { EXTENSION_TOGGLE_RECONCILE_DELAY_MS } from '../extensions.constants';

import { reconcileExtensionEnabled } from './reconcile-enabled';

const storeReporting = (...states: Array<boolean | Error>) => {
	const store = {
		data: { plugin: { enabled: false } } as Record<string, { enabled: boolean } | undefined>,
		get: vi.fn(async ({ type }: { type: string }) => {
			const next = states.shift();

			if (next instanceof Error) throw next;

			store.data[type] = { enabled: next ?? false };
		}),
	};

	return store;
};

describe('reconcileExtensionEnabled', () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it('resolves true after one read when the backend already reports the requested state', async () => {
		const store = storeReporting(true);

		await expect(reconcileExtensionEnabled(store, 'plugin', true)).resolves.toBe(true);
		expect(store.get).toHaveBeenCalledTimes(1);
	});

	it('reads again after the delay, so a change that commits late is picked up', async () => {
		const store = storeReporting(false, true);

		const result = reconcileExtensionEnabled(store, 'plugin', true);

		await vi.advanceTimersByTimeAsync(EXTENSION_TOGGLE_RECONCILE_DELAY_MS - 1);
		expect(store.get).toHaveBeenCalledTimes(1);

		await vi.advanceTimersByTimeAsync(1);

		await expect(result).resolves.toBe(true);
		expect(store.get).toHaveBeenCalledTimes(2);
		expect(store.data.plugin?.enabled).toBe(true);
	});

	it('resolves false when neither read shows the requested state', async () => {
		const store = storeReporting(true, true);

		const result = reconcileExtensionEnabled(store, 'plugin', false);

		await vi.advanceTimersByTimeAsync(EXTENSION_TOGGLE_RECONCILE_DELAY_MS);

		await expect(result).resolves.toBe(false);
		expect(store.get).toHaveBeenCalledTimes(2);
	});

	it('treats a failed read as not applied and still reads again', async () => {
		const store = storeReporting(new Error('down'), new Error('still down'));

		const result = reconcileExtensionEnabled(store, 'plugin', false);

		await vi.advanceTimersByTimeAsync(EXTENSION_TOGGLE_RECONCILE_DELAY_MS);

		// The store still says disabled, but no read confirmed it
		await expect(result).resolves.toBe(false);
		expect(store.get).toHaveBeenCalledTimes(2);
	});
});
