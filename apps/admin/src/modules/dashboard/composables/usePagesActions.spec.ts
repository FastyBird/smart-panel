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
const mockSetOrder = vi.fn();
const mockFetch = vi.fn();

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
				setOrder: mockSetOrder,
				fetch: mockFetch,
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
			mockSetOrder.mockReset();
			mockFetch.mockReset();
			mockError.mockReset();
			mockFindAll.mockReturnValue(pages);
		});

		it('moves a page down to another page and saves only the pages whose order changed', async () => {
			await usePagesActions().reorder('a', 'c');

			expect(mockSetOrder.mock.calls).toEqual([[{ id: 'b', order: 1 }], [{ id: 'c', order: 2 }], [{ id: 'a', order: 3 }]]);
		});

		it('moves a page up above another page', async () => {
			await usePagesActions().reorder('c', 'b');

			expect(mockSetOrder.mock.calls).toEqual([[{ id: 'c', order: 2 }], [{ id: 'b', order: 3 }]]);
		});

		it('stops and says so when a save fails', async () => {
			mockSetOrder.mockRejectedValueOnce(new Error('offline'));

			await usePagesActions().reorder('a', 'c');

			// The failed save, then the failed page put back; the rest of the move is never sent
			expect(mockSetOrder.mock.calls).toEqual([[{ id: 'b', order: 1 }], [{ id: 'b', order: 2 }]]);
			expect(mockError).toHaveBeenCalledWith('dashboardModule.messages.pages.notReordered');
		});

		it('puts the pages already saved, and the page whose save failed, back to their old order and reloads the pages', async () => {
			// The failed save may have committed with only its answer lost, so the failed page is put back too
			mockSetOrder.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('offline'));

			await usePagesActions().reorder('a', 'c');

			expect(mockSetOrder.mock.calls).toEqual([[{ id: 'b', order: 1 }], [{ id: 'c', order: 2 }], [{ id: 'c', order: 3 }], [{ id: 'b', order: 2 }]]);
			expect(mockFetch).toHaveBeenCalledTimes(1);
			expect(mockError).toHaveBeenCalledWith('dashboardModule.messages.pages.notReordered');
		});

		it('ignores a move asked for while another one is still saving', async () => {
			let release: () => void = () => {};

			mockSetOrder.mockImplementationOnce(() => new Promise<void>((resolve) => (release = resolve)));

			const actions = usePagesActions();
			const first = actions.reorder('c', 'b');

			expect(actions.reordering.value).toBe(true);

			await actions.reorder('a', 'c');

			expect(mockSetOrder).toHaveBeenCalledTimes(1);

			release();
			await first;

			expect(actions.reordering.value).toBe(false);
			expect(mockSetOrder.mock.calls).toEqual([[{ id: 'c', order: 2 }], [{ id: 'b', order: 3 }]]);
		});

		it('reads pages that share an order by title, then id, as the list shows them', async () => {
			mockFindAll.mockReturnValue([
				{ id: 'z', type: 'tiles', title: 'Alpha', order: 1, draft: false },
				{ id: 'y', type: 'tiles', title: 'Alpha', order: 1, draft: false },
				{ id: 'x', type: 'tiles', title: 'Beta', order: 1, draft: false },
			]);

			// Shown as y, z, x: moving x up onto z puts it between y and z
			await usePagesActions().reorder('x', 'z');

			expect(mockSetOrder.mock.calls).toEqual([[{ id: 'x', order: 2 }], [{ id: 'z', order: 3 }]]);
		});

		it('saves only the order, never the whole cached page', async () => {
			await usePagesActions().reorder('c', 'b');

			expect(mockSetOrder).toHaveBeenCalledTimes(2);
			expect(mockEdit).not.toHaveBeenCalled();
		});

		it('does nothing for a page that is gone', async () => {
			await usePagesActions().reorder('gone', 'a');

			expect(mockSetOrder).not.toHaveBeenCalled();
		});
	});
});
