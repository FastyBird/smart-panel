import { beforeEach, describe, expect, it, vi } from 'vitest';

import { flushPromises } from '@vue/test-utils';

import { usePersonalTokens } from './usePersonalTokens';

const mocks = vi.hoisted(() => ({ client: { GET: vi.fn() } }));

vi.mock('../../../common', () => ({ useBackend: () => ({ client: mocks.client }) }));

const answer = (...ids: string[]): object => ({ data: { data: ids.map((id) => ({ id, owner_type: 'user', revoked: false })) } });

describe('usePersonalTokens', (): void => {
	beforeEach((): void => {
		vi.clearAllMocks();
	});

	it('does not bring back a token from an older answer that comes later', async (): Promise<void> => {
		const settle: ((value: object) => void)[] = [];

		mocks.client.GET.mockImplementation(() => new Promise((resolve) => settle.push(resolve)));

		const { tokens, loading, fetchTokens } = usePersonalTokens();

		void fetchTokens();
		void fetchTokens();

		settle[1]!(answer('left'));
		await flushPromises();
		settle[0]!(answer('left', 'revoked'));
		await flushPromises();

		expect(tokens.value.map((token) => token.id)).toEqual(['left']);
		expect(loading.value).toBe(false);
	});
});
