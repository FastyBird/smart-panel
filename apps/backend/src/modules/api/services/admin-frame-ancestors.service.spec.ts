/*
eslint-disable @typescript-eslint/unbound-method
*/
/*
Reason: asserting on `createExtensionLogger` output reads the mocked method off the Logger prototype.
*/
import { Logger } from '@nestjs/common';
import { ConfigService as NestConfigService } from '@nestjs/config';

import { AdminFrameAncestorsService } from './admin-frame-ancestors.service';

const build = (value: string | undefined): AdminFrameAncestorsService =>
	new AdminFrameAncestorsService({
		get: jest.fn((key: string) => (key === 'FB_ADMIN_FRAME_ANCESTORS' ? value : undefined)),
	} as unknown as NestConfigService);

describe('AdminFrameAncestorsService', () => {
	beforeEach(() => {
		(Logger.prototype.warn as jest.Mock).mockClear();
	});

	it.each([undefined, '', '   ', ' , '])('disables embedding when the setting is %p', (value) => {
		const service = build(value);

		expect(service.getAncestors()).toEqual([]);
		expect(service.isEmbeddingEnabled()).toBe(false);
		expect(service.frameAncestorsDirective(true)).toBe("frame-ancestors 'self'");
		expect(service.frameAncestorsDirective(false)).toBe("frame-ancestors 'self'");
	});

	it('normalises comma- and space-separated origins and drops duplicates', () => {
		const service = build('http://HA.local:8123/, https://ha.example.com:443  http://ha.local:8123');

		expect(service.getAncestors()).toEqual(['http://ha.local:8123', 'https://ha.example.com']);
		expect(service.isEmbeddingEnabled()).toBe(true);
	});

	it('applies the allowlist to the admin HTML only', () => {
		const service = build('http://ha.local:8123');

		expect(service.frameAncestorsDirective(true)).toBe("frame-ancestors 'self' http://ha.local:8123");
		expect(service.frameAncestorsDirective(false)).toBe("frame-ancestors 'self'");
	});

	it('ignores entries that would widen the policy or inject into the header', () => {
		const service = build(
			"*, null, 'none', https://*.example.com, http://ha.local/path, javascript:alert(1), https://ok.example;script-src *",
		);

		expect(service.getAncestors()).toEqual([]);
		// Whitespace separates entries, so the last one is two rejected entries.
		expect(Logger.prototype.warn).toHaveBeenCalledTimes(8);
	});

	it('accepts IPv4 and internationalised hosts', () => {
		const service = build('http://192.168.1.10:8123, https://bücher.example');

		expect(service.getAncestors()).toEqual(['http://192.168.1.10:8123', 'https://xn--bcher-kva.example']);
	});

	it('ignores IPv6 hosts, which the CSP host-source grammar cannot express', () => {
		const service = build('http://[fd00::1]:8123, https://ha.example.com');

		expect(service.getAncestors()).toEqual(['https://ha.example.com']);
		expect(Logger.prototype.warn).toHaveBeenCalledTimes(1);
		expect(service.frameAncestorsDirective(true)).toBe("frame-ancestors 'self' https://ha.example.com");
	});

	it('keeps valid entries next to rejected ones', () => {
		const service = build('*, https://ha.example.com');

		expect(service.getAncestors()).toEqual(['https://ha.example.com']);
	});

	it('returns a copy, so callers cannot change the allowlist', () => {
		const service = build('https://ha.example.com');

		service.getAncestors().push('https://evil.example');

		expect(service.getAncestors()).toEqual(['https://ha.example.com']);
	});
});
