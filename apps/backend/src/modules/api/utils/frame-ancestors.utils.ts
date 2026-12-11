import { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

import { AdminFrameAncestorsService } from '../services/admin-frame-ancestors.service';

/** Route `@fastify/static` registers for the admin build when `wildcard: true` (see `main.ts`). */
const ADMIN_STATIC_ROUTE = '/*';

const adminHtmlRequests = new WeakSet<FastifyRequest>();

/** Marks a response as the admin's HTML; the SPA fallback for admin deep links calls this. */
export const markAdminHtml = (request: FastifyRequest): void => {
	adminHtmlRequests.add(request);
};

/** Methods that fetch the admin document; HEAD carries the same headers a GET would. */
const DOCUMENT_METHODS = new Set(['GET', 'HEAD']);

/**
 * Statuses that deliver (or revalidate) the admin document. A `304 Not Modified` has no `Content-Type`, but the
 * browser applies its headers to the cached page, so it must get the same framing policy as the `200`.
 */
const DOCUMENT_STATUSES = new Set([200, 206, 304]);

/** Path prefixes the backend serves itself, never the admin build. */
const BACKEND_PREFIXES = ['/api/', '/socket.io/'];

/** A path `@fastify/static` answers with an HTML page of the admin build: a directory (`index.html`) or `*.html`. */
const isAdminDocumentPath = (url: string): boolean => {
	const pathname = url.split(/[?#]/, 1)[0];

	if (BACKEND_PREFIXES.some((prefix) => pathname.startsWith(prefix))) {
		return false;
	}

	return pathname.endsWith('/') || /\.html?$/i.test(pathname);
};

/** `true` unless the reply declares a content type other than HTML (a `304` declares none). */
const mayBeHtml = (reply: FastifyReply): boolean => {
	const type = reply.getHeader('content-type');

	return type === undefined || (typeof type === 'string' && type.toLowerCase().startsWith('text/html'));
};

/**
 * The admin's HTML: the SPA fallback for deep links (marked by the not-found filter), or a page of the admin build
 * served by `@fastify/static` (`/`, `/index.html`, …). Decided from the request (method, route and path) and the
 * status, not from the `Content-Type` alone, so a `304 Not Modified` revalidation of the admin page, which has no
 * content type, keeps the allowlist. Static assets (`/assets/*.js`, images) and API responses never qualify.
 */
export const isAdminHtml = (request: FastifyRequest, reply: FastifyReply): boolean => {
	if (!DOCUMENT_METHODS.has(request.method) || !DOCUMENT_STATUSES.has(reply.statusCode) || !mayBeHtml(reply)) {
		return false;
	}

	if (adminHtmlRequests.has(request)) {
		return true;
	}

	return request.routeOptions?.url === ADMIN_STATIC_ROUTE && isAdminDocumentPath(request.url);
};

/**
 * Sends `Content-Security-Policy: frame-ancestors …` on every response, with the `FB_ADMIN_FRAME_ANCESTORS` allowlist
 * on the admin's HTML and `'self'` everywhere else. `X-Frame-Options: SAMEORIGIN` is kept for browsers without
 * `frame-ancestors` whenever the policy is `'self'` only, and dropped where the allowlist applies (it cannot express
 * one). Helmet's own `frameguard` must be off. A `Content-Security-Policy` a route already set is extended, not
 * replaced, unless it already has a `frame-ancestors` directive.
 */
export const registerFrameAncestorsHook = (fastify: FastifyInstance, service: AdminFrameAncestorsService): void => {
	fastify.addHook('onSend', (request, reply, payload, done) => {
		const adminHtml = isAdminHtml(request, reply);
		const directive = service.frameAncestorsDirective(adminHtml);
		const existing = reply.getHeader('content-security-policy');

		if (typeof existing === 'string' && existing.trim() !== '') {
			if (!/(^|;)\s*frame-ancestors\s/i.test(existing)) {
				void reply.header('content-security-policy', `${existing.replace(/;\s*$/, '')}; ${directive}`);
			}
		} else {
			void reply.header('content-security-policy', directive);
		}

		if (adminHtml && service.isEmbeddingEnabled()) {
			void reply.removeHeader('x-frame-options');
		} else {
			void reply.header('x-frame-options', 'SAMEORIGIN');
		}

		done(null, payload);
	});
};
