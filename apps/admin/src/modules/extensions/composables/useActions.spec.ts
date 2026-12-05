import { beforeEach, describe, expect, it, vi } from 'vitest';

import { EXTENSION_ACTION_TIMEOUT_MS } from '../extensions.constants';

import { useActions } from './useActions';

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
});
