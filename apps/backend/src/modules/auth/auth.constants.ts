import { API_PREFIX, MODULES_PREFIX } from '../../app.constants';

export const AUTH_MODULE_PREFIX = 'auth';

export const AUTH_MODULE_NAME = 'auth-module';

export const AUTH_MODULE_API_TAG_NAME = 'Auth module';

export const AUTH_MODULE_API_TAG_DESCRIPTION =
	'Endpoints related to user authentication, including registration, login, token validation, and session management.';

export enum EventType {
	/** Internal: a token was revoked or deleted through the token API. Not sent to WebSocket clients. */
	TOKEN_REVOKED = 'AuthModule.Token.Revoked',
}

export enum TokenType {
	ACCESS = 'access',
	REFRESH = 'refresh',
	LONG_LIVE = 'long-live',
}

export enum TokenOwnerType {
	USER = 'user',
	DISPLAY = 'display',
	THIRD_PARTY = 'third_party',
	MCP = 'mcp',
}

export const ACCESS_TOKEN_TYPE = 'Bearer';

export const REFRESH_TOKEN_LIFETIME_SECONDS = 30 * 24 * 60 * 60;

export const REFRESH_TOKEN_REUSE_GRACE_MS = 60_000;

/**
 * Name of the `HttpOnly` cookie that carries the admin refresh token. It is only ever sent to the auth controller
 * (see {@link REFRESH_TOKEN_COOKIE_PATH}), so it never rides along with ordinary API or websocket requests.
 */
export const REFRESH_TOKEN_COOKIE_NAME = 'fb_refresh_token';

/** Path of the auth controller (`/api/v1/modules/auth/auth`); scopes the refresh token cookie to refresh and logout. */
export const REFRESH_TOKEN_COOKIE_PATH = `/${API_PREFIX}/v1/${MODULES_PREFIX}/${AUTH_MODULE_PREFIX}/auth`;

/**
 * Request header a browser client sends on login and refresh to keep the refresh token out of the cookie: the admin
 * running inside a cross-site frame, where cookies do not work. Honoured only with embedding enabled
 * (`FB_ADMIN_FRAME_ANCESTORS`) and an `Origin` the backend trusts; see `AuthSessionService.useStorageTransport`.
 */
export const SESSION_TRANSPORT_HEADER = 'x-fb-session-transport';

/** The only {@link SESSION_TRANSPORT_HEADER} value with a meaning: return the refresh token in the body only. */
export const SESSION_TRANSPORT_STORAGE = 'storage';
