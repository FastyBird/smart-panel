/*
eslint-disable @typescript-eslint/unbound-method
*/
/*
Reason: `expect(Logger.prototype.warn).toHaveBeenCalledWith(...)` reads the
mocked method off the prototype directly (the established pattern for
asserting on `createExtensionLogger` output in this codebase), which ESLint
otherwise flags as an unsafe unbound reference.
*/
import { FastifyRequest } from 'fastify';
import { IncomingMessage } from 'node:http';
import { Socket } from 'socket.io';

import { Logger } from '@nestjs/common';

import { ClientAddressService } from './client-address.service';
import { TrustedProxyRegistryService } from './trusted-proxy-registry.service';

type Handshake = Socket['handshake'];

function fastifyRequest(
	headers: Record<string, string | string[]>,
	remoteAddress: string,
	encrypted = false,
): FastifyRequest {
	return {
		headers,
		raw: { socket: { remoteAddress, encrypted } },
	} as unknown as FastifyRequest;
}

function incomingMessage(headers: Record<string, string | string[]>, remoteAddress: string): IncomingMessage {
	return {
		headers,
		socket: { remoteAddress },
	} as unknown as IncomingMessage;
}

function handshake(headers: Record<string, string | string[]>, address: string, secure = false): Handshake {
	return { headers, address, secure } as unknown as Handshake;
}

describe('ClientAddressService', () => {
	let registry: TrustedProxyRegistryService;
	let service: ClientAddressService;

	const trust = (...addresses: string[]) => registry.register({ id: 'test', addresses: () => addresses });

	beforeEach(() => {
		registry = new TrustedProxyRegistryService();
		service = new ClientAddressService(registry);
		// `jest.setup.ts` re-installs this spy every test but reuses the
		// same mock instance, so call history otherwise leaks across `it`
		// blocks within this file.
		(Logger.prototype.warn as jest.Mock).mockClear();
	});

	describe('untrusted peer', () => {
		it('returns the peer address and ignores X-Forwarded-For', () => {
			const request = fastifyRequest({ 'x-forwarded-for': '203.0.113.5' }, '198.51.100.1');

			expect(service.resolve(request)).toEqual({
				address: '198.51.100.1',
				forwarded: false,
				secure: false,
				peer: '198.51.100.1',
				ignoredForwardedHeaders: true,
			});
		});

		it('reports ignoredForwardedHeaders: false when no forwarded headers were sent at all', () => {
			const request = fastifyRequest({}, '198.51.100.1');

			expect(service.resolve(request)).toEqual({
				address: '198.51.100.1',
				forwarded: false,
				secure: false,
				peer: '198.51.100.1',
				ignoredForwardedHeaders: false,
			});
		});

		// The building block behind the RA-1 loopback-bypass fix: an
		// unrecognised reverse proxy bound to loopback (cloudflared,
		// `tailscale serve`, a local nginx) is an untrusted peer whose
		// X-Forwarded-For must be visibly flagged as ignored, so a caller
		// like RegistrationGuard can refuse to treat the resolved (loopback)
		// address as a genuinely direct, trusted connection.
		it('flags ignoredForwardedHeaders even when the untrusted peer is loopback', () => {
			const request = fastifyRequest({ 'x-forwarded-for': '203.0.113.5' }, '127.0.0.1');

			const resolved = service.resolve(request);

			expect(resolved.address).toBe('127.0.0.1');
			expect(resolved.ignoredForwardedHeaders).toBe(true);
		});

		it('does not flag ignoredForwardedHeaders for a genuinely direct loopback peer', () => {
			const request = fastifyRequest({}, '127.0.0.1');

			const resolved = service.resolve(request);

			expect(resolved.address).toBe('127.0.0.1');
			expect(resolved.ignoredForwardedHeaders).toBe(false);
		});

		// RFC 7239: this backend never parses `Forwarded` for address
		// resolution (the four X-*/CF-* headers above cover every proxy it
		// needs to trust), but a loopback proxy that only emits `Forwarded`
		// must still lose the localhost bypass — otherwise a proxy that
		// happens to speak RFC 7239 instead of the de-facto X-* headers would
		// slip past ignoredForwardedHeaders entirely.
		it('flags ignoredForwardedHeaders for an untrusted peer that only sends the RFC 7239 Forwarded header', () => {
			const request = fastifyRequest({ forwarded: 'for=203.0.113.9' }, '127.0.0.1');

			const resolved = service.resolve(request);

			expect(resolved.address).toBe('127.0.0.1');
			expect(resolved.forwarded).toBe(false);
			expect(resolved.ignoredForwardedHeaders).toBe(true);
		});

		it('ignores X-Forwarded-Proto too, falling back to the raw connection state', () => {
			const request = fastifyRequest(
				{ 'x-forwarded-for': '203.0.113.5', 'x-forwarded-proto': 'https' },
				'198.51.100.1',
				false,
			);

			expect(service.resolve(request).secure).toBe(false);
		});

		it('logs a warning once per peer per hour when forwarded headers are present', () => {
			const nowSpy = jest.spyOn(Date, 'now');
			nowSpy.mockReturnValue(1_000_000);

			const request = fastifyRequest({ 'x-forwarded-for': '203.0.113.5' }, '198.51.100.1');
			service.resolve(request);
			service.resolve(request);

			expect(Logger.prototype.warn).toHaveBeenCalledTimes(1);
			expect(Logger.prototype.warn).toHaveBeenCalledWith(
				'[ClientAddressService] Forwarded headers ignored from untrusted peer: 198.51.100.1',
				expect.objectContaining({ tag: 'api-module' }),
			);

			// Still inside the one-hour window: no additional warning.
			nowSpy.mockReturnValue(1_000_000 + 30 * 60 * 1000);
			service.resolve(request);
			expect(Logger.prototype.warn).toHaveBeenCalledTimes(1);

			// Past the one-hour window: warns again.
			nowSpy.mockReturnValue(1_000_000 + 61 * 60 * 1000);
			service.resolve(request);
			expect(Logger.prototype.warn).toHaveBeenCalledTimes(2);

			nowSpy.mockRestore();
		});

		it('does not warn when no forwarded headers are present', () => {
			const request = fastifyRequest({}, '198.51.100.1');
			service.resolve(request);

			expect(Logger.prototype.warn).not.toHaveBeenCalled();
		});

		it('bounds the per-peer warning map so it cannot grow without limit', () => {
			for (let i = 0; i < 1500; i++) {
				const peer = `198.51.${Math.floor(i / 256)}.${i % 256}`;
				service.resolve(fastifyRequest({ 'x-forwarded-for': '203.0.113.5' }, peer));
			}

			const warnings = (service as unknown as { untrustedWarnings: Map<string, number> }).untrustedWarnings;
			expect(warnings.size).toBeLessThanOrEqual(1000);
		});

		it('reclaims entries that fell out of their one-hour window on the next insert, ahead of the hard cap', () => {
			const nowSpy = jest.spyOn(Date, 'now');
			nowSpy.mockReturnValue(1_000_000);

			// Warns once, then goes quiet — an hour later this entry is
			// stale and safe to reclaim.
			service.resolve(fastifyRequest({ 'x-forwarded-for': '203.0.113.5' }, '198.60.0.1'));

			nowSpy.mockReturnValue(1_000_000 + 61 * 60 * 1000);

			// A second, still-active peer triggers the next insert.
			service.resolve(fastifyRequest({ 'x-forwarded-for': '203.0.113.5' }, '198.60.0.2'));

			const warnings = (service as unknown as { untrustedWarnings: Map<string, number> }).untrustedWarnings;

			// The stale entry was reclaimed proactively, not just left to
			// linger until the 1000-peer hard cap forces a FIFO eviction
			// that could just as easily land on a still-active peer (`Map.set`
			// on an *existing* key never moves its position, so a
			// repeatedly-active peer can sit at the front of iteration
			// order indefinitely).
			expect(warnings.has('198.60.0.1')).toBe(false);
			expect(warnings.has('198.60.0.2')).toBe(true);

			nowSpy.mockRestore();
		});
	});

	describe('trusted peer', () => {
		it('resolves a single untrusted hop in X-Forwarded-For', () => {
			trust('198.51.100.1');
			const request = fastifyRequest({ 'x-forwarded-for': '203.0.113.5' }, '198.51.100.1');

			expect(service.resolve(request)).toEqual({
				address: '203.0.113.5',
				forwarded: true,
				secure: false,
				peer: '198.51.100.1',
				ignoredForwardedHeaders: false,
			});
		});

		it('walks past two trusted hops to the right-most untrusted entry', () => {
			trust('198.51.100.1', '198.51.100.2');
			const request = fastifyRequest({ 'x-forwarded-for': '203.0.113.5, 198.51.100.2, 198.51.100.1' }, '198.51.100.1');

			expect(service.resolve(request)).toEqual({
				address: '203.0.113.5',
				forwarded: true,
				secure: false,
				peer: '198.51.100.1',
				ignoredForwardedHeaders: false,
			});
		});

		it('falls back to the left-most entry when every hop is trusted', () => {
			trust('198.51.100.1', '198.51.100.2');
			const request = fastifyRequest({ 'x-forwarded-for': '198.51.100.2, 198.51.100.1' }, '198.51.100.1');

			expect(service.resolve(request)).toEqual({
				address: '198.51.100.2',
				forwarded: true,
				secure: false,
				peer: '198.51.100.1',
				ignoredForwardedHeaders: false,
			});
		});

		it('trusts a peer inside a registered IPv4 CIDR range', () => {
			trust('10.0.0.0/8');
			const request = fastifyRequest({ 'x-forwarded-for': '203.0.113.5' }, '10.1.2.3');

			expect(service.resolve(request).address).toBe('203.0.113.5');
			expect(service.resolve(request).forwarded).toBe(true);
		});

		it('trusts a peer inside a registered IPv6 CIDR range', () => {
			trust('fc00::/7');
			const request = fastifyRequest({ 'x-forwarded-for': '2001:db8::1' }, 'fc00::1234');

			expect(service.resolve(request)).toEqual({
				address: '2001:db8::1',
				forwarded: true,
				secure: false,
				peer: 'fc00::1234',
				ignoredForwardedHeaders: false,
			});
		});

		it('falls back to the peer address when X-Forwarded-For is malformed', () => {
			trust('198.51.100.1');
			const request = fastifyRequest({ 'x-forwarded-for': '203.0.113.5, not-an-ip' }, '198.51.100.1');

			expect(service.resolve(request)).toEqual({
				address: '198.51.100.1',
				forwarded: false,
				secure: false,
				peer: '198.51.100.1',
				// The peer itself is trusted here — the fallback is caused by
				// malformed input, not by distrust, so nothing was "ignored"
				// in the ignoredForwardedHeaders sense.
				ignoredForwardedHeaders: false,
			});
		});

		it('does not fall through to X-Real-IP when X-Forwarded-For is malformed', () => {
			trust('198.51.100.1');
			const request = fastifyRequest({ 'x-forwarded-for': 'garbage', 'x-real-ip': '203.0.113.9' }, '198.51.100.1');

			expect(service.resolve(request).address).toBe('198.51.100.1');
			expect(service.resolve(request).forwarded).toBe(false);
		});

		it('falls back to the peer address when no forwarded headers are present at all', () => {
			trust('198.51.100.1');
			const request = fastifyRequest({}, '198.51.100.1');

			expect(service.resolve(request)).toEqual({
				address: '198.51.100.1',
				forwarded: false,
				secure: false,
				peer: '198.51.100.1',
				ignoredForwardedHeaders: false,
			});
		});

		it('falls back to X-Real-IP when X-Forwarded-For is absent', () => {
			trust('198.51.100.1');
			const request = fastifyRequest({ 'x-real-ip': '203.0.113.9' }, '198.51.100.1');

			expect(service.resolve(request)).toEqual({
				address: '203.0.113.9',
				forwarded: true,
				secure: false,
				peer: '198.51.100.1',
				ignoredForwardedHeaders: false,
			});
		});

		it('falls back to CF-Connecting-IP when neither X-Forwarded-For nor X-Real-IP are present', () => {
			trust('198.51.100.1');
			const request = fastifyRequest({ 'cf-connecting-ip': '203.0.113.9' }, '198.51.100.1');

			expect(service.resolve(request)).toEqual({
				address: '203.0.113.9',
				forwarded: true,
				secure: false,
				peer: '198.51.100.1',
				ignoredForwardedHeaders: false,
			});
		});

		it('marks the resolved address secure when X-Forwarded-Proto is https', () => {
			trust('198.51.100.1');
			const request = fastifyRequest(
				{ 'x-forwarded-for': '203.0.113.5', 'x-forwarded-proto': 'https' },
				'198.51.100.1',
			);

			expect(service.resolve(request).secure).toBe(true);
		});

		it('is not secure when X-Forwarded-Proto is present but not https', () => {
			trust('198.51.100.1');
			const request = fastifyRequest({ 'x-forwarded-for': '203.0.113.5', 'x-forwarded-proto': 'http' }, '198.51.100.1');

			expect(service.resolve(request).secure).toBe(false);
		});

		it('falls back to the raw connection state when X-Forwarded-Proto is absent', () => {
			trust('198.51.100.1');
			const request = fastifyRequest({ 'x-forwarded-for': '203.0.113.5' }, '198.51.100.1', true);

			expect(service.resolve(request).secure).toBe(true);
		});
	});

	describe('request shape adapters', () => {
		it('resolves a plain IncomingMessage the same way as a FastifyRequest', () => {
			trust('198.51.100.1');
			const request = incomingMessage({ 'x-forwarded-for': '203.0.113.5' }, '198.51.100.1');

			expect(service.resolve(request)).toEqual({
				address: '203.0.113.5',
				forwarded: true,
				secure: false,
				peer: '198.51.100.1',
				ignoredForwardedHeaders: false,
			});
		});

		it('resolves a socket.io handshake using handshake.headers and handshake.address', () => {
			trust('198.51.100.1');
			const client = handshake({ 'x-forwarded-for': '203.0.113.5' }, '198.51.100.1');

			expect(service.resolve(client)).toEqual({
				address: '203.0.113.5',
				forwarded: true,
				secure: false,
				peer: '198.51.100.1',
				ignoredForwardedHeaders: false,
			});
		});

		it('does not corrupt an IPv6 handshake address (no port to strip)', () => {
			trust('::1');
			const client = handshake({ 'x-forwarded-for': '2001:db8::42' }, '::1');

			expect(service.resolve(client).peer).toBe('::1');
			expect(service.resolve(client).address).toBe('2001:db8::42');
		});

		it('uses handshake.secure as the base secure state', () => {
			const client = handshake({}, '198.51.100.1', true);

			expect(service.resolve(client)).toEqual({
				address: '198.51.100.1',
				forwarded: false,
				secure: true,
				peer: '198.51.100.1',
				ignoredForwardedHeaders: false,
			});
		});

		it('does not throw when a handshake-shaped request has no headers object', () => {
			const client = { address: '198.51.100.1', secure: false } as unknown as Handshake;

			expect(() => service.resolve(client)).not.toThrow();
			expect(service.resolve(client).address).toBe('198.51.100.1');
		});
	});

	describe('address normalisation', () => {
		it('normalises an IPv4-mapped IPv6 peer before matching the trust set', () => {
			trust('198.51.100.1');
			const request = fastifyRequest({ 'x-forwarded-for': '203.0.113.5' }, '::ffff:198.51.100.1');

			expect(service.resolve(request)).toEqual({
				address: '203.0.113.5',
				forwarded: true,
				secure: false,
				peer: '198.51.100.1',
				ignoredForwardedHeaders: false,
			});
		});
	});
	describe('resolveHost', () => {
		it('returns the Host header for an untrusted peer and ignores X-Forwarded-Host', () => {
			const request = fastifyRequest({ host: 'panel.local:3000', 'x-forwarded-host': 'evil.example' }, '198.51.100.1');

			expect(service.resolveHost(request)).toBe('panel.local:3000');
		});

		it('treats X-Forwarded-Host from an untrusted peer as a forwarding header', () => {
			const request = fastifyRequest({ 'x-forwarded-host': 'evil.example' }, '127.0.0.1');

			expect(service.resolve(request).ignoredForwardedHeaders).toBe(true);
		});

		it('returns the first X-Forwarded-Host entry for a trusted peer', () => {
			trust('127.0.0.1');

			const request = incomingMessage(
				{ host: '127.0.0.1:3000', 'x-forwarded-host': 'panel.example.com, inner.example' },
				'127.0.0.1',
			);

			expect(service.resolveHost(request)).toBe('panel.example.com');
		});

		it('falls back to Host for a trusted peer without X-Forwarded-Host', () => {
			trust('127.0.0.1');

			expect(service.resolveHost(handshake({ host: 'panel.example.com' }, '127.0.0.1'))).toBe('panel.example.com');
		});

		it('returns null without any host header', () => {
			expect(service.resolveHost(incomingMessage({}, '198.51.100.1'))).toBeNull();
		});
	});

	describe('resolveTrustedForwardedProto', () => {
		it('returns a single forwarded proto, lower-cased, from a trusted peer', () => {
			trust('10.0.0.1');

			expect(service.resolveTrustedForwardedProto(fastifyRequest({ 'x-forwarded-proto': 'HTTP' }, '10.0.0.1'))).toBe(
				'http',
			);
		});

		it('returns null for several forwarded protos, as a proxy may have appended to a client value', () => {
			trust('10.0.0.1');

			expect(
				service.resolveTrustedForwardedProto(fastifyRequest({ 'x-forwarded-proto': 'http, https' }, '10.0.0.1')),
			).toBeNull();
		});

		it('ignores the forwarded proto of an untrusted peer', () => {
			expect(
				service.resolveTrustedForwardedProto(fastifyRequest({ 'x-forwarded-proto': 'http' }, '198.51.100.1')),
			).toBeNull();
		});

		it('returns null when a trusted peer sends no forwarded proto', () => {
			trust('10.0.0.1');

			expect(service.resolveTrustedForwardedProto(fastifyRequest({}, '10.0.0.1'))).toBeNull();
		});
	});
});
