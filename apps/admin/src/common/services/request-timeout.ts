import type { Middleware } from 'openapi-fetch';

import { API_REQUEST_TIMEOUT_ERROR_CODE, API_REQUEST_TIMEOUT_MAX_MS, API_REQUEST_TIMEOUT_MS } from '../common.constants';

export interface IRequestTimeoutOption {
	requestTimeoutMs?: number;
}

export class ApiRequestTimeoutError extends Error {
	readonly code: typeof API_REQUEST_TIMEOUT_ERROR_CODE = API_REQUEST_TIMEOUT_ERROR_CODE;
	readonly timeoutMs: number;

	constructor(timeoutMs: number) {
		// Fixed message: it must never carry a URL, header or token
		super('The request timed out.');

		this.name = 'ApiRequestTimeoutError';
		this.timeoutMs = timeoutMs;
	}
}

export const isApiRequestTimeout = (error: unknown): error is ApiRequestTimeoutError =>
	error instanceof ApiRequestTimeoutError || (error instanceof Error && error.name === 'ApiRequestTimeoutError');

/**
 * Combines signals without AbortSignal.any (Chrome 116, Firefox 124, Safari 17.4). The result aborts with the reason of the
 * first input that aborts, and the listeners are removed from every input once it has.
 */
export const combineAbortSignals = (...signals: AbortSignal[]): AbortSignal => {
	const controller = new AbortController();

	const aborted = signals.find((signal) => signal.aborted);

	if (aborted) {
		controller.abort(aborted.reason);

		return controller.signal;
	}

	const listeners: Array<[AbortSignal, () => void]> = [];

	const cleanup = (): void => {
		for (const [signal, listener] of listeners) {
			signal.removeEventListener('abort', listener);
		}
	};

	for (const signal of signals) {
		const listener = (): void => {
			cleanup();
			controller.abort(signal.reason);
		};

		signal.addEventListener('abort', listener, { once: true });
		listeners.push([signal, listener]);
	}

	return controller.signal;
};

const resolveTimeoutMs = (requested: unknown, defaultTimeoutMs: number): number =>
	typeof requested === 'number' && Number.isFinite(requested) && requested > 0 && requested <= API_REQUEST_TIMEOUT_MAX_MS
		? requested
		: defaultTimeoutMs;

/**
 * Bounds every request. The timer is not cleared on a response: the body is read after onResponse, so a stalled body stays
 * bounded too, and aborting a finished request is a no-op.
 *
 * The returned Request is a copy, so custom per-request keys such as `requestTimeoutMs` are not visible to middlewares
 * registered after this one; they must rely on `request.signal`.
 */
export const createRequestTimeoutMiddleware = (defaultTimeoutMs: number = API_REQUEST_TIMEOUT_MS): Middleware => ({
	onRequest({ request }) {
		const timeoutMs = resolveTimeoutMs((request as Request & IRequestTimeoutOption).requestTimeoutMs, defaultTimeoutMs);

		const controller = new AbortController();

		setTimeout(() => controller.abort(new ApiRequestTimeoutError(timeoutMs)), timeoutMs);

		return new Request(request, { signal: combineAbortSignals(request.signal, controller.signal) });
	},
});
