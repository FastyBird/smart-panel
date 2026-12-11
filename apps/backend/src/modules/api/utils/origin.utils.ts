/**
 * Serialised form of an opaque origin (sandboxed iframes, `file:` pages,
 * some redirects). Browsers send it literally as `Origin: null`; it is only
 * ever matched as this exact token, never parsed.
 */
export const NULL_ORIGIN = 'null';

/** `FB_CORS_ORIGIN` token that turns the allowlist off and admits every origin. */
export const WILDCARD_ORIGIN = '*';

/**
 * Normalises an HTTP(S) origin to its WHATWG serialisation (`scheme://host[:port]`,
 * lower-case host, punycode, default port dropped). Returns `null` for anything
 * that is not a bare origin: other schemes, credentials, a path other than `/`,
 * a query or a fragment. Comparing two normalised strings is then an exact
 * scheme + host + port match with no substring or pattern semantics.
 */
export const normalizeOrigin = (value: string | null | undefined): string | null => {
	if (typeof value !== 'string') {
		return null;
	}

	const trimmed = value.trim();

	if (trimmed === '' || /\s/.test(trimmed)) {
		return null;
	}

	let url: URL;

	try {
		url = new URL(trimmed);
	} catch {
		return null;
	}

	if (url.protocol !== 'http:' && url.protocol !== 'https:') {
		return null;
	}

	if (url.username !== '' || url.password !== '' || url.search !== '' || url.hash !== '') {
		return null;
	}

	if (url.pathname !== '/' && url.pathname !== '') {
		return null;
	}

	// `new URL('https://example.com?')` keeps an empty search, which `search`
	// reports as ''. Reject the raw markers too, so only a real bare origin
	// (optionally with one trailing slash) is accepted.
	if (trimmed.includes('?') || trimmed.includes('#')) {
		return null;
	}

	// WHATWG URL accepts `*` in a host, but wildcard subdomains are not supported:
	// refuse them rather than silently matching only the literal `*` label.
	if (url.hostname === '' || url.hostname.includes('*')) {
		return null;
	}

	return url.origin;
};

/** One parsed `FB_CORS_ORIGIN` entry: a normalised origin, `null`, `*`, or invalid. */
export const parseAllowedOriginEntry = (entry: string): string | null => {
	const trimmed = entry.trim();

	if (trimmed === WILDCARD_ORIGIN || trimmed === NULL_ORIGIN) {
		return trimmed;
	}

	return normalizeOrigin(trimmed);
};

/**
 * The origin a request reached this server under, given the effective host
 * (`Host`, or `X-Forwarded-Host` from a trusted proxy) and scheme. `null`
 * when the host is not a plain `host[:port]` authority.
 */
export const buildOrigin = (scheme: 'http' | 'https', host: string): string | null => {
	const trimmed = host.trim();

	if (trimmed === '' || /[\s/\\?#@]/.test(trimmed)) {
		return null;
	}

	return normalizeOrigin(`${scheme}://${trimmed}`);
};
