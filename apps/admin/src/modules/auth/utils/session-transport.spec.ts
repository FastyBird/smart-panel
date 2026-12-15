import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
	PENDING_LOGOUT_STORAGE_KEY,
	PENDING_STORAGE_LOGOUT_STORAGE_KEY,
	REFRESH_TOKEN_STORAGE_KEY,
	SIGN_OUT_STAMP_STORAGE_KEY,
	UNREVOKED_REFRESH_TOKEN_STORAGE_KEY_PREFIX,
} from '../auth.constants';

import {
	addUnrevokedRefreshToken,
	clearPendingLogout,
	ensureSignOutStamp,
	readLegacyRefreshToken,
	readPendingLogout,
	readSignOutStamp,
	readStoredRefreshToken,
	readUnrevokedRefreshTokens,
	removeLegacySessionCookies,
	removeStoredRefreshToken,
	removeUnrevokedRefreshToken,
	resolveSessionTransport,
	sessionRequestCredentials,
	signOutStampCookieName,
	signOutStampStorageKey,
	writePendingLogout,
	writeSignOutStamp,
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

		it('removes the spent stored token when storage refuses its replacement (quota)', (): void => {
			localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, 'stored-1');

			const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
				throw new DOMException('full', 'QuotaExceededError');
			});

			writeStoredRefreshToken('stored-2');

			// The new token is kept for this page, and the spent one cannot come back after a reload
			expect(readStoredRefreshToken()).toBe('stored-2');
			expect(localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY)).toBeNull();

			setItem.mockRestore();
			removeStoredRefreshToken();
		});

		it('keeps a removed token hidden when storage reads but refuses the removal', (): void => {
			localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, 'stored-1');

			const removeItem = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
				throw new DOMException('denied', 'SecurityError');
			});

			removeStoredRefreshToken();

			expect(localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY)).toBe('stored-1');
			expect(readStoredRefreshToken()).toBeNull();

			// A later write that storage takes replaces the tombstone
			removeItem.mockRestore();
			writeStoredRefreshToken('stored-2');
			expect(readStoredRefreshToken()).toBe('stored-2');

			removeStoredRefreshToken();
			expect(localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY)).toBeNull();
		});

		it('scopes the token to the ingress installation, as all of them share the Home Assistant origin', (): void => {
			window.history.replaceState(null, '', '/api/hassio_ingress/first/devices');
			writeStoredRefreshToken('stored-first');

			window.history.replaceState(null, '', '/api/hassio_ingress/second/devices');
			expect(readStoredRefreshToken()).toBeNull();
			writeStoredRefreshToken('stored-second');

			window.history.replaceState(null, '', '/api/hassio_ingress/first/');
			expect(readStoredRefreshToken()).toBe('stored-first');
			expect(localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY)).toBeNull();

			removeStoredRefreshToken();

			window.history.replaceState(null, '', '/api/hassio_ingress/second/');
			expect(readStoredRefreshToken()).toBe('stored-second');
			removeStoredRefreshToken();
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

		it('drops the in-memory token once another tab stores a newer one', (): void => {
			const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
				throw new DOMException('full', 'QuotaExceededError');
			});

			writeStoredRefreshToken('this-tab');
			expect(readStoredRefreshToken()).toBe('this-tab');
			setItem.mockRestore();

			// Another tab signs in and storage takes its token: it is the newer session
			localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, 'other-tab');

			expect(readStoredRefreshToken()).toBe('other-tab');

			// A conditional removal with the old token no longer matches, so the other tab's token survives it
			removeStoredRefreshToken('this-tab');
			expect(localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY)).toBe('other-tab');

			removeStoredRefreshToken();
		});

		it('drops the in-memory token when another tab changes the stored one, a sign-out included', (): void => {
			const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
				throw new DOMException('full', 'QuotaExceededError');
			});

			writeStoredRefreshToken('this-tab');
			setItem.mockRestore();

			window.dispatchEvent(new StorageEvent('storage', { key: REFRESH_TOKEN_STORAGE_KEY, oldValue: null, newValue: null }));

			expect(readStoredRefreshToken()).toBeNull();
		});

		it('keeps a removal tombstone while the stale token is still stored', (): void => {
			localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, 'stale');

			const removeItem = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
				throw new DOMException('denied', 'SecurityError');
			});

			removeStoredRefreshToken();

			expect(readStoredRefreshToken()).toBeNull();

			removeItem.mockRestore();
			removeStoredRefreshToken();
		});
	});

	describe('pending sign-out', (): void => {
		it('marks a sign-out of the refresh cookie and of a stored token, each under its own transport', (): void => {
			expect(readPendingLogout('cookie')).toBeNull();
			expect(readPendingLogout('storage')).toBeNull();

			writePendingLogout('cookie', null);
			expect(readPendingLogout('cookie')).toEqual({ token: null });
			expect(readPendingLogout('storage')).toBeNull();

			writePendingLogout('storage', 'stored-1');
			expect(localStorage.getItem(PENDING_STORAGE_LOGOUT_STORAGE_KEY)).toBe('stored-1');
			expect(readPendingLogout('storage')).toEqual({ token: 'stored-1' });
			expect(readPendingLogout('cookie')).toEqual({ token: null });
			expect(localStorage.getItem(PENDING_LOGOUT_STORAGE_KEY)).toBe('cookie');
		});

		it('clears only the sign-out it was given, or any without one', (): void => {
			writePendingLogout('storage', 'stored-2');

			clearPendingLogout('storage', 'stored-1');
			clearPendingLogout('storage', null);
			expect(readPendingLogout('storage')).toEqual({ token: 'stored-2' });

			clearPendingLogout('storage', 'stored-2');
			expect(readPendingLogout('storage')).toBeNull();

			writePendingLogout('cookie', null);
			clearPendingLogout('cookie');
			expect(readPendingLogout('cookie')).toBeNull();
		});

		it('keeps the cookie sign-out in a cookie when storage refuses it, so a reload does not restore the session', async (): Promise<void> => {
			vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
				throw new DOMException('denied', 'SecurityError');
			});

			writePendingLogout('cookie', null);

			expect(localStorage.getItem(PENDING_LOGOUT_STORAGE_KEY)).toBeNull();
			expect(document.cookie).toContain('fb_session_pending_logout=cookie');

			// A reload: a fresh module has nothing in memory, and the cookie still holds the sign-out back
			vi.restoreAllMocks();
			vi.resetModules();

			const reloaded = await import('./session-transport');

			expect(reloaded.readPendingLogout('cookie')).toEqual({ token: null });

			reloaded.clearPendingLogout('cookie', null);
			expect(document.cookie).not.toContain('fb_session_pending_logout');
			expect(reloaded.readPendingLogout('cookie')).toBeNull();

			clearPendingLogout('cookie');
		});

		it('keeps no copy in memory once the cookie holds the sign-out, so another tab confirming it clears it here too', (): void => {
			vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
				throw new DOMException('full', 'QuotaExceededError');
			});

			writePendingLogout('cookie', null);
			expect(readPendingLogout('cookie')).toEqual({ token: null });

			// Another tab confirms the sign-out and deletes the cookie
			document.cookie = 'fb_session_pending_logout=; Max-Age=0; Path=/';

			expect(readPendingLogout('cookie')).toBeNull();
		});

		it('keeps the cookie sign-out in memory when cookies refuse it as well', (): void => {
			vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
				throw new DOMException('full', 'QuotaExceededError');
			});
			vi.spyOn(document, 'cookie', 'set').mockImplementation(() => {
				throw new DOMException('denied', 'SecurityError');
			});

			writePendingLogout('cookie', null);
			expect(readPendingLogout('cookie')).toEqual({ token: null });

			vi.restoreAllMocks();
			clearPendingLogout('cookie');
		});

		it('scopes the storage sign-out to the ingress installation', (): void => {
			window.history.replaceState(null, '', '/api/hassio_ingress/first/devices');
			writePendingLogout('storage', 'stored-first');

			window.history.replaceState(null, '', '/api/hassio_ingress/second/devices');
			expect(readPendingLogout('storage')).toBeNull();

			window.history.replaceState(null, '', '/api/hassio_ingress/first/');
			expect(readPendingLogout('storage')).toEqual({ token: 'stored-first' });
		});
	});

	describe('sign-out stamp', (): void => {
		it('writes a new stamp for every sign-out and keeps it once the pending marker is dropped', (): void => {
			expect(readSignOutStamp('cookie')).toBeNull();

			writeSignOutStamp('cookie');
			const first = readSignOutStamp('cookie');

			writePendingLogout('cookie', null);
			clearPendingLogout('cookie', null);
			writeSignOutStamp('cookie');

			expect(first).not.toBeNull();
			expect(readSignOutStamp('cookie')).not.toBeNull();
			expect(readSignOutStamp('cookie')).not.toBe(first);
		});

		it('keeps the transports and the ingress installations apart', (): void => {
			window.history.replaceState(null, '', '/api/hassio_ingress/first/devices');
			writeSignOutStamp('storage');
			const first = readSignOutStamp('storage');

			expect(first).not.toBeNull();
			expect(readSignOutStamp('cookie')).toBeNull();

			window.history.replaceState(null, '', '/api/hassio_ingress/second/devices');
			expect(readSignOutStamp('storage')).toBeNull();

			window.history.replaceState(null, '', '/api/hassio_ingress/first/');
			expect(readSignOutStamp('storage')).toBe(first);
		});

		it.each(['cookie', 'storage'] as const)('keeps the stamp in a cookie when storage refuses it (%s transport)', (transport): void => {
			if (transport === 'storage') window.history.replaceState(null, '', '/api/hassio_ingress/first/devices');

			const refused = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
				throw new DOMException('denied', 'SecurityError');
			});

			const before = readSignOutStamp(transport);

			writeSignOutStamp(transport);
			const first = readSignOutStamp(transport);

			// Other tabs read the same cookie
			expect(document.cookie).toContain(`${signOutStampCookieName(transport)}=`);
			expect(first).not.toBe(before);

			writeSignOutStamp(transport);
			const second = readSignOutStamp(transport);

			expect(second).not.toBe(first);

			// A stamp another tab stores later is seen: this page keeps no copy in memory that would hide it
			refused.mockRestore();
			localStorage.setItem(signOutStampStorageKey(transport), 'other-tab');

			expect(readSignOutStamp(transport)).not.toBe(second);
		});

		it('uses no cookie while storage keeps the stamp', (): void => {
			writeSignOutStamp('cookie');

			expect(document.cookie).not.toContain(signOutStampCookieName('cookie'));
			expect(readSignOutStamp('cookie')).toBe(localStorage.getItem(SIGN_OUT_STAMP_STORAGE_KEY));
		});

		it('removes the stamp, and keeps none in memory, when storage is full and cookies are blocked', (): void => {
			ensureSignOutStamp('storage');
			expect(localStorage.getItem(signOutStampStorageKey('storage'))).not.toBeNull();

			const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation((): void => {
				throw new DOMException('full', 'QuotaExceededError');
			});
			const cookies = vi.spyOn(document, 'cookie', 'set').mockImplementation(() => undefined);

			try {
				writeSignOutStamp('storage');

				expect(localStorage.getItem(signOutStampStorageKey('storage'))).toBeNull();
				expect(readSignOutStamp('storage')).toBeNull();
			} finally {
				full.mockRestore();
				cookies.mockRestore();
			}
		});

		it('removes the old stamp when storage is full, so other tabs reading storage see a change', (): void => {
			localStorage.setItem(SIGN_OUT_STAMP_STORAGE_KEY, 'old');
			vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
				throw new DOMException('full', 'QuotaExceededError');
			});

			writeSignOutStamp('cookie');

			expect(localStorage.getItem(SIGN_OUT_STAMP_STORAGE_KEY)).toBeNull();
			expect(readSignOutStamp('cookie')).not.toBeNull();
			expect(readSignOutStamp('cookie')).not.toBe('old');
		});
	});

	describe('unrevoked refresh tokens', (): void => {
		it('lists, de-duplicates and removes them', (): void => {
			expect(readUnrevokedRefreshTokens()).toEqual([]);

			expect(addUnrevokedRefreshToken('old-1', 'cookie')).toBe(true);
			addUnrevokedRefreshToken('old-2', 'cookie');
			addUnrevokedRefreshToken('old-1', 'cookie');

			expect(readUnrevokedRefreshTokens().sort()).toEqual(['old-1', 'old-2']);

			removeUnrevokedRefreshToken('old-2');
			expect(readUnrevokedRefreshTokens()).toEqual(['old-1']);

			removeUnrevokedRefreshToken('old-1');
			expect(readUnrevokedRefreshTokens()).toEqual([]);
		});

		it('lists the entries of one transport, counting one without a transport as a cookie-transport entry', (): void => {
			addUnrevokedRefreshToken('framed', 'storage');
			addUnrevokedRefreshToken('top-level', 'cookie');
			localStorage.setItem(`${UNREVOKED_REFRESH_TOKEN_STORAGE_KEY_PREFIX}earlier`, '1');

			expect(readUnrevokedRefreshTokens('storage')).toEqual(['framed']);
			expect(readUnrevokedRefreshTokens('cookie').sort()).toEqual(['earlier', 'top-level']);
			expect(readUnrevokedRefreshTokens().sort()).toEqual(['earlier', 'framed', 'top-level']);

			['framed', 'top-level', 'earlier'].forEach((token) => removeUnrevokedRefreshToken(token));
		});

		const jwt = (exp: number): string => `${btoa(JSON.stringify({ alg: 'HS256' }))}.${btoa(JSON.stringify({ exp }))}.signature`;

		it('drops none by count, so no session is left unrevoked', (): void => {
			for (let i = 0; i < 15; i++) addUnrevokedRefreshToken(`old-${i}`, 'cookie');

			const tokens = readUnrevokedRefreshTokens();

			expect(tokens).toHaveLength(15);
			expect(tokens).toContain('old-0');
		});

		// Each token has a key of its own: no tab rewrites a shared list another tab changed meanwhile
		it('keeps a token another tab added while this tab removes its own', (): void => {
			addUnrevokedRefreshToken('tab-a', 'cookie');

			// Another tab of the same framed admin lists its token meanwhile
			localStorage.setItem(`${UNREVOKED_REFRESH_TOKEN_STORAGE_KEY_PREFIX}tab-b`, '1');

			removeUnrevokedRefreshToken('tab-a');

			expect(readUnrevokedRefreshTokens()).toEqual(['tab-b']);
		});

		it('keeps the tokens of each ingress installation apart', (): void => {
			addUnrevokedRefreshToken('top-level', 'cookie');

			window.history.replaceState(null, '', '/api/hassio_ingress/first/devices');
			addUnrevokedRefreshToken('first', 'cookie');

			window.history.replaceState(null, '', '/api/hassio_ingress/second/devices');
			expect(readUnrevokedRefreshTokens()).toEqual([]);

			window.history.replaceState(null, '', '/api/hassio_ingress/first/');
			expect(readUnrevokedRefreshTokens()).toEqual(['first']);

			window.history.replaceState(null, '', '/');
			expect(readUnrevokedRefreshTokens()).toEqual(['top-level']);
		});

		it('holds a token in memory when storage refuses the write', (): void => {
			vi.spyOn(Storage.prototype, 'setItem').mockImplementation((): void => {
				throw new DOMException('Quota exceeded', 'QuotaExceededError');
			});

			expect(addUnrevokedRefreshToken('in-memory', 'cookie')).toBe(false);

			expect(readUnrevokedRefreshTokens()).toEqual(['in-memory']);

			vi.restoreAllMocks();
			removeUnrevokedRefreshToken('in-memory');

			expect(readUnrevokedRefreshTokens()).toEqual([]);
		});

		it('drops expired tokens, which cannot bring their session back', (): void => {
			const expired = jwt(Math.floor(Date.now() / 1000) - 60);
			const valid = jwt(Math.floor(Date.now() / 1000) + 3600);

			addUnrevokedRefreshToken(expired, 'cookie');
			addUnrevokedRefreshToken(valid, 'cookie');

			expect(readUnrevokedRefreshTokens()).toEqual([valid]);
		});
	});

	describe('request credentials', (): void => {
		it('omits cookies for body-token requests of a frame outside ingress', (): void => {
			expect(sessionRequestCredentials('storage')).toEqual({ credentials: 'omit' });
			expect(sessionRequestCredentials('cookie')).toEqual({});
		});

		// Home Assistant authenticates ingress requests with its own session cookie
		it('keeps cookies behind Home Assistant ingress', (): void => {
			window.history.replaceState(null, '', '/api/hassio_ingress/abc123/devices');

			expect(sessionRequestCredentials('storage')).toEqual({});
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
