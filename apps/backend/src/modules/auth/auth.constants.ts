export const AUTH_MODULE_PREFIX = 'auth';

export const AUTH_MODULE_NAME = 'auth-module';

export const AUTH_MODULE_API_TAG_NAME = 'Auth module';

export const AUTH_MODULE_API_TAG_DESCRIPTION =
	'Endpoints related to user authentication, including registration, login, token validation, and session management.';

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
