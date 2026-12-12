import { FastifyRequest } from 'fastify';
import { IncomingMessage } from 'node:http';

import { Injectable } from '@nestjs/common';
import { ConfigService as NestConfigService } from '@nestjs/config';

import { createExtensionLogger } from '../../../common/logger';
import { getEnvValue } from '../../../common/utils/config.utils';
import { API_MODULE_NAME, CORS_ORIGIN_ENV_KEY, DEV_ADMIN_DEFAULT_PORT } from '../api.constants';
import {
	NULL_ORIGIN,
	WILDCARD_ORIGIN,
	buildOrigin,
	normalizeOrigin,
	parseAllowedOriginEntry,
} from '../utils/origin.utils';

import { ClientAddressService } from './client-address.service';

export type OriginRequest = FastifyRequest | IncomingMessage;

export interface AllowedOriginContext {
	/** Request path without the query string, e.g. `/api/v1/modules/mcp`. */
	path: string;
}

/**
 * One contributor of extra allowed origins, e.g. the remote-access module's
 * own public URLs or the MCP module's `allowed_origins`. `origins()` is read
 * live on every cross-origin check (never snapshotted), so it must stay
 * synchronous and cheap; it may scope its answer by request path. Entries
 * are normalised before matching; invalid ones are ignored.
 */
export interface AllowedOriginSource {
	/** Stable id for this contributor; re-registering the same id replaces it. */
	id: string;
	origins: (context: AllowedOriginContext) => readonly string[];
}

/**
 * Decides whether a browser `Origin` may talk to this backend, for the HTTP
 * CORS layer, the websocket handshake and any later `Origin` check (admin
 * session endpoints, frame-ancestors).
 *
 * An origin is allowed when it is:
 * - absent (no `Origin` header: the panel app, curl, server-to-server),
 * - the origin the request itself was served under (same-origin), rebuilt
 *   from `Host`, or `X-Forwarded-Host`/`X-Forwarded-Proto` when the peer is a
 *   trusted proxy (`ClientAddressService`),
 * - listed in `FB_CORS_ORIGIN` (or, when unset and `NODE_ENV=development`, the
 *   Vite dev admin on `localhost`/`127.0.0.1`/`[::1]` and `FB_ADMIN_PORT`),
 * - contributed by a registered `AllowedOriginSource`.
 *
 * Matching is exact on the WHATWG-normalised `scheme://host[:port]`; `null`
 * matches only a literal `null` entry, and `*` turns the check off.
 */
@Injectable()
export class AllowedOriginService {
	private readonly logger = createExtensionLogger(API_MODULE_NAME, 'AllowedOriginService');

	private readonly sources = new Map<string, AllowedOriginSource>();

	private configured: { origins: Set<string>; wildcard: boolean } | null = null;

	constructor(
		private readonly nestConfigService: NestConfigService,
		private readonly clientAddressService: ClientAddressService,
	) {}

	register(source: AllowedOriginSource): void {
		this.sources.set(source.id, source);
	}

	unregister(id: string): void {
		this.sources.delete(id);
	}

	/**
	 * The statically configured allowlist (`FB_CORS_ORIGIN`, or the development
	 * default), normalised. Does not include same-origin or source contributions.
	 */
	getConfiguredOrigins(): string[] {
		return [...this.getConfigured().origins];
	}

	/** `true` when `FB_CORS_ORIGIN` contains `*`, i.e. every origin is admitted. */
	allowsAnyOrigin(): boolean {
		return this.getConfigured().wildcard;
	}

	/**
	 * The origin this request was served under (scheme from the trusted-proxy
	 * aware `secure` flag, host from `Host`/trusted `X-Forwarded-Host`).
	 * `null` when the host header is missing or malformed.
	 */
	getRequestOrigin(request: OriginRequest): string | null {
		const host = this.clientAddressService.resolveHost(request);

		if (host === null) {
			return null;
		}

		return buildOrigin(this.clientAddressService.resolve(request).secure ? 'https' : 'http', host);
	}

	/**
	 * Whether a request carrying `origin` (the raw `Origin` header value) may
	 * be served cross-origin. An absent or empty header is allowed: it is not a
	 * cross-origin browser request. A repeated header (array) is refused.
	 */
	isAllowedOrigin(origin: string | string[] | null | undefined, request: OriginRequest): boolean {
		if (origin === undefined || origin === null || origin === '') {
			return true;
		}

		if (Array.isArray(origin)) {
			return false;
		}

		const configured = this.getConfigured();

		if (configured.wildcard) {
			return true;
		}

		if (origin === NULL_ORIGIN) {
			return configured.origins.has(NULL_ORIGIN);
		}

		const normalized = normalizeOrigin(origin);

		if (normalized === null) {
			return false;
		}

		if (configured.origins.has(normalized)) {
			return true;
		}

		if (this.isSameOrigin(normalized, request)) {
			return true;
		}

		return this.isContributed(normalized, request);
	}

	/**
	 * Stricter check for credential decisions, such as the cookie-authenticated session endpoints and the session
	 * transport choice: the `Origin` header must be present and be the request's own origin, an `FB_CORS_ORIGIN`
	 * entry or a contributed origin. A `*` entry does not count (it opens CORS, never ambient credentials), and
	 * neither does `null` (an opaque origin is never a trusted admin).
	 */
	isTrustedOrigin(origin: string | string[] | null | undefined, request: OriginRequest): boolean {
		if (typeof origin !== 'string' || origin === '' || origin === NULL_ORIGIN) {
			return false;
		}

		const normalized = normalizeOrigin(origin);

		if (normalized === null) {
			return false;
		}

		return (
			this.getConfigured().origins.has(normalized) ||
			this.isSameOrigin(normalized, request) ||
			this.isContributed(normalized, request)
		);
	}

	/**
	 * Same-origin check against the host the client addressed. When the
	 * request is known to be HTTPS (direct TLS, or `X-Forwarded-Proto: https`
	 * from a trusted proxy) only an `https` origin matches. A plain-HTTP
	 * request also accepts the `https` origin for the same host, because a
	 * TLS-terminating proxy that is not listed as trusted cannot tell us the
	 * original scheme; the host part is still matched exactly.
	 */
	private isSameOrigin(origin: string, request: OriginRequest): boolean {
		const host = this.clientAddressService.resolveHost(request);

		if (host === null) {
			return false;
		}

		const secure = this.clientAddressService.resolve(request).secure;
		const schemes: ('http' | 'https')[] = secure ? ['https'] : ['http', 'https'];

		return schemes.some((scheme) => buildOrigin(scheme, host) === origin);
	}

	private isContributed(origin: string, request: OriginRequest): boolean {
		if (this.sources.size === 0) {
			return false;
		}

		const context: AllowedOriginContext = { path: this.requestPath(request) };

		for (const source of this.sources.values()) {
			let entries: readonly string[];

			try {
				entries = source.origins(context);
			} catch (error) {
				this.logger.warn(`Allowed origin source "${source.id}" failed: ${(error as Error).message}`);

				continue;
			}

			for (const entry of entries) {
				if (normalizeOrigin(entry) === origin) {
					return true;
				}
			}
		}

		return false;
	}

	private requestPath(request: OriginRequest): string {
		const url = request.url ?? '';
		const queryIndex = url.indexOf('?');

		return queryIndex === -1 ? url : url.slice(0, queryIndex);
	}

	private getConfigured(): { origins: Set<string>; wildcard: boolean } {
		if (this.configured === null) {
			this.configured = this.readConfigured();
		}

		return this.configured;
	}

	private readConfigured(): { origins: Set<string>; wildcard: boolean } {
		const raw = getEnvValue<string>(this.nestConfigService, CORS_ORIGIN_ENV_KEY, '');

		if (raw.trim() === '') {
			return { origins: new Set(this.developmentDefaults()), wildcard: false };
		}

		const origins = new Set<string>();
		let wildcard = false;

		for (const entry of raw.split(',')) {
			const trimmed = entry.trim();

			if (trimmed === '') {
				continue;
			}

			const parsed = parseAllowedOriginEntry(trimmed);

			if (parsed === null) {
				this.logger.warn(
					`Ignoring malformed ${CORS_ORIGIN_ENV_KEY} entry (expected scheme://host[:port], "null" or "*"): "${trimmed}"`,
				);

				continue;
			}

			if (parsed === WILDCARD_ORIGIN) {
				wildcard = true;

				continue;
			}

			origins.add(parsed);
		}

		if (wildcard) {
			this.logger.warn(`${CORS_ORIGIN_ENV_KEY} contains "*": every browser origin may call the API and websocket`);
		}

		return { origins, wildcard };
	}

	/**
	 * With `FB_CORS_ORIGIN` unset, a development backend also admits the Vite dev
	 * admin: its proxy rewrites `Host` to the backend (`changeOrigin`) but keeps
	 * the browser's `Origin`, so the websocket handshake would otherwise look
	 * cross-origin. Production gets same-origin only.
	 */
	private developmentDefaults(): string[] {
		if (getEnvValue<string>(this.nestConfigService, 'NODE_ENV', '') !== 'development') {
			return [];
		}

		const port = getEnvValue<number>(this.nestConfigService, 'FB_ADMIN_PORT', DEV_ADMIN_DEFAULT_PORT);

		if (!Number.isInteger(port) || port <= 0 || port > 65535) {
			return [];
		}

		return ['localhost', '127.0.0.1', '[::1]']
			.map((host) => normalizeOrigin(`http://${host}:${port}`))
			.filter((origin): origin is string => origin !== null);
	}
}
