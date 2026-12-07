import { describe, expect, it } from 'vitest';

import { resolveSignInRedirect } from './sign-in-redirect';

describe('resolveSignInRedirect', (): void => {
	it('accepts paths inside the app', (): void => {
		expect(resolveSignInRedirect('/devices')).toBe('/devices');
		expect(resolveSignInRedirect('/devices/abc?tab=channels#top')).toBe('/devices/abc?tab=channels#top');
		expect(resolveSignInRedirect('/mcp-oauth-consent?interaction=opaque-id')).toBe('/mcp-oauth-consent?interaction=opaque-id');
	});

	it('rejects external, protocol-relative and malformed destinations', (): void => {
		expect(resolveSignInRedirect(undefined)).toBeNull();
		expect(resolveSignInRedirect(['/devices'])).toBeNull();
		expect(resolveSignInRedirect('')).toBeNull();
		expect(resolveSignInRedirect('https://attacker.example/')).toBeNull();
		expect(resolveSignInRedirect('//attacker.example/')).toBeNull();
		expect(resolveSignInRedirect('/\\attacker.example/')).toBeNull();
		expect(resolveSignInRedirect('devices')).toBeNull();
		expect(resolveSignInRedirect('/devices\n')).toBeNull();
		expect(resolveSignInRedirect(`/${'a'.repeat(2048)}`)).toBeNull();
	});

	it('rejects the sign routes, which would only loop back', (): void => {
		expect(resolveSignInRedirect('/sign')).toBeNull();
		expect(resolveSignInRedirect('/sign/in?redirect=/devices')).toBeNull();
		expect(resolveSignInRedirect('/signals')).toBe('/signals');
	});

	it('rejects the sign routes in any letter case, as the router matches them case-insensitively', (): void => {
		expect(resolveSignInRedirect('/SIGN')).toBeNull();
		expect(resolveSignInRedirect('/SIGN/in?redirect=/devices')).toBeNull();
		expect(resolveSignInRedirect('/Sign/Up')).toBeNull();
		expect(resolveSignInRedirect('/SIGNALS')).toBe('/SIGNALS');
	});
});
