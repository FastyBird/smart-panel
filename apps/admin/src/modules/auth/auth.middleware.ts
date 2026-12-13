import type { Middleware } from 'openapi-fetch';

import { MODULES_PREFIX } from '../../app.constants';

import { AUTH_MODULE_PREFIX } from './auth.constants';
import type { SessionStore } from './store/session.store.types';

const REFRESH_PATH = `/${MODULES_PREFIX}/${AUTH_MODULE_PREFIX}/auth/refresh`;
const LOGOUT_PATH = `/${MODULES_PREFIX}/${AUTH_MODULE_PREFIX}/auth/logout`;
const LOGIN_PATH = `/${MODULES_PREFIX}/${AUTH_MODULE_PREFIX}/auth/login`;
// Refresh and sign-out authenticate with the refresh token (cookie or body), sign-in with the credentials, never with the
// access token: they must not wait for a refresh, carry the access token or be retried after one. All three run while
// holding the session lock, which a refresh takes too and which is not reentrant, so a refresh from here would deadlock.
const SESSION_PATHS = new Set([REFRESH_PATH, LOGOUT_PATH, LOGIN_PATH]);
const SESSION_REJECTIONS = new Set([
	'Token not found',
	'Token revoked',
	'Token expired',
	'Invalid or expired token',
	'Authentication required',
	'Invalid user',
]);

// Distinguish rejection by our auth guard from a provider's unrelated 401.
const isSessionRejection = async (response: Response): Promise<boolean> => {
	if (response.status !== 401) return false;
	try {
		const body: unknown = await response.clone().json();
		return typeof body === 'object' && body !== null && 'message' in body && typeof body.message === 'string' && SESSION_REJECTIONS.has(body.message);
	} catch {
		return false;
	}
};

// Waits for a promise without owning it: when the request's signal aborts, only this wait ends
// (with the signal's reason), while the shared promise keeps running for the other waiters.
const waitUnlessAborted = <T>(promise: Promise<T>, signal: AbortSignal): Promise<T> =>
	new Promise<T>((resolve, reject) => {
		if (signal.aborted) {
			// The promise is not awaited here; keep a later rejection of it from going unhandled.
			promise.catch(() => undefined);
			reject(signal.reason);
			return;
		}
		const onAbort = (): void => reject(signal.reason);
		signal.addEventListener('abort', onAbort, { once: true });
		promise.then(
			(value) => {
				signal.removeEventListener('abort', onAbort);
				resolve(value);
			},
			(error: unknown) => {
				signal.removeEventListener('abort', onAbort);
				reject(error);
			}
		);
	});

export const createSessionMiddleware = (sessionStore: SessionStore, onSessionExpired?: () => void): Middleware => {
	// Fetch consumes POST bodies, including catalog and draft-preview requests. Keep a replay
	// before sending so a rejected authentication can be retried with the identical body once.
	const replays = new WeakMap<Request, { request: Request; generation: number }>();
	let expirationReported = false;
	const expireSession = () => {
		sessionStore.clear();
		if (!expirationReported) {
			expirationReported = true;
			onSessionExpired?.();
		}
	};
	return {
		async onRequest({ request, schemaPath }) {
			// Never refresh for a request that holds the session lock (see SESSION_PATHS).
			if (SESSION_PATHS.has(schemaPath)) return request;
			const generation = sessionStore.sessionGeneration;
			if (sessionStore.tokenPair !== null && sessionStore.isExpired()) {
				// Do not rotate the token for a request nobody waits for any more.
				if (request.signal.aborted) throw request.signal.reason;
				if (!(await waitUnlessAborted(sessionStore.refresh(), request.signal)) && generation === sessionStore.sessionGeneration) expireSession();
			}
			if (generation !== sessionStore.sessionGeneration) return Response.json({ message: 'Authentication required' }, { status: 401 });
			if (sessionStore.tokenPair !== null) {
				request.headers.set('Authorization', `Bearer ${sessionStore.tokenPair.accessToken}`);
				replays.set(request, { request: request.clone(), generation });
			}
			return request;
		},
		async onResponse({ request, response, schemaPath }) {
			const replay = replays.get(request);
			replays.delete(request);
			if (SESSION_PATHS.has(schemaPath)) return;
			if (response.status !== 401) {
				if (response.ok && sessionStore.tokenPair !== null) expirationReported = false;
				return;
			}
			if (!replay || replay.generation !== sessionStore.sessionGeneration || request.headers.has('X-Retried') || request.signal.aborted) return;
			const rejectedSession = await isSessionRejection(response);
			if (replay.generation !== sessionStore.sessionGeneration) return;
			const pair = sessionStore.tokenPair;
			if (pair === null) return;
			if (!rejectedSession) return;
			const currentAuthorization = `Bearer ${pair.accessToken}`;
			const tokenChanged = request.headers.get('Authorization') !== currentAuthorization;
			// A concurrent request may already have refreshed the rejected token. Use the newer
			// token rather than rotating it again and invalidating the other request's retry.
			if (!tokenChanged || sessionStore.isExpired()) {
				if (request.signal.aborted) throw request.signal.reason;
				if (!(await waitUnlessAborted(sessionStore.refresh(), request.signal))) {
					if (replay.generation === sessionStore.sessionGeneration && sessionStore.tokenPair === pair) expireSession();
					return;
				}
			}
			if (replay.generation !== sessionStore.sessionGeneration || sessionStore.tokenPair === null || request.signal.aborted) return;
			const retryAuthorization = `Bearer ${sessionStore.tokenPair.accessToken}`;
			const headers = new Headers(request.headers);
			headers.set('X-Retried', '1');
			headers.set('Authorization', retryAuthorization);
			const retryResponse = await fetch(new Request(replay.request, { headers }));
			if (
				(await isSessionRejection(retryResponse)) &&
				replay.generation === sessionStore.sessionGeneration &&
				`Bearer ${sessionStore.tokenPair?.accessToken}` === retryAuthorization
			) {
				expireSession();
			} else if (retryResponse.ok) {
				expirationReported = false;
			}
			return retryResponse;
		},
	};
};
