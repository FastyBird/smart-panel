import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DashboardException } from '../dashboard.exceptions';

import { usePagesActions } from './usePagesActions';

const mockPage = { id: '2', title: 'My Page' };

const mockFindById = vi.fn((id: string) => {
	if (id === '1') return null;
	if (id === '2') return mockPage;
	return null;
});

const mockRemove = vi.fn();

const mockFindAll = vi.fn((): unknown[] => []);
const mockEdit = vi.fn();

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
				findAll: mockFindAll,
				edit: mockEdit,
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

describe('usePagesActions', () => {
	it('throws error if page is not found', async () => {
		const { remove } = usePagesActions();

		await expect(remove('1')).rejects.toThrow(DashboardException);
	});

	it('calls remove when confirmed', async () => {
		const { remove } = usePagesActions();

		await remove('2');

		expect(mockRemove).toHaveBeenCalledWith({ id: '2' });
	});

	describe('reorder', () => {
		const pages = [
			{ id: 'a', type: 'tiles', title: 'Home', order: 1, draft: false },
			{ id: 'b', type: 'cards', title: 'Climate', order: 2, draft: false },
			{ id: 'c', type: 'tiles', title: 'Energy', order: 3, draft: false },
			{ id: 'draft', type: 'tiles', title: 'New', order: 0, draft: true },
		];

		beforeEach(() => {
			mockEdit.mockReset();
			mockError.mockReset();
			mockFindAll.mockReturnValue(pages);
		});

		it('moves a page down to another page and saves only the pages whose order changed', async () => {
			await usePagesActions().reorder('a', 'c');

			expect(mockEdit.mock.calls).toEqual([
				[{ id: 'b', data: { type: 'cards', order: 1 } }],
				[{ id: 'c', data: { type: 'tiles', order: 2 } }],
				[{ id: 'a', data: { type: 'tiles', order: 3 } }],
			]);
		});

		it('moves a page up above another page', async () => {
			await usePagesActions().reorder('c', 'b');

			expect(mockEdit.mock.calls).toEqual([[{ id: 'c', data: { type: 'tiles', order: 2 } }], [{ id: 'b', data: { type: 'cards', order: 3 } }]]);
		});

		it('stops and says so when a save fails', async () => {
			mockEdit.mockRejectedValueOnce(new Error('offline'));

			await usePagesActions().reorder('a', 'c');

			expect(mockEdit).toHaveBeenCalledTimes(1);
			expect(mockError).toHaveBeenCalledWith('dashboardModule.messages.pages.notReordered');
		});

		it('does nothing for a page that is gone', async () => {
			await usePagesActions().reorder('gone', 'a');

			expect(mockEdit).not.toHaveBeenCalled();
		});
	});
});
