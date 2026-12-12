import { afterEach, describe, expect, it, vi } from 'vitest';

import { API_REQUEST_TIMEOUT_MS } from '../../../common/common.constants';
import { isApiRequestTimeout } from '../../../common/services/request-timeout';
import { SESSION_LOCK_NAME } from '../auth.constants';

import { fakeLockManager } from './fake-lock-manager.test-helper';
import { createSessionLock } from './session-lock';

const deferred = <T>(): { promise: Promise<T>; resolve: (value: T) => void } => {
	let resolve!: (value: T) => void;
	const promise = new Promise<T>((r) => (resolve = r));

	return { promise, resolve };
};

describe('createSessionLock', (): void => {
	afterEach((): void => {
		vi.unstubAllGlobals();
		vi.useRealTimers();
	});

	describe('without the Web Locks API', (): void => {
		it('runs one request at a time, in the order they came', async (): Promise<void> => {
			vi.stubGlobal('navigator', { ...navigator, locks: undefined });

			const lock = createSessionLock();
			const first = deferred<string>();
			const order: string[] = [];

			const a = lock(async () => {
				order.push('a:start');
				const value = await first.promise;
				order.push('a:end');

				return value;
			});
			const b = lock(async () => {
				order.push('b:start');

				return 'b';
			});

			await Promise.resolve();
			await Promise.resolve();
			expect(order).toEqual(['a:start']);

			first.resolve('a');

			await expect(a).resolves.toBe('a');
			await expect(b).resolves.toBe('b');
			expect(order).toEqual(['a:start', 'a:end', 'b:start']);
		});

		it('passes the lock on after a request that failed', async (): Promise<void> => {
			vi.stubGlobal('navigator', { ...navigator, locks: undefined });

			const lock = createSessionLock();

			await expect(lock(() => Promise.reject(new Error('down')))).rejects.toThrow('down');
			await expect(lock(() => Promise.resolve('next'))).resolves.toBe('next');
		});

		it('gives up waiting after the request timeout, and the lock still passes on later', async (): Promise<void> => {
			vi.useFakeTimers();
			vi.stubGlobal('navigator', { ...navigator, locks: undefined });

			const lock = createSessionLock();
			const first = deferred<void>();

			const holding = lock(() => first.promise);
			const waiting = lock(() => Promise.resolve('never'));
			const waitingResult = waiting.catch((error: unknown) => error);

			await vi.advanceTimersByTimeAsync(API_REQUEST_TIMEOUT_MS);

			expect(isApiRequestTimeout(await waitingResult)).toBe(true);

			const third = lock(() => Promise.resolve('third'));

			first.resolve();
			await holding;

			await expect(third).resolves.toBe('third');
		});
	});

	describe('with the Web Locks API', (): void => {
		it('serializes requests across stores (tabs) under the session lock name', async (): Promise<void> => {
			const locks = fakeLockManager();

			vi.stubGlobal('navigator', { ...navigator, locks });

			const tabA = createSessionLock();
			const tabB = createSessionLock();
			const first = deferred<void>();
			const order: string[] = [];

			const a = tabA(async () => {
				order.push('a:start');
				await first.promise;
				order.push('a:end');
			});
			const b = tabB(async () => {
				order.push('b:start');
			});

			await Promise.resolve();
			await Promise.resolve();
			expect(order).toEqual(['a:start']);

			first.resolve();
			await Promise.all([a, b]);

			expect(order).toEqual(['a:start', 'a:end', 'b:start']);
			expect(locks.names).toEqual([SESSION_LOCK_NAME, SESSION_LOCK_NAME]);
		});

		it('rejects with a request timeout when the lock is not free in time', async (): Promise<void> => {
			vi.useFakeTimers();

			const locks = fakeLockManager();

			vi.stubGlobal('navigator', { ...navigator, locks });

			const first = deferred<void>();
			const holding = createSessionLock()(() => first.promise);
			const work = vi.fn(() => Promise.resolve());
			const waitingResult = createSessionLock()(work).catch((error: unknown) => error);

			await vi.advanceTimersByTimeAsync(API_REQUEST_TIMEOUT_MS);

			expect(isApiRequestTimeout(await waitingResult)).toBe(true);
			expect(work).not.toHaveBeenCalled();

			first.resolve();
			await holding;
		});

		it('passes the error of the work itself through unchanged', async (): Promise<void> => {
			vi.stubGlobal('navigator', { ...navigator, locks: fakeLockManager() });

			await expect(createSessionLock()(() => Promise.reject(new Error('down')))).rejects.toThrow('down');
		});
	});
});
