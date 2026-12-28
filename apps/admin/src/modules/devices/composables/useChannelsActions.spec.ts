import { ElMessageBox } from 'element-plus';
import { describe, expect, it, vi } from 'vitest';

import { DevicesException } from '../devices.exceptions';

import { useChannelsActions } from './useChannelsActions';

const mockChannel = { id: '2', name: 'My Channel' };

const mockFindById = vi.fn((id: string) => {
	if (id === '1') return null;
	if (id === '2') return mockChannel;
	return null;
});

const mockRemove = vi.fn();
const mockSuccess = vi.fn();
const mockError = vi.fn();
const mockInfo = vi.fn();

vi.mock('element-plus', async () => {
	const actual = await vi.importActual('element-plus');

	return {
		...actual,
		ElMessageBox: {
			confirm: vi.fn().mockResolvedValue(undefined),
		},
	};
});

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({
		t: (key: string) => key,
	}),
}));

vi.mock('../../../common', async () => {
	const actual = await vi.importActual('../../../common');

	return {
		...actual,
		injectStoresManager: () => ({
			getStore: () => ({
				findById: mockFindById,
				remove: mockRemove,
			}),
		}),
		useFlashMessage: () => ({
			success: mockSuccess,
			error: mockError,
			info: mockInfo,
		}),
	};
});

describe('useChannelsActions', () => {
	it('throws error if channel is not found', async () => {
		const { remove } = useChannelsActions();

		await expect(remove('1')).rejects.toThrow(DevicesException);
	});

	it('calls remove when confirmed', async () => {
		const { remove } = useChannelsActions();

		expect(await remove('2')).toBe(true);
		expect(mockRemove).toHaveBeenCalledWith({ id: '2' });
	});

	it('says that the channel was not removed when the server refuses or the user does', async () => {
		const { remove } = useChannelsActions();

		mockRemove.mockRejectedValueOnce(new Error('Refused'));

		expect(await remove('2')).toBe(false);
		expect(mockError).toHaveBeenCalledWith('devicesModule.messages.channels.notRemoved');

		vi.mocked(ElMessageBox.confirm).mockRejectedValueOnce('cancel');
		mockRemove.mockClear();

		expect(await remove('2')).toBe(false);
		expect(mockRemove).not.toHaveBeenCalled();
	});
});
