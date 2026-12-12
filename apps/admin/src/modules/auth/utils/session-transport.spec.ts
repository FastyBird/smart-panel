import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PENDING_LOGOUT_STORAGE_KEY, REFRESH_TOKEN_STORAGE_KEY } from '../auth.constants';

import {
	clearPendingLogout,
	readLegacyRefreshToken,
	readPendingLogout,
	readStoredRefreshToken,
	removeLegacySessionCookies,
	removeStoredRefreshToken,
	resolveSessionTransport,
	writePendingLogout,
	writeStoredRefreshToken,
} from './session-transport';

const clearCookies = (): void => {
	for (const part of document.cookie.split(';')) {
		const name = part.split('=')[0]?.trim();

		if (name) document.cookie = `${name}=; Max-Age=0; Path=/`;
	}
};

describe('session transport', (): void => {
	beforeEach((): void => {
		localStorage.clear();
		clearCookies();
		window.history.replaceState(null, '', '/');
	});

	afterEach((): void => {
		vi.restoreAllMocks();
		window.history.replaceState(null, '', '/');
	});

	describe('resolveSessionTransport', (): void => {
		it('uses the cookie at the top level', (): void => {
			expect(resolveSessionTransport()).toBe('cookie');
		});

		// The refresh cookie is scoped to `/api/v1/modules/auth/auth`, a path ingress requests never use
		it('uses storage behind Home Assistant ingress', (): void => {
			window.history.replaceState(null, '', '/api/hassio_ingress/abc123/devices');

			expect(resolveSessionTransport()).toBe('storage');
		});
	});

	describe('stored refresh token', (): void => {
		it('writes, reads and removes it under one key', (): void => {
			expect(readStoredRefreshToken()).toBeNull();

			writeStoredRefreshToken('stored-1');

			expect(localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY)).toBe('stored-1');
			expect(readStoredRefreshToken()).toBe('stored-1');

			removeStoredRefreshToken();

			expect(readStoredRefreshToken()).toBeNull();
		});

		it('removes it conditionally only while it still holds the expected token', (): void => {
			writeStoredRefreshToken('stored-2');

			removeStoredRefreshToken('stored-1');
			expect(readStoredRefreshToken()).toBe('stored-2');

			removeStoredRefreshToken('stored-2');
			expect(readStoredRefreshToken()).toBeNull();
		});

		it('treats an empty value as no token', (): void => {
			localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, '');

			expect(readStoredRefreshToken()).toBeNull();
		});

		it('keeps the token in memory for the page when storage throws (blocked site data)', (): void => {
			vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
				throw new DOMException('denied', 'SecurityError');
			});
			vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
				throw new DOMException('denied', 'SecurityError');
			});
			vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
				throw new DOMException('denied', 'SecurityError');
			});

			expect(readStoredRefreshToken()).toBeNull();

			writeStoredRefreshToken('stored-1');
			expect(readStoredRefreshToken()).toBe('stored-1');

			// A rotation replaces it, and a conditional removal of an older token leaves the newer one alone
			writeStoredRefreshToken('stored-2');
			removeStoredRefreshToken('stored-1');
			expect(readStoredRefreshToken()).toBe('stored-2');

			removeStoredRefreshToken('stored-2');
			expect(readStoredRefreshToken()).toBeNull();
		});

		it('prefers the in-memory token while storage refuses writes (quota)', (): void => {
			localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, 'stored-old');

			const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
				throw new DOMException('full', 'QuotaExceededError');
			});

			writeStoredRefreshToken('stored-new');
			expect(readStoredRefreshToken()).toBe('stored-new');

			// Once storage takes a write again, it holds the token and the memory copy is dropped
			setItem.mockRestore();
			writeStoredRefreshToken('stored-newer');
			expect(localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY)).toBe('stored-newer');
			expect(readStoredRefreshToken()).toBe('stored-newer');

			removeStoredRefreshToken();
		});
	});

	describe('pending sign-out', (): void => {
		it('marks a sign-out of the refresh cookie and of a stored token', (): void => {
			expect(readPendingLogout()).toBeNull();

			writePendingLogout(null);
			expect(readPendingLogout()).toEqual({ token: null });

			writePendingLogout('stored-1');
			expect(localStorage.getItem(PENDING_LOGOUT_STORAGE_KEY)).toBe('stored-1');
			expect(readPendingLogout()).toEqual({ token: 'stored-1' });
		});

		it('clears only the sign-out it was given, or any without one', (): void => {
			writePendingLogout('stored-2');

			clearPendingLogout('stored-1');
			clearPendingLogout(null);
			expect(readPendingLogout()).toEqual({ token: 'stored-2' });

			clearPendingLogout('stored-2');
			expect(readPendingLogout()).toBeNull();

			writePendingLogout(null);
			clearPendingLogout();
			expect(readPendingLogout()).toBeNull();
		});
	});

	describe('legacy session cookies', (): void => {
		it('reads the legacy refresh token without deleting it', (): void => {
			document.cookie = 'refresh_token=legacy%2Erefresh; Path=/';

			expect(readLegacyRefreshToken()).toBe('legacy.refresh');
			expect(document.cookie).toContain('refresh_token=legacy');
		});

		it('deletes only the access token cookie while the migration is unanswered, and both after', (): void => {
			document.cookie = 'token=legacy-access; Path=/';
			document.cookie = 'refresh_token=legacy-refresh; Path=/';
			document.cookie = 'other=keep; Path=/';

			removeLegacySessionCookies({ keepRefreshToken: true });

			expect(document.cookie).not.toContain('legacy-access');
			expect(readLegacyRefreshToken()).toBe('legacy-refresh');

			removeLegacySessionCookies();

			expect(document.cookie).not.toContain('legacy');
			expect(document.cookie).toContain('other=keep');
		});

		it('does not mistake a cookie whose name only ends like a legacy one', (): void => {
			document.cookie = 'fb_refresh_token=not-ours; Path=/';

			expect(readLegacyRefreshToken()).toBeNull();

			removeLegacySessionCookies();

			expect(document.cookie).toContain('fb_refresh_token=not-ours');
		});
	});
});
