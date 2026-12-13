import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { API_REQUEST_TIMEOUT_MS } from '../../../common/common.constants';
import { isApiRequestTimeout } from '../../../common/services/request-timeout';
import { SESSION_LOCK_LEASE_STORAGE_KEY, SESSION_LOCK_NAME } from '../auth.constants';

import { fakeLockManager } from './fake-lock-manager.test-helper';
import { SESSION_LEASE_POLL_MS, SESSION_LEASE_SETTLE_MS, SESSION_LEASE_TTL_MS, createSessionLock } from './session-lock';

const deferred = <T>(): { promise: Promise<T>; resolve: (value: T) => void } => {
	let resolve!: (value: T) => void;
	const promise = new Promise<T>((r) => (resolve = r));

	return { promise, resolve };
};

describe('createSessionLock', (): void => {
	afterEach((): void => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
		vi.useRealTimers();
		localStorage.clear();
	});

	describe('without the Web Locks API and localStorage', (): void => {
		beforeEach((): void => {
			vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
				throw new DOMException('Blocked', 'SecurityError');
			});
		});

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

	// The Web Locks API exists in secure contexts only; over plain HTTP on a LAN address the tabs share a localStorage lease
	describe('without the Web Locks API (insecure context)', (): void => {
		const readLease = (): { owner: string; expires: number } | null => {
			const raw = localStorage.getItem(SESSION_LOCK_LEASE_STORAGE_KEY);

			return raw !== null ? (JSON.parse(raw) as { owner: string; expires: number }) : null;
		};

		const foreignLease = (expires: number): void => {
			localStorage.setItem(SESSION_LOCK_LEASE_STORAGE_KEY, JSON.stringify({ owner: 'other-tab', expires }));
		};

		beforeEach((): void => {
			vi.stubGlobal('navigator', { ...navigator, locks: undefined });
		});

		it('serializes two tabs through the lease, and releases it afterwards', async (): Promise<void> => {
			const tabA = createSessionLock();
			const tabB = createSessionLock();
			const first = deferred<void>();
			const order: string[] = [];

			const a = tabA(async () => {
				order.push('a:start');
				await first.promise;
				order.push('a:end');
			});

			await vi.waitFor(() => expect(order).toEqual(['a:start']));

			const b = tabB(async () => {
				order.push('b:start');
			});

			await new Promise((resolve) => setTimeout(resolve, SESSION_LEASE_SETTLE_MS * 3));
			expect(order).toEqual(['a:start']);
			expect(readLease()).not.toBeNull();

			first.resolve();
			await Promise.all([a, b]);

			expect(order).toEqual(['a:start', 'a:end', 'b:start']);
			expect(readLease()).toBeNull();
		});

		it('wakes a waiting tab on the storage event of the release, before the poll', async (): Promise<void> => {
			vi.useFakeTimers();
			foreignLease(Date.now() + SESSION_LEASE_TTL_MS);

			const work = vi.fn(() => Promise.resolve('done'));
			const waiting = createSessionLock()(work);

			await vi.advanceTimersByTimeAsync(SESSION_LEASE_POLL_MS / 5);
			expect(work).not.toHaveBeenCalled();

			// The other tab finishes: its removal reaches this tab as a storage event
			localStorage.removeItem(SESSION_LOCK_LEASE_STORAGE_KEY);
			window.dispatchEvent(new StorageEvent('storage', { key: SESSION_LOCK_LEASE_STORAGE_KEY }));

			await vi.advanceTimersByTimeAsync(SESSION_LEASE_SETTLE_MS);

			expect(work).toHaveBeenCalledTimes(1);
			await expect(waiting).resolves.toBe('done');
		});

		it('takes over the expired lease of a tab that crashed', async (): Promise<void> => {
			vi.useFakeTimers();
			foreignLease(Date.now() + 1_000);

			const work = vi.fn(() => Promise.resolve('done'));
			const waiting = createSessionLock()(work);

			await vi.advanceTimersByTimeAsync(900);
			expect(work).not.toHaveBeenCalled();

			await vi.advanceTimersByTimeAsync(SESSION_LEASE_POLL_MS + SESSION_LEASE_SETTLE_MS);
			expect(work).toHaveBeenCalledTimes(1);
			await expect(waiting).resolves.toBe('done');
		});

		it('backs off when another tab overwrites the lease while it settles', async (): Promise<void> => {
			vi.useFakeTimers();

			const work = vi.fn(() => Promise.resolve('done'));
			const waiting = createSessionLock()(work);

			await vi.advanceTimersByTimeAsync(SESSION_LEASE_SETTLE_MS / 2);
			foreignLease(Date.now() + 2_000);

			await vi.advanceTimersByTimeAsync(SESSION_LEASE_SETTLE_MS);
			expect(work).not.toHaveBeenCalled();

			await vi.advanceTimersByTimeAsync(2_000 + SESSION_LEASE_POLL_MS + SESSION_LEASE_SETTLE_MS);
			expect(work).toHaveBeenCalledTimes(1);
			await expect(waiting).resolves.toBe('done');
		});

		it('rejects with a request timeout while another tab keeps its lease', async (): Promise<void> => {
			vi.useFakeTimers();
			foreignLease(Date.now() + API_REQUEST_TIMEOUT_MS * 10);

			const work = vi.fn(() => Promise.resolve());
			const waitingResult = createSessionLock()(work).catch((error: unknown) => error);

			await vi.advanceTimersByTimeAsync(API_REQUEST_TIMEOUT_MS);

			expect(isApiRequestTimeout(await waitingResult)).toBe(true);
			expect(work).not.toHaveBeenCalled();
			expect(readLease()?.owner).toBe('other-tab');
		});

		it('does not start the request when the lease frees up only as the deadline passes', async (): Promise<void> => {
			vi.useFakeTimers();
			foreignLease(Date.now() + API_REQUEST_TIMEOUT_MS * 10);

			const work = vi.fn(() => Promise.resolve());
			const waitingResult = createSessionLock()(work).catch((error: unknown) => error);

			// The other tab releases the lease just before the deadline: taken, it would settle only after the deadline
			await vi.advanceTimersByTimeAsync(API_REQUEST_TIMEOUT_MS - SESSION_LEASE_SETTLE_MS / 2);
			localStorage.removeItem(SESSION_LOCK_LEASE_STORAGE_KEY);
			window.dispatchEvent(new StorageEvent('storage', { key: SESSION_LOCK_LEASE_STORAGE_KEY }));

			await vi.advanceTimersByTimeAsync(SESSION_LEASE_SETTLE_MS);

			expect(isApiRequestTimeout(await waitingResult)).toBe(true);
			expect(work).not.toHaveBeenCalled();
			// The lease taken too late is given back at once
			expect(readLease()).toBeNull();
		});

		it('does not take the lease once the deadline has passed', async (): Promise<void> => {
			vi.useFakeTimers();

			const lock = createSessionLock();
			const first = deferred<void>();
			const holding = lock(() => first.promise);

			await vi.advanceTimersByTimeAsync(SESSION_LEASE_SETTLE_MS);

			const work = vi.fn(() => Promise.resolve());
			const waitingResult = lock(work).catch((error: unknown) => error);

			// The clock jumps past the deadline without the timers running (a suspended tab), then the request ahead ends
			vi.setSystemTime(Date.now() + API_REQUEST_TIMEOUT_MS + 1);

			const setItem = vi.spyOn(Storage.prototype, 'setItem');

			first.resolve();
			await holding;

			expect(isApiRequestTimeout(await waitingResult)).toBe(true);
			expect(work).not.toHaveBeenCalled();
			expect(setItem).not.toHaveBeenCalled();
			expect(readLease()).toBeNull();
		});

		it('renews the lease for as long as the request runs', async (): Promise<void> => {
			vi.useFakeTimers();

			const first = deferred<void>();
			const holding = createSessionLock()(() => first.promise);

			await vi.advanceTimersByTimeAsync(SESSION_LEASE_SETTLE_MS);

			const owner = readLease()?.owner;

			await vi.advanceTimersByTimeAsync(SESSION_LEASE_TTL_MS * 2);

			expect(readLease()?.owner).toBe(owner);
			expect(readLease()?.expires).toBeGreaterThan(Date.now());

			first.resolve();
			await holding;

			expect(readLease()).toBeNull();
		});

		it('keeps the lease on pagehide while the request is in flight, then lets it expire', async (): Promise<void> => {
			vi.useFakeTimers();

			const first = deferred<void>();
			const holding = createSessionLock()(() => first.promise);

			await vi.advanceTimersByTimeAsync(SESSION_LEASE_SETTLE_MS);

			const owner = readLease()?.owner;

			// Entering the back-forward cache: the answer can still arrive, so another tab must not go ahead yet
			window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
			expect(readLease()?.owner).toBe(owner);

			const work = vi.fn(() => Promise.resolve('done'));
			const waiting = createSessionLock()(work);

			await vi.advanceTimersByTimeAsync(SESSION_LEASE_POLL_MS * 2);
			expect(work).not.toHaveBeenCalled();

			// A frozen page stops renewing: its lease runs out and the other tab takes over
			foreignLease(Date.now() - 1);
			await vi.advanceTimersByTimeAsync(SESSION_LEASE_POLL_MS + SESSION_LEASE_SETTLE_MS);
			expect(work).toHaveBeenCalledTimes(1);
			await expect(waiting).resolves.toBe('done');

			first.resolve();
			await holding;
		});

		it('does not remove a lease another tab took over after its own expired', async (): Promise<void> => {
			vi.useFakeTimers();

			const first = deferred<void>();
			const holding = createSessionLock()(() => first.promise);

			await vi.advanceTimersByTimeAsync(SESSION_LEASE_SETTLE_MS);
			foreignLease(Date.now() + SESSION_LEASE_TTL_MS);

			await vi.advanceTimersByTimeAsync(SESSION_LEASE_TTL_MS / 2);
			first.resolve();
			await holding;

			expect(readLease()?.owner).toBe('other-tab');
		});

		it('holds the request back instead of running unlocked while storage refuses the lease', async (): Promise<void> => {
			vi.useFakeTimers();
			vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
				throw new DOMException('Full', 'QuotaExceededError');
			});

			const work = vi.fn(() => Promise.resolve());
			const waitingResult = createSessionLock()(work).catch((error: unknown) => error);

			await vi.advanceTimersByTimeAsync(API_REQUEST_TIMEOUT_MS);

			expect(isApiRequestTimeout(await waitingResult)).toBe(true);
			expect(work).not.toHaveBeenCalled();
		});

		it('takes the lease once storage accepts the write again', async (): Promise<void> => {
			vi.useFakeTimers();

			const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
				throw new DOMException('Full', 'QuotaExceededError');
			});

			const work = vi.fn(() => Promise.resolve('done'));
			const waiting = createSessionLock()(work);

			await vi.advanceTimersByTimeAsync(SESSION_LEASE_POLL_MS * 2);
			expect(work).not.toHaveBeenCalled();

			setItem.mockRestore();
			await vi.advanceTimersByTimeAsync(SESSION_LEASE_POLL_MS + SESSION_LEASE_SETTLE_MS);

			expect(work).toHaveBeenCalledTimes(1);
			await expect(waiting).resolves.toBe('done');
			expect(readLease()).toBeNull();
		});

		it('falls back to this store only when storage cannot be read at all', async (): Promise<void> => {
			vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
				throw new DOMException('Denied', 'SecurityError');
			});

			const lock = createSessionLock();
			const first = deferred<string>();
			const order: string[] = [];

			const a = lock(async () => {
				order.push('a');

				return first.promise;
			});
			const b = lock(async () => {
				order.push('b');

				return 'b';
			});

			await vi.waitFor(() => expect(order).toEqual(['a']));
			first.resolve('a');

			await expect(Promise.all([a, b])).resolves.toEqual(['a', 'b']);
			expect(order).toEqual(['a', 'b']);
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
