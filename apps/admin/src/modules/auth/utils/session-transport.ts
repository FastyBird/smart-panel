import { jwtDecode } from 'jwt-decode';

import { resolveIngressBase } from '../../../common/utils/ingress.utils';
import {
	LEGACY_ACCESS_TOKEN_COOKIE_NAME,
	LEGACY_REFRESH_TOKEN_COOKIE_NAME,
	PENDING_LOGOUT_COOKIE_NAME,
	PENDING_LOGOUT_STORAGE_KEY,
	PENDING_STORAGE_LOGOUT_STORAGE_KEY,
	REFRESH_TOKEN_STORAGE_KEY,
	SESSION_LOCK_LEASE_STORAGE_KEY,
	SESSION_LOCK_NAME,
	SIGN_OUT_STAMP_CHANNEL_PREFIX,
	SIGN_OUT_STAMP_STORAGE_KEY,
	STORAGE_SIGN_OUT_STAMP_STORAGE_KEY,
	UNREVOKED_REFRESH_TOKEN_STORAGE_KEY_PREFIX,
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

const safeReadCookie = (name: string): string | null => {
	try {
		return readCookie(name);
	} catch {
		return null;
	}
};

const removeCookie = (name: string): void => {
	try {
		if (readCookie(name) !== null) {
			document.cookie = `${name}=; Max-Age=0; Path=/`;
		}
	} catch {
		// Cookies are unavailable: there is nothing to delete either
	}
};

/**
 * The fetch credentials mode of the auth requests that carry a refresh token in the body (storage transport). A frame
 * served from the backend's own origin would otherwise send the top-level admin's refresh cookie along, and the backend
 * clears that cookie on a sign-out or rotation: signing out the frame would sign the top-level admin out too. Requests
 * through Home Assistant ingress keep their cookies, which carry the ingress session; the refresh cookie's path never
 * matches there.
 */
export const sessionRequestCredentials = (transport: SessionTransport): { credentials?: RequestCredentials } =>
	transport === 'storage' && resolveIngressBase(window.location.pathname) === '' ? { credentials: 'omit' } : {};

/**
 * Every Smart Panel behind Home Assistant ingress shares Home Assistant's origin, and so its `localStorage`; the ingress
 * path tells the installations apart. Outside ingress the origin already does.
 */
const scopedKey = (key: string): string => {
	const ingressBase = resolveIngressBase(window.location.pathname);

	return ingressBase === '' ? key : `${key}:${ingressBase}`;
};

/**
 * Storage can be unavailable (blocked site data, private mode) or refuse a write (quota). A value it cannot keep is held
 * in memory instead, so the session still works for as long as the page stays open; it is lost on a reload. A removal it
 * refuses leaves a `null` tombstone, so the stale stored value does not come back for this page.
 */
const memoryFallback = new Map<string, string | null>();

const readItem = (key: string): string | null => {
	if (memoryFallback.has(key)) {
		return memoryFallback.get(key) ?? null;
	}

	try {
		const value = window.localStorage.getItem(key);

		return value !== null && value !== '' ? value : null;
	} catch {
		return null;
	}
};

/** Resolves whether storage kept the value; when it did not, it is held in memory for this page only. */
const writeItem = (key: string, value: string): boolean => {
	try {
		window.localStorage.setItem(key, value);
		memoryFallback.delete(key);

		return true;
	} catch {
		memoryFallback.set(key, value);

		return false;
	}
};

const removeItem = (key: string, expected?: string): void => {
	if (typeof expected !== 'undefined' && readItem(key) !== expected) {
		return;
	}

	try {
		window.localStorage.removeItem(key);
		memoryFallback.delete(key);
	} catch {
		memoryFallback.set(key, null);
	}
};

/** Scoped like the storage keys: installations behind Home Assistant ingress share an origin, not their sessions. */
export const sessionLockName = (): string => scopedKey(SESSION_LOCK_NAME);

export const sessionLockLeaseStorageKey = (): string => scopedKey(SESSION_LOCK_LEASE_STORAGE_KEY);

export const refreshTokenStorageKey = (): string => scopedKey(REFRESH_TOKEN_STORAGE_KEY);

/**
 * After a refused write this page holds its refresh token in memory, and the shared key is emptied (see
 * `writeStoredRefreshToken`). Another tab that stores a token there afterwards has the newer session: this page drops
 * its in-memory token for it, so the old one is neither presented nor written back over the new one.
 */
const reconcileRefreshTokenFallback = (key: string): void => {
	if ((memoryFallback.get(key) ?? null) === null) {
		return;
	}

	try {
		const stored = window.localStorage.getItem(key);

		if (stored !== null && stored !== '') {
			memoryFallback.delete(key);
		}
	} catch {
		// Storage is unavailable: the in-memory token is all there is
	}
};

if (typeof window !== 'undefined') {
	// Another tab changed the stored refresh token (a sign-in, rotation or sign-out): this page's in-memory copy is stale
	window.addEventListener('storage', (event: StorageEvent): void => {
		const key = refreshTokenStorageKey();

		if ((event.key === key || event.key === null) && (memoryFallback.get(key) ?? null) !== null) {
			memoryFallback.delete(key);
		}
	});
}

export const readStoredRefreshToken = (): string | null => {
	const key = refreshTokenStorageKey();

	reconcileRefreshTokenFallback(key);

	return readItem(key);
};

/**
 * Stores a rotated refresh token. When storage refuses the write (quota) the new token lives in memory only, so the spent
 * one is removed from storage: after a reload it must not be presented, as the backend would take it for token reuse
 * and revoke the session.
 */
export const writeStoredRefreshToken = (token: string): void => {
	const key = refreshTokenStorageKey();

	if (writeItem(key, token)) {
		return;
	}

	try {
		window.localStorage.removeItem(key);
	} catch {
		// Storage is unavailable as a whole, so it holds no spent token either
	}
};

/**
 * Removes the stored refresh token. With `expected`, only when the key still holds that token: another tab of the same
 * framed admin may have rotated it meanwhile, and its newer token must survive this tab's failure.
 */
export const removeStoredRefreshToken = (expected?: string): void => removeItem(refreshTokenStorageKey(), expected);

// Stands for the HttpOnly refresh cookie in the pending sign-out marker; a refresh token is a JWT and never equals it
const PENDING_LOGOUT_COOKIE = 'cookie';

// Long enough to outlive the refresh cookie it holds back; the marker is dropped as soon as a sign-out is confirmed
const PENDING_LOGOUT_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 90;

export const pendingLogoutStorageKey = (transport: SessionTransport): string =>
	transport === 'storage' ? scopedKey(PENDING_STORAGE_LOGOUT_STORAGE_KEY) : PENDING_LOGOUT_STORAGE_KEY;

/**
 * A sign-out the backend has not confirmed yet. Until it does, the session must not come back by itself: nothing is
 * refreshed, and the sign-out is sent again on the next page load and before the next sign-in. Holds the refresh token
 * to revoke (storage transport), or `null` for the HttpOnly cookie the browser sends along. Each transport keeps its own
 * marker: a same-origin frame and the top-level admin share `localStorage`, not their sessions.
 */
export interface IPendingLogout {
	token: string | null;
}

export const readPendingLogout = (transport: SessionTransport): IPendingLogout | null => {
	let value = readItem(pendingLogoutStorageKey(transport));

	if (value === null && transport === 'cookie') {
		value = safeReadCookie(PENDING_LOGOUT_COOKIE_NAME);
	}

	if (value === null) {
		return null;
	}

	return { token: value === PENDING_LOGOUT_COOKIE ? null : value };
};

export const writePendingLogout = (transport: SessionTransport, token: string | null): void => {
	const key = pendingLogoutStorageKey(transport);
	const persisted = writeItem(key, token ?? PENDING_LOGOUT_COOKIE);

	// Without `localStorage` a reload would forget the marker and restore the session from the refresh cookie
	if (!persisted && token === null) {
		try {
			document.cookie =
				`${PENDING_LOGOUT_COOKIE_NAME}=${PENDING_LOGOUT_COOKIE}; Max-Age=${PENDING_LOGOUT_COOKIE_MAX_AGE_SECONDS}; ` + 'Path=/; SameSite=Strict';
		} catch {
			// Cookies are unavailable too: the marker lives in memory for this page only
		}

		// The cookie holds the marker for every tab, and another tab confirming the sign-out deletes it: a copy kept in
		// memory would outlive that and send this sign-out again, over a newer session
		if (safeReadCookie(PENDING_LOGOUT_COOKIE_NAME) === PENDING_LOGOUT_COOKIE) {
			memoryFallback.delete(key);
		}
	}
};

/**
 * Drops the pending sign-out marker. With `token`, only the marker of that sign-out: a later sign-out of another session
 * may have replaced it, and that one is still unconfirmed.
 */
export const clearPendingLogout = (transport: SessionTransport, token?: string | null): void => {
	const expected = typeof token === 'undefined' ? undefined : (token ?? PENDING_LOGOUT_COOKIE);

	removeItem(pendingLogoutStorageKey(transport), expected);

	if (transport === 'cookie' && (typeof expected === 'undefined' || expected === PENDING_LOGOUT_COOKIE)) {
		removeCookie(PENDING_LOGOUT_COOKIE_NAME);
	}
};

export const signOutStampStorageKey = (transport: SessionTransport): string =>
	transport === 'storage' ? scopedKey(STORAGE_SIGN_OUT_STAMP_STORAGE_KEY) : SIGN_OUT_STAMP_STORAGE_KEY;

/**
 * Another tab's sign-out stamp that arrived over the broadcast channel, per stamp key. Storage can refuse the stamp (blocked
 * site data, quota), and then it reaches no other tab through storage; the broadcast still does.
 */
const broadcastStamps = new Map<string, string>();

const stampChannels = new Map<string, BroadcastChannel>();

/** The channel of a stamp key, opened once per page; `null` when the browser has no `BroadcastChannel`. */
const stampChannel = (key: string): BroadcastChannel | null => {
	const open = stampChannels.get(key);

	if (typeof open !== 'undefined') {
		return open;
	}

	if (typeof BroadcastChannel === 'undefined') {
		return null;
	}

	try {
		const channel = new BroadcastChannel(`${SIGN_OUT_STAMP_CHANNEL_PREFIX}${key}`);

		channel.onmessage = (event: MessageEvent): void => {
			if (typeof event.data === 'string' && event.data !== '') {
				broadcastStamps.set(key, event.data);
			}
		};

		stampChannels.set(key, channel);

		return channel;
	} catch {
		return null;
	}
};

/** Closes the broadcast channels and forgets the stamps they brought; for tests, which open many pages in one. */
export const closeSignOutStampChannels = (): void => {
	for (const channel of stampChannels.values()) {
		channel.close();
	}

	stampChannels.clear();
	broadcastStamps.clear();
};

/**
 * The stamp of the latest sign-out, or `null` when none was recorded. A restore compares it with the stamp it started
 * with: the pending marker alone is gone once the sign-out is confirmed, possibly before the restore looks at it. A stamp
 * another tab broadcast is part of the value, so it changes whenever storage or the broadcast brings a new sign-out. The
 * first read opens the channel, so a restore listens from the moment it takes its stamp.
 */
export const readSignOutStamp = (transport: SessionTransport): string | null => {
	const key = signOutStampStorageKey(transport);

	stampChannel(key);

	const stored = readItem(key);
	const broadcast = broadcastStamps.get(key);

	return typeof broadcast === 'undefined' ? stored : `${stored ?? ''}#${broadcast}`;
};

/**
 * Records a sign-out for the restores running in other tabs. A new value every time, kept in storage and broadcast to the
 * other tabs of this origin. When storage refuses it, the old stamp is removed where it can be (a full storage still
 * removes), so a tab reading storage sees a change; the broadcast covers a storage that is blocked outright. Without
 * storage and without `BroadcastChannel`, only this page knows, which its session generation already covers.
 */
export const writeSignOutStamp = (transport: SessionTransport): void => {
	const key = signOutStampStorageKey(transport);
	const stamp = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

	if (!writeItem(key, stamp)) {
		try {
			window.localStorage.removeItem(key);
		} catch {
			// Storage is unavailable to every tab alike: the broadcast is all that is left
		}
	}

	try {
		stampChannel(key)?.postMessage(stamp);
	} catch {
		// A closed or failing channel: the stored stamp is all other tabs get
	}
};

/**
 * An expired refresh token cannot bring its session back, so there is nothing left to revoke. Tokens are dropped by
 * expiry, never by count: a token dropped while still valid would leave its session unrevoked. A token that does not
 * decode is kept; the backend confirms its sign-out as soon as it is reached.
 */
const isExpiredToken = (token: string): boolean => {
	try {
		const { exp } = jwtDecode<{ exp?: number }>(token);

		return typeof exp === 'number' && exp * 1000 <= Date.now();
	} catch {
		return false;
	}
};

/** Every key storage and the in-memory fallback hold, without the ones a refused removal left as tombstones. */
const listKeys = (): string[] => {
	const keys = new Set<string>(memoryFallback.keys());

	try {
		for (let index = 0; index < window.localStorage.length; index++) {
			const key = window.localStorage.key(index);

			if (key !== null) keys.add(key);
		}
	} catch {
		// Storage is unavailable: only the in-memory fallback is left
	}

	return [...keys].filter((key) => readItem(key) !== null);
};

const unrevokedRefreshTokenKey = (token: string): string => scopedKey(`${UNREVOKED_REFRESH_TOKEN_STORAGE_KEY_PREFIX}${token}`);

/** The token an unrevoked-token key of this installation holds, or `null` for any other key. */
const unrevokedRefreshTokenOf = (key: string): string | null => {
	if (!key.startsWith(UNREVOKED_REFRESH_TOKEN_STORAGE_KEY_PREFIX)) {
		return null;
	}

	const ingressBase = resolveIngressBase(window.location.pathname);
	const suffix = ingressBase === '' ? '' : `:${ingressBase}`;

	if (!key.endsWith(suffix)) {
		return null;
	}

	const token = key.slice(UNREVOKED_REFRESH_TOKEN_STORAGE_KEY_PREFIX.length, key.length - suffix.length);

	// A refresh token is a JWT and never holds a `:`; a key that leaves one belongs to another ingress installation
	return token !== '' && !token.includes(':') ? token : null;
};

/**
 * Refresh tokens of storage-transport sessions whose sign-out the backend never confirmed before a new sign-in replaced
 * the pending marker, or of a sign-in that completed after a sign-out. They are revoked again until the backend confirms
 * it or they expire; an expired one is dropped here. Each entry records the transport that wrote it: a cookie-transport
 * one may still be held by the refresh cookie and holds that session back, a storage-transport one (a framed admin
 * sharing this storage) holds back none. With `transport`, only the entries of that transport are listed; an entry an
 * earlier version wrote without one counts as a cookie-transport entry.
 */
export const readUnrevokedRefreshTokens = (transport?: SessionTransport): string[] => {
	const tokens: string[] = [];

	for (const key of listKeys()) {
		const token = unrevokedRefreshTokenOf(key);

		if (token === null) {
			continue;
		}

		if (isExpiredToken(token)) {
			removeItem(key);
		} else if (typeof transport === 'undefined' || (readItem(key) === 'storage' ? 'storage' : 'cookie') === transport) {
			tokens.push(token);
		}
	}

	return tokens;
};

/** Resolves whether storage kept the entry; when it did not, a reload forgets it. */
export const addUnrevokedRefreshToken = (token: string, transport: SessionTransport): boolean =>
	writeItem(unrevokedRefreshTokenKey(token), transport);

export const removeUnrevokedRefreshToken = (token: string): void => {
	removeItem(unrevokedRefreshTokenKey(token));
};

/**
 * The refresh token an earlier admin version kept in a script-readable cookie. It is read, not removed: the cookie stays
 * until the backend has answered the refresh that moves the session over (see `removeLegacySessionCookies`).
 */
export const readLegacyRefreshToken = (): string | null => safeReadCookie(LEGACY_REFRESH_TOKEN_COOKIE_NAME);

/**
 * Deletes the script-readable token cookies of earlier admin versions. The access token cookie is of no use any more and
 * always goes; with `keepRefreshToken`, the refresh token cookie stays for a migration that has not been answered yet.
 */
export const removeLegacySessionCookies = (options?: { keepRefreshToken?: boolean }): void => {
	const names =
		options?.keepRefreshToken === true ? [LEGACY_ACCESS_TOKEN_COOKIE_NAME] : [LEGACY_ACCESS_TOKEN_COOKIE_NAME, LEGACY_REFRESH_TOKEN_COOKIE_NAME];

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
