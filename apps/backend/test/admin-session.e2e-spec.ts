import { useContainer } from 'class-validator';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { AddressInfo } from 'net';
import { tmpdir } from 'os';
import path from 'path';
import request from 'supertest';
import { DataSource } from 'typeorm';

import helmet from '@fastify/helmet';
import fastifyStatic from '@fastify/static';
import { ValidationPipe, VersioningType } from '@nestjs/common';
import { ConfigService as NestConfigService } from '@nestjs/config';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';

import { AppModule } from '../src/app.module';
import { createGlobalExceptionFilters } from '../src/common/filters/global-filters';
import { AdminFrameAncestorsService } from '../src/modules/api/services/admin-frame-ancestors.service';
import { AllowedOriginService } from '../src/modules/api/services/allowed-origin.service';
import { createHttpCorsOptionsDelegate } from '../src/modules/api/utils/cors.utils';
import { registerFrameAncestorsHook } from '../src/modules/api/utils/frame-ancestors.utils';
import { REFRESH_TOKEN_REUSE_GRACE_MS } from '../src/modules/auth/auth.constants';
import { RefreshTokenEntity } from '../src/modules/auth/entities/auth.entity';
import { DisplayAwareThrottlerGuard } from '../src/modules/auth/guards/display-aware-throttler.guard';
import { hashToken } from '../src/modules/auth/utils/token.utils';

const AUTH = '/api/v1/modules/auth/auth';
const HA_ORIGIN = 'http://ha.local:8123';
const EVIL_ORIGIN = 'https://evil.example';
const CREDENTIALS = { username: 'session-owner', password: 'securePassword123!' };

interface TokenBody {
	data: { access_token: string; refresh_token: string };
}

interface Booted {
	app: NestFastifyApplication;
	selfOrigin: string;
	adminRoot: string;
}

/** Boots the app wired like `main.ts` for everything this spec touches: helmet, frame-ancestors, static admin, filters. */
const boot = async (env: Record<string, string>): Promise<Booted> => {
	const adminRoot = mkdtempSync(path.join(tmpdir(), 'fb-admin-'));

	writeFileSync(path.join(adminRoot, 'index.html'), '<!doctype html><title>admin</title>');
	mkdirSync(path.join(adminRoot, 'assets'));
	writeFileSync(path.join(adminRoot, 'assets', 'app.js'), 'void 0;');

	Object.assign(process.env, env, { FB_ADMIN_UI_PATH: adminRoot });

	const moduleFixture = await Test.createTestingModule({
		imports: [AppModule.register({ moduleExtensions: [], pluginExtensions: [] })],
	}).compile();

	const app = moduleFixture.createNestApplication<NestFastifyApplication>(new FastifyAdapter());

	await app.register(helmet as never, { contentSecurityPolicy: false, frameguard: false });
	registerFrameAncestorsHook(app.getHttpAdapter().getInstance(), app.get(AdminFrameAncestorsService));
	await app.register(fastifyStatic as never, { root: adminRoot, wildcard: true, decorateReply: true });

	app.useGlobalFilters(...createGlobalExceptionFilters(app.get(NestConfigService)));
	app.useGlobalPipes(
		new ValidationPipe({
			transform: true,
			whitelist: true,
			forbidNonWhitelisted: true,
			transformOptions: { enableImplicitConversion: true },
		}),
	);
	app.setGlobalPrefix('api');
	app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
	app.enableCors({ delegator: createHttpCorsOptionsDelegate(app.get(AllowedOriginService)) });
	useContainer(moduleFixture, { fallbackOnErrors: true });

	await app.listen(0, '127.0.0.1');

	const port = (app.getHttpServer().address() as AddressInfo).port;

	await request(app.getHttpServer())
		.post(`${AUTH}/register`)
		.send({ data: { ...CREDENTIALS, email: 'session-owner@example.com' } })
		.expect(204);

	return { app, selfOrigin: `http://127.0.0.1:${port}`, adminRoot };
};

const shutdown = async (booted: Booted | undefined, env: Record<string, string>): Promise<void> => {
	for (const key of [...Object.keys(env), 'FB_ADMIN_UI_PATH']) {
		delete process.env[key];
	}

	await booted?.app.close();

	if (booted) rmSync(booted.adminRoot, { recursive: true, force: true });
};

/** The `fb_refresh_token` Set-Cookie header of a response, split into attributes, or `null`. */
const sessionCookie = (response: request.Response): string[] | null => {
	const raw = response.headers['set-cookie'] as unknown;
	const cookies = Array.isArray(raw) ? (raw as string[]) : typeof raw === 'string' ? [raw] : [];
	const cookie = cookies.find((value) => value.startsWith('fb_refresh_token='));

	return cookie ? cookie.split('; ') : null;
};

const cookieValue = (attributes: string[] | null): string => (attributes?.[0] ?? '').slice('fb_refresh_token='.length);

describe('Admin session (e2e)', () => {
	beforeAll(() => {
		// Many logins and refreshes in a row; throttling has its own e2e spec.
		jest
			.spyOn(DisplayAwareThrottlerGuard.prototype as unknown as { shouldSkip: () => Promise<boolean> }, 'shouldSkip')
			.mockResolvedValue(true);
	});

	describe('with embedding enabled', () => {
		// The supertest client connects over loopback, so it is a trusted proxy for the forwarded-proto cases.
		const env = { FB_ADMIN_FRAME_ANCESTORS: HA_ORIGIN, FB_TRUSTED_PROXIES: '127.0.0.1' };
		let booted: Booted;
		let server: ReturnType<NestFastifyApplication['getHttpServer']>;

		beforeAll(async () => {
			booted = await boot(env);
			server = booted.app.getHttpServer();
		});

		afterAll(async () => {
			await shutdown(booted, env);
		});

		const login = (headers: Record<string, string> = {}) =>
			request(server).post(`${AUTH}/login`).set(headers).send({ data: CREDENTIALS }).expect(201);

		const refreshWithCookie = (token: string, headers: Record<string, string> = {}) =>
			request(server)
				.post(`${AUTH}/refresh`)
				.set({ Origin: booted.selfOrigin, Cookie: `fb_refresh_token=${token}`, ...headers })
				.send({});

		describe('cookie attributes', () => {
			it('login over HTTP sets an HttpOnly, SameSite=Strict cookie on the auth path, without Secure', async () => {
				const response = await login();
				const body = response.body as TokenBody;
				const cookie = sessionCookie(response);

				expect(body.data.access_token).toEqual(expect.any(String));
				expect(body.data.refresh_token).toEqual(expect.any(String));
				expect(cookie).not.toBeNull();
				expect(cookieValue(cookie)).toBe(body.data.refresh_token);
				expect(cookie).toEqual(
					expect.arrayContaining(['Path=/api/v1/modules/auth/auth', 'HttpOnly', 'SameSite=Strict']),
				);
				expect(cookie).not.toContain('Secure');
			});

			it('adds Secure when a trusted proxy forwards https', async () => {
				const response = await login({ 'X-Forwarded-Proto': 'https' });

				expect(sessionCookie(response)).toContain('Secure');
			});
		});

		describe('refresh', () => {
			it('refreshes from the cookie and rotates it', async () => {
				const first = await login();
				const token = cookieValue(sessionCookie(first));

				const response = await refreshWithCookie(token).expect(201);
				const body = response.body as TokenBody;

				expect(body.data.refresh_token).not.toBe(token);
				expect(cookieValue(sessionCookie(response))).toBe(body.data.refresh_token);
				await request(server)
					.get(`${AUTH}/profile`)
					.set('Authorization', `Bearer ${body.data.access_token}`)
					.expect(200);
			});

			it('still refreshes a body token without Origin or cookie (panel and API clients)', async () => {
				const first = (await login()).body as TokenBody;

				const response = await request(server)
					.post(`${AUTH}/refresh`)
					.send({ data: { token: first.data.refresh_token } })
					.expect(201);

				expect((response.body as TokenBody).data.refresh_token).toEqual(expect.any(String));
			});

			it('answers a concurrent replay within the grace period with the same pair', async () => {
				const token = cookieValue(sessionCookie(await login()));

				const a = (await refreshWithCookie(token).expect(201)).body as TokenBody;
				const b = (await refreshWithCookie(token).expect(201)).body as TokenBody;

				expect(b.data).toEqual(a.data);
			});

			it('treats a replay after the grace period as reuse and revokes the session', async () => {
				const token = cookieValue(sessionCookie(await login()));
				const next = (await refreshWithCookie(token).expect(201)).body as TokenBody;

				await booted.app
					.get(DataSource)
					.getRepository(RefreshTokenEntity)
					.update(
						{ hashedToken: hashToken(token) },
						{ rotatedAt: new Date(Date.now() - REFRESH_TOKEN_REUSE_GRACE_MS - 1000) },
					);

				const replay = await refreshWithCookie(token).expect(403);

				// The cookie is left alone: a stale request must not delete a newer cookie set meanwhile.
				expect(sessionCookie(replay)).toBeNull();
				await refreshWithCookie(next.data.refresh_token).expect(403);
				await request(server)
					.get(`${AUTH}/profile`)
					.set('Authorization', `Bearer ${next.data.access_token}`)
					.expect(401);
			});

			it('answers 403 when there is neither a body token nor a cookie', async () => {
				await request(server).post(`${AUTH}/refresh`).set('Origin', booted.selfOrigin).send({}).expect(403);
			});
		});

		describe('CSRF on cookie requests', () => {
			it('refuses a non-JSON body, a cross-site Origin and Sec-Fetch-Site: cross-site, leaving the token unused', async () => {
				const token = cookieValue(sessionCookie(await login()));

				for (const path of ['refresh', 'logout']) {
					// A text body is not an object, so validation refuses it before the session check.
					await request(server)
						.post(`${AUTH}/${path}`)
						.set({ Origin: booted.selfOrigin, Cookie: `fb_refresh_token=${token}`, 'Content-Type': 'text/plain' })
						.send('{}')
						.expect(400);
					// An empty form passes validation, so only the session check refuses it.
					await request(server)
						.post(`${AUTH}/${path}`)
						.set({
							Origin: booted.selfOrigin,
							Cookie: `fb_refresh_token=${token}`,
							'Content-Type': 'application/x-www-form-urlencoded',
						})
						.expect(415);
				}

				await refreshWithCookie(token, { Origin: EVIL_ORIGIN }).expect(403);
				await refreshWithCookie(token, { Origin: HA_ORIGIN }).expect(403);
				await request(server)
					.post(`${AUTH}/refresh`)
					.set({ Cookie: `fb_refresh_token=${token}`, 'Sec-Fetch-Site': 'cross-site' })
					.send({})
					.expect(403);
				await request(server)
					.post(`${AUTH}/logout`)
					.set({ Origin: EVIL_ORIGIN, Cookie: `fb_refresh_token=${token}` })
					.send({})
					.expect(403);

				// None of the refused requests consumed or revoked the token.
				await refreshWithCookie(token).expect(201);
			});
		});

		describe('logout', () => {
			it('revokes the cookie session and clears the cookie', async () => {
				const body = (await login()).body as TokenBody;

				const response = await request(server)
					.post(`${AUTH}/logout`)
					.set({ Origin: booted.selfOrigin, Cookie: `fb_refresh_token=${body.data.refresh_token}` })
					.send({})
					.expect(204);

				const cookie = sessionCookie(response);

				expect(cookie?.[0]).toBe('fb_refresh_token=');
				expect(cookie).toEqual(expect.arrayContaining(['Max-Age=0', 'Path=/api/v1/modules/auth/auth', 'HttpOnly']));
				await refreshWithCookie(body.data.refresh_token).expect(403);
				await request(server)
					.get(`${AUTH}/profile`)
					.set('Authorization', `Bearer ${body.data.access_token}`)
					.expect(401);
			});

			it('revokes a body token without Origin or cookie', async () => {
				const body = (await login()).body as TokenBody;

				await request(server)
					.post(`${AUTH}/logout`)
					.send({ data: { token: body.data.refresh_token } })
					.expect(204);
				await request(server)
					.post(`${AUTH}/refresh`)
					.send({ data: { token: body.data.refresh_token } })
					.expect(403);
			});

			it('answers 204 for an unknown token and without any token', async () => {
				await request(server)
					.post(`${AUTH}/logout`)
					.send({ data: { token: 'a.b.c' } })
					.expect(204);
				await request(server).post(`${AUTH}/logout`).set('Origin', booted.selfOrigin).send({}).expect(204);
			});
		});

		describe('session transport header', () => {
			it('sets no cookie for the admin origin and returns the refresh token in the body', async () => {
				const response = await login({ Origin: booted.selfOrigin, 'X-FB-Session-Transport': 'storage' });

				expect(sessionCookie(response)).toBeNull();

				const body = response.body as TokenBody;
				const refreshed = await request(server)
					.post(`${AUTH}/refresh`)
					.set({ Origin: booted.selfOrigin, 'X-FB-Session-Transport': 'storage' })
					.send({ data: { token: body.data.refresh_token } })
					.expect(201);

				expect(sessionCookie(refreshed)).toBeNull();
				expect((refreshed.body as TokenBody).data.refresh_token).toEqual(expect.any(String));
			});

			it('expires a cookie that still holds the token rotated under the storage transport', async () => {
				const token = cookieValue(sessionCookie(await login()));

				const refreshed = await request(server)
					.post(`${AUTH}/refresh`)
					.set({ Origin: booted.selfOrigin, 'X-FB-Session-Transport': 'storage', Cookie: `fb_refresh_token=${token}` })
					.send({ data: { token } })
					.expect(201);

				expect(sessionCookie(refreshed)).toEqual(expect.arrayContaining(['fb_refresh_token=', 'Max-Age=0']));
			});

			it('is ignored for any other origin or without one: the cookie is set', async () => {
				for (const headers of [
					{ Origin: HA_ORIGIN, 'X-FB-Session-Transport': 'storage' },
					{ Origin: EVIL_ORIGIN, 'X-FB-Session-Transport': 'storage' },
					{ 'X-FB-Session-Transport': 'storage' },
				]) {
					expect(sessionCookie(await login(headers))).not.toBeNull();
				}
			});
		});

		describe('frame-ancestors', () => {
			it('lets the listed origins frame the admin HTML, also for SPA deep links', async () => {
				for (const url of ['/', '/index.html', '/devices/some-id']) {
					const response = await request(server).get(url).expect(200);

					expect(response.headers['content-type']).toContain('text/html');
					expect(response.headers['content-security-policy']).toBe(`frame-ancestors 'self' ${HA_ORIGIN}`);
					expect(response.headers['x-frame-options']).toBeUndefined();
				}
			});

			it('keeps the allowlist on a 304 revalidation of the admin page (no content type)', async () => {
				for (const url of ['/', '/index.html']) {
					const first = await request(server).get(url).expect(200);
					const etag = first.headers['etag'];
					const lastModified = first.headers['last-modified'];

					expect(etag).toBeDefined();
					expect(lastModified).toBeDefined();

					for (const headers of [{ 'If-None-Match': etag }, { 'If-Modified-Since': lastModified }]) {
						const response = await request(server).get(url).set(headers).expect(304);

						expect(response.headers['content-type']).toBeUndefined();
						expect(response.headers['content-security-policy']).toBe(`frame-ancestors 'self' ${HA_ORIGIN}`);
						expect(response.headers['x-frame-options']).toBeUndefined();
					}
				}
			});

			it('sends the same policy for HEAD as for GET', async () => {
				for (const url of ['/', '/index.html', '/devices/some-id']) {
					const response = await request(server).head(url).expect(200);

					expect(response.headers['content-security-policy']).toBe(`frame-ancestors 'self' ${HA_ORIGIN}`);
					expect(response.headers['x-frame-options']).toBeUndefined();
				}
			});

			it("keeps 'self' and X-Frame-Options on static assets, also when revalidated or fetched with HEAD", async () => {
				const first = await request(server).get('/assets/app.js').expect(200);
				const revalidated = await request(server)
					.get('/assets/app.js')
					.set('If-None-Match', first.headers['etag'])
					.expect(304);
				const head = await request(server).head('/assets/app.js').expect(200);

				for (const response of [first, revalidated, head]) {
					expect(response.headers['content-security-policy']).toBe("frame-ancestors 'self'");
					expect(response.headers['x-frame-options']).toBe('SAMEORIGIN');
				}
			});

			it("keeps 'self' and X-Frame-Options on API responses", async () => {
				const response = await request(server).get(`${AUTH}/profile`).expect(401);

				expect(response.headers['content-security-policy']).toBe("frame-ancestors 'self'");
				expect(response.headers['x-frame-options']).toBe('SAMEORIGIN');
			});
		});
	});

	describe('with embedding disabled (default)', () => {
		let booted: Booted;

		beforeAll(async () => {
			booted = await boot({});
		});

		afterAll(async () => {
			await shutdown(booted, {});
		});

		it("frames the admin HTML for 'self' only, as X-Frame-Options: SAMEORIGIN did", async () => {
			const response = await request(booted.app.getHttpServer()).get('/').expect(200);

			expect(response.headers['content-security-policy']).toBe("frame-ancestors 'self'");
			expect(response.headers['x-frame-options']).toBe('SAMEORIGIN');
		});

		it('ignores the session transport header and sets the cookie', async () => {
			const response = await request(booted.app.getHttpServer())
				.post(`${AUTH}/login`)
				.set({ Origin: booted.selfOrigin, 'X-FB-Session-Transport': 'storage' })
				.send({ data: CREDENTIALS })
				.expect(201);

			expect(sessionCookie(response)).not.toBeNull();
		});
	});
});
