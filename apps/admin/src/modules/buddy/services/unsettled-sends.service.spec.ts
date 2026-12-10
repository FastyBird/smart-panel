import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BUDDY_UNSETTLED_SENDS_STORAGE_KEY, BUDDY_UNSETTLED_SEND_REUSE_MS } from '../buddy.constants';

type Service = typeof import('./unsettled-sends.service');

// A fresh module is what a page reload leaves: the memory is gone, the tab's session storage stays
const load = async (): Promise<Service> => {
	vi.resetModules();

	return import('./unsettled-sends.service');
};

describe('unsettled sends', () => {
	let now = 1_800_000_000_000;

	beforeEach(() => {
		now = 1_800_000_000_000;

		vi.spyOn(Date, 'now').mockImplementation(() => now);

		sessionStorage.clear();
	});

	afterEach(() => {
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
	});

	it('reuses the key of an unsettled send of the same text in the same conversation', async () => {
		const { acquireSendKey } = await load();

		const first = await acquireSendKey('c-1', 'Hello');
		const second = await acquireSendKey('c-1', 'Hello');

		expect(first.reused).toBe(false);
		expect(second).toEqual({ key: first.key, reused: true });
	});

	it('keeps one key per text and conversation, so another text does not replace it', async () => {
		const { acquireSendKey } = await load();

		const hello = await acquireSendKey('c-1', 'Hello');
		const other = await acquireSendKey('c-1', 'Other');
		const elsewhere = await acquireSendKey('c-2', 'Hello');

		expect(new Set([hello.key, other.key, elsewhere.key]).size).toBe(3);
		expect((await acquireSendKey('c-1', 'Hello')).key).toBe(hello.key);
	});

	it('gives a new key once the send settled', async () => {
		const { acquireSendKey, settleSendKey } = await load();

		const hello = await acquireSendKey('c-1', 'Hello');
		const other = await acquireSendKey('c-1', 'Other');

		settleSendKey(hello.key);

		expect((await acquireSendKey('c-1', 'Hello')).key).not.toBe(hello.key);
		expect((await acquireSendKey('c-1', 'Other')).key).toBe(other.key);
	});

	it('gives a new key after the reuse period, counted from the first send', async () => {
		const { acquireSendKey } = await load();

		const first = await acquireSendKey('c-1', 'Hello');

		now += BUDDY_UNSETTLED_SEND_REUSE_MS - 1;

		expect((await acquireSendKey('c-1', 'Hello')).key).toBe(first.key);

		now += 1;

		expect(await acquireSendKey('c-1', 'Hello')).toEqual({ key: expect.not.stringMatching(first.key), reused: false });
	});

	it('forgets the keys of a deleted conversation only', async () => {
		const { acquireSendKey, forgetConversationSends } = await load();

		const gone = await acquireSendKey('c-1', 'Hello');
		const kept = await acquireSendKey('c-2', 'Hello');

		forgetConversationSends('c-1');

		expect((await acquireSendKey('c-1', 'Hello')).key).not.toBe(gone.key);
		expect((await acquireSendKey('c-2', 'Hello')).key).toBe(kept.key);
	});

	it('survives a reload until it settles or expires', async () => {
		const first = await (await load()).acquireSendKey('c-1', 'Hello');

		const reloaded = await load();

		expect(await reloaded.acquireSendKey('c-1', 'Hello')).toEqual({ key: first.key, reused: true });

		reloaded.settleSendKey(first.key);

		expect((await (await load()).acquireSendKey('c-1', 'Hello')).reused).toBe(false);

		now += BUDDY_UNSETTLED_SEND_REUSE_MS;

		expect((await (await load()).acquireSendKey('c-1', 'Hello')).reused).toBe(false);
	});

	it('stores the conversation, a SHA-256 of the text, the key and the time, but never the text', async () => {
		const { key } = await (await load()).acquireSendKey('c-1', 'Unlock the front door');

		const raw = sessionStorage.getItem(BUDDY_UNSETTLED_SENDS_STORAGE_KEY) ?? '';

		expect(raw).not.toContain('Unlock');
		expect(JSON.parse(raw)).toEqual([{ conversationId: 'c-1', contentHash: expect.stringMatching(/^[0-9a-f]{64}$/), key, at: now }]);
	});

	it('leaves nothing in the storage once every send settled', async () => {
		const { acquireSendKey, settleSendKey } = await load();

		settleSendKey((await acquireSendKey('c-1', 'Hello')).key);

		expect(sessionStorage.getItem(BUDDY_UNSETTLED_SENDS_STORAGE_KEY)).toBeNull();
	});

	// The admin is mostly opened over plain http on the local network, where Web Crypto has no subtle
	it('hashes the text without Web Crypto too', async () => {
		vi.stubGlobal('crypto', { getRandomValues: crypto.getRandomValues.bind(crypto) });

		const first = await (await load()).acquireSendKey('c-1', 'Unlock the front door');

		expect(sessionStorage.getItem(BUDDY_UNSETTLED_SENDS_STORAGE_KEY)).not.toContain('Unlock');
		expect(await (await load()).acquireSendKey('c-1', 'Unlock the front door')).toEqual({ key: first.key, reused: true });
	});

	it('works without storage', async () => {
		vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
			throw new Error('denied');
		});
		vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
			throw new Error('denied');
		});
		vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
			throw new Error('denied');
		});

		const { acquireSendKey, settleSendKey } = await load();

		const first = await acquireSendKey('c-1', 'Hello');

		expect((await acquireSendKey('c-1', 'Hello')).key).toBe(first.key);

		settleSendKey(first.key);

		expect((await acquireSendKey('c-1', 'Hello')).key).not.toBe(first.key);
	});

	it.each(['not json', '{}', 'null', '[null, 1, {"conversationId": "c-1"}]'])('ignores a stored value it does not understand: %s', async (raw) => {
		sessionStorage.setItem(BUDDY_UNSETTLED_SENDS_STORAGE_KEY, raw);

		expect((await (await load()).acquireSendKey('c-1', 'Hello')).reused).toBe(false);
	});
});
