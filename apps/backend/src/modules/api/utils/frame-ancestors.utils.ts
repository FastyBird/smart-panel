import { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

import { AdminFrameAncestorsService } from '../services/admin-frame-ancestors.service';

/** Route `@fastify/static` registers for the admin build when `wildcard: true` (see `main.ts`). */
const ADMIN_STATIC_ROUTE = '/*';

const adminHtmlRequests = new WeakSet<FastifyRequest>();

/** Marks a response as the admin's HTML; the SPA fallback for admin deep links calls this. */
export const markAdminHtml = (request: FastifyRequest): void => {
	adminHtmlRequests.add(request);
};

const isHtml = (reply: FastifyReply): boolean => {
	const type = reply.getHeader('content-type');

	return typeof type === 'string' && type.toLowerCase().startsWith('text/html');
};

/** The admin's HTML: served from the admin build by `@fastify/static`, or its SPA fallback for deep links. */
export const isAdminHtml = (request: FastifyRequest, reply: FastifyReply): boolean =>
	isHtml(reply) && (adminHtmlRequests.has(request) || request.routeOptions?.url === ADMIN_STATIC_ROUTE);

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
