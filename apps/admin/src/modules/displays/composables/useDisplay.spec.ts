import { ref } from 'vue';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { flushPromises } from '@vue/test-utils';

import { useDisplay } from './useDisplay';

const getTokens = vi.fn();
const revokeToken = vi.fn();

vi.mock('pinia', () => ({
	storeToRefs: () => ({ tokenRefreshTriggers: ref({}), semaphore: ref({ deleting: [] }) }),
}));

vi.mock('../../../common', () => ({
	injectStoresManager: () => ({ getStore: () => ({ getTokens, revokeToken, findById: () => ({ id: 'd1' }) }) }),
	useLogger: () => ({ error: vi.fn() }),
}));

describe('useDisplay', () => {
	beforeEach(() => {
		getTokens.mockReset();
		revokeToken.mockReset().mockResolvedValue(true);
	});

	it.each(['answers', 'fails'])('keeps the tokens revoked when a read sent before %s late', async (outcome) => {
		let answer: () => void = () => {};

		getTokens.mockImplementationOnce(
			() => new Promise((resolve, reject) => (answer = () => (outcome === 'answers' ? resolve([{ id: 't1' }]) : reject(new Error('Unreachable')))))
		);

		const { tokens, tokensLoaded, fetchTokens, revokeToken: revoke } = useDisplay(ref('d1'));

		void fetchTokens();
		await revoke();

		answer();
		await flushPromises();

		expect(tokens.value).toEqual([]);
		expect(tokensLoaded.value).toBe(true);
	});
});
