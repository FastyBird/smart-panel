import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { testExampleConnection } from '../src/connection-test.ts';

type Call = { url: string; init: RequestInit };

const fakeFetch = (answer: { ok: boolean; status: number } | Error) => {
	const calls: Call[] = [];

	const fn = async (url: string, init: RequestInit) => {
		calls.push({ url, init });

		if (answer instanceof Error) {
			throw answer;
		}

		return answer;
	};

	return { fn, calls };
};

const authOf = (call: Call): string | undefined => (call.init.headers as Record<string, string>)['Authorization'];

const STORED = { endpoint: 'https://service.example.com/api', apiToken: 'stored-token' };

describe('testExampleConnection', () => {
	it('sends the stored token to the stored endpoint when the token was not retyped', async () => {
		const fetch = fakeFetch({ ok: true, status: 200 });

		const result = await testExampleConnection({ endpoint: STORED.endpoint }, STORED, fetch.fn);

		assert.deepEqual(result, { ok: true, status: 200 });
		assert.equal(fetch.calls.length, 1);
		assert.equal(fetch.calls[0].url, STORED.endpoint);
		assert.equal(authOf(fetch.calls[0]), 'Bearer stored-token');
		assert.equal(fetch.calls[0].init.redirect, 'manual');
	});

	it('never sends the stored token to another endpoint', async () => {
		const fetch = fakeFetch({ ok: true, status: 200 });

		const result = await testExampleConnection({ endpoint: 'https://elsewhere.example.com' }, STORED, fetch.fn);

		assert.deepEqual(result, { ok: false, reason: 'token_required' });
		assert.equal(fetch.calls.length, 0);
	});

	it('uses a typed token for any endpoint, and none when the token is being removed', async () => {
		const typed = fakeFetch({ ok: true, status: 204 });

		await testExampleConnection({ endpoint: 'https://elsewhere.example.com', apiToken: 'new-token' }, STORED, typed.fn);

		assert.equal(authOf(typed.calls[0]), 'Bearer new-token');

		const removed = fakeFetch({ ok: true, status: 200 });

		await testExampleConnection({ endpoint: STORED.endpoint, apiToken: null }, STORED, removed.fn);

		assert.equal(authOf(removed.calls[0]), undefined);
	});

	it('tests without a token when none is stored', async () => {
		const fetch = fakeFetch({ ok: true, status: 200 });

		const result = await testExampleConnection(
			{ endpoint: 'https://elsewhere.example.com' },
			{ endpoint: null, apiToken: null },
			fetch.fn,
		);

		assert.equal(result.ok, true);
		assert.equal(authOf(fetch.calls[0]), undefined);
	});

	it('reports a missing endpoint, an unreachable one and a refused request', async () => {
		assert.deepEqual(await testExampleConnection({ endpoint: '  ' }, STORED, fakeFetch({ ok: true, status: 200 }).fn), {
			ok: false,
			reason: 'no_endpoint',
		});

		assert.deepEqual(
			await testExampleConnection({ endpoint: STORED.endpoint }, STORED, fakeFetch(new Error('ECONNREFUSED')).fn),
			{ ok: false, reason: 'unreachable' },
		);

		assert.deepEqual(
			await testExampleConnection({ endpoint: STORED.endpoint }, STORED, fakeFetch({ ok: false, status: 401 }).fn),
			{ ok: false, reason: 'rejected', status: 401 },
		);
	});
});
