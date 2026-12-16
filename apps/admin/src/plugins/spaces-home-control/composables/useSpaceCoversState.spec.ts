import { ref } from 'vue';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiRequestTimeoutError } from '../../../common';

import { useSpaceCoversState } from './useSpaceCoversState';

const mockGet = vi.fn();

const TIMEOUT_TEXT = 'application.messages.requestTimedOut';

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({ t: (key: string) => key }),
}));

vi.mock('../../../common', async () => {
	const actual = await vi.importActual('../../../common');

	return {
		...actual,
		useBackend: () => ({
			client: {
				GET: mockGet,
			},
		}),
	};
});

describe('useSpaceCoversState', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	describe('request timeouts', () => {
		it('sets the error to the translated timeout message when fetchCoversState times out', async () => {
			mockGet.mockRejectedValueOnce(new ApiRequestTimeoutError(30_000));

			const spaceId = ref<string | undefined>('space-123');
			const { fetchCoversState, error } = useSpaceCoversState(spaceId);

			const result = await fetchCoversState();

			expect(result).toBeNull();
			expect(error.value).toBe(TIMEOUT_TEXT);
		});

		it('keeps the error text of other failures', async () => {
			mockGet.mockRejectedValueOnce(new Error('boom'));

			const spaceId = ref<string | undefined>('space-123');
			const { fetchCoversState, error } = useSpaceCoversState(spaceId);

			await fetchCoversState();

			expect(error.value).toBe('boom');
		});

		it('falls back to the translated unknown error for a failure without a message', async () => {
			mockGet.mockRejectedValueOnce(new Error(''));

			const spaceId = ref<string | undefined>('space-123');
			const { fetchCoversState, error } = useSpaceCoversState(spaceId);

			await fetchCoversState();

			expect(error.value).toBe('spacesHomeControlPlugin.messages.unknownError');
		});
	});
});
