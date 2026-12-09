import { nextTick, ref } from 'vue';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DashboardApiException, DashboardException } from '../dashboard.exceptions';

import { reorderedOrders, usePagesActions } from './usePagesActions';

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
const mockFirstLoad = ref<boolean>(true);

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
				firstLoadFinished: (): boolean => mockFirstLoad.value,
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
			mockFirstLoad.value = true;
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

		it('does not put back a page whose order was changed some other way while the move saved', async () => {
			const findById = mockFindById.getMockImplementation()!;

			// While b's new order was saving, its edit form saved order 7; c still holds the order it had
			mockFindById.mockImplementation((id: string) =>
				id === 'b' ? { ...pages[1], order: 7 } : id === 'c' ? pages[2] : findById(id)
			);
			mockSetOrder.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('offline'));

			try {
				await usePagesActions().reorder('a', 'c');
			} finally {
				mockFindById.mockImplementation(findById);
			}

			expect(mockSetOrder.mock.calls).toEqual([[{ id: 'b', order: 1 }], [{ id: 'c', order: 2 }], [{ id: 'c', order: 3 }]]);
			expect(mockFetch).toHaveBeenCalledTimes(1);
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

		it('saves only the pages between the two positions when the orders leave room for it', async () => {
			mockFindAll.mockReturnValue(
				Array.from({ length: 40 }, (_, index) => ({ id: `p${index}`, type: 'tiles', title: `Page ${index}`, order: (index + 1) * 10, draft: false }))
			);

			await usePagesActions().reorder('p20', 'p18');

			expect(mockSetOrder.mock.calls).toEqual([[{ id: 'p20', order: 190 }], [{ id: 'p18', order: 200 }], [{ id: 'p19', order: 210 }]]);
		});

		it('waits as long as the backend asks when a save is throttled, then saves it again and goes on', async () => {
			vi.useFakeTimers();

			try {
				mockSetOrder.mockRejectedValueOnce(new DashboardApiException('Too many requests', 429, null, '30'));

				const actions = usePagesActions();
				const move = actions.reorder('c', 'b');

				await vi.advanceTimersByTimeAsync(29_000);

				expect(mockSetOrder).toHaveBeenCalledTimes(1);
				expect(actions.reordering.value).toBe(true);

				await vi.advanceTimersByTimeAsync(1_000);
				await move;

				expect(mockSetOrder.mock.calls).toEqual([[{ id: 'c', order: 2 }], [{ id: 'c', order: 2 }], [{ id: 'b', order: 3 }]]);
				expect(mockError).not.toHaveBeenCalled();
				expect(actions.reordering.value).toBe(false);
			} finally {
				vi.useRealTimers();
			}
		});

		it('waits out throttling while putting the order back after a failed save', async () => {
			vi.useFakeTimers();

			try {
				mockSetOrder
					.mockResolvedValueOnce(undefined)
					.mockRejectedValueOnce(new Error('offline'))
					.mockResolvedValueOnce(undefined)
					.mockRejectedValueOnce(new DashboardApiException('Too many requests', 429));

				const actions = usePagesActions();
				const move = actions.reorder('a', 'c');

				await vi.runAllTimersAsync();
				await move;

				// b's restore was throttled, so it is sent again after the back-off
				expect(mockSetOrder.mock.calls).toEqual([
					[{ id: 'b', order: 1 }],
					[{ id: 'c', order: 2 }],
					[{ id: 'c', order: 3 }],
					[{ id: 'b', order: 2 }],
					[{ id: 'b', order: 2 }],
				]);
				expect(mockFetch).toHaveBeenCalledTimes(1);
			} finally {
				vi.useRealTimers();
			}
		});

		it('says the order may be partly saved and keeps moving off until the pages load again when a rollback fails', async () => {
			mockSetOrder.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('offline')).mockRejectedValue(new Error('offline'));
			mockFetch.mockImplementation(async () => {
				mockFirstLoad.value = false;

				throw new Error('offline');
			});

			const actions = usePagesActions();

			await actions.reorder('a', 'c');

			expect(mockError).toHaveBeenCalledWith('dashboardModule.messages.pages.reorderPartlySaved');
			expect(mockFetch).toHaveBeenCalled();
			expect(actions.reordering.value).toBe(true);

			// The list's refresh loads the pages, which shows the order as the backend holds it
			mockFirstLoad.value = true;

			await nextTick();

			expect(actions.reordering.value).toBe(false);
		});

		it('reloads the pages and lets moving go on once they load after a failed rollback', async () => {
			mockSetOrder.mockResolvedValueOnce(undefined).mockRejectedValue(new Error('offline'));

			const actions = usePagesActions();

			await actions.reorder('a', 'c');

			expect(mockError).toHaveBeenCalledWith('dashboardModule.messages.pages.reorderPartlySaved');
			expect(mockFetch).toHaveBeenCalledTimes(1);
			expect(actions.reordering.value).toBe(false);
		});

		it('puts back negative orders when a move fails', async () => {
			mockFindAll.mockReturnValue([
				{ id: 'a', type: 'tiles', title: 'A', order: -1, draft: false },
				{ id: 'b', type: 'tiles', title: 'B', order: 0, draft: false },
				{ id: 'c', type: 'tiles', title: 'C', order: 1, draft: false },
			]);
			mockSetOrder.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('offline'));

			await usePagesActions().reorder('c', 'a');

			expect(mockSetOrder.mock.calls).toEqual([[{ id: 'c', order: -1 }], [{ id: 'a', order: 0 }], [{ id: 'a', order: -1 }], [{ id: 'c', order: 1 }]]);
		});
	});

	describe('reorderedOrders', () => {
		it("keeps each position's order when the orders rise strictly around the move", () => {
			expect(reorderedOrders([1, 2, 3, 4], 0, 2)).toEqual([1, 2, 3, 4]);
			expect(reorderedOrders([-3, 0, 7], 2, 0)).toEqual([-3, 0, 7]);
		});

		it('renumbers every page 1..n when a tie leaves no room', () => {
			expect(reorderedOrders([1, 1, 2, 3], 3, 1)).toEqual([1, 2, 3, 4]);
		});

		it('ignores ties outside the moved span', () => {
			expect(reorderedOrders([1, 1, 5, 6, 7, 9, 9], 2, 4)).toEqual([1, 1, 5, 6, 7, 9, 9]);
		});
	});
});
