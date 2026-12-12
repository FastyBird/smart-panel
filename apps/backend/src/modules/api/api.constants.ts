import { StorageFieldType, StorageMeasurementSchema } from '../storage/storage.types';

export const API_MODULE_PREFIX = 'api';

export const API_MODULE_NAME = 'api-module';

/** Comma-separated IPs/CIDRs allowed to hand the backend forwarded-identity headers. */
export const TRUSTED_PROXIES_ENV_KEY = 'FB_TRUSTED_PROXIES';

/** `TrustedProxyRegistryService` source id for the `FB_TRUSTED_PROXIES` env contribution. */
export const ENV_TRUSTED_PROXY_SOURCE_ID = 'env';

/**
 * Comma-separated browser origins (`scheme://host[:port]`) allowed to call the
 * HTTP API and the websocket gateway cross-origin. Unset means same-origin only
 * (plus the Vite dev admin when `NODE_ENV=development`); `*` admits every origin.
 */
export const CORS_ORIGIN_ENV_KEY = 'FB_CORS_ORIGIN';

/**
 * Comma- or space-separated origins (`scheme://host[:port]`) allowed to show the admin inside a frame, such as a
 * Home Assistant dashboard. Unset or empty means only the admin itself (`frame-ancestors 'self'`). Setting it also
 * enables the framed admin's storage session transport (`X-FB-Session-Transport: storage`).
 */
export const ADMIN_FRAME_ANCESTORS_ENV_KEY = 'FB_ADMIN_FRAME_ANCESTORS';

/** Port the Vite dev admin listens on when `FB_ADMIN_PORT` is unset (see `apps/admin/vite.config.ts`). */
export const DEV_ADMIN_DEFAULT_PORT = 3003;

/** Methods a listed cross-origin client may use; the API needs more than the `@fastify/cors` default `GET,HEAD,POST`. */
export const CORS_ALLOWED_METHODS = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'];

export const ApiStatsStorageSchema: StorageMeasurementSchema = {
	measurement: 'api_minute',
	fields: {
		count: StorageFieldType.FLOAT,
		errors: StorageFieldType.FLOAT,
		p95_ms: StorageFieldType.FLOAT,
		avg_ms: StorageFieldType.FLOAT,
	},
	tags: ['route', '_all'],
};
