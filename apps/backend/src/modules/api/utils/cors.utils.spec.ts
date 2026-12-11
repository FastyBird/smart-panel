import { FastifyRequest } from 'fastify';
import { IncomingMessage, ServerResponse } from 'node:http';

import { AllowedOriginService } from '../services/allowed-origin.service';

import { createEngineCorsMiddleware, createHttpCorsOptionsDelegate } from './cors.utils';

const allowedOriginService = {
	isAllowedOrigin: jest.fn((origin: string | undefined) => !origin || origin === 'https://allowed.example'),
} as unknown as AllowedOriginService;

const fastifyRequest = (headers: Record<string, string>): FastifyRequest => ({ headers }) as unknown as FastifyRequest;

const runDelegate = (headers: Record<string, string>) =>
	new Promise<unknown>((resolve) => {
		createHttpCorsOptionsDelegate(allowedOriginService)(fastifyRequest(headers), (_error, options) => resolve(options));
	});

describe('createHttpCorsOptionsDelegate', () => {
	it('sends no CORS headers without an Origin header', async () => {
		await expect(runDelegate({})).resolves.toEqual({ origin: false });
	});

	it('reflects an allowed origin with the API methods', async () => {
		await expect(runDelegate({ origin: 'https://allowed.example' })).resolves.toEqual({
			origin: true,
			methods: expect.arrayContaining(['GET', 'POST', 'PATCH', 'DELETE']) as unknown,
		});
	});

	it('sends no CORS headers for a disallowed origin', async () => {
		await expect(runDelegate({ origin: 'https://evil.example' })).resolves.toEqual({ origin: false });
	});

	it('fails closed when the check throws', async () => {
		const throwing = {
			isAllowedOrigin: () => {
				throw new Error('boom');
			},
		} as unknown as AllowedOriginService;

		const options = await new Promise<unknown>((resolve) => {
			createHttpCorsOptionsDelegate(throwing)(fastifyRequest({ origin: 'https://allowed.example' }), (_e, o) =>
				resolve(o),
			);
		});

		expect(options).toEqual({ origin: false });
	});
});

describe('createEngineCorsMiddleware', () => {
	const run = (method: string, headers: Record<string, string>) => {
		const res = { setHeader: jest.fn(), end: jest.fn(), statusCode: 200 };
		const next = jest.fn();

		createEngineCorsMiddleware(allowedOriginService)(
			{ method, headers } as unknown as IncomingMessage,
			res as unknown as ServerResponse,
			next,
		);

		return { res, next };
	};

	it('passes through without headers when there is no Origin', () => {
		const { res, next } = run('GET', {});

		expect(next).toHaveBeenCalled();
		expect(res.setHeader).not.toHaveBeenCalled();
	});

	it('passes through without headers for a disallowed origin', () => {
		const { res, next } = run('GET', { origin: 'https://evil.example' });

		expect(next).toHaveBeenCalled();
		expect(res.setHeader).not.toHaveBeenCalled();
	});

	it('reflects an allowed origin', () => {
		const { res, next } = run('GET', { origin: 'https://allowed.example' });

		expect(next).toHaveBeenCalled();
		expect(res.setHeader).toHaveBeenCalledWith('Access-Control-Allow-Origin', 'https://allowed.example');
		expect(res.setHeader).toHaveBeenCalledWith('Vary', 'Origin');
	});

	it('answers an allowed preflight itself', () => {
		const { res, next } = run('OPTIONS', {
			origin: 'https://allowed.example',
			'access-control-request-headers': 'content-type',
		});

		expect(next).not.toHaveBeenCalled();
		expect(res.statusCode).toBe(204);
		expect(res.setHeader).toHaveBeenCalledWith('Access-Control-Allow-Headers', 'content-type');
		expect(res.end).toHaveBeenCalled();
	});
});
