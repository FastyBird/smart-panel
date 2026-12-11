import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { REFRESH_TOKEN_STORAGE_KEY } from '../auth.constants';

import {
	readStoredRefreshToken,
	removeStoredRefreshToken,
	resolveSessionTransport,
	takeLegacySessionCookies,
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

		it('survives storage that throws (blocked site data)', (): void => {
			vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
				throw new DOMException('denied', 'SecurityError');
			});
			vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
				throw new DOMException('denied', 'SecurityError');
			});

			expect(readStoredRefreshToken()).toBeNull();
			expect(() => writeStoredRefreshToken('stored-1')).not.toThrow();
			expect(() => removeStoredRefreshToken('stored-1')).not.toThrow();
		});
	});

	describe('takeLegacySessionCookies', (): void => {
		it('returns the legacy refresh token and deletes both legacy cookies, leaving others alone', (): void => {
			document.cookie = 'token=legacy-access; Path=/';
			document.cookie = 'refresh_token=legacy%2Erefresh; Path=/';
			document.cookie = 'other=keep; Path=/';

			expect(takeLegacySessionCookies()).toBe('legacy.refresh');
			expect(document.cookie).not.toContain('legacy');
			expect(document.cookie).toContain('other=keep');
		});

		it('deletes a lone legacy access token', (): void => {
			document.cookie = 'token=legacy-access; Path=/';

			expect(takeLegacySessionCookies()).toBeNull();
			expect(document.cookie).not.toContain('legacy');
		});

		it('does not mistake a cookie whose name only ends like a legacy one', (): void => {
			document.cookie = 'fb_refresh_token=not-ours; Path=/';

			expect(takeLegacySessionCookies()).toBeNull();
			expect(document.cookie).toContain('fb_refresh_token=not-ours');
		});
	});
});
