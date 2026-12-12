import { resolveIngressBase } from '../../../common/utils/ingress.utils';
import {
	LEGACY_ACCESS_TOKEN_COOKIE_NAME,
	LEGACY_REFRESH_TOKEN_COOKIE_NAME,
	PENDING_LOGOUT_STORAGE_KEY,
	REFRESH_TOKEN_STORAGE_KEY,
} from '../auth.constants';

/**
 * How the admin keeps its refresh token between page loads:
 * - `cookie`: the backend sets it as an `HttpOnly` cookie scoped to the auth endpoints; scripts never see it.
 * - `storage`: the admin inside a frame keeps it in `localStorage`. A cross-site frame gets no cookies over plain HTTP, in
 *   Safari or with third-party cookies off, and behind Home Assistant ingress the cookie path does not match. Browsers
 *   partition a third-party frame's storage by the top-level site.
 */
export type SessionTransport = 'cookie' | 'storage';

const isFramed = (): boolean => {
	try {
		return window.self !== window.top;
	} catch {
		// Reading `window.top` never throws for this comparison, but a frame is the safe answer if a browser does
		return true;
	}
};

export const resolveSessionTransport = (): SessionTransport =>
	isFramed() || resolveIngressBase(window.location.pathname) !== '' ? 'storage' : 'cookie';

/**
 * Storage can be unavailable (blocked site data, private mode) or refuse a write (quota). A value it cannot keep is held
 * in memory instead, so the session still works for as long as the page stays open; it is lost on a reload.
 */
const memoryFallback = new Map<string, string>();

const readItem = (key: string): string | null => {
	const remembered = memoryFallback.get(key);

	if (typeof remembered !== 'undefined') {
		return remembered;
	}

	try {
		const value = window.localStorage.getItem(key);

		return value !== null && value !== '' ? value : null;
	} catch {
		return null;
	}
};

const writeItem = (key: string, value: string): void => {
	try {
		window.localStorage.setItem(key, value);
		memoryFallback.delete(key);
	} catch {
		memoryFallback.set(key, value);
	}
};

const removeItem = (key: string, expected?: string): void => {
	if (typeof expected !== 'undefined' && readItem(key) !== expected) {
		return;
	}

	memoryFallback.delete(key);

	try {
		window.localStorage.removeItem(key);
	} catch {
		// See above
	}
};

export const readStoredRefreshToken = (): string | null => readItem(REFRESH_TOKEN_STORAGE_KEY);

export const writeStoredRefreshToken = (token: string): void => writeItem(REFRESH_TOKEN_STORAGE_KEY, token);

/**
 * Removes the stored refresh token. With `expected`, only when the key still holds that token: another tab of the same
 * framed admin may have rotated it meanwhile, and its newer token must survive this tab's failure.
 */
export const removeStoredRefreshToken = (expected?: string): void => removeItem(REFRESH_TOKEN_STORAGE_KEY, expected);

// Stands for the HttpOnly refresh cookie in the pending sign-out marker; a refresh token is a JWT and never equals it
const PENDING_LOGOUT_COOKIE = 'cookie';

/**
 * A sign-out the backend has not confirmed yet. Until it does, the session must not come back by itself: nothing is
 * refreshed, and the sign-out is sent again on the next page load and before the next sign-in. Holds the refresh token
 * to revoke (storage transport), or `null` for the HttpOnly cookie the browser sends along.
 */
export interface IPendingLogout {
	token: string | null;
}

export const readPendingLogout = (): IPendingLogout | null => {
	const value = readItem(PENDING_LOGOUT_STORAGE_KEY);

	if (value === null) {
		return null;
	}

	return { token: value === PENDING_LOGOUT_COOKIE ? null : value };
};

export const writePendingLogout = (token: string | null): void => writeItem(PENDING_LOGOUT_STORAGE_KEY, token ?? PENDING_LOGOUT_COOKIE);

/**
 * Drops the pending sign-out marker. With `token`, only the marker of that sign-out: a later sign-out of another session
 * may have replaced it, and that one is still unconfirmed.
 */
export const clearPendingLogout = (token?: string | null): void =>
	removeItem(PENDING_LOGOUT_STORAGE_KEY, typeof token === 'undefined' ? undefined : (token ?? PENDING_LOGOUT_COOKIE));

const readCookie = (name: string): string | null => {
	for (const part of document.cookie.split(';')) {
		const separator = part.indexOf('=');

		if (separator === -1 || part.slice(0, separator).trim() !== name) {
			continue;
		}

		const raw = part.slice(separator + 1).trim();

		try {
			const value = decodeURIComponent(raw);

			return value !== '' ? value : null;
		} catch {
			return null;
		}
	}

	return null;
};

/**
 * The refresh token an earlier admin version kept in a script-readable cookie. It is read, not removed: the cookie stays
 * until the backend has answered the refresh that moves the session over (see `removeLegacySessionCookies`).
 */
export const readLegacyRefreshToken = (): string | null => {
	try {
		return readCookie(LEGACY_REFRESH_TOKEN_COOKIE_NAME);
	} catch {
		return null;
	}
};

/**
 * Deletes the script-readable token cookies of earlier admin versions. The access token cookie is of no use any more and
 * always goes; with `keepRefreshToken`, the refresh token cookie stays for a migration that has not been answered yet.
 */
export const removeLegacySessionCookies = (options?: { keepRefreshToken?: boolean }): void => {
	const names = options?.keepRefreshToken === true ? [LEGACY_ACCESS_TOKEN_COOKIE_NAME] : [LEGACY_ACCESS_TOKEN_COOKIE_NAME, LEGACY_REFRESH_TOKEN_COOKIE_NAME];

	try {
		for (const name of names) {
			if (readCookie(name) !== null) {
				// Earlier versions wrote them on path `/` without a domain
				document.cookie = `${name}=; Max-Age=0; Path=/`;
			}
		}
	} catch {
		// Cookies are unavailable: there is nothing to delete either
	}
};
