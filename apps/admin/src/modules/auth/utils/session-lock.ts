import { API_REQUEST_TIMEOUT_MS } from '../../../common/common.constants';
import { ApiRequestTimeoutError } from '../../../common/services/request-timeout';

import { sessionLockName } from './session-transport';

/** Runs `work` while holding the session lock, and rejects with `ApiRequestTimeoutError` when it cannot be taken in time. */
export type SessionLock = <T>(work: () => Promise<T>) => Promise<T>;

/**
 * Serializes the requests that change the session - sign-in, refresh and sign-out, also the background revocations - so
 * only one runs per browser profile at a time. Each answer sets or clears the shared refresh cookie, and one answering
 * late (another tab's refresh or sign-out) would otherwise replace the cookie a newer sign-in has just set.
 *
 * The lock is held for the whole request, until its answer is handled. It is not reentrant: `work` must never wait for
 * another locked request. Waiting for the lock is bounded by the request timeout; a request still holding it then ends
 * by the same timeout. Without the Web Locks API the requests are serialized within this store only.
 */
export const createSessionLock = (): SessionLock => {
	// Settles once the last request queued in this store has ended; never rejects
	let tail: Promise<void> = Promise.resolve();

	const withinTimeout = (wait: Promise<unknown>): Promise<boolean> =>
		new Promise<boolean>((resolve) => {
			const timer = setTimeout(() => resolve(false), API_REQUEST_TIMEOUT_MS);

			void wait.then(() => {
				clearTimeout(timer);
				resolve(true);
			});
		});

	const inStore = async <T>(work: () => Promise<T>): Promise<T> => {
		const previous = tail;
		let release!: () => void;

		tail = new Promise<void>((resolve) => {
			release = resolve;
		});

		if (!(await withinTimeout(previous))) {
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

	return <T>(work: () => Promise<T>): Promise<T> => {
		const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;

		return locks && typeof locks.request === 'function' ? acrossTabs(locks, work) : inStore(work);
	};
};
