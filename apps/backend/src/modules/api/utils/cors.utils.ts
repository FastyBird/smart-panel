import { FastifyRequest } from 'fastify';
import { IncomingMessage, ServerResponse } from 'node:http';

import { CORS_ALLOWED_METHODS } from '../api.constants';
import { AllowedOriginService } from '../services/allowed-origin.service';

/** The subset of `@fastify/cors` options the delegate below returns. */
export interface HttpCorsOptions {
	origin: boolean;
	methods?: string[];
}

export type HttpCorsOptionsDelegate = (
	request: FastifyRequest,
	callback: (error: Error | null, options: HttpCorsOptions) => void,
) => void;

/** `isAllowedOrigin`, failing closed if it throws. */
const checkOrigin = (
	allowedOriginService: AllowedOriginService,
	origin: string | string[],
	request: FastifyRequest | IncomingMessage,
): boolean => {
	try {
		return allowedOriginService.isAllowedOrigin(origin, request);
	} catch {
		return false;
	}
};

/**
 * `@fastify/cors` options delegate (pass to `app.enableCors()`), evaluated per
 * request. An allowed `Origin` is reflected back (`origin: true`); anything
 * else, including requests with no `Origin` header, gets `origin: false`,
 * which skips the CORS headers and preflight handling entirely. A disallowed
 * cross-origin request is therefore still answered normally, just without
 * `Access-Control-Allow-Origin`, so the browser refuses to expose the
 * response; it never turns into an error.
 */
export const createHttpCorsOptionsDelegate = (allowedOriginService: AllowedOriginService): HttpCorsOptionsDelegate => {
	return (request, callback) => {
		const origin = request.headers.origin;

		if (origin === undefined || origin === '') {
			callback(null, { origin: false });

			return;
		}

		const allowed = checkOrigin(allowedOriginService, origin, request);

		callback(null, allowed ? { origin: true, methods: CORS_ALLOWED_METHODS } : { origin: false });
	};
};

/**
 * engine.io middleware (`io.engine.use()`) giving the socket.io transport the
 * same CORS answer as the HTTP API: allowed origins are reflected and their
 * preflight is answered, disallowed ones get no CORS headers. The handshake
 * itself is refused separately through engine.io's `allowRequest`.
 */
export const createEngineCorsMiddleware = (
	allowedOriginService: AllowedOriginService,
): ((req: IncomingMessage, res: ServerResponse, next: (err?: Error) => void) => void) => {
	return (req, res, next) => {
		const origin = req.headers.origin;

		if (typeof origin !== 'string' || origin === '' || !checkOrigin(allowedOriginService, origin, req)) {
			next();

			return;
		}

		res.setHeader('Access-Control-Allow-Origin', origin);
		res.setHeader('Vary', 'Origin');

		if (req.method === 'OPTIONS') {
			res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');

			const requestedHeaders = req.headers['access-control-request-headers'];

			if (typeof requestedHeaders === 'string' && requestedHeaders !== '') {
				res.setHeader('Access-Control-Allow-Headers', requestedHeaders);
			}

			res.statusCode = 204;
			res.setHeader('Content-Length', '0');
			res.end();

			return;
		}

		next();
	};
};
