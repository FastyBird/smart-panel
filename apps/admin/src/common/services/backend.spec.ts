/*
eslint-disable vue/one-component-per-file
*/
import { createApp, hasInjectionContext, inject } from 'vue';

import type { Client } from 'openapi-fetch';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { OpenApiPaths } from '../../openapi.constants';
import { API_REQUEST_TIMEOUT_MS } from '../common.constants';

import { backendKey, createBackendClient, injectBackendClient, provideBackendClient } from './backend';
import { isApiRequestTimeout } from './request-timeout';

vi.mock('vue', async (importOriginal) => {
	const actual = await importOriginal<typeof import('vue')>();
	return {
		...actual,
		inject: vi.fn(actual.inject),
		hasInjectionContext: vi.fn(() => false),
	};
});

describe('Backend Service', () => {
	it('provides and injects backend client correctly', () => {
		const app = createApp({});
		const mockBackendClient = {} as Client<OpenApiPaths>; // Mock client

		// Provide backend client
		provideBackendClient(app, mockBackendClient);

		// Ensure the client is provided in Vue app context
		expect(app._context.provides[backendKey]).toBe(mockBackendClient);
	});

	it('injects backend client from app context', () => {
		const app = createApp({});
		const mockBackendClient = {} as Client<OpenApiPaths>;

		// Provide backend client
		provideBackendClient(app, mockBackendClient);

		// Inject backend client
		const injectedClient = injectBackendClient(app);

		expect(injectedClient).toBe(mockBackendClient);
	});

	it('injects backend client via Vue injection', () => {
		const mockBackendClient = {} as Client<OpenApiPaths>;

		vi.mocked(inject).mockReturnValue(mockBackendClient);
		vi.mocked(hasInjectionContext).mockReturnValue(true);

		expect(injectBackendClient()).toBe(mockBackendClient);
	});

	it('throws error if backend client is not provided', () => {
		vi.mocked(hasInjectionContext).mockReturnValue(false);

		expect(() => injectBackendClient()).toThrowError('A backend client has not been provided.');
	});

	it('throws error if backend client is not provided', () => {
		vi.mocked(inject).mockReturnValue(undefined);

		expect(() => injectBackendClient()).toThrowError('A backend client has not been provided.');
	});

	describe('createBackendClient', () => {
		afterEach(() => {
			vi.useRealTimers();
		});

		it('bounds what later middlewares see', async () => {
			vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

			const transport = vi.fn(async () => Response.json({ data: [] }));
			const client = createBackendClient({ baseUrl: 'http://backend.test', fetch: transport });

			client.use({
				onRequest: ({ request }) =>
					new Promise((_, reject) => {
						request.signal.addEventListener('abort', () => reject(request.signal.reason));
					}),
			});

			let error: unknown;

			client.GET('/modules/system/backups').catch((e: unknown) => {
				error = e;
			});

			await vi.advanceTimersByTimeAsync(API_REQUEST_TIMEOUT_MS);

			expect(isApiRequestTimeout(error)).toBe(true);
			expect(transport).not.toHaveBeenCalled();
		});
	});
});
