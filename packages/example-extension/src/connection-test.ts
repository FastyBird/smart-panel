/**
 * The example's connection test: a GET of the endpoint, with the API token as a bearer token. It holds no Nest
 * decorators, so `node --test` runs it from source (see test/connection-test.test.ts).
 *
 * The request leaves from the backend, so the destination is checked first: private LAN addresses are allowed (the
 * services a panel talks to live there), while loopback, link-local (cloud metadata at 169.254.169.254 included),
 * unspecified, multicast and broadcast addresses are not. The check runs on every address DNS returns, at connect
 * time, so a name cannot resolve to a safe address for the check and an unsafe one for the connection.
 *
 * An IPv6 address that a translator turns into an IPv4 one is checked as that IPv4 address: IPv4-mapped, 6to4, the
 * well-known NAT64 prefix, and the network's own NAT64 prefixes, discovered as RFC 7050 describes.
 */
import { lookup as dnsLookup, type LookupAddress, type LookupOptions, promises as dnsPromises } from 'node:dns';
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
 * well-known NAT64 (64:ff9b::/96) and 6to4 (2002::/16). The network's own NAT64 prefixes are checked by `nat64Ipv4s`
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

/** A NAT64 prefix (RFC 6052): its first `length` bits, as bytes */
export interface Nat64Prefix {
	bytes: number[];
	length: 32 | 40 | 48 | 56 | 64 | 96;
}

// Where RFC 6052 puts the IPv4 address for each prefix length; byte 8 (bits 64-71) is always skipped
const NAT64_IPV4_BYTES: Record<Nat64Prefix['length'], [number, number, number, number]> = {
	32: [4, 5, 6, 7],
	40: [5, 6, 7, 9],
	48: [6, 7, 9, 10],
	56: [7, 9, 10, 11],
	64: [9, 10, 11, 12],
	96: [12, 13, 14, 15],
};

const bytesOf = (groups: number[]): number[] => groups.flatMap((group: number): number[] => [group >> 8, group & 0xff]);

const ipv4At = (bytes: number[], positions: readonly number[]): string =>
	positions.map((index: number): number => bytes[index] ?? 0).join('.');

/** The IPv4 addresses `bytes` reach through `prefixes`: every prefix that matches, as prefixes can overlap */
const nat64Ipv4s = (bytes: number[], prefixes: readonly Nat64Prefix[]): string[] =>
	prefixes
		.filter((prefix: Nat64Prefix): boolean => prefix.bytes.every((byte: number, index: number): boolean => bytes[index] === byte))
		.map((prefix: Nat64Prefix): string => ipv4At(bytes, NAT64_IPV4_BYTES[prefix.length]));

// The addresses a DNS64 resolver synthesizes `ipv4only.arpa` from (RFC 7050)
const IPV4ONLY_ADDRESSES = ['192.0.0.170', '192.0.0.171'];

/** The NAT64 prefixes the AAAA answers for `ipv4only.arpa` were synthesized with */
export const nat64PrefixesFrom = (addresses: readonly string[]): Nat64Prefix[] => {
	const prefixes: Nat64Prefix[] = [];

	for (const address of addresses) {
		const groups = isIP(address) === 6 ? ipv6Groups(address) : null;

		if (groups === null) {
			continue;
		}

		const bytes = bytesOf(groups);

		for (const [length, positions] of Object.entries(NAT64_IPV4_BYTES)) {
			if (!IPV4ONLY_ADDRESSES.includes(ipv4At(bytes, positions))) {
				continue;
			}

			const prefix: Nat64Prefix = { bytes: bytes.slice(0, Number(length) / 8), length: Number(length) as Nat64Prefix['length'] };

			if (!prefixes.some((known: Nat64Prefix): boolean => known.length === prefix.length && known.bytes.join() === prefix.bytes.join())) {
				prefixes.push(prefix);
			}
		}
	}

	return prefixes;
};

const NAT64_DISCOVERY_TTL_MS = 5 * 60 * 1000;

/** The network's NAT64 prefixes; `null` when they could not be learned, which refuses IPv6 destinations it cannot check */
export type Nat64Prefixes = readonly Nat64Prefix[] | null;

// The answers that mean the network has no DNS64: no AAAA record for the name, or no such name
const NO_DNS64 = new Set(['ENODATA', 'ENOTFOUND']);

let nat64Discovery: { expires: number; prefixes: Promise<Nat64Prefixes> } | null = null;

/**
 * The network's NAT64 prefixes, asked of its DNS64 resolver (RFC 7050) and kept for a few minutes. A network without
 * NAT64 has no AAAA record for `ipv4only.arpa`, which gives none. Any other failure (a timeout, a broken resolver)
 * gives `null` and is not kept, so the next test asks again
 */
export const discoverNat64Prefixes = (): Promise<Nat64Prefixes> => {
	if (nat64Discovery === null || nat64Discovery.expires < Date.now()) {
		const resolver = new dnsPromises.Resolver({ timeout: 1000, tries: 1 });

		const discovery = {
			expires: Date.now() + NAT64_DISCOVERY_TTL_MS,
			prefixes: resolver.resolve6('ipv4only.arpa').then(nat64PrefixesFrom, (error: NodeJS.ErrnoException): Nat64Prefixes => {
				if (NO_DNS64.has(error.code ?? '')) {
					return [];
				}

				if (nat64Discovery === discovery) {
					nat64Discovery = null;
				}

				return null;
			}),
		};

		nat64Discovery = discovery;
	}

	return nat64Discovery.prefixes;
};

/**
 * Whether the connection test refuses to connect to this IP address, `nat64` being the network's NAT64 prefixes. When
 * they are unknown (`null`), an IPv6 address that does not carry a known IPv4 one is refused: it may be a translated one
 */
export const isBlockedAddress = (address: string, nat64: Nat64Prefixes = []): boolean => {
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

	if (ipv4 === null && nat64 === null) {
		return true;
	}

	// Every reading of the address is checked: a well-known form and the network's prefixes can overlap
	const carried = [...(ipv4 !== null ? [ipv4] : []), ...nat64Ipv4s(bytesOf(groups), nat64 ?? [])];

	if (carried.some((candidate: string): boolean => BLOCKED.check(candidate, 'ipv4'))) {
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

/**
 * A `dns.lookup` that fails when any address of the name is blocked, `nat64` being the network's NAT64 prefixes; the
 * socket connects only to what it returns
 */
export const safeLookup = (nat64: Nat64Prefixes) => (hostname: string, options: LookupOptions, callback: LookupCallback): void => {
	dnsLookup(hostname, { ...options, all: true }, (error: NodeJS.ErrnoException | null, addresses: LookupAddress[]): void => {
		if (error) {
			callback(error, []);

			return;
		}

		if (addresses.length === 0 || addresses.some((entry: LookupAddress): boolean => isBlockedAddress(entry.address, nat64))) {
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
export const requestEndpoint = async (
	url: string,
	headers: Record<string, string>,
	timeoutMs: number,
	nat64Prefixes: () => Promise<Nat64Prefixes> = discoverNat64Prefixes,
): Promise<{ status: number }> => {
	const target = new URL(url);

	if (target.protocol !== 'http:' && target.protocol !== 'https:') {
		throw new BlockedDestinationError(target.protocol);
	}

	// The deadline covers the whole test: learning the NAT64 prefixes, then the request
	const expires = Date.now() + timeoutMs;
	let discoveryTimer: ReturnType<typeof setTimeout> | undefined;

	const nat64 = await Promise.race([
		nat64Prefixes(),
		new Promise<never>((_resolve, reject): void => {
			discoveryTimer = setTimeout((): void => reject(new Error('Connection test timed out')), timeoutMs);
		}),
	]).finally((): void => clearTimeout(discoveryTimer));

	// An IP address in the URL is connected to without a lookup, so it is checked here
	const host = target.hostname.replace(/^\[|\]$/g, '');

	if (isIP(host) !== 0 && isBlockedAddress(host, nat64)) {
		throw new BlockedDestinationError(host);
	}

	return new Promise((resolve, reject): void => {
		const client = target.protocol === 'https:' ? https : http;

		const request = client.request(target, { method: 'GET', headers, lookup: safeLookup(nat64) }, (response): void => {
			clearTimeout(deadline);

			// Only the status is needed: closing the response frees the socket even when the body never ends
			response.destroy();

			resolve({ status: response.statusCode ?? 0 });
		});

		const deadline = setTimeout(
			(): void => {
				request.destroy(new Error('Connection test timed out'));
			},
			Math.max(0, expires - Date.now()),
		);

		request.on('error', (error: Error): void => {
			clearTimeout(deadline);

			reject(error);
		});

		request.end();
	});
};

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
