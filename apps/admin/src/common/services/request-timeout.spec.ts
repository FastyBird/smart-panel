import createClient from 'openapi-fetch';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { OpenApiPaths } from '../../openapi.constants';
import { API_REQUEST_TIMEOUT_ERROR_CODE, API_REQUEST_TIMEOUT_MAX_MS, API_REQUEST_TIMEOUT_MS } from '../common.constants';

import { ApiRequestTimeoutError, combineAbortSignals, createRequestTimeoutMiddleware, isApiRequestTimeout } from './request-timeout';

const hangingTransport = () =>
	vi.fn(
		(request: Request): Promise<Response> =>
			new Promise((_, reject) => {
				request.signal.addEventListener('abort', () => reject(request.signal.reason));
			})
	);

const buildClient = (transport: (request: Request) => Promise<Response>) => {
	const client = createClient<OpenApiPaths>({ baseUrl: 'http://backend.test', fetch: transport });

	client.use(createRequestTimeoutMiddleware());

	return client;
};

// Observes the outcome without leaving an unhandled rejection while timers advance
const track = <T>(promise: Promise<T>) => {
	const state: { settled: boolean; error?: unknown; value?: T } = { settled: false };

	promise.then(
		(value) => {
			state.settled = true;
			state.value = value;
		},
		(error: unknown) => {
			state.settled = true;
			state.error = error;
		}
	);

	return state;
};

describe('createRequestTimeoutMiddleware', () => {
	beforeEach(() => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it('rejects a request that has not answered after the default timeout with ApiRequestTimeoutError', async () => {
		const client = buildClient(hangingTransport());

		const state = track(client.GET('/modules/system/backups'));

		await vi.advanceTimersByTimeAsync(API_REQUEST_TIMEOUT_MS - 1);
		expect(state.settled).toBe(false);

		await vi.advanceTimersByTimeAsync(1);
		expect(state.settled).toBe(true);
		expect(isApiRequestTimeout(state.error)).toBe(true);

		const error = state.error as ApiRequestTimeoutError;

		expect(error.code).toBe(API_REQUEST_TIMEOUT_ERROR_CODE);
		expect(error.code).toBe('request_timeout');
		expect(error.timeoutMs).toBe(30_000);
		expect(error.message).toBe('The request timed out.');
		expect(error.message).not.toContain('backend.test');
	});

	it('waits for a longer per-request limit instead of the default', async () => {
		const client = buildClient(hangingTransport());

		const state = track(client.GET('/modules/system/backups', { requestTimeoutMs: 60_000 }));

		await vi.advanceTimersByTimeAsync(API_REQUEST_TIMEOUT_MS);
		expect(state.settled).toBe(false);

		await vi.advanceTimersByTimeAsync(30_000);
		expect(isApiRequestTimeout(state.error)).toBe(true);
		expect((state.error as ApiRequestTimeoutError).timeoutMs).toBe(60_000);
	});

	it('applies a shorter per-request limit', async () => {
		const client = buildClient(hangingTransport());

		const state = track(client.GET('/modules/system/backups', { requestTimeoutMs: 10_000 }));

		await vi.advanceTimersByTimeAsync(9_999);
		expect(state.settled).toBe(false);

		await vi.advanceTimersByTimeAsync(1);
		expect(isApiRequestTimeout(state.error)).toBe(true);
		expect((state.error as ApiRequestTimeoutError).timeoutMs).toBe(10_000);
	});

	it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY, '60000', API_REQUEST_TIMEOUT_MAX_MS + 1])(
		'falls back to the default for the invalid limit %s',
		async (invalid) => {
			const client = buildClient(hangingTransport());

			const state = track(client.GET('/modules/system/backups', { requestTimeoutMs: invalid as number }));

			await vi.advanceTimersByTimeAsync(API_REQUEST_TIMEOUT_MS - 1);
			expect(state.settled).toBe(false);

			await vi.advanceTimersByTimeAsync(1);
			expect(isApiRequestTimeout(state.error)).toBe(true);
			expect((state.error as ApiRequestTimeoutError).timeoutMs).toBe(API_REQUEST_TIMEOUT_MS);
		}
	);

	it('keeps the caller signal working and reports its reason, not a timeout', async () => {
		const client = buildClient(hangingTransport());
		const controller = new AbortController();
		const reason = new Error('caller gave up');

		const state = track(client.GET('/modules/system/backups', { signal: controller.signal }));

		await vi.advanceTimersByTimeAsync(5_000);
		controller.abort(reason);
		await vi.advanceTimersByTimeAsync(0);

		expect(state.settled).toBe(true);
		expect(state.error).toBe(reason);
		expect(isApiRequestTimeout(state.error)).toBe(false);
	});

	it('sends method, url, headers and body unchanged', async () => {
		const transport = vi.fn<(request: Request) => Promise<Response>>(async () => Response.json({ data: [] }));
		const client = buildClient(transport);

		await client.POST('/modules/auth/auth/refresh', { body: { refresh_token: 'abc' } as never });

		const request = transport.mock.calls[0][0];

		expect(request.url).toBe('http://backend.test/modules/auth/auth/refresh');
		expect(request.method).toBe('POST');
		expect(request.headers.get('Content-Type')).toBe('application/json');
		expect(await request.json()).toEqual({ refresh_token: 'abc' });
	});

	it('still rejects with ApiRequestTimeoutError when the response headers arrive but the body never finishes', async () => {
		// Like a real fetch, the body stream errors with the request signal's reason when the request is aborted
		const stalledBody = (request: Request): Promise<Response> =>
			Promise.resolve(
				new Response(
					new ReadableStream({
						start(controller) {
							request.signal.addEventListener('abort', () => controller.error(request.signal.reason));
						},
					}),
					{ status: 200, headers: { 'Content-Type': 'application/json' } }
				)
			);

		const client = buildClient(stalledBody);

		const state = track(client.GET('/modules/system/backups'));

		await vi.advanceTimersByTimeAsync(API_REQUEST_TIMEOUT_MS - 1);
		expect(state.settled).toBe(false);

		await vi.advanceTimersByTimeAsync(1);
		expect(state.settled).toBe(true);
		expect(isApiRequestTimeout(state.error)).toBe(true);
	});

	it('resolves normally when the answer comes in time', async () => {
		const client = buildClient(async () => Response.json({ data: [] }));

		const result = await client.GET('/modules/system/backups');

		expect(result.data).toBeDefined();

		await vi.advanceTimersByTimeAsync(API_REQUEST_TIMEOUT_MS);
	});
});

describe('createRequestTimeoutMiddleware resource release', () => {
	beforeEach(() => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it('clears the timer once a JSON body has been read', async () => {
		const client = buildClient(async () => Response.json({ data: [] }));

		const result = await client.GET('/modules/system/backups');

		expect(result.data).toEqual({ data: [] });
		expect(vi.getTimerCount()).toBe(0);
	});

	it('removes its listener from the incoming request signal once the body has been read', async () => {
		const middleware = createRequestTimeoutMiddleware();
		const request = new Request('http://backend.test/modules/system/backups');
		const removeListener = vi.spyOn(request.signal, 'removeEventListener');
		const middlewareArgs = { schemaPath: '/modules/system/backups', params: {}, options: {} as never, id: 'req-1' };

		const bounded = (await middleware.onRequest?.({ ...middlewareArgs, request })) as Request;
		const response = (await middleware.onResponse?.({ ...middlewareArgs, request: bounded, response: Response.json({ ok: true }) })) as Response;

		expect(removeListener).not.toHaveBeenCalled();

		expect(await response.json()).toEqual({ ok: true });
		expect(removeListener).toHaveBeenCalledWith('abort', expect.any(Function));
		expect(vi.getTimerCount()).toBe(0);
	});

	it('clears the timer for a 204 response without a body', async () => {
		const client = buildClient(async () => new Response(null, { status: 204 }));

		const result = await client.DELETE('/modules/system/backups/{id}', { params: { path: { id: 'a' } } });

		expect(result.response.status).toBe(204);
		expect(vi.getTimerCount()).toBe(0);
	});

	it('clears the timer once an error body has been read and keeps status and headers', async () => {
		const client = buildClient(async () =>
			Response.json({ message: 'nope' }, { status: 422, statusText: 'Unprocessable', headers: { 'X-Test': 'kept' } })
		);

		const result = await client.GET('/modules/system/backups');

		expect(result.error).toEqual({ message: 'nope' });
		expect(result.response.status).toBe(422);
		expect(result.response.statusText).toBe('Unprocessable');
		expect(result.response.headers.get('X-Test')).toBe('kept');
		expect(vi.getTimerCount()).toBe(0);
	});

	it('passes a blob body through unchanged and clears the timer', async () => {
		const bytes = new Uint8Array([1, 2, 3, 250]);
		const client = buildClient(async () => new Response(bytes, { status: 200, headers: { 'Content-Type': 'application/octet-stream' } }));

		const result = await client.GET('/modules/system/backups', { parseAs: 'arrayBuffer' });

		expect(new Uint8Array(result.data as unknown as ArrayBuffer)).toEqual(bytes);
		expect(vi.getTimerCount()).toBe(0);
	});

	it('keeps the timer while the body is unread and clears it when the body is cancelled', async () => {
		const client = buildClient(async () => new Response(new ReadableStream({ pull: () => new Promise(() => undefined) }), { status: 200 }));

		const result = await client.GET('/modules/system/backups', { parseAs: 'stream' });

		expect(vi.getTimerCount()).toBe(1);

		await (result.data as unknown as ReadableStream).cancel();

		expect(vi.getTimerCount()).toBe(0);
	});

	it('clears the timer when the transport fails', async () => {
		const client = buildClient(async () => {
			throw new TypeError('network down');
		});

		const state = track(client.GET('/modules/system/backups'));

		await vi.advanceTimersByTimeAsync(0);

		expect(state.error).toBeInstanceOf(TypeError);
		expect(vi.getTimerCount()).toBe(0);
	});

	it('clears the timer when the caller aborts', async () => {
		const client = buildClient(hangingTransport());
		const caller = new AbortController();

		const state = track(client.GET('/modules/system/backups', { signal: caller.signal }));

		await vi.advanceTimersByTimeAsync(0);
		expect(vi.getTimerCount()).toBe(1);

		caller.abort(new Error('gave up'));
		await vi.advanceTimersByTimeAsync(0);

		expect(state.settled).toBe(true);
		expect(isApiRequestTimeout(state.error)).toBe(false);
		expect(vi.getTimerCount()).toBe(0);
	});
});

describe('combineAbortSignals', () => {
	it('aborts with the reason of the first input that aborts', () => {
		const first = new AbortController();
		const second = new AbortController();
		const combined = combineAbortSignals(first.signal, second.signal);
		const reason = new Error('second');

		expect(combined.aborted).toBe(false);

		second.abort(reason);

		expect(combined.aborted).toBe(true);
		expect(combined.reason).toBe(reason);

		first.abort(new Error('first'));

		expect(combined.reason).toBe(reason);
	});

	it('returns an already-aborted signal when an input is already aborted', () => {
		const aborted = new AbortController();
		const reason = new Error('early');

		aborted.abort(reason);

		const combined = combineAbortSignals(new AbortController().signal, aborted.signal);

		expect(combined.aborted).toBe(true);
		expect(combined.reason).toBe(reason);
	});

	it('does not abort when no input aborts', () => {
		const combined = combineAbortSignals(new AbortController().signal, new AbortController().signal);

		expect(combined.aborted).toBe(false);
	});

	it('removes its listeners from the other inputs once one has aborted', () => {
		const first = new AbortController();
		const second = new AbortController();
		const removeFromSecond = vi.spyOn(second.signal, 'removeEventListener');
		const combined = combineAbortSignals(first.signal, second.signal);

		first.abort(new Error('first'));

		expect(removeFromSecond).toHaveBeenCalledWith('abort', expect.any(Function));

		const reason = combined.reason;

		second.abort(new Error('second'));

		expect(combined.reason).toBe(reason);
	});
});
