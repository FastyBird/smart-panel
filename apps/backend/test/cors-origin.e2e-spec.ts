import { AddressInfo } from 'net';
import request from 'supertest';
import WebSocket from 'ws';

import { VersioningType } from '@nestjs/common';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';

import { AppModule } from '../src/app.module';
import { AllowedOriginService } from '../src/modules/api/services/allowed-origin.service';
import { createHttpCorsOptionsDelegate } from '../src/modules/api/utils/cors.utils';

const STATUS_ROUTE = '/api/v1/modules/displays/register/status';
const ALLOWED_ORIGIN = 'https://allowed.example';
const EVIL_ORIGIN = 'https://evil.example';

/**
 * `FB_CORS_ORIGIN` end to end: the HTTP CORS layer (wired exactly like
 * `main.ts`) and the socket.io handshake must agree on which browser origins
 * may talk to the backend. Same-origin and Origin-less requests always work;
 * listed origins get CORS headers; anything else gets none, and its websocket
 * handshake is refused.
 */
describe('CORS origin allowlist (e2e)', () => {
	let app: NestFastifyApplication;
	let port: number;
	let selfOrigin: string;

	beforeAll(async () => {
		process.env.FB_CORS_ORIGIN = `${ALLOWED_ORIGIN}, not-an-origin`;
		// Supertest and `ws` connect over the IPv4 loopback, so this makes the
		// test client a trusted proxy for the forwarded-host case below.
		process.env.FB_TRUSTED_PROXIES = '127.0.0.1';

		const dynamicAppModule = AppModule.register({ moduleExtensions: [], pluginExtensions: [] });
		const moduleFixture = await Test.createTestingModule({ imports: [dynamicAppModule] }).compile();

		app = moduleFixture.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
		app.setGlobalPrefix('api');
		app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
		app.enableCors({ delegator: createHttpCorsOptionsDelegate(app.get(AllowedOriginService)) });

		await app.listen(0, '127.0.0.1');

		port = (app.getHttpServer().address() as AddressInfo).port;
		selfOrigin = `http://127.0.0.1:${port}`;
	});

	afterAll(async () => {
		delete process.env.FB_CORS_ORIGIN;
		delete process.env.FB_TRUSTED_PROXIES;
		await app.close();
	});

	describe('HTTP', () => {
		it('serves requests without an Origin header, without CORS headers', async () => {
			const response = await request(app.getHttpServer()).get(STATUS_ROUTE);

			expect(response.status).toBe(200);
			expect(response.headers['access-control-allow-origin']).toBeUndefined();
		});

		it('reflects a listed origin', async () => {
			const response = await request(app.getHttpServer()).get(STATUS_ROUTE).set('Origin', ALLOWED_ORIGIN);

			expect(response.status).toBe(200);
			expect(response.headers['access-control-allow-origin']).toBe(ALLOWED_ORIGIN);
			expect(response.headers.vary).toContain('Origin');
		});

		it('answers a listed origin preflight with the API methods', async () => {
			const response = await request(app.getHttpServer())
				.options(STATUS_ROUTE)
				.set('Origin', ALLOWED_ORIGIN)
				.set('Access-Control-Request-Method', 'PATCH')
				.set('Access-Control-Request-Headers', 'authorization, content-type');

			expect(response.status).toBe(204);
			expect(response.headers['access-control-allow-origin']).toBe(ALLOWED_ORIGIN);
			expect(response.headers['access-control-allow-methods']).toContain('PATCH');
			expect(response.headers['access-control-allow-headers']).toBe('authorization, content-type');
		});

		it('allows the same origin the request was served under', async () => {
			const response = await request(app.getHttpServer()).get(STATUS_ROUTE).set('Origin', selfOrigin);

			expect(response.status).toBe(200);
			expect(response.headers['access-control-allow-origin']).toBe(selfOrigin);
		});

		it('allows the forwarded origin behind a trusted proxy', async () => {
			const response = await request(app.getHttpServer())
				.get(STATUS_ROUTE)
				.set('Origin', 'https://panel.example.com')
				.set('X-Forwarded-Host', 'panel.example.com')
				.set('X-Forwarded-Proto', 'https');

			expect(response.headers['access-control-allow-origin']).toBe('https://panel.example.com');
		});

		it('sends no CORS headers to a disallowed origin but still answers', async () => {
			const response = await request(app.getHttpServer()).get(STATUS_ROUTE).set('Origin', EVIL_ORIGIN);

			expect(response.status).toBe(200);
			expect(response.headers['access-control-allow-origin']).toBeUndefined();
		});

		it('does not answer a disallowed preflight with CORS headers', async () => {
			const response = await request(app.getHttpServer())
				.options(STATUS_ROUTE)
				.set('Origin', EVIL_ORIGIN)
				.set('Access-Control-Request-Method', 'DELETE');

			expect(response.status).toBeLessThan(500);
			expect(response.headers['access-control-allow-origin']).toBeUndefined();
			expect(response.headers['access-control-allow-methods']).toBeUndefined();
		});

		it('rejects a null or look-alike origin', async () => {
			for (const origin of ['null', 'https://allowed.example.evil.example', 'http://allowed.example']) {
				const response = await request(app.getHttpServer()).get(STATUS_ROUTE).set('Origin', origin);

				expect(response.headers['access-control-allow-origin']).toBeUndefined();
			}
		});
	});

	describe('websocket gateway', () => {
		const pollingHandshake = '/socket.io/?EIO=4&transport=polling';

		/** Opens a raw engine.io websocket and reports whether the upgrade was accepted. */
		const openWebsocket = (origin?: string): Promise<{ opened: boolean; status?: number }> =>
			new Promise((resolve, reject) => {
				const socket = new WebSocket(
					`ws://127.0.0.1:${port}/socket.io/?EIO=4&transport=websocket`,
					origin === undefined ? {} : { origin },
				);

				socket.once('open', () => {
					socket.close();
					resolve({ opened: true });
				});
				socket.once('unexpected-response', (_req, res) => {
					res.resume();
					socket.terminate();
					resolve({ opened: false, status: res.statusCode });
				});
				socket.once('error', (error) => {
					// `unexpected-response` already settled the promise; anything else is a real failure.
					reject(error);
				});
			});

		it('accepts a websocket handshake without an Origin header', async () => {
			await expect(openWebsocket()).resolves.toEqual({ opened: true });
		});

		it('accepts a websocket handshake from a listed origin', async () => {
			await expect(openWebsocket(ALLOWED_ORIGIN)).resolves.toEqual({ opened: true });
		});

		it('accepts a websocket handshake from the same origin', async () => {
			await expect(openWebsocket(selfOrigin)).resolves.toEqual({ opened: true });
		});

		it('refuses a websocket handshake from a disallowed origin', async () => {
			// engine.io aborts every refused upgrade with `400 Bad Request` (the polling handshake
			// below gets the real 403); the same request from a listed origin opens, so the origin
			// is what was refused.
			await expect(openWebsocket(EVIL_ORIGIN)).resolves.toEqual({ opened: false, status: 400 });
		});

		it('gives a listed origin CORS headers on the polling handshake', async () => {
			const response = await request(app.getHttpServer()).get(pollingHandshake).set('Origin', ALLOWED_ORIGIN);

			expect(response.status).toBe(200);
			expect(response.headers['access-control-allow-origin']).toBe(ALLOWED_ORIGIN);
		});

		it('refuses the polling handshake from a disallowed origin without CORS headers', async () => {
			const response = await request(app.getHttpServer()).get(pollingHandshake).set('Origin', EVIL_ORIGIN);

			expect(response.status).toBe(403);
			expect(response.headers['access-control-allow-origin']).toBeUndefined();
		});
	});
});

describe('CORS origin default without FB_CORS_ORIGIN (e2e)', () => {
	let app: NestFastifyApplication;
	let selfOrigin: string;

	beforeAll(async () => {
		delete process.env.FB_CORS_ORIGIN;

		const dynamicAppModule = AppModule.register({ moduleExtensions: [], pluginExtensions: [] });
		const moduleFixture = await Test.createTestingModule({ imports: [dynamicAppModule] }).compile();

		app = moduleFixture.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
		app.setGlobalPrefix('api');
		app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
		app.enableCors({ delegator: createHttpCorsOptionsDelegate(app.get(AllowedOriginService)) });

		await app.listen(0, '127.0.0.1');

		selfOrigin = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;
	});

	afterAll(async () => {
		await app.close();
	});

	it('allows only the same origin', async () => {
		const same = await request(app.getHttpServer()).get(STATUS_ROUTE).set('Origin', selfOrigin);
		const cross = await request(app.getHttpServer()).get(STATUS_ROUTE).set('Origin', EVIL_ORIGIN);

		expect(same.headers['access-control-allow-origin']).toBe(selfOrigin);
		expect(cross.status).toBe(200);
		expect(cross.headers['access-control-allow-origin']).toBeUndefined();
	});

	it('refuses a cross-origin websocket handshake and keeps Origin-less ones working', async () => {
		const cross = await request(app.getHttpServer())
			.get('/socket.io/?EIO=4&transport=polling')
			.set('Origin', EVIL_ORIGIN);
		const panel = await request(app.getHttpServer()).get('/socket.io/?EIO=4&transport=polling');

		expect(cross.status).toBe(403);
		expect(panel.status).toBe(200);
	});
});
