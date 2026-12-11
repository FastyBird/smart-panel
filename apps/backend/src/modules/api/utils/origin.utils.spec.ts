import { buildOrigin, normalizeOrigin, parseAllowedOriginEntry } from './origin.utils';

describe('origin utils', () => {
	describe('normalizeOrigin', () => {
		it.each([
			['https://example.com', 'https://example.com'],
			['https://example.com/', 'https://example.com'],
			['HTTPS://Example.COM', 'https://example.com'],
			['https://example.com:443', 'https://example.com'],
			['http://example.com:80', 'http://example.com'],
			['http://example.com:8080', 'http://example.com:8080'],
			['http://192.168.1.100:3000', 'http://192.168.1.100:3000'],
			['http://[::1]:3003', 'http://[::1]:3003'],
			['https://bücher.example', 'https://xn--bcher-kva.example'],
			['  https://example.com  ', 'https://example.com'],
			['http://LOCALHOST:3000/', 'http://localhost:3000'],
			['http://smart_panel:3000', 'http://smart_panel:3000'],
			['https://a-b.example.co.uk:65535', 'https://a-b.example.co.uk:65535'],
			['http://10.0.0.1', 'http://10.0.0.1'],
			['http://[2001:DB8::1]:8443', 'http://[2001:db8::1]:8443'],
			['https://[::1]:443', 'https://[::1]'],
		])('normalises %s to %s', (input, expected) => {
			expect(normalizeOrigin(input)).toBe(expected);
		});

		it.each([
			[''],
			['null'],
			['*'],
			['example.com'],
			['ftp://example.com'],
			['file:///etc/passwd'],
			['https://example.com/admin'],
			['https://example.com?x=1'],
			['https://example.com?'],
			['https://example.com#frag'],
			['https://user:pass@example.com'],
			['https://evil.example@example.com'],
			['https://example.com, https://other.example'],
			['https://exa mple.com'],
			['https://example.com;script-src'],
			['https://example.com;'],
			['https://example.com,https://other.example'],
			["https://example.com'"],
			['https://example.com"'],
			['https://example.com`'],
			['https://<example>.com'],
			['https://exa%3Bmple.com'],
			['https://example.com\\evil'],
			['https:\\\\example.com'],
			['https://exa\tmple.com'],
			['https://example.com\n.evil'],
			['https://example.com//'],
			['https://example.com:0'],
			['https://example.com:65536'],
			['https://example.com:abc'],
			['https://-example.com'],
			['https://example-.com'],
			['https://example..com'],
			['https://example.com.'],
			['https://exa$mple.com'],
			['https://exa!mple.com'],
			['https://exa(mple).com'],
			['https://exa&mple.com'],
			['https://exa=mple.com'],
			['https://exa+mple.com'],
			['https://exa~mple.com'],
			['http://256.1.1.1'],
			['http://[::1'],
			['http://[fe80::1%25eth0]'],
			[`https://${'a'.repeat(64)}.example`],
			['ws://example.com'],
			['javascript://example.com'],
		])('rejects %s', (input) => {
			expect(normalizeOrigin(input)).toBeNull();
		});

		it('rejects non-string input', () => {
			expect(normalizeOrigin(null)).toBeNull();
			expect(normalizeOrigin(undefined)).toBeNull();
		});

		it('keeps hosts distinct instead of matching by substring', () => {
			expect(normalizeOrigin('https://example.com.evil.example')).not.toBe(normalizeOrigin('https://example.com'));
			expect(normalizeOrigin('https://evilexample.com')).not.toBe(normalizeOrigin('https://example.com'));
			expect(normalizeOrigin('http://example.com')).not.toBe(normalizeOrigin('https://example.com'));
			expect(normalizeOrigin('https://example.com:8443')).not.toBe(normalizeOrigin('https://example.com'));
		});
	});

	describe('parseAllowedOriginEntry', () => {
		it('keeps the null and wildcard tokens', () => {
			expect(parseAllowedOriginEntry('null')).toBe('null');
			expect(parseAllowedOriginEntry(' * ')).toBe('*');
		});

		it('normalises origins and rejects anything else', () => {
			expect(parseAllowedOriginEntry('https://Admin.Example/')).toBe('https://admin.example');
			expect(parseAllowedOriginEntry('*.example.com')).toBeNull();
			expect(parseAllowedOriginEntry('https://*.example.com')).toBeNull();
			expect(parseAllowedOriginEntry('https://example.com/path')).toBeNull();
		});
	});

	describe('buildOrigin', () => {
		it('builds an origin from scheme and host', () => {
			expect(buildOrigin('http', '192.168.1.100:3000')).toBe('http://192.168.1.100:3000');
			expect(buildOrigin('https', 'Panel.Example.com:443')).toBe('https://panel.example.com');
			expect(buildOrigin('http', '[::1]:3000')).toBe('http://[::1]:3000');
		});

		it('rejects hosts that are not a plain authority', () => {
			expect(buildOrigin('http', '')).toBeNull();
			expect(buildOrigin('http', 'evil.example@panel.local')).toBeNull();
			expect(buildOrigin('http', 'panel.local/evil')).toBeNull();
			expect(buildOrigin('http', 'panel.local?x')).toBeNull();
			expect(buildOrigin('http', 'panel.local\\evil')).toBeNull();
			expect(buildOrigin('http', 'panel local')).toBeNull();
		});
	});
});
