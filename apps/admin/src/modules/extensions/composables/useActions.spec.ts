import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiRequestTimeoutError } from '../../../common/services/request-timeout';
import { EXTENSION_ACTION_TIMEOUT_MS } from '../extensions.constants';

import { useActions } from './useActions';

vi.mock('vue-i18n', async () => {
	const actual = await vi.importActual('vue-i18n');

	return { ...actual, useI18n: () => ({ t: (key: string) => key }) };
});

const mockGet = vi.fn();
const mockPost = vi.fn();

vi.mock('../../../common', async () => {
	const actual = await vi.importActual('../../../common');

	return {
		...actual,
		useBackend: () => ({ client: { GET: mockGet, POST: mockPost } }),
	};
});

describe('useActions', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockPost.mockResolvedValue({ data: { data: { success: true } }, error: undefined });
	});

	it('gives an extension action up to EXTENSION_ACTION_TIMEOUT_MS', async () => {
		const { executeAction } = useActions();

		await executeAction('test-extension', 'flash-firmware', { force: true });

		expect(mockPost).toHaveBeenCalledWith(
			'/modules/extensions/extensions/{type}/actions/{actionId}',
			expect.objectContaining({ requestTimeoutMs: EXTENSION_ACTION_TIMEOUT_MS })
		);
	});

	it('returns the translated timeout message when an action times out', async () => {
		mockPost.mockRejectedValueOnce(new ApiRequestTimeoutError(30_000));

		const { executeAction } = useActions();

		await expect(executeAction('test-extension', 'flash-firmware')).resolves.toEqual({
			success: false,
			message: 'application.messages.requestTimedOut',
		});
	});

	it('returns the translated fallback when an action fails without a message', async () => {
		mockPost.mockRejectedValueOnce(new Error(''));

		const { executeAction } = useActions();

		await expect(executeAction('test-extension', 'flash-firmware')).resolves.toEqual({
			success: false,
			message: 'extensionsModule.actions.messages.error',
		});
	});

	it('returns the translated fallback when the server refuses an action without a message', async () => {
		mockPost.mockResolvedValueOnce({ data: undefined, error: {} });

		const { executeAction } = useActions();

		await expect(executeAction('test-extension', 'flash-firmware')).resolves.toEqual({
			success: false,
			message: 'extensionsModule.actions.messages.error',
		});
	});
});
