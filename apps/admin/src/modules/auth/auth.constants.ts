export const AUTH_MODULE_PREFIX = 'auth';

export const AUTH_MODULE_NAME = 'auth-module';

export enum AccessTokenType {
	BEARER = 'Bearer',
}

// Every request behind an expired token waits for the refresh, so its callers give up sooner than the default request limit.
// The refresh request itself keeps the default limit, so a late answer with the rotated tokens is still saved.
export const SESSION_REFRESH_TIMEOUT_MS = 10_000;

/**
 * Request header that asks the backend for the storage session transport: the refresh token comes back in the body
 * only and no cookie is set. Sent by the admin inside a frame (a cross-site embed or Home Assistant ingress), where the
 * `HttpOnly` refresh cookie cannot work. The backend honours it only with embedding enabled and a trusted origin.
 */
export const SESSION_TRANSPORT_HEADER = 'X-FB-Session-Transport';

export const SESSION_TRANSPORT_STORAGE = 'storage';

/**
 * `localStorage` key of the refresh token in the storage session transport. Browsers partition the storage of a
 * third-party frame by the top-level site, so only the admin framed by that site can read it.
 */
export const REFRESH_TOKEN_STORAGE_KEY = 'fb_session_refresh_token';

/**
 * `localStorage` key of a sign-out the backend has not confirmed yet. While it is set the session is not restored, and
 * the sign-out is sent again, so an unreachable backend cannot leave a shared device signed back in on the next load.
 */
export const PENDING_LOGOUT_STORAGE_KEY = 'fb_session_pending_logout';

/**
 * `localStorage` key of the pending sign-out of the storage session transport. Kept apart from the cookie transport's
 * marker: a same-origin frame and the top-level admin share `localStorage` but not their sessions.
 */
export const PENDING_STORAGE_LOGOUT_STORAGE_KEY = 'fb_session_pending_logout_storage';

/**
 * `localStorage` key of a stamp every sign-out writes anew. Unlike the pending sign-out marker it stays once the backend
 * confirms the sign-out, so a page load restoring the session meanwhile still sees that another tab signed out.
 */
export const SIGN_OUT_STAMP_STORAGE_KEY = 'fb_session_sign_out_stamp';

/** `localStorage` key of the sign-out stamp of the storage session transport, kept apart like its pending marker. */
export const STORAGE_SIGN_OUT_STAMP_STORAGE_KEY = 'fb_session_sign_out_stamp_storage';

/** `BroadcastChannel` name prefix of the sign-out stamp; the stamp's storage key completes it, ingress path included. */
export const SIGN_OUT_STAMP_CHANNEL_PREFIX = 'fb_session_sign_out_stamp_channel:';

/**
 * `localStorage` key prefix of refresh tokens of earlier storage-transport sessions whose sign-out the backend never
 * confirmed, once a new sign-in replaced them. They are revoked in the background and no longer hold back any session.
 * Each token has a key of its own, so tabs adding and removing tokens at the same time never overwrite each other.
 */
export const UNREVOKED_REFRESH_TOKEN_STORAGE_KEY_PREFIX = 'fb_session_unrevoked_refresh_token#';

/**
 * Web Locks name that serializes the requests changing the session (sign-in, refresh, sign-out) across the tabs of one
 * browser profile: their answers set and clear the shared refresh cookie, and one arriving late would otherwise undo a
 * newer one.
 */
export const SESSION_LOCK_NAME = 'fb_session_lock';

/**
 * `localStorage` key of the lease that stands in for the session lock where the Web Locks API is missing: it exists in
 * secure contexts only, and the admin is mostly opened over plain HTTP on a LAN address.
 */
export const SESSION_LOCK_LEASE_STORAGE_KEY = 'fb_session_lock_lease';

/**
 * Script-readable cookie that stands in for the cookie transport's pending sign-out marker when `localStorage` refuses
 * it, so a reload still does not restore the session from the HttpOnly refresh cookie.
 */
export const PENDING_LOGOUT_COOKIE_NAME = 'fb_session_pending_logout';

/**
 * Script-readable cookies earlier admin versions kept both tokens in. They are deleted on the first load, and the
 * refresh token is used once to move the session onto the current transport.
 */
export const LEGACY_ACCESS_TOKEN_COOKIE_NAME = 'token';

export const LEGACY_REFRESH_TOKEN_COOKIE_NAME = 'refresh_token';

export enum FormResult {
	NONE = 'none',
	WORKING = 'working',
	ERROR = 'error',
	OK = 'ok',
}

export type FormResultType = FormResult.NONE | FormResult.WORKING | FormResult.ERROR | FormResult.OK;

export enum Layout {
	DEFAULT = 'default',
	PHONE = 'phone',
}

export type LayoutType = Layout.DEFAULT | Layout.PHONE;

export const LOCK_SCREEN_STORAGE_KEY = 'fb_screen_locked';

export const RouteNames = {
	SIGN: 'auth_module-sign',
	SIGN_IN: 'auth_module-sign_in',
	SIGN_UP: 'auth_module-sign_up',
	SIGN_OUT: 'auth_module-sign_out',
	LOCK: 'auth_module-lock',
	LOCK_SCREEN: 'auth_module-lock_screen',
	PROFILE: 'auth_module-profile',
	PROFILE_GENERAL: 'auth_module-profile_general',
	PROFILE_SECURITY: 'auth_module-profile_security',
};
