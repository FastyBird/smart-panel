import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
	BlockedDestinationError,
	isBlockedAddress,
	nat64PrefixesFrom,
	requestEndpoint,
	testExampleConnection,
} from '../src/connection-test.ts';

type Call = { url: string; headers: Record<string, string> };

const fakeRequest = (answer: { status: number } | Error) => {
	const calls: Call[] = [];

	const fn = async (url: string, headers: Record<string, string>) => {
		calls.push({ url, headers });

		if (answer instanceof Error) {
			throw answer;
		}

		return answer;
	};

	return { fn, calls };
};

const authOf = (call: Call): string | undefined => call.headers['Authorization'];

const STORED = { endpoint: 'https://service.example.com/api', apiToken: 'stored-token' };

describe('testExampleConnection', () => {
	it('sends the stored token to the stored endpoint when the token was not retyped', async () => {
		const fetch = fakeRequest({ status: 200 });

		const result = await testExampleConnection({ endpoint: STORED.endpoint }, STORED, fetch.fn);

		assert.deepEqual(result, { ok: true, status: 200 });
		assert.equal(fetch.calls.length, 1);
		assert.equal(fetch.calls[0].url, STORED.endpoint);
		assert.equal(authOf(fetch.calls[0]), 'Bearer stored-token');
	});

	it('never sends the stored token to another endpoint', async () => {
		const fetch = fakeRequest({ status: 200 });

		const result = await testExampleConnection({ endpoint: 'https://elsewhere.example.com' }, STORED, fetch.fn);

		assert.deepEqual(result, { ok: false, reason: 'token_required' });
		assert.equal(fetch.calls.length, 0);
	});

	it('uses a typed token for any endpoint, and none when the token is being removed', async () => {
		const typed = fakeRequest({ status: 204 });

		await testExampleConnection({ endpoint: 'https://elsewhere.example.com', apiToken: 'new-token' }, STORED, typed.fn);

		assert.equal(authOf(typed.calls[0]), 'Bearer new-token');

		const removed = fakeRequest({ status: 200 });

		await testExampleConnection({ endpoint: STORED.endpoint, apiToken: null }, STORED, removed.fn);

		assert.equal(authOf(removed.calls[0]), undefined);
	});

	it('tests without a token when none is stored', async () => {
		const fetch = fakeRequest({ status: 200 });

		const result = await testExampleConnection(
			{ endpoint: 'https://elsewhere.example.com' },
			{ endpoint: null, apiToken: null },
			fetch.fn,
		);

		assert.equal(result.ok, true);
		assert.equal(authOf(fetch.calls[0]), undefined);
	});

	it('reports a missing endpoint, an unreachable one and a refused request', async () => {
		assert.deepEqual(await testExampleConnection({ endpoint: '  ' }, STORED, fakeRequest({ status: 200 }).fn), {
			ok: false,
			reason: 'no_endpoint',
		});

		assert.deepEqual(
			await testExampleConnection({ endpoint: STORED.endpoint }, STORED, fakeRequest(new Error('ECONNREFUSED')).fn),
			{ ok: false, reason: 'unreachable' },
		);

		assert.deepEqual(
			await testExampleConnection({ endpoint: STORED.endpoint }, STORED, fakeRequest({ status: 401 }).fn),
			{ ok: false, reason: 'rejected', status: 401 },
		);
	});

	it('never sends a token over plain HTTP', async () => {
		const stored = fakeRequest({ status: 200 });

		assert.deepEqual(
			await testExampleConnection(
				{ endpoint: 'http://lan.example.com/api' },
				{ endpoint: 'http://lan.example.com/api', apiToken: 'stored-token' },
				stored.fn,
			),
			{ ok: false, reason: 'insecure' },
		);

		const typed = fakeRequest({ status: 200 });

		assert.deepEqual(
			await testExampleConnection({ endpoint: 'http://192.168.1.20/api', apiToken: 'new-token' }, STORED, typed.fn),
			{ ok: false, reason: 'insecure' },
		);

		assert.equal(stored.calls.length + typed.calls.length, 0);

		// Without a token, plain HTTP is fine
		const none = fakeRequest({ status: 200 });

		assert.equal((await testExampleConnection({ endpoint: 'http://192.168.1.20/api', apiToken: null }, STORED, none.fn)).ok, true);
	});

	it('reports a destination the policy refuses as blocked', async () => {
		const result = await testExampleConnection(
			{ endpoint: 'http://169.254.169.254/latest', apiToken: null },
			STORED,
			fakeRequest(new BlockedDestinationError('169.254.169.254')).fn,
		);

		assert.deepEqual(result, { ok: false, reason: 'blocked' });
	});
});

const noNat64 = async () => [];

describe('outbound address policy', () => {
	it('refuses loopback, link-local, unspecified, multicast and broadcast addresses', () => {
		for (const address of [
			'127.0.0.1',
			'169.254.169.254',
			'0.0.0.0',
			'224.0.0.251',
			'255.255.255.255',
			'::',
			'::1',
			'fe80::1',
			'ff02::1',
			'::ffff:127.0.0.1',
			'::ffff:169.254.169.254',
			'::ffff:a9fe:a9fe',
			'64:ff9b::a9fe:a9fe',
			'64:ff9b::169.254.169.254',
			'64:ff9b::7f00:1',
			'64:ff9b:1::c0a8:114',
			'2002:a9fe:a9fe::1',
			'2002:7f00:1::',
		]) {
			assert.equal(isBlockedAddress(address), true, address);
		}
	});

	it('allows LAN and internet addresses', () => {
		for (const address of [
			'192.168.1.20',
			'10.0.0.5',
			'172.16.4.1',
			'93.184.216.34',
			'fd00::5',
			'2001:db8::1',
			'::ffff:192.168.1.20',
			'64:ff9b::5db8:d822',
			'2002:5db8:d822::1',
		]) {
			assert.equal(isBlockedAddress(address), false, address);
		}
	});

	it("checks addresses behind the network's own NAT64 prefixes", () => {
		// RFC 7050: a DNS64 resolver synthesizes ipv4only.arpa (192.0.0.170 and .171) with the network's prefix
		const prefixes = nat64PrefixesFrom(['2001:db8:64::c000:aa', '2001:db8:64::c000:ab', '2001:db8:122:344:c0:0:aa00:0']);

		assert.deepEqual(prefixes.map((prefix) => prefix.length), [96, 64]);

		assert.equal(isBlockedAddress('2001:db8:64::a9fe:a9fe', prefixes), true);
		assert.equal(isBlockedAddress('2001:db8:122:344:a9:fea9:fe00:0', prefixes), true);
		assert.equal(isBlockedAddress('2001:db8:64::5db8:d822', prefixes), false);

		// Without the prefixes, the same addresses are plain IPv6 ones
		assert.equal(isBlockedAddress('2001:db8:64::a9fe:a9fe'), false);
		assert.deepEqual(nat64PrefixesFrom(['2001:db8::1']), []);
	});

	it('checks every NAT64 prefix an address falls under', () => {
		// A /32 reads 2001:db8:808:808::a9fe:a9fe as 8.8.8.8, the /96 inside it as 169.254.169.254
		const prefixes = nat64PrefixesFrom(['2001:db8:c000:aa::', '2001:db8:808:808::c000:aa']);

		assert.deepEqual(prefixes.map((prefix) => prefix.length), [32, 96]);
		assert.equal(isBlockedAddress('2001:db8:808:808::a9fe:a9fe', prefixes), true);
	});

	it('refuses IPv6 destinations it cannot check when the NAT64 prefixes are unknown', () => {
		assert.equal(isBlockedAddress('2001:db8::1', null), true);
		assert.equal(isBlockedAddress('::ffff:192.168.1.20', null), false);
		assert.equal(isBlockedAddress('192.168.1.20', null), false);
	});

	it('refuses a blocked address in the URL before connecting', async () => {
		await assert.rejects(requestEndpoint('http://169.254.169.254/latest/meta-data', {}, 1000, noNat64), BlockedDestinationError);
		await assert.rejects(requestEndpoint('http://[::1]:8080/', {}, 1000, noNat64), BlockedDestinationError);
		await assert.rejects(requestEndpoint('file:///etc/passwd', {}, 1000, noNat64), BlockedDestinationError);

		const nat64 = async () => nat64PrefixesFrom(['2001:db8:64::c000:aa']);

		await assert.rejects(requestEndpoint('http://[2001:db8:64::a9fe:a9fe]/', {}, 1000, nat64), BlockedDestinationError);
	});

	it('counts learning the NAT64 prefixes toward the deadline', async () => {
		const never = () => new Promise<never>(() => {});

		await assert.rejects(requestEndpoint('http://192.168.1.20/', {}, 50, never), /timed out/);
	});

	it('refuses a name that resolves to a blocked address', async () => {
		await assert.rejects(requestEndpoint('http://localhost:9/', {}, 1000, noNat64), BlockedDestinationError);
	});
});
