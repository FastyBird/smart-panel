import { clearStoredLocale } from '../../../common/composables/useLanguage';
import { LOCK_SCREEN_STORAGE_KEY } from '../auth.constants';

/**
 * The lock screen state and the stored locale are conveniences of this browser. Storage can be unavailable (blocked site
 * data, private mode); these helpers then do nothing, so a sign-in or sign-out never stops at them.
 */
export const readLockScreenState = (): boolean => {
	try {
		return window.localStorage.getItem(LOCK_SCREEN_STORAGE_KEY) === 'true';
	} catch {
		return false;
	}
};

export const writeLockScreenState = (locked: boolean): void => {
	try {
		if (locked) {
			window.localStorage.setItem(LOCK_SCREEN_STORAGE_KEY, 'true');
		} else {
			window.localStorage.removeItem(LOCK_SCREEN_STORAGE_KEY);
		}
	} catch {
		// The state lives in memory for this page only
	}
};

/** Forgets the signed-out user's lock screen state and locale */
export const clearSessionPreferences = (): void => {
	writeLockScreenState(false);

	try {
		clearStoredLocale();
	} catch {
		// Nothing was stored either
	}
};
