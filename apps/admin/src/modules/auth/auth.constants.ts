export const AUTH_MODULE_PREFIX = 'auth';

export const AUTH_MODULE_NAME = 'auth-module';

export enum AccessTokenType {
	BEARER = 'Bearer',
}

// Every request behind an expired token waits for the refresh, so its callers give up sooner than the default request limit.
// The refresh request itself keeps the default limit, so a late answer with the rotated tokens is still saved.
export const SESSION_REFRESH_TIMEOUT_MS = 10_000;

export const ACCESS_TOKEN_COOKIE_NAME = 'token';

export const REFRESH_TOKEN_COOKIE_NAME = 'refresh_token';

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
