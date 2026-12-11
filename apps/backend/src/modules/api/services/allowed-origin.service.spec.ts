/*
eslint-disable @typescript-eslint/unbound-method
*/
/*
Reason: `expect(Logger.prototype.warn).toHaveBeenCalledWith(...)` reads the
mocked method off the prototype directly (the established pattern for
asserting on `createExtensionLogger` output in this codebase).
*/
import { IncomingMessage } from 'node:http';

import { Logger } from '@nestjs/common';
import { ConfigService as NestConfigService } from '@nestjs/config';

import { AllowedOriginService } from './allowed-origin.service';
import { ClientAddressService } from './client-address.service';
import { TrustedProxyRegistryService } from './trusted-proxy-registry.service';

function request(
	headers: Record<string, string>,
	{ peer = '192.168.1.50', encrypted = false, url = '/api/v1/modules/devices/devices' } = {},
): IncomingMessage {
	return { headers, url, socket: { remoteAddress: peer, encrypted } } as unknown as IncomingMessage;
}

function build(env: Record<string, string | undefined>): {
	service: AllowedOriginService;
	trust: (...addresses: string[]) => void;
} {
	const registry = new TrustedProxyRegistryService();
	const nestConfig = { get: jest.fn((key: string) => env[key]) } as unknown as NestConfigService;
	const service = new AllowedOriginService(nestConfig, new ClientAddressService(registry));

	return { service, trust: (...addresses) => registry.register({ id: 'test', addresses: () => addresses }) };
}

describe('AllowedOriginService', () => {
	beforeEach(() => {
		(Logger.prototype.warn as jest.Mock).mockClear();
	});

	describe('FB_CORS_ORIGIN unset (same-origin default)', () => {
		const { service } = build({ NODE_ENV: 'production' });
		const direct = request({ host: '192.168.1.100:3000' });

		it('allows requests without an Origin header', () => {
			expect(service.isAllowedOrigin(undefined, direct)).toBe(true);
			expect(service.isAllowedOrigin('', direct)).toBe(true);
		});

		it('allows the admin served by the backend (same origin)', () => {
			expect(service.isAllowedOrigin('http://192.168.1.100:3000', direct)).toBe(true);
		});

		it('rejects any other origin', () => {
			expect(service.isAllowedOrigin('https://evil.example', direct)).toBe(false);
			expect(service.isAllowedOrigin('http://192.168.1.100:3001', direct)).toBe(false);
			expect(service.isAllowedOrigin('http://192.168.1.100', direct)).toBe(false);
			expect(service.isAllowedOrigin('http://localhost:3003', direct)).toBe(false);
		});

		it('rejects null, malformed and repeated origins', () => {
			expect(service.isAllowedOrigin('null', direct)).toBe(false);
			expect(service.isAllowedOrigin('not an origin', direct)).toBe(false);
			expect(service.isAllowedOrigin(['http://192.168.1.100:3000', 'http://192.168.1.100:3000'], direct)).toBe(false);
		});

		it('has no configured origins', () => {
			expect(service.getConfiguredOrigins()).toEqual([]);
			expect(service.allowsAnyOrigin()).toBe(false);
		});

		it('rejects an origin when the request has no Host header', () => {
			expect(service.isAllowedOrigin('http://192.168.1.100:3000', request({}))).toBe(false);
		});

		it('matches the default port only when the Host header omits it consistently', () => {
			const onDefaultPort = request({ host: 'panel.local' });

			expect(service.isAllowedOrigin('http://panel.local', onDefaultPort)).toBe(true);
			expect(service.isAllowedOrigin('http://panel.local:80', onDefaultPort)).toBe(true);
			expect(service.isAllowedOrigin('http://panel.local:8080', onDefaultPort)).toBe(false);
		});
	});

	describe('same-origin behind proxies', () => {
		it('uses X-Forwarded-Host and X-Forwarded-Proto from a trusted proxy', () => {
			const { service, trust } = build({});

			trust('127.0.0.1');

			const tunnelled = request(
				{ host: '127.0.0.1:3000', 'x-forwarded-host': 'panel.example.com', 'x-forwarded-proto': 'https' },
				{ peer: '127.0.0.1' },
			);

			expect(service.isAllowedOrigin('https://panel.example.com', tunnelled)).toBe(true);
			// The forwarded scheme is known to be HTTPS, so the plain-HTTP origin is a different origin.
			expect(service.isAllowedOrigin('http://panel.example.com', tunnelled)).toBe(false);
			expect(service.isAllowedOrigin('http://127.0.0.1:3000', tunnelled)).toBe(false);
		});

		it('ignores X-Forwarded-Host from an untrusted peer', () => {
			const { service } = build({});

			const spoofed = request({ host: '192.168.1.100:3000', 'x-forwarded-host': 'evil.example' });

			expect(service.isAllowedOrigin('http://evil.example', spoofed)).toBe(false);
			expect(service.isAllowedOrigin('https://evil.example', spoofed)).toBe(false);
			expect(service.isAllowedOrigin('http://192.168.1.100:3000', spoofed)).toBe(true);
		});

		it('accepts the https origin of the same host behind an untrusted TLS-terminating proxy', () => {
			const { service } = build({});

			// nginx forwarding `Host: panel.example.com` over plain HTTP, not listed in FB_TRUSTED_PROXIES.
			const proxied = request({ host: 'panel.example.com', 'x-forwarded-proto': 'https' }, { peer: '192.168.1.2' });

			expect(service.isAllowedOrigin('https://panel.example.com', proxied)).toBe(true);
			expect(service.isAllowedOrigin('https://other.example.com', proxied)).toBe(false);
		});

		it('requires an https origin on a direct TLS connection', () => {
			const { service } = build({});

			const tls = request({ host: 'panel.local:3443' }, { encrypted: true });

			expect(service.isAllowedOrigin('https://panel.local:3443', tls)).toBe(true);
			expect(service.isAllowedOrigin('http://panel.local:3443', tls)).toBe(false);
		});

		it('exposes the rebuilt request origin', () => {
			const { service, trust } = build({});

			trust('127.0.0.1');

			expect(service.getRequestOrigin(request({ host: '192.168.1.100:3000' }))).toBe('http://192.168.1.100:3000');
			expect(
				service.getRequestOrigin(
					request(
						{ host: 'x', 'x-forwarded-host': 'Panel.Example.com', 'x-forwarded-proto': 'https' },
						{ peer: '127.0.0.1' },
					),
				),
			).toBe('https://panel.example.com');
			expect(service.getRequestOrigin(request({}))).toBeNull();
		});
	});

	describe('FB_CORS_ORIGIN set', () => {
		const direct = request({ host: '192.168.1.100:3000' });

		it('allows exactly the listed origins, normalised', () => {
			const { service } = build({ FB_CORS_ORIGIN: 'https://ha.example.com:8123, HTTP://Admin.Local:8080/' });

			expect(service.getConfiguredOrigins()).toEqual(['https://ha.example.com:8123', 'http://admin.local:8080']);
			expect(service.isAllowedOrigin('https://ha.example.com:8123', direct)).toBe(true);
			expect(service.isAllowedOrigin('http://admin.local:8080', direct)).toBe(true);
			expect(service.isAllowedOrigin('https://ha.example.com', direct)).toBe(false);
			expect(service.isAllowedOrigin('http://ha.example.com:8123', direct)).toBe(false);
			expect(service.isAllowedOrigin('https://ha.example.com.evil.example:8123', direct)).toBe(false);
		});

		it('still allows same-origin and Origin-less requests', () => {
			const { service } = build({ FB_CORS_ORIGIN: 'https://ha.example.com' });

			expect(service.isAllowedOrigin('http://192.168.1.100:3000', direct)).toBe(true);
			expect(service.isAllowedOrigin(undefined, direct)).toBe(true);
		});

		it('warns about and ignores malformed entries', () => {
			const { service } = build({ FB_CORS_ORIGIN: 'https://ok.example, *.example.com, https://ok.example/path, ,' });

			expect(service.getConfiguredOrigins()).toEqual(['https://ok.example']);
			expect(Logger.prototype.warn).toHaveBeenCalledWith(
				expect.stringContaining('Ignoring malformed FB_CORS_ORIGIN entry'),
				expect.anything(),
			);
			expect((Logger.prototype.warn as jest.Mock).mock.calls).toHaveLength(2);
		});

		it('warns about and ignores entries with characters outside a valid host', () => {
			const { service } = build({
				FB_CORS_ORIGIN:
					"https://ok.example, https://example.com;script-src, https://exa'mple.com, https://ok.example:0",
			});

			expect(service.getConfiguredOrigins()).toEqual(['https://ok.example']);
			expect((Logger.prototype.warn as jest.Mock).mock.calls).toHaveLength(3);
			expect(service.isAllowedOrigin('https://example.com;script-src', direct)).toBe(false);
		});

		it('allows the null origin only when listed', () => {
			expect(build({ FB_CORS_ORIGIN: 'https://ok.example' }).service.isAllowedOrigin('null', direct)).toBe(false);
			expect(build({ FB_CORS_ORIGIN: 'null' }).service.isAllowedOrigin('null', direct)).toBe(true);
		});

		it('admits every origin with *', () => {
			const { service } = build({ FB_CORS_ORIGIN: '*' });

			expect(service.allowsAnyOrigin()).toBe(true);
			expect(service.isAllowedOrigin('https://anything.example', direct)).toBe(true);
			expect(service.isAllowedOrigin('null', direct)).toBe(true);
		});

		it('replaces the development defaults', () => {
			const { service } = build({ NODE_ENV: 'development', FB_CORS_ORIGIN: 'https://ok.example' });

			expect(service.isAllowedOrigin('http://localhost:3003', direct)).toBe(false);
		});
	});

	describe('development defaults', () => {
		const direct = request({ host: 'localhost:3000' });

		it('allows the Vite dev admin on the default port', () => {
			const { service } = build({ NODE_ENV: 'development' });

			expect(service.isAllowedOrigin('http://localhost:3003', direct)).toBe(true);
			expect(service.isAllowedOrigin('http://127.0.0.1:3003', direct)).toBe(true);
			expect(service.isAllowedOrigin('http://[::1]:3003', direct)).toBe(true);
			expect(service.isAllowedOrigin('http://localhost:4000', direct)).toBe(false);
		});

		it('follows FB_ADMIN_PORT', () => {
			const { service } = build({ NODE_ENV: 'development', FB_ADMIN_PORT: '4000' });

			expect(service.isAllowedOrigin('http://localhost:4000', direct)).toBe(true);
			expect(service.isAllowedOrigin('http://localhost:3003', direct)).toBe(false);
		});

		it('is not applied outside development', () => {
			expect(build({}).service.isAllowedOrigin('http://localhost:3003', direct)).toBe(false);
			expect(build({ NODE_ENV: 'production' }).service.isAllowedOrigin('http://localhost:3003', direct)).toBe(false);
		});
	});

	describe('registered sources', () => {
		const direct = request({ host: '192.168.1.100:3000' }, { url: '/api/v1/modules/mcp?x=1' });

		it('allows contributed origins, scoped by path', () => {
			const { service } = build({});

			service.register({
				id: 'scoped',
				origins: ({ path }) => (path === '/api/v1/modules/mcp' ? ['https://inspector.example/'] : []),
			});

			expect(service.isAllowedOrigin('https://inspector.example', direct)).toBe(true);
			expect(service.isAllowedOrigin('https://inspector.example', request({ host: '192.168.1.100:3000' }))).toBe(false);
		});

		it('ignores invalid contributions and survives a throwing source', () => {
			const { service } = build({});

			service.register({
				id: 'broken',
				origins: () => {
					throw new Error('boom');
				},
			});
			service.register({ id: 'invalid', origins: () => ['https://ok.example/path', 'not an origin'] });

			expect(service.isAllowedOrigin('https://ok.example', direct)).toBe(false);
		});

		it('stops contributing after unregister', () => {
			const { service } = build({});

			service.register({ id: 'remote', origins: () => ['https://panel.example.com'] });
			expect(service.isAllowedOrigin('https://panel.example.com', direct)).toBe(true);

			service.unregister('remote');
			expect(service.isAllowedOrigin('https://panel.example.com', direct)).toBe(false);
		});
	});

	describe('isTrustedOrigin (credential decisions)', () => {
		const direct = request({ host: '192.168.1.100:3000' });

		it('requires an Origin header', () => {
			const { service } = build({ NODE_ENV: 'production' });

			expect(service.isTrustedOrigin(undefined, direct)).toBe(false);
			expect(service.isTrustedOrigin(null, direct)).toBe(false);
			expect(service.isTrustedOrigin('', direct)).toBe(false);
		});

		it('trusts the same origin and listed origins', () => {
			const { service } = build({ NODE_ENV: 'production', FB_CORS_ORIGIN: 'https://admin.example' });

			expect(service.isTrustedOrigin('http://192.168.1.100:3000', direct)).toBe(true);
			expect(service.isTrustedOrigin('https://admin.example', direct)).toBe(true);
			expect(service.isTrustedOrigin('https://evil.example', direct)).toBe(false);
		});

		it('ignores the * wildcard, which only opens CORS', () => {
			const { service } = build({ NODE_ENV: 'production', FB_CORS_ORIGIN: '*' });

			expect(service.isAllowedOrigin('https://evil.example', direct)).toBe(true);
			expect(service.isTrustedOrigin('https://evil.example', direct)).toBe(false);
			expect(service.isTrustedOrigin('http://192.168.1.100:3000', direct)).toBe(true);
		});

		it('never trusts null, even when listed, nor malformed or repeated origins', () => {
			const { service } = build({ NODE_ENV: 'production', FB_CORS_ORIGIN: 'null' });

			expect(service.isAllowedOrigin('null', direct)).toBe(true);
			expect(service.isTrustedOrigin('null', direct)).toBe(false);
			expect(service.isTrustedOrigin('not an origin', direct)).toBe(false);
			expect(service.isTrustedOrigin(['http://192.168.1.100:3000'], direct)).toBe(false);
		});

		it('trusts contributed origins', () => {
			const { service } = build({ NODE_ENV: 'production' });

			service.register({ id: 'remote', origins: () => ['https://home.example.net'] });

			expect(service.isTrustedOrigin('https://home.example.net', direct)).toBe(true);
		});
	});
});
