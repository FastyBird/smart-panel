/**
 * Accept a post-sign-in destination only when it is a path inside this app.
 *
 * Rejects absolute and protocol-relative URLs (`https://…`, `//host`, `/\host`), anything with a
 * backslash or control character, and the sign routes themselves (which would only loop back). The
 * sign-route check ignores letter case because the router matches paths case-insensitively.
 */
export const resolveSignInRedirect = (value: unknown): string | null => {
	if (typeof value !== 'string' || value.length === 0 || value.length > 2048) {
		return null;
	}

	if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\')) {
		return null;
	}

	if (/[\u0000-\u001f\u007f]/.test(value)) {
		return null;
	}

	if (/^\/sign(?:[/?#]|$)/i.test(value)) {
		return null;
	}

	return value;
};
