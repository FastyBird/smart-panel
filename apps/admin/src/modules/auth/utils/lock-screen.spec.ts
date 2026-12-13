import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LOCK_SCREEN_STORAGE_KEY } from '../auth.constants';

import { clearSessionPreferences, readLockScreenState, writeLockScreenState } from './lock-screen';

describe('lock screen state', (): void => {
	beforeEach((): void => {
		localStorage.clear();
	});

	afterEach((): void => {
		vi.restoreAllMocks();
		localStorage.clear();
	});

	it('stores and clears the lock screen state', (): void => {
		writeLockScreenState(true);
		expect(localStorage.getItem(LOCK_SCREEN_STORAGE_KEY)).toBe('true');
		expect(readLockScreenState()).toBe(true);

		clearSessionPreferences();
		expect(localStorage.getItem(LOCK_SCREEN_STORAGE_KEY)).toBeNull();
		expect(readLockScreenState()).toBe(false);
	});

	it('never throws when storage is unavailable', (): void => {
		const blocked = (): never => {
			throw new DOMException('Blocked', 'SecurityError');
		};

		vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked);
		vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked);
		vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(blocked);

		expect(readLockScreenState()).toBe(false);
		expect((): void => writeLockScreenState(true)).not.toThrow();
		expect((): void => clearSessionPreferences()).not.toThrow();
	});
});
