import { API_REQUEST_TIMEOUT_MS } from '../../../common/common.constants';
import { ApiRequestTimeoutError } from '../../../common/services/request-timeout';

import { sessionLockLeaseStorageKey, sessionLockName } from './session-transport';

/** Runs `work` while holding the session lock, and rejects with `ApiRequestTimeoutError` when it cannot be taken in time. */
export type SessionLock = <T>(work: () => Promise<T>) => Promise<T>;

// A lease its holder stops renewing (the tab crashed or froze) is taken over once it expires
export const SESSION_LEASE_TTL_MS = 10_000;

export const SESSION_LEASE_RENEW_MS = 2_000;

// Writes to `localStorage` reach the other tabs asynchronously: a lease is ours only if it still is after this delay
export const SESSION_LEASE_SETTLE_MS = 100;

// Waiters wake on the `storage` event; polling covers a missed event and an expired lease
export const SESSION_LEASE_POLL_MS = 500;

interface ILease {
	owner: string;
	expires: number;
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

// Not `crypto.randomUUID()`: like the Web Locks API it exists in secure contexts only
const newOwnerId = (): string => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

const readLease = (storage: Storage, key: string): ILease | null => {
	try {
		const raw = storage.getItem(key);
		const lease: unknown = raw !== null ? JSON.parse(raw) : null;

		if (typeof lease === 'object' && lease !== null && typeof (lease as ILease).owner === 'string' && typeof (lease as ILease).expires === 'number') {
			return lease as ILease;
		}
	} catch {
		// Unreadable or malformed: nobody can be holding it
	}

	return null;
};

const leaseStorage = (key: string): Storage | null => {
	try {
		const storage = window.localStorage;

		storage.getItem(key);

		return storage;
	} catch {
		return null;
	}
};

/**
 * Serializes the requests that change the session - sign-in, refresh and sign-out, also the background revocations - so
 * only one runs per browser profile at a time. Each answer sets or clears the shared refresh cookie, and one answering
 * late (another tab's refresh or sign-out) would otherwise replace the cookie a newer sign-in has just set.
 *
 * The lock is held for the whole request, until its answer is handled. It is not reentrant: `work` must never wait for
 * another locked request. Waiting for the lock is bounded by the request timeout; a request still holding it then ends
 * by the same timeout.
 *
 * The Web Locks API exists in secure contexts only (HTTPS or localhost). Over plain HTTP on a LAN address the tabs agree
 * through a lease in `localStorage` instead; without a readable `localStorage` the requests are serialized within this
 * store only. A storage that can be read but refuses the lease write (quota) holds the request back until it takes the
 * lease or the wait times out: running unlocked could overlap another tab's request.
 */
export const createSessionLock = (): SessionLock => {
	// Settles once the last request queued in this store has ended; never rejects
	let tail: Promise<void> = Promise.resolve();

	const owner = newOwnerId();

	const withinDeadline = (wait: Promise<unknown>, deadline: number): Promise<boolean> =>
		new Promise<boolean>((resolve) => {
			const timer = setTimeout(() => resolve(false), Math.max(0, deadline - Date.now()));

			void wait.then(() => {
				clearTimeout(timer);
				resolve(true);
			});
		});

	const inStore = async <T>(work: () => Promise<T>, deadline: number): Promise<T> => {
		const previous = tail;
		let release!: () => void;

		tail = new Promise<void>((resolve) => {
			release = resolve;
		});

		if (!(await withinDeadline(previous, deadline))) {
			// Gave up: the slot passes on once the request ahead ends
			void previous.then(release);

			throw new ApiRequestTimeoutError(API_REQUEST_TIMEOUT_MS);
		}

		try {
			return await work();
		} finally {
			release();
		}
	};

	const acrossTabs = async <T>(locks: LockManager, work: () => Promise<T>): Promise<T> => {
		const controller = new AbortController();
		const timer = setTimeout(() => controller.abort(), API_REQUEST_TIMEOUT_MS);
		let acquired = false;

		try {
			return await locks.request(sessionLockName(), { signal: controller.signal }, (): Promise<T> => {
				acquired = true;
				clearTimeout(timer);

				return work();
			});
		} catch (error: unknown) {
			if (!acquired && controller.signal.aborted) {
				throw new ApiRequestTimeoutError(API_REQUEST_TIMEOUT_MS);
			}

			throw error;
		} finally {
			clearTimeout(timer);
		}
	};

	/** Resolves after `ms`, or sooner when another tab changes the lease. */
	const waitForLeaseChange = (key: string, ms: number): Promise<void> =>
		new Promise<void>((resolve) => {
			const done = (): void => {
				clearTimeout(timer);
				window.removeEventListener('storage', onStorage);
				resolve();
			};
			const onStorage = (event: StorageEvent): void => {
				if (event.key === key || event.key === null) done();
			};
			const timer = setTimeout(done, ms);

			window.addEventListener('storage', onStorage);
		});

	/** Runs `work` holding the lease; called within the store queue, so one call of this store at a time. */
	const withLease = async <T>(storage: Storage, key: string, work: () => Promise<T>, deadline: number): Promise<T> => {
		const write = (): boolean => {
			try {
				storage.setItem(key, JSON.stringify({ owner, expires: Date.now() + SESSION_LEASE_TTL_MS } satisfies ILease));

				return true;
			} catch {
				return false;
			}
		};

		const release = (): void => {
			if (readLease(storage, key)?.owner !== owner) {
				return;
			}

			try {
				storage.removeItem(key);
			} catch {
				// It expires by itself
			}
		};

		// The caller gives up at the deadline: a lease taken later must not start the request after all
		const timedOut = (): ApiRequestTimeoutError => new ApiRequestTimeoutError(API_REQUEST_TIMEOUT_MS);

		for (;;) {
			if (deadline - Date.now() <= 0) {
				throw timedOut();
			}

			const current = readLease(storage, key);

			if (current === null || current.owner === owner || current.expires <= Date.now()) {
				// A refused write (quota) is no lease: waiting on is safer than running beside another tab, and the space
				// may come back, such as when the lease another tab held is released
				if (write()) {
					await sleep(SESSION_LEASE_SETTLE_MS);

					if (readLease(storage, key)?.owner === owner) {
						if (deadline - Date.now() <= 0) {
							release();

							throw timedOut();
						}

						break;
					}
				}
			}

			const remaining = deadline - Date.now();

			if (remaining <= 0) {
				throw timedOut();
			}

			await waitForLeaseChange(key, Math.min(SESSION_LEASE_POLL_MS, remaining));
		}

		const renewal = setInterval(() => {
			// A lease that expired and was taken over is not taken back
			if (readLease(storage, key)?.owner === owner) write();
		}, SESSION_LEASE_RENEW_MS);

		// Not released on `pagehide`: a page entering the back-forward cache can still receive the answer, and its
		// Set-Cookie must not land after another tab's request. A frozen or closed page stops renewing, so it expires.
		try {
			return await work();
		} finally {
			clearInterval(renewal);
			release();
		}
	};

	return <T>(work: () => Promise<T>): Promise<T> => {
		const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;

		if (locks && typeof locks.request === 'function') {
			return acrossTabs(locks, work);
		}

		const deadline = Date.now() + API_REQUEST_TIMEOUT_MS;
		const key = sessionLockLeaseStorageKey();
		const storage = typeof window !== 'undefined' ? leaseStorage(key) : null;

		return inStore(() => (storage !== null ? withLease(storage, key, work, deadline) : work()), deadline);
	};
};
