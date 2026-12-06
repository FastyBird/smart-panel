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

interface ICombinedAbortSignal {
	signal: AbortSignal;
	/** Removes the listeners from every input without aborting the combined signal. */
	dispose: () => void;
}

const combine = (signals: AbortSignal[]): ICombinedAbortSignal => {
	const controller = new AbortController();

	const aborted = signals.find((signal) => signal.aborted);

	if (aborted) {
		controller.abort(aborted.reason);

		return { signal: controller.signal, dispose: (): void => undefined };
	}

	const listeners: Array<[AbortSignal, () => void]> = [];

	const dispose = (): void => {
		for (const [signal, listener] of listeners) {
			signal.removeEventListener('abort', listener);
		}

		listeners.length = 0;
	};

	for (const signal of signals) {
		const listener = (): void => {
			dispose();
			controller.abort(signal.reason);
		};

		signal.addEventListener('abort', listener, { once: true });
		listeners.push([signal, listener]);
	}

	return { signal: controller.signal, dispose };
};

/**
 * Combines signals without AbortSignal.any (Chrome 116, Firefox 124, Safari 17.4). The result aborts with the reason of the
 * first input that aborts, and the listeners are removed from every input once it has.
 */
export const combineAbortSignals = (...signals: AbortSignal[]): AbortSignal => combine(signals).signal;

const resolveTimeoutMs = (requested: unknown, defaultTimeoutMs: number): number =>
	typeof requested === 'number' && Number.isFinite(requested) && requested > 0 && requested <= API_REQUEST_TIMEOUT_MAX_MS
		? requested
		: defaultTimeoutMs;

/**
 * Passes the body through unchanged and calls `release` once it has been read to the end, has failed or has been cancelled.
 * A pull-based copy instead of a TransformStream, whose cancel hook older browsers do not call.
 */
const releaseWhenConsumed = (body: ReadableStream<Uint8Array>, release: () => void): ReadableStream<Uint8Array> => {
	const reader = body.getReader();

	return new ReadableStream<Uint8Array>({
		async pull(controller): Promise<void> {
			try {
				const { done, value } = await reader.read();

				if (done) {
					release();
					controller.close();

					return;
				}

				controller.enqueue(value);
			} catch (error) {
				release();
				controller.error(error);
			}
		},
		async cancel(reason): Promise<void> {
			release();

			await reader.cancel(reason);
		},
	});
};

/**
 * Bounds every request. The timer keeps running after the response headers arrive, so a stalled body stays bounded too; it
 * is cleared, and the signal listeners removed, once the body has been read to the end or cancelled, the request has failed,
 * or the caller has aborted it.
 *
 * The returned Request is a copy, so custom per-request keys such as `requestTimeoutMs` are not visible to middlewares
 * registered after this one; they must rely on `request.signal`.
 */
export const createRequestTimeoutMiddleware = (defaultTimeoutMs: number = API_REQUEST_TIMEOUT_MS): Middleware => {
	// Request id -> releases that request's timer and listeners
	const pending = new Map<string, () => void>();

	return {
		onRequest({ request, id }) {
			const timeoutMs = resolveTimeoutMs((request as Request & IRequestTimeoutOption).requestTimeoutMs, defaultTimeoutMs);

			const controller = new AbortController();

			const combined = combine([request.signal, controller.signal]);

			const releaseRequest = (): void => {
				clearTimeout(timer);
				combined.dispose();
				combined.signal.removeEventListener('abort', releaseRequest);
				pending.delete(id);
			};

			const timer = setTimeout(() => controller.abort(new ApiRequestTimeoutError(timeoutMs)), timeoutMs);

			// Timed out or cancelled by the caller: nothing is left to bound
			combined.signal.addEventListener('abort', releaseRequest, { once: true });

			pending.set(id, releaseRequest);

			return new Request(request, { signal: combined.signal });
		},
		onResponse({ response, id }) {
			const releaseRequest = pending.get(id);

			if (releaseRequest === undefined) {
				return undefined;
			}

			if (response.body === null) {
				releaseRequest();

				return undefined;
			}

			return new Response(releaseWhenConsumed(response.body, releaseRequest), {
				status: response.status,
				statusText: response.statusText,
				headers: response.headers,
			});
		},
		onError({ id }) {
			pending.get(id)?.();

			return undefined;
		},
	};
};
