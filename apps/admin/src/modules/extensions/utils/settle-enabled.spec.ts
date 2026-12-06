import { reactive } from 'vue';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { EXTENSION_TOGGLE_SETTLE_TIMEOUT_MS } from '../extensions.constants';

import { readExtensionEnabled, waitForExtensionEnabled } from './settle-enabled';

const createStore = (enabled = true) =>
	reactive({
		data: { p: { enabled } } as Record<string, { enabled: boolean } | undefined>,
		semaphore: { updating: [] as string[] },
		get: vi.fn().mockResolvedValue(undefined),
	});

describe('settle-enabled', () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it('readExtensionEnabled resolves true when one read shows the requested state', async () => {
		const store = createStore(true);

		expect(await readExtensionEnabled(store, 'p', true)).toBe(true);
		expect(store.get).toHaveBeenCalledTimes(1);
		expect(store.get).toHaveBeenCalledWith({ type: 'p' });
	});

	it('readExtensionEnabled resolves false when the read shows the other state or fails', async () => {
		const store = createStore(true);

		expect(await readExtensionEnabled(store, 'p', false)).toBe(false);

		store.get.mockRejectedValue(new Error('down'));

		expect(await readExtensionEnabled(store, 'p', true)).toBe(false);
	});

	it('waitForExtensionEnabled resolves true at once when the store already shows the state', async () => {
		const store = createStore(true);

		expect(await waitForExtensionEnabled(store, 'p', true)).toBe(true);
		expect(store.get).not.toHaveBeenCalled();
	});

	it('waitForExtensionEnabled resolves true when the store changes later, without reading', async () => {
		const store = createStore(true);

		const waiting = waitForExtensionEnabled(store, 'p', false);

		await vi.advanceTimersByTimeAsync(20_000);

		store.data.p = { enabled: false };

		expect(await waiting).toBe(true);
		expect(store.get).not.toHaveBeenCalled();
	});

	it('waitForExtensionEnabled resolves false when a newer update of the same extension starts', async () => {
		const store = createStore(true);

		const waiting = waitForExtensionEnabled(store, 'p', false);

		store.semaphore.updating.push('p');

		expect(await waiting).toBe(false);

		store.data.p = { enabled: false };
		await vi.advanceTimersByTimeAsync(EXTENSION_TOGGLE_SETTLE_TIMEOUT_MS * 2);

		expect(store.get).not.toHaveBeenCalled();
	});

	it('waitForExtensionEnabled reads once when the timeout passes and resolves that read', async () => {
		const store = createStore(true);

		store.get.mockImplementation(async () => {
			store.data.p = { enabled: false };
		});

		let result: boolean | undefined;

		void waitForExtensionEnabled(store, 'p', false).then((value) => {
			result = value;
		});

		await vi.advanceTimersByTimeAsync(EXTENSION_TOGGLE_SETTLE_TIMEOUT_MS - 1);

		expect(result).toBeUndefined();
		expect(store.get).not.toHaveBeenCalled();

		await vi.advanceTimersByTimeAsync(1);

		expect(store.get).toHaveBeenCalledTimes(1);
		expect(result).toBe(true);
	});

	it('waitForExtensionEnabled resolves false when the final read shows the other state', async () => {
		const store = createStore(true);

		const waiting = waitForExtensionEnabled(store, 'p', false);

		await vi.advanceTimersByTimeAsync(EXTENSION_TOGGLE_SETTLE_TIMEOUT_MS);

		expect(await waiting).toBe(false);
		expect(store.get).toHaveBeenCalledTimes(1);
	});

	it('waitForExtensionEnabled resolves false when a newer update starts during the final read', async () => {
		const store = createStore(true);

		let resolveRead: () => void = () => undefined;

		store.get.mockImplementation(
			() =>
				new Promise<void>((resolve) => {
					resolveRead = resolve;
				})
		);

		const waiting = waitForExtensionEnabled(store, 'p', false);

		await vi.advanceTimersByTimeAsync(EXTENSION_TOGGLE_SETTLE_TIMEOUT_MS);

		expect(store.get).toHaveBeenCalledTimes(1);

		store.semaphore.updating.push('p');

		store.data.p = { enabled: false };
		resolveRead();

		expect(await waiting).toBe(false);
	});

	it('waitForExtensionEnabled stays false when the newer update ends again before the final read resolves', async () => {
		const store = createStore(true);

		let resolveRead: () => void = () => undefined;

		store.get.mockImplementation(
			() =>
				new Promise<void>((resolve) => {
					resolveRead = resolve;
				})
		);

		const waiting = waitForExtensionEnabled(store, 'p', false);

		await vi.advanceTimersByTimeAsync(EXTENSION_TOGGLE_SETTLE_TIMEOUT_MS);

		store.semaphore.updating.push('p');
		store.semaphore.updating.splice(0, store.semaphore.updating.length);

		store.data.p = { enabled: false };
		resolveRead();

		expect(await waiting).toBe(false);
	});

	it('waitForExtensionEnabled resolves false at once when a newer update is running although the store shows the state', async () => {
		const store = createStore(false);

		store.semaphore.updating.push('p');

		expect(await waitForExtensionEnabled(store, 'p', false)).toBe(false);
		expect(store.get).not.toHaveBeenCalled();
		expect(vi.getTimerCount()).toBe(0);
	});

	it('waitForExtensionEnabled stops watching and reading once settled', async () => {
		const store = createStore(true);

		const waiting = waitForExtensionEnabled(store, 'p', false);

		store.data.p = { enabled: false };

		expect(await waiting).toBe(true);

		await vi.advanceTimersByTimeAsync(EXTENSION_TOGGLE_SETTLE_TIMEOUT_MS * 2);

		store.data.p = { enabled: true };
		store.semaphore.updating.push('p');

		expect(store.get).not.toHaveBeenCalled();
		expect(vi.getTimerCount()).toBe(0);
	});
});
