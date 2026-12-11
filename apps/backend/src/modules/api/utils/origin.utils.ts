/**
 * Serialised form of an opaque origin (sandboxed iframes, `file:` pages,
 * some redirects). Browsers send it literally as `Origin: null`; it is only
 * ever matched as this exact token, never parsed.
 */
export const NULL_ORIGIN = 'null';

/** `FB_CORS_ORIGIN` token that turns the allowlist off and admits every origin. */
export const WILDCARD_ORIGIN = '*';

/**
 * Raw shape of a bare origin before URL parsing: `http(s)://authority` with an optional single trailing slash. The
 * authority may not contain path, query, fragment or userinfo markers, backslashes, whitespace or the CSP/list
 * separators and quotes (`;`, `,`, `'`, `"`, `` ` ``, `<`, `>`) that could break out of a header value.
 */
const RAW_ORIGIN = /^https?:\/\/[^/\\?#@\s;,'"`<>%]+\/?$/i;

/** One DNS label after IDNA/punycode: letters, digits, hyphens and underscores, no leading or trailing hyphen. */
const HOSTNAME_LABEL = /^[a-z0-9_](?:[a-z0-9_-]{0,61}[a-z0-9_])?$/;

/** Dotted-decimal IPv4, as the WHATWG URL parser serialises every IPv4 host. */
const IPV4_HOST = /^(?:\d{1,3}\.){3}\d{1,3}$/;

/** Bracketed IPv6 literal, as the WHATWG URL parser serialises it (already validated by the parser). */
const IPV6_HOST = /^\[[0-9a-f:.]+\]$/;

const isValidHost = (hostname: string): boolean => {
	if (IPV6_HOST.test(hostname)) {
		return true;
	}

	if (IPV4_HOST.test(hostname)) {
		return hostname.split('.').every((octet) => Number(octet) <= 255);
	}

	if (hostname.length > 253) {
		return false;
	}

	return hostname.split('.').every((label) => HOSTNAME_LABEL.test(label));
};

/**
 * Normalises an HTTP(S) origin to its WHATWG serialisation (`scheme://host[:port]`, lower-case host, punycode,
 * default port dropped). Strict: only `http`/`https`, a valid DNS hostname, IPv4 or bracketed IPv6 literal and an
 * optional port 1-65535 are accepted. Returns `null` for anything else: other schemes, credentials, a path other
 * than `/`, a query or fragment, whitespace, percent-escapes, or characters such as `;`, `,` or quotes in the host
 * (`https://example.com;script-src` would otherwise survive the URL parser and inject into a CSP header). Comparing
 * two normalised strings is then an exact scheme + host + port match with no substring or pattern semantics, and the
 * result is always safe to place in a header value.
 */
export const normalizeOrigin = (value: string | null | undefined): string | null => {
	if (typeof value !== 'string') {
		return null;
	}

	const trimmed = value.trim();

	if (!RAW_ORIGIN.test(trimmed)) {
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

	// The URL parser accepts `*` and other non-hostname code points in a host; wildcard subdomains are not supported
	// and anything outside the hostname / IP grammar is refused rather than silently matched literally.
	if (url.hostname === '' || !isValidHost(url.hostname)) {
		return null;
	}

	if (url.port !== '' && Number(url.port) < 1) {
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
