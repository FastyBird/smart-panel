import { FastifyReply, FastifyRequest } from 'fastify';

import { ForbiddenException, Injectable, UnsupportedMediaTypeException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';

import { createExtensionLogger } from '../../../common/logger';
import { AdminFrameAncestorsService } from '../../api/services/admin-frame-ancestors.service';
import { AllowedOriginService } from '../../api/services/allowed-origin.service';
import { ClientAddressService } from '../../api/services/client-address.service';
import {
	AUTH_MODULE_NAME,
	REFRESH_TOKEN_COOKIE_NAME,
	REFRESH_TOKEN_COOKIE_PATH,
	SESSION_TRANSPORT_HEADER,
	SESSION_TRANSPORT_STORAGE,
} from '../auth.constants';

/** A JWT in compact serialisation: three base64url parts. Nothing else is read from or written to the cookie. */
const JWT_PATTERN = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

/** Longest value accepted from the cookie; a real refresh token is a few hundred bytes. */
const MAX_COOKIE_TOKEN_LENGTH = 4096;

/**
 * Whether an `http://` Origin names the same host and port as the `host[:port]` the request arrived for, with the
 * port defaulting to 80 on both sides.
 */
const isSameHttpOrigin = (origin: string, host: string | null): boolean => {
	if (host === null || host.trim() === '') {
		return false;
	}

	try {
		const fromOrigin = new URL(origin);
		const fromHost = new URL(`http://${host.trim()}`);

		return (
			fromOrigin.protocol === 'http:' &&
			fromOrigin.hostname.toLowerCase() === fromHost.hostname.toLowerCase() &&
			(fromOrigin.port || '80') === (fromHost.port || '80')
		);
	} catch {
		return false;
	}
};

/**
 * Whether a `Host` header names a loopback host, which browsers treat as potentially trustworthy over plain HTTP. A
 * missing or unparsable host counts as loopback: without any other hint it leaves `Secure` out.
 */
const isLoopbackHost = (host: string | undefined): boolean => {
	if (typeof host !== 'string' || host.trim() === '') {
		return true;
	}

	let hostname: string;

	try {
		hostname = new URL(`http://${host.trim()}`).hostname.toLowerCase();
	} catch {
		return true;
	}

	return (
		hostname === 'localhost' ||
		hostname.endsWith('.localhost') ||
		hostname === '[::1]' ||
		/^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(hostname)
	);
};

/**
 * The browser side of the admin session (#1363, #1815): the refresh token in an `HttpOnly; SameSite=Strict` cookie
 * scoped to the auth controller, the CSRF checks on the endpoints that read that cookie, and the opt-in storage
 * transport for the admin inside a cross-site frame. Bearer and body-token clients (the panel app, scripts) never
 * depend on any of it.
 *
 * The cookie is parsed and written by hand instead of with `@fastify/cookie`: only one cookie is ever read, its value
 * is always a JWT (base64url and dots, no quoting or escaping), and nothing is signed, so a dependency would add no
 * edge case worth having. Values that are not a JWT are ignored.
 */
@Injectable()
export class AuthSessionService {
	private readonly logger = createExtensionLogger(AUTH_MODULE_NAME, 'AuthSessionService');

	constructor(
		private readonly clientAddressService: ClientAddressService,
		private readonly allowedOriginService: AllowedOriginService,
		private readonly adminFrameAncestorsService: AdminFrameAncestorsService,
		private readonly jwtService: JwtService,
	) {}

	/**
	 * The refresh token from the session cookie, or `null`. When the browser sends the name more than once (a
	 * cookie set for a more specific path or a parent domain), the first one wins, as browsers order the most
	 * specific first.
	 */
	readRefreshCookie(request: FastifyRequest): string | null {
		const header = request.headers.cookie;

		if (typeof header !== 'string' || header === '') {
			return null;
		}

		for (const part of header.split(';')) {
			const separator = part.indexOf('=');

			if (separator === -1 || part.slice(0, separator).trim() !== REFRESH_TOKEN_COOKIE_NAME) {
				continue;
			}

			const value = part.slice(separator + 1).trim();

			return value.length <= MAX_COOKIE_TOKEN_LENGTH && JWT_PATTERN.test(value) ? value : null;
		}

		return null;
	}

	/**
	 * Whether this login or refresh asked for the storage transport and may have it: the header says `storage`,
	 * embedding is enabled (`FB_ADMIN_FRAME_ANCESTORS`), and the `Origin` is the admin's (same-origin, listed in
	 * `FB_CORS_ORIGIN`, or contributed, never just admitted by `*`). Then no cookie is set. A refused request is
	 * not an error: it gets the cookie, as any top-level admin would.
	 */
	useStorageTransport(request: FastifyRequest): boolean {
		const transport = request.headers[SESSION_TRANSPORT_HEADER];

		if (typeof transport !== 'string' || transport.trim().toLowerCase() !== SESSION_TRANSPORT_STORAGE) {
			return false;
		}

		if (!this.adminFrameAncestorsService.isEmbeddingEnabled()) {
			this.logger.debug('Storage session transport refused: admin embedding is disabled');

			return false;
		}

		if (!this.allowedOriginService.isTrustedOrigin(request.headers.origin, request)) {
			this.logger.warn('Storage session transport refused: the request origin is not the admin origin');

			return false;
		}

		return true;
	}

	/** Sets the session cookie to `refreshToken`, expiring with the token. A value that is not a JWT is not set. */
	setRefreshCookie(request: FastifyRequest, reply: FastifyReply, refreshToken: string): void {
		if (!JWT_PATTERN.test(refreshToken)) {
			this.logger.error('Refusing to set a refresh token cookie that is not a JWT');

			return;
		}

		const decoded = this.jwtService.decode<{ exp?: number } | null>(refreshToken);
		const maxAge = typeof decoded?.exp === 'number' ? Math.max(0, decoded.exp - Math.floor(Date.now() / 1000)) : 0;

		void reply.header('set-cookie', this.serialize(request, refreshToken, maxAge));
	}

	/** Expires the session cookie in the browser. */
	clearRefreshCookie(request: FastifyRequest, reply: FastifyReply): void {
		void reply.header('set-cookie', this.serialize(request, '', 0));
	}

	/**
	 * CSRF protection for a request authenticated by the session cookie (refresh and logout without a body token).
	 * The body must be `application/json`, which a cross-site form cannot send and a cross-site `fetch` cannot send
	 * without a CORS preflight. A present `Origin` must be trusted ({@link AllowedOriginService.isTrustedOrigin});
	 * without one, `Sec-Fetch-Site: cross-site` is refused. Clients without either header are not browsers.
	 */
	assertCookieRequestAllowed(request: FastifyRequest): void {
		const contentType = request.headers['content-type'];
		const mediaType = typeof contentType === 'string' ? contentType.split(';')[0].trim().toLowerCase() : '';

		if (mediaType !== 'application/json') {
			throw new UnsupportedMediaTypeException('Session requests must be sent as application/json');
		}

		const origin = request.headers.origin;

		if (origin !== undefined) {
			if (!this.allowedOriginService.isTrustedOrigin(origin, request)) {
				this.logger.warn('Refused a cookie-authenticated session request from an untrusted origin');

				throw new ForbiddenException('Request origin is not allowed');
			}

			return;
		}

		const fetchSite = request.headers['sec-fetch-site'];

		if (typeof fetchSite === 'string' && fetchSite.trim().toLowerCase() === 'cross-site') {
			this.logger.warn('Refused a cross-site cookie-authenticated session request');

			throw new ForbiddenException('Request origin is not allowed');
		}
	}

	/**
	 * Whether the cookie gets `Secure`. It fails closed: the cookie gets `Secure` unless the request carries positive
	 * evidence that the browser reaches this backend over plain HTTP. The trusted-proxy aware answer (TLS socket, or
	 * `X-Forwarded-Proto: https` from a trusted peer) is not enough on its own: behind a TLS proxy missing from the
	 * trusted list the browser is on HTTPS while the backend sees HTTP, and a cookie without `Secure` would later be sent
	 * over plain HTTP if the host also answers there. So any sign of HTTPS counts too, trusted or not: an `https://`
	 * `Origin` or an `X-Forwarded-Proto: https` from any peer. `Secure` is left out only on positive evidence of HTTP:
	 * a trusted proxy reporting `X-Forwarded-Proto: http`; an `http://` `Origin` on a request the browser marks
	 * `Sec-Fetch-Site: same-origin` (browsers send `Origin` on every POST, and the cookie is only set on login and
	 * refresh POSTs; an `http://` page calling another origin may reach an HTTPS destination); or a loopback `Host`
	 * on a request without a real `Origin`, which local tools reach over plain HTTP; or an `http://` `Origin` without
	 * Fetch Metadata that names the very host the request arrived for (a direct login at a plain HTTP LAN address, as
	 * browsers send Fetch Metadata only to potentially trustworthy destinations). Every other request gets `Secure`,
	 * including an `http://` `Origin` without `Sec-Fetch-Site` calling another host, even on a loopback `Host` (an old
	 * browser, or a proxy stripping the header, in front of an HTTPS destination). A wrong guess either way can only make the cookie
	 * stricter: a browser on HTTP rejects a `Secure` cookie, so the session is not kept, but the token is never sent in
	 * cleartext.
	 */
	private isSecureRequest(request: FastifyRequest): boolean {
		if (this.clientAddressService.resolve(request).secure) {
			return true;
		}

		const origin = typeof request.headers.origin === 'string' ? request.headers.origin.trim().toLowerCase() : '';

		if (origin.startsWith('https://')) {
			return true;
		}

		const forwardedProto = request.headers['x-forwarded-proto'];
		const firstProto = (Array.isArray(forwardedProto) ? forwardedProto[0] : forwardedProto)?.split(',')[0];

		if (firstProto?.trim().toLowerCase() === 'https') {
			return true;
		}

		// A trusted proxy reporting plain HTTP is positive evidence of the browser's scheme.
		if (this.clientAddressService.resolveTrustedForwardedProto(request) === 'http') {
			return false;
		}

		// An `http://` Origin names the page, not the destination: an HTTP page may call an HTTPS API through a TLS
		// terminator that sends no scheme hint. It shows that the destination is on HTTP only when the browser says the
		// request is same-origin. That also covers a dev proxy (the admin's Vite server on `http://localhost:3003`)
		// rewriting the Host to a non-loopback one, as the browser still sees a same-origin request.
		if (origin.startsWith('http://')) {
			const fetchSite = request.headers['sec-fetch-site'];

			if (typeof fetchSite === 'string') {
				return fetchSite.trim().toLowerCase() !== 'same-origin';
			}

			// Browsers send Fetch Metadata only to potentially trustworthy destinations, so a direct login at a plain
			// HTTP LAN address carries none. There the browser addressed exactly the origin it names: the `http://`
			// Origin matches the host the request arrived for. A TLS proxy in front of the backend shows otherwise:
			// its browser sends an `https://` Origin, and a proxy rewriting the Host breaks the match.
			if (isSameHttpOrigin(origin, this.clientAddressService.resolveHost(request))) {
				return false;
			}

			// A browser without Fetch Metadata, or a proxy stripping it, calling another host: the destination may be
			// on HTTPS even on a loopback Host (an HTTPS proxy in front of a local backend), so fail closed.
			return true;
		}

		// No real Origin (absent, `null` or opaque): the scheme is unknown. Fail closed, except on a loopback host, which
		// local tools reach over plain HTTP without an Origin.
		return !isLoopbackHost(request.headers.host);
	}

	private serialize(request: FastifyRequest, value: string, maxAge: number): string {
		const attributes = [
			`${REFRESH_TOKEN_COOKIE_NAME}=${value}`,
			`Path=${REFRESH_TOKEN_COOKIE_PATH}`,
			`Max-Age=${maxAge}`,
			'HttpOnly',
			'SameSite=Strict',
		];

		if (maxAge === 0) {
			attributes.push('Expires=Thu, 01 Jan 1970 00:00:00 GMT');
		}

		if (this.isSecureRequest(request)) {
			attributes.push('Secure');
		}

		return attributes.join('; ');
	}
}
