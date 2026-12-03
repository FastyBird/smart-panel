/**
 * The example's connection test: a GET of the endpoint, with the API token as a bearer token. It holds no Nest
 * decorators, so `node --test` runs it from source (see test/connection-test.test.ts).
 *
 * The request leaves from the backend, so the destination is checked first: private LAN addresses are allowed (the
 * services a panel talks to live there), while loopback, link-local (cloud metadata at 169.254.169.254 included),
 * unspecified, multicast and broadcast addresses are not. The check runs on every address DNS returns, at connect
 * time, so a name cannot resolve to a safe address for the check and an unsafe one for the connection.
 */
import { lookup as dnsLookup, type LookupAddress, type LookupOptions } from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import { BlockList, isIP } from 'node:net';

export const EXAMPLE_CONNECTION_TEST_TIMEOUT_MS = 5000;

export type ExampleConnectionTestFailure =
	| 'no_endpoint'
	| 'token_required'
	| 'insecure'
	| 'blocked'
	| 'unreachable'
	| 'rejected';

export interface ExampleConnectionTestResult {
	ok: boolean;
	reason?: ExampleConnectionTestFailure;
	// The endpoint's HTTP status, when it answered
	status?: number;
}

// What the form shows: `apiToken` undefined means the token was not retyped, so the stored one applies
export interface ExampleConnectionCandidate {
	endpoint: string | null;
	apiToken?: string | null;
}

export interface ExampleStoredConnection {
	endpoint: string | null;
	apiToken: string | null;
}

const BLOCKED = new BlockList();

BLOCKED.addSubnet('0.0.0.0', 8, 'ipv4'); // "this network", unspecified
BLOCKED.addSubnet('127.0.0.0', 8, 'ipv4'); // loopback
BLOCKED.addSubnet('169.254.0.0', 16, 'ipv4'); // link-local, cloud metadata
BLOCKED.addSubnet('224.0.0.0', 4, 'ipv4'); // multicast
BLOCKED.addSubnet('240.0.0.0', 4, 'ipv4'); // reserved, broadcast
BLOCKED.addAddress('::', 'ipv6'); // unspecified
BLOCKED.addAddress('::1', 'ipv6'); // loopback
BLOCKED.addSubnet('fe80::', 10, 'ipv6'); // link-local
BLOCKED.addSubnet('ff00::', 8, 'ipv6'); // multicast

BLOCKED.addSubnet('64:ff9b:1::', 48, 'ipv6'); // local-use NAT64 (RFC 8215): its embedding varies, so it is refused

/** The eight 16-bit groups of an IPv6 address (`::` expanded, a trailing dotted quad folded), or null */
const ipv6Groups = (address: string): number[] | null => {
	let text = address;
	const quad = /(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(text);

	if (quad) {
		const [a, b, c, d] = quad.slice(1).map(Number) as [number, number, number, number];

		text = `${text.slice(0, quad.index)}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
	}

	const halves = text.split('::');

	if (halves.length > 2) {
		return null;
	}

	const parse = (part: string): number[] => (part === '' ? [] : part.split(':').map((group: string): number => parseInt(group, 16)));
	const head = parse(halves[0] ?? '');
	const tail = halves.length === 2 ? parse(halves[1] ?? '') : [];
	const missing = 8 - head.length - tail.length;

	if (missing < 0 || (halves.length === 1 && missing !== 0)) {
		return null;
	}

	const groups = [...head, ...new Array<number>(halves.length === 2 ? missing : 0).fill(0), ...tail];

	return groups.length === 8 && groups.every((group: number): boolean => Number.isInteger(group)) ? groups : null;
};

const ipv4Of = (high: number, low: number): string => `${high >> 8}.${high & 0xff}.${low >> 8}.${low & 0xff}`;

/**
 * The IPv4 address an IPv6 one carries, where the IPv6 address only reaches that IPv4 host: IPv4-mapped (::ffff:0:0/96),
 * well-known NAT64 (64:ff9b::/96) and 6to4 (2002::/16). Network-specific NAT64 prefixes cannot be known here
 */
const embeddedIpv4 = (groups: number[]): string | null => {
	const [g0, g1, g2, g3, g4, g5, g6, g7] = groups as [number, number, number, number, number, number, number, number];

	if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0xffff) {
		return ipv4Of(g6, g7);
	}

	if (g0 === 0x64 && g1 === 0xff9b && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0) {
		return ipv4Of(g6, g7);
	}

	if (g0 === 0x2002) {
		return ipv4Of(g1, g2);
	}

	return null;
};

/** Whether the connection test refuses to connect to this IP address */
export const isBlockedAddress = (address: string): boolean => {
	const family = isIP(address);

	if (family === 0) {
		return true;
	}

	if (family === 4) {
		return BLOCKED.check(address, 'ipv4');
	}

	const groups = ipv6Groups(address);

	if (groups === null) {
		return true;
	}

	const ipv4 = embeddedIpv4(groups);

	if (ipv4 !== null && BLOCKED.check(ipv4, 'ipv4')) {
		return true;
	}

	return BLOCKED.check(address, 'ipv6');
};

export class BlockedDestinationError extends Error {
	constructor(destination: string) {
		super(`Connection to ${destination} is not allowed`);
		this.name = 'BlockedDestinationError';
	}
}

type LookupCallback = (error: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void;

/** `dns.lookup` that fails when any address of the name is blocked; the socket connects only to what it returns */
export const safeLookup = (hostname: string, options: LookupOptions, callback: LookupCallback): void => {
	dnsLookup(hostname, { ...options, all: true }, (error: NodeJS.ErrnoException | null, addresses: LookupAddress[]): void => {
		if (error) {
			callback(error, []);

			return;
		}

		if (addresses.length === 0 || addresses.some((entry: LookupAddress): boolean => isBlockedAddress(entry.address))) {
			callback(new BlockedDestinationError(hostname), []);

			return;
		}

		if (options.all) {
			callback(null, addresses);

			return;
		}

		callback(null, addresses[0]!.address, addresses[0]!.family);
	});
};

type RequestFn = (url: string, headers: Record<string, string>, timeoutMs: number) => Promise<{ status: number }>;

/** A GET that never follows redirects and connects only to allowed addresses */
export const requestEndpoint: RequestFn = (url, headers, timeoutMs) =>
	new Promise((resolve, reject): void => {
		const target = new URL(url);

		if (target.protocol !== 'http:' && target.protocol !== 'https:') {
			reject(new BlockedDestinationError(target.protocol));

			return;
		}

		// An IP address in the URL is connected to without a lookup, so it is checked here
		const host = target.hostname.replace(/^\[|\]$/g, '');

		if (isIP(host) !== 0 && isBlockedAddress(host)) {
			reject(new BlockedDestinationError(host));

			return;
		}

		const client = target.protocol === 'https:' ? https : http;

		const request = client.request(target, { method: 'GET', headers, lookup: safeLookup }, (response): void => {
			clearTimeout(deadline);

			// Only the status is needed: closing the response frees the socket even when the body never ends
			response.destroy();

			resolve({ status: response.statusCode ?? 0 });
		});

		const deadline = setTimeout((): void => {
			request.destroy(new Error('Connection test timed out'));
		}, timeoutMs);

		request.on('error', (error: Error): void => {
			clearTimeout(deadline);

			reject(error);
		});

		request.end();
	});

const sameEndpoint = (a: string, b: string | null): boolean => {
	if (b === null) {
		return false;
	}

	try {
		return new URL(a).href === new URL(b).href;
	} catch {
		return false;
	}
};

const isHttps = (url: string): boolean => {
	try {
		return new URL(url).protocol === 'https:';
	} catch {
		return false;
	}
};

export const testExampleConnection = async (
	candidate: ExampleConnectionCandidate,
	stored: ExampleStoredConnection,
	request: RequestFn = requestEndpoint,
	timeoutMs: number = EXAMPLE_CONNECTION_TEST_TIMEOUT_MS,
): Promise<ExampleConnectionTestResult> => {
	const endpoint = candidate.endpoint?.trim() || null;

	if (endpoint === null) {
		return { ok: false, reason: 'no_endpoint' };
	}

	let token: string | null;

	if (candidate.apiToken !== undefined) {
		token = candidate.apiToken;
	} else if (stored.apiToken === null) {
		token = null;
	} else if (sameEndpoint(endpoint, stored.endpoint)) {
		token = stored.apiToken;
	} else {
		// The stored token is only ever sent to the stored endpoint: testing another address needs the token typed again
		return { ok: false, reason: 'token_required' };
	}

	// A token never travels in cleartext: with one, the endpoint must use HTTPS
	if (token !== null && !isHttps(endpoint)) {
		return { ok: false, reason: 'insecure' };
	}

	let status: number;

	try {
		// Redirects are not followed: a redirect is a failed test, not a hop that would take the token elsewhere
		({ status } = await request(endpoint, token !== null ? { Authorization: `Bearer ${token}` } : {}, timeoutMs));
	} catch (error: unknown) {
		return { ok: false, reason: error instanceof BlockedDestinationError ? 'blocked' : 'unreachable' };
	}

	if (status >= 200 && status < 300) {
		return { ok: true, status };
	}

	return { ok: false, reason: 'rejected', status };
};
