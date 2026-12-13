import { FastifyReply, FastifyRequest } from 'fastify';

import { ForbiddenException, UnsupportedMediaTypeException } from '@nestjs/common';
import { ConfigService as NestConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';

import { AdminFrameAncestorsService } from '../../api/services/admin-frame-ancestors.service';
import { AllowedOriginService } from '../../api/services/allowed-origin.service';
import { ClientAddressService } from '../../api/services/client-address.service';
import { TrustedProxyRegistryService } from '../../api/services/trusted-proxy-registry.service';
import { REFRESH_TOKEN_COOKIE_PATH } from '../auth.constants';

import { AuthSessionService } from './auth-session.service';

const HOST = '192.168.1.100:3000';
const SELF = `http://${HOST}`;

const request = (
	headers: Record<string, string | string[] | undefined>,
	{ peer = '192.168.1.50', encrypted = false } = {},
): FastifyRequest =>
	({
		headers: { host: HOST, ...headers },
		url: '/api/v1/modules/auth/auth/refresh',
		raw: { socket: { remoteAddress: peer, encrypted } },
		socket: { remoteAddress: peer, encrypted },
	}) as unknown as FastifyRequest;

const replyMock = (): FastifyReply & { header: jest.Mock } => ({ header: jest.fn() }) as never;

describe('AuthSessionService', () => {
	const jwt = new JwtService({ secret: 'test-secret' });

	const build = (env: Record<string, string> = {}) => {
		const registry = new TrustedProxyRegistryService();
		const config = { get: jest.fn((key: string) => env[key]) } as unknown as NestConfigService;
		const clientAddress = new ClientAddressService(registry);
		const service = new AuthSessionService(
			clientAddress,
			new AllowedOriginService(config, clientAddress),
			new AdminFrameAncestorsService(config),
			jwt,
		);

		return { service, trust: (address: string) => registry.register({ id: 'test', addresses: () => [address] }) };
	};

	const token = jwt.sign({ sub: 'user' }, { expiresIn: 3600 });

	describe('setRefreshCookie', () => {
		it('sets an HttpOnly, SameSite=Strict cookie scoped to the auth path, without Secure over HTTP', () => {
			const { service } = build();
			const reply = replyMock();

			service.setRefreshCookie(request({ origin: SELF, 'sec-fetch-site': 'same-origin' }), reply, token);

			expect(reply.header).toHaveBeenCalledTimes(1);
			const [name, value] = reply.header.mock.calls[0] as [string, string];
			expect(name).toBe('set-cookie');
			const attributes = value.split('; ');
			expect(attributes[0]).toBe(`fb_refresh_token=${token}`);
			expect(attributes).toEqual(
				expect.arrayContaining([`Path=${REFRESH_TOKEN_COOKIE_PATH}`, 'HttpOnly', 'SameSite=Strict']),
			);
			expect(REFRESH_TOKEN_COOKIE_PATH).toBe('/api/v1/modules/auth/auth');
			expect(attributes).not.toContain('Secure');
			const maxAge = Number(attributes.find((attribute) => attribute.startsWith('Max-Age='))?.slice(8));
			expect(maxAge).toBeGreaterThan(3590);
			expect(maxAge).toBeLessThanOrEqual(3600);
		});

		it('adds Secure on a direct TLS connection', () => {
			const { service } = build();
			const reply = replyMock();

			service.setRefreshCookie(request({}, { encrypted: true }), reply, token);

			expect((reply.header.mock.calls[0] as string[])[1].split('; ')).toContain('Secure');
		});

		it('adds Secure behind a trusted proxy that forwards https', () => {
			const { service, trust } = build();
			const reply = replyMock();

			trust('192.168.1.50');
			service.setRefreshCookie(request({ 'x-forwarded-proto': 'https' }), reply, token);

			expect((reply.header.mock.calls[0] as string[])[1].split('; ')).toContain('Secure');
		});

		it('adds Secure behind an untrusted TLS proxy that forwards https, as the browser is on HTTPS', () => {
			const { service } = build();
			const reply = replyMock();

			service.setRefreshCookie(request({ 'x-forwarded-proto': 'https, http' }), reply, token);

			expect((reply.header.mock.calls[0] as string[])[1].split('; ')).toContain('Secure');
		});

		it('adds Secure when the browser sends an https Origin over a plain connection', () => {
			const { service } = build();
			const reply = replyMock();

			service.setRefreshCookie(request({ origin: 'https://panel.example.com' }), reply, token);

			expect((reply.header.mock.calls[0] as string[])[1].split('; ')).toContain('Secure');
		});

		it('adds Secure for a null Origin on a non-loopback host, as the scheme is unknown', () => {
			const { service } = build();
			const reply = replyMock();

			service.setRefreshCookie(
				request({ host: 'panel.example.com', origin: 'null', 'sec-fetch-site': 'same-origin' }),
				reply,
				token,
			);

			expect((reply.header.mock.calls[0] as string[])[1].split('; ')).toContain('Secure');
		});

		it('leaves Secure out when an http Origin says the browser is on HTTP, whatever the Host', () => {
			const { service } = build();
			const reply = replyMock();

			service.setRefreshCookie(
				request({ host: 'panel.example.com', origin: 'http://localhost:5173', 'sec-fetch-site': 'same-origin' }),
				reply,
				token,
			);

			expect((reply.header.mock.calls[0] as string[])[1].split('; ')).not.toContain('Secure');
		});

		it.each(['cross-site', 'same-site', 'none'])(
			'adds Secure for an http Origin when Sec-Fetch-Site is %s, as the destination may be on HTTPS',
			(fetchSite) => {
				const { service } = build();
				const reply = replyMock();

				service.setRefreshCookie(
					request({ host: 'api.example.com', origin: 'http://admin.example.com', 'sec-fetch-site': fetchSite }),
					reply,
					token,
				);

				expect((reply.header.mock.calls[0] as string[])[1].split('; ')).toContain('Secure');
			},
		);

		it.each(['localhost:3000', 'admin.localhost', '127.0.0.1:3000', '[::1]:3000', undefined])(
			'leaves Secure out without an Origin on the loopback host %s, which is also reached over HTTP',
			(host) => {
				const { service } = build();
				const reply = replyMock();

				service.setRefreshCookie(request({ host, 'sec-fetch-site': 'same-origin' }), reply, token);

				expect((reply.header.mock.calls[0] as string[])[1].split('; ')).not.toContain('Secure');
			},
		);

		it('fails closed with Secure when nothing shows the scheme on a non-loopback host', () => {
			const { service } = build();
			const reply = replyMock();

			service.setRefreshCookie(request({}), reply, token);

			expect((reply.header.mock.calls[0] as string[])[1].split('; ')).toContain('Secure');
		});

		it('leaves Secure out when a trusted proxy forwards http', () => {
			const { service, trust } = build();
			trust('192.168.1.50');
			const reply = replyMock();

			service.setRefreshCookie(
				request({ host: 'panel.example.com', origin: 'http://panel.example.com', 'x-forwarded-proto': 'http' }),
				reply,
				token,
			);

			expect((reply.header.mock.calls[0] as string[])[1].split('; ')).not.toContain('Secure');
		});

		it('adds Secure when an untrusted peer forwards http, as its claim is no evidence of the scheme', () => {
			const { service } = build();
			const reply = replyMock();

			service.setRefreshCookie(
				request({ origin: 'http://panel.local:3000', 'x-forwarded-proto': 'http' }),
				reply,
				token,
			);

			expect((reply.header.mock.calls[0] as string[])[1].split('; ')).toContain('Secure');
		});

		it('adds Secure for an http Origin without Sec-Fetch-Site on another host, as the destination may be on HTTPS', () => {
			const { service } = build();
			const reply = replyMock();

			service.setRefreshCookie(request({ host: 'api.example.com', origin: 'http://admin.example.com' }), reply, token);

			expect((reply.header.mock.calls[0] as string[])[1].split('; ')).toContain('Secure');
		});

		it.each([
			['192.168.1.100:3000', 'http://192.168.1.100:3000'],
			['panel.local', 'http://panel.local'],
			['panel.local:80', 'http://panel.local'],
			['PANEL.local', 'http://panel.local'],
		])(
			'leaves Secure out for a direct LAN login at %s without Fetch Metadata, as the Origin names that host',
			(host, origin) => {
				const { service } = build();
				const reply = replyMock();

				service.setRefreshCookie(request({ host, origin }), reply, token);

				expect((reply.header.mock.calls[0] as string[])[1].split('; ')).not.toContain('Secure');
			},
		);

		it('adds Secure when the http Origin names the same host on another port', () => {
			const { service } = build();
			const reply = replyMock();

			service.setRefreshCookie(request({ host: 'panel.local:3000', origin: 'http://panel.local' }), reply, token);

			expect((reply.header.mock.calls[0] as string[])[1].split('; ')).toContain('Secure');
		});

		it('adds Secure when a trusted proxy sends several forwarded protocols, as the first entry is unauthenticated', () => {
			const { service, trust } = build();
			trust('192.168.1.50');
			const reply = replyMock();

			service.setRefreshCookie(
				request({ host: '10.0.0.5:3000', origin: 'http://panel.example.com', 'x-forwarded-proto': 'http, https' }),
				reply,
				token,
			);

			expect((reply.header.mock.calls[0] as string[])[1].split('; ')).toContain('Secure');
		});

		it.each(['localhost:3000', '127.0.0.1:3000', '[::1]:3000'])(
			'adds Secure for an http Origin of another port without Sec-Fetch-Site on the loopback host %s',
			(host) => {
				const { service } = build();
				const reply = replyMock();

				service.setRefreshCookie(request({ host, origin: 'http://localhost:8080' }), reply, token);

				expect((reply.header.mock.calls[0] as string[])[1].split('; ')).toContain('Secure');
			},
		);

		it('leaves Secure out behind the admin Vite dev proxy, which rewrites the Host', () => {
			const { service } = build();
			const reply = replyMock();

			service.setRefreshCookie(
				request(
					{ host: '192.168.1.100:3000', origin: 'http://localhost:3003', 'sec-fetch-site': 'same-origin' },
					{ peer: '127.0.0.1' },
				),
				reply,
				token,
			);

			expect((reply.header.mock.calls[0] as string[])[1].split('; ')).not.toContain('Secure');
		});

		it('refuses a value that is not a JWT', () => {
			const { service } = build();
			const reply = replyMock();

			service.setRefreshCookie(request({}), reply, 'a; Domain=evil.example');

			expect(reply.header).not.toHaveBeenCalled();
		});
	});

	describe('clearRefreshCookie', () => {
		it('expires the cookie with the same name, path and flags', () => {
			const { service } = build();
			const reply = replyMock();

			service.clearRefreshCookie(request({}, { encrypted: true }), reply);

			expect(reply.header).toHaveBeenCalledWith(
				'set-cookie',
				`fb_refresh_token=; Path=${REFRESH_TOKEN_COOKIE_PATH}; Max-Age=0; HttpOnly; SameSite=Strict; ` +
					'Expires=Thu, 01 Jan 1970 00:00:00 GMT; Secure',
			);
		});
	});

	describe('readRefreshCookie', () => {
		const { service } = build();

		it('reads the token among other cookies', () => {
			expect(service.readRefreshCookie(request({ cookie: `a=1; fb_refresh_token=${token}; b=2` }))).toBe(token);
			expect(service.readRefreshCookie(request({ cookie: `fb_refresh_token=${token}` }))).toBe(token);
		});

		it('returns null without the cookie, for an empty value or a value that is not a JWT', () => {
			expect(service.readRefreshCookie(request({}))).toBeNull();
			expect(service.readRefreshCookie(request({ cookie: 'other=1' }))).toBeNull();
			expect(service.readRefreshCookie(request({ cookie: 'fb_refresh_token=' }))).toBeNull();
			expect(service.readRefreshCookie(request({ cookie: 'fb_refresh_token="a.b.c"' }))).toBeNull();
			expect(service.readRefreshCookie(request({ cookie: 'fb_refresh_token=not-a-jwt' }))).toBeNull();
			expect(service.readRefreshCookie(request({ cookie: `fb_refresh_token=${'a'.repeat(5000)}.b.c` }))).toBeNull();
			expect(service.readRefreshCookie(request({ cookie: `xfb_refresh_token=${token}` }))).toBeNull();
		});

		it('uses the first of repeated cookies', () => {
			expect(service.readRefreshCookie(request({ cookie: `fb_refresh_token=${token}; fb_refresh_token=x.y.z` }))).toBe(
				token,
			);
		});
	});

	describe('assertCookieRequestAllowed', () => {
		const { service } = build({ FB_CORS_ORIGIN: '*' });
		const json = { 'content-type': 'application/json' };

		it('accepts JSON from the same origin, with a charset, and from non-browser clients', () => {
			expect(() => service.assertCookieRequestAllowed(request({ ...json, origin: SELF }))).not.toThrow();
			expect(() =>
				service.assertCookieRequestAllowed(
					request({ 'content-type': 'Application/JSON; charset=utf-8', origin: SELF }),
				),
			).not.toThrow();
			expect(() => service.assertCookieRequestAllowed(request(json))).not.toThrow();
			expect(() =>
				service.assertCookieRequestAllowed(request({ ...json, 'sec-fetch-site': 'same-origin' })),
			).not.toThrow();
		});

		it.each([undefined, 'text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data', 'application/jsonp'])(
			'refuses content type %p',
			(contentType) => {
				const headers: Record<string, string> = { origin: SELF };

				if (contentType) headers['content-type'] = contentType;

				expect(() => service.assertCookieRequestAllowed(request(headers))).toThrow(UnsupportedMediaTypeException);
			},
		);

		it('refuses a cross-site Origin even when FB_CORS_ORIGIN is *', () => {
			for (const origin of ['https://evil.example', 'null', '', 'http://192.168.1.100:3001']) {
				expect(() => service.assertCookieRequestAllowed(request({ ...json, origin }))).toThrow(ForbiddenException);
			}
		});

		it('refuses Sec-Fetch-Site: cross-site when there is no Origin', () => {
			expect(() => service.assertCookieRequestAllowed(request({ ...json, 'sec-fetch-site': 'cross-site' }))).toThrow(
				ForbiddenException,
			);
		});
	});

	describe('useStorageTransport', () => {
		const storage = { 'x-fb-session-transport': 'storage' };

		it('is refused while embedding is disabled', () => {
			const { service } = build();

			expect(service.useStorageTransport(request({ ...storage, origin: SELF }))).toBe(false);
		});

		it('is granted with embedding enabled to the admin origin', () => {
			const { service } = build({ FB_ADMIN_FRAME_ANCESTORS: 'http://ha.local:8123' });

			expect(service.useStorageTransport(request({ ...storage, origin: SELF }))).toBe(true);
			expect(service.useStorageTransport(request({ 'x-fb-session-transport': ' Storage ', origin: SELF }))).toBe(true);
		});

		it('is refused without the header, for another value, without an Origin or from another origin', () => {
			const { service } = build({ FB_ADMIN_FRAME_ANCESTORS: 'http://ha.local:8123', FB_CORS_ORIGIN: '*' });

			expect(service.useStorageTransport(request({ origin: SELF }))).toBe(false);
			expect(service.useStorageTransport(request({ 'x-fb-session-transport': 'cookie', origin: SELF }))).toBe(false);
			expect(service.useStorageTransport(request(storage))).toBe(false);
			// The framing page itself is not the admin.
			expect(service.useStorageTransport(request({ ...storage, origin: 'http://ha.local:8123' }))).toBe(false);
			expect(service.useStorageTransport(request({ ...storage, origin: 'https://evil.example' }))).toBe(false);
		});
	});
});
