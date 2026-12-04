/**
 * The example's connection test: a GET of the endpoint, with the API token as a bearer token. It holds no Nest
 * decorators, so `node --test` runs it from source (see test/connection-test.test.ts).
 *
 * The request leaves from the backend, so the destination is checked first: private LAN addresses are allowed (the
 * services a panel talks to live there), while loopback, link-local (cloud metadata at 169.254.169.254 included),
 * unspecified, multicast and broadcast addresses are not. The check runs on every address DNS returns, at connect
 * time, so a name cannot resolve to a safe address for the check and an unsafe one for the connection.
 *
 * The test connects over IPv4 only. An IPv6 address can reach any IPv4 host through a NAT64 translator, whose prefix
 * the backend cannot always know, so no IPv6 address can be checked reliably: they are all refused.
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

/** Whether the connection test refuses to connect to this IP address: every IPv6 one, and the blocked IPv4 ranges */
export const isBlockedAddress = (address: string): boolean => isIP(address) !== 4 || BLOCKED.check(address, 'ipv4');

export class BlockedDestinationError extends Error {
	constructor(destination: string) {
		super(`Connection to ${destination} is not allowed`);
		this.name = 'BlockedDestinationError';
	}
}

type LookupCallback = (error: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void;

/**
 * `dns.lookup` for IPv4 addresses only, that fails when any of them is blocked; the socket connects only to what it
 * returns. A name with only IPv6 addresses fails to resolve
 */
export const safeLookup = (hostname: string, options: LookupOptions, callback: LookupCallback): void => {
	dnsLookup(hostname, { ...options, family: 4, all: true }, (error: NodeJS.ErrnoException | null, addresses: LookupAddress[]): void => {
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
