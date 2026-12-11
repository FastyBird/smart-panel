import { resolveIngressBase } from '../../../common/utils/ingress.utils';
import { LEGACY_ACCESS_TOKEN_COOKIE_NAME, LEGACY_REFRESH_TOKEN_COOKIE_NAME, REFRESH_TOKEN_STORAGE_KEY } from '../auth.constants';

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

// Storage can be unavailable (blocked site data, private mode); the session then lasts only as long as the page.

export const readStoredRefreshToken = (): string | null => {
	try {
		const value = window.localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY);

		return value !== null && value !== '' ? value : null;
	} catch {
		return null;
	}
};

export const writeStoredRefreshToken = (token: string): void => {
	try {
		window.localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, token);
	} catch {
		// See above
	}
};

/**
 * Removes the stored refresh token. With `expected`, only when the key still holds that token: another tab of the same
 * framed admin may have rotated it meanwhile, and its newer token must survive this tab's failure.
 */
export const removeStoredRefreshToken = (expected?: string): void => {
	try {
		if (typeof expected === 'undefined' || window.localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY) === expected) {
			window.localStorage.removeItem(REFRESH_TOKEN_STORAGE_KEY);
		}
	} catch {
		// See above
	}
};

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
 * Takes the refresh token out of the script-readable cookies of earlier admin versions and deletes both cookies, so
 * neither token is left at rest where scripts can read it. Returns the legacy refresh token, if there was one.
 */
export const takeLegacySessionCookies = (): string | null => {
	let refreshToken: string | null = null;

	try {
		refreshToken = readCookie(LEGACY_REFRESH_TOKEN_COOKIE_NAME);

		for (const name of [LEGACY_ACCESS_TOKEN_COOKIE_NAME, LEGACY_REFRESH_TOKEN_COOKIE_NAME]) {
			if (readCookie(name) !== null) {
				// Earlier versions wrote them on path `/` without a domain
				document.cookie = `${name}=; Max-Age=0; Path=/`;
			}
		}
	} catch {
		return null;
	}

	return refreshToken;
};
