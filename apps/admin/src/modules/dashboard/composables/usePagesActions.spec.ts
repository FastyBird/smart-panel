import { ref } from 'vue';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DashboardApiException, DashboardException } from '../dashboard.exceptions';

import { REORDER_PAGES_MAX_ITEMS, reorderedOrders, usePagesActions, withThrottleRetry } from './usePagesActions';

const mockPage = { id: '2', title: 'My Page' };

const mockFindAll = vi.fn((): { id: string; order?: number; [key: string]: unknown }[] => []);

// The pages the reorder tests list are found by id too, as the store holds them
const mockFindById = vi.fn((id: string) => {
	if (id === '1') return null;
	if (id === '2') return mockPage;
	return mockFindAll().find((page) => page.id === id) ?? null;
});

const mockRemove = vi.fn();

const mockEdit = vi.fn();
const mockReorder = vi.fn();
const mockFetch = vi.fn();
const mockFirstLoad = ref<boolean>(false);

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
				reorder: mockReorder,
				fetch: mockFetch,
				remove: mockRemove,
				firstLoadFinished: () => mockFirstLoad.value,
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
			{ id: 'a', type: 'tiles', title: 'Home', order: 1, revision: 4, draft: false },
			{ id: 'b', type: 'cards', title: 'Climate', order: 2, revision: 1, draft: false },
			{ id: 'c', type: 'tiles', title: 'Energy', order: 3, revision: 7, draft: false },
			{ id: 'draft', type: 'tiles', title: 'New', order: 0, revision: 1, draft: true },
		];

		beforeEach(() => {
			mockEdit.mockReset();
			mockReorder.mockReset();
			mockReorder.mockResolvedValue([]);
			mockFetch.mockReset();
			mockFetch.mockResolvedValue([]);
			mockError.mockReset();
			mockFindAll.mockReturnValue(pages);
			mockFirstLoad.value = false;
		});

		it('saves the pages whose order changed in one request, each with the revision the move read', async () => {
			await usePagesActions().reorder('a', 'c');

			expect(mockReorder.mock.calls).toEqual([
				[
					{
						items: [
							{ id: 'b', order: 1, revision: 1 },
							{ id: 'c', order: 2, revision: 7 },
							{ id: 'a', order: 3, revision: 4 },
						],
					},
				],
			]);
			expect(mockFetch).not.toHaveBeenCalled();
			expect(mockError).not.toHaveBeenCalled();
		});

		it('moves a page up above another page', async () => {
			await usePagesActions().reorder('c', 'b');

			// a keeps its order, but the move was computed from it, so its revision is checked too
			expect(mockReorder).toHaveBeenCalledWith({
				items: [
					{ id: 'a', order: 1, revision: 4 },
					{ id: 'c', order: 2, revision: 7 },
					{ id: 'b', order: 3, revision: 1 },
				],
			});
		});

		it('reloads the pages and says the order changed elsewhere when the backend refuses a stale reorder', async () => {
			mockReorder.mockRejectedValueOnce(new DashboardApiException('The page was changed', 409));

			await usePagesActions().reorder('a', 'c');

			expect(mockReorder).toHaveBeenCalledTimes(1);
			expect(mockError).toHaveBeenCalledWith('dashboardModule.messages.pages.reorderConflict');
			expect(mockFetch).toHaveBeenCalledWith({ fresh: true });
		});

		it('treats a page removed elsewhere as a stale reorder', async () => {
			mockReorder.mockRejectedValueOnce(new DashboardApiException('Missing', 404));

			await usePagesActions().reorder('a', 'c');

			expect(mockError).toHaveBeenCalledWith('dashboardModule.messages.pages.reorderConflict');
			expect(mockFetch).toHaveBeenCalledWith({ fresh: true });
		});

		it('reloads the pages and says the move was not saved when the request fails otherwise', async () => {
			mockReorder.mockRejectedValueOnce(new Error('offline'));

			await usePagesActions().reorder('a', 'c');

			expect(mockError).toHaveBeenCalledWith('dashboardModule.messages.pages.notReordered');
			expect(mockFetch).toHaveBeenCalledWith({ fresh: true });
		});

		it("shows the backend's reason for a refused reorder", async () => {
			mockReorder.mockRejectedValueOnce(new DashboardApiException('Order is not valid', 422));

			await usePagesActions().reorder('a', 'c');

			expect(mockError).toHaveBeenCalledWith('Order is not valid');
		});

		it.each([409, 404])('keeps moves disabled after a %i reorder whose reload fails, until the pages are read again', async (code) => {
			vi.useFakeTimers();

			try {
				mockReorder.mockRejectedValueOnce(new DashboardApiException('The page was changed', code));
				mockFetch.mockRejectedValueOnce(new Error('offline')).mockRejectedValueOnce(new Error('offline'));

				const actions = usePagesActions();

				await actions.reorder('a', 'c');

				// The list is known to differ from the backend's, so a move on other pages would be based on a stale order
				expect(actions.reordering.value).toBe(true);

				await actions.reorder('c', 'b');

				expect(mockReorder).toHaveBeenCalledTimes(1);

				await vi.advanceTimersByTimeAsync(5_000);

				expect(mockFetch).toHaveBeenCalledTimes(2);
				expect(actions.reordering.value).toBe(true);

				await vi.advanceTimersByTimeAsync(10_000);

				expect(mockFetch).toHaveBeenCalledTimes(3);
				expect(actions.reordering.value).toBe(false);
			} finally {
				vi.useRealTimers();
			}
		});

		it('lets moving go on when the reload after a reorder refused as invalid fails too', async () => {
			mockReorder.mockRejectedValueOnce(new DashboardApiException('Order is not valid', 422));
			mockFetch.mockRejectedValueOnce(new Error('offline'));

			const actions = usePagesActions();

			await actions.reorder('a', 'c');

			expect(actions.reordering.value).toBe(false);
		});

		it('checks every page a renumbering move decides, also the ones it leaves at their order', async () => {
			mockFindAll.mockReturnValue([
				{ id: 'a', type: 'tiles', title: 'A', order: 1, revision: 2, draft: false },
				{ id: 'b', type: 'tiles', title: 'B', order: 2, revision: 3, draft: false },
				{ id: 'c', type: 'tiles', title: 'C', order: 2, revision: 4, draft: false },
				{ id: 'd', type: 'tiles', title: 'D', order: 9, revision: 5, draft: false },
			]);

			// b and c tie, so the move renumbers 1..4: a and b keep their orders, but they are still checked
			await usePagesActions().reorder('d', 'c');

			expect(mockReorder).toHaveBeenCalledWith({
				items: [
					{ id: 'a', order: 1, revision: 2 },
					{ id: 'b', order: 2, revision: 3 },
					{ id: 'd', order: 3, revision: 5 },
					{ id: 'c', order: 4, revision: 4 },
				],
			});
		});

		it(`says the move is too large instead of sending more than ${REORDER_PAGES_MAX_ITEMS} pages`, async () => {
			// The orders leave room, so only three pages change, but every page of the list is checked
			mockFindAll.mockReturnValue(
				Array.from({ length: REORDER_PAGES_MAX_ITEMS + 1 }, (_, index) => ({
					id: `p${String(index).padStart(5, '0')}`,
					type: 'tiles',
					title: 'Page',
					order: index + 1,
					revision: 1,
					draft: false,
				}))
			);

			await usePagesActions().reorder('p00002', 'p00000');

			expect(mockReorder).not.toHaveBeenCalled();
			expect(mockError).toHaveBeenCalledWith('dashboardModule.messages.pages.tooManyToReorder');
		});

		it('keeps moves disabled after an unanswered reorder until the pages are read again', async () => {
			vi.useFakeTimers();

			try {
				mockReorder.mockRejectedValueOnce(new DashboardApiException('Failed to reorder pages.', null));
				mockFetch.mockRejectedValueOnce(new Error('offline')).mockRejectedValueOnce(new Error('offline'));

				const actions = usePagesActions();

				await actions.reorder('a', 'c');

				// The reorder may have been saved and the list the store put back may be stale
				expect(actions.reordering.value).toBe(true);

				await actions.reorder('c', 'b');

				expect(mockReorder).toHaveBeenCalledTimes(1);

				// The first read again fails, the next one succeeds
				await vi.advanceTimersByTimeAsync(5_000);

				expect(mockFetch).toHaveBeenCalledTimes(2);
				expect(actions.reordering.value).toBe(true);

				await vi.advanceTimersByTimeAsync(10_000);

				expect(mockFetch).toHaveBeenCalledTimes(3);
				expect(actions.reordering.value).toBe(false);
			} finally {
				vi.useRealTimers();
			}
		});

		it('lets moving go on once any read of the pages succeeds after an unanswered reorder', async () => {
			vi.useFakeTimers();

			try {
				mockReorder.mockRejectedValueOnce(new DashboardApiException('Server error', 500));
				mockFetch.mockRejectedValueOnce(new Error('offline'));

				const actions = usePagesActions();

				await actions.reorder('a', 'c');

				expect(actions.reordering.value).toBe(true);

				// A reload made elsewhere (a reconnect) read the pages
				mockFirstLoad.value = true;

				await vi.advanceTimersByTimeAsync(0);

				expect(actions.reordering.value).toBe(false);

				// Its own retry is cancelled
				await vi.advanceTimersByTimeAsync(60_000);

				expect(mockFetch).toHaveBeenCalledTimes(1);
			} finally {
				vi.useRealTimers();
			}
		});

		it('ignores a move asked for while another one is still saving', async () => {
			let release: () => void = () => {};

			mockReorder.mockImplementationOnce(() => new Promise<void>((resolve) => (release = () => resolve())));

			const actions = usePagesActions();
			const first = actions.reorder('c', 'b');

			expect(actions.reordering.value).toBe(true);

			await actions.reorder('a', 'c');

			expect(mockReorder).toHaveBeenCalledTimes(1);

			release();
			await first;

			expect(actions.reordering.value).toBe(false);
		});

		it('reads pages that share an order by title, then id, as the list shows them', async () => {
			mockFindAll.mockReturnValue([
				{ id: 'z', type: 'tiles', title: 'Alpha', order: 1, revision: 1, draft: false },
				{ id: 'y', type: 'tiles', title: 'Alpha', order: 1, revision: 1, draft: false },
				{ id: 'x', type: 'tiles', title: 'Beta', order: 1, revision: 1, draft: false },
			]);

			// Shown as y, z, x: moving x up onto z puts it between y and z
			await usePagesActions().reorder('x', 'z');

			// Renumbering decides every order, y's too, so y is checked although it keeps its order
			expect(mockReorder).toHaveBeenCalledWith({
				items: [
					{ id: 'y', order: 1, revision: 1 },
					{ id: 'x', order: 2, revision: 1 },
					{ id: 'z', order: 3, revision: 1 },
				],
			});
		});

		it('saves only the order, never the whole cached page', async () => {
			await usePagesActions().reorder('c', 'b');

			expect(mockReorder).toHaveBeenCalledTimes(1);
			expect(mockEdit).not.toHaveBeenCalled();
		});

		it('does nothing for a page that is gone', async () => {
			await usePagesActions().reorder('gone', 'a');

			expect(mockReorder).not.toHaveBeenCalled();
		});

		it('checks every page of the list, so a page moved into the span from outside it refuses the move', async () => {
			mockFindAll.mockReturnValue([
				{ id: 'a', type: 'tiles', title: 'A', order: 10, revision: 1, draft: false },
				{ id: 'b', type: 'tiles', title: 'B', order: 20, revision: 2, draft: false },
				{ id: 'c', type: 'tiles', title: 'C', order: 30, revision: 3, draft: false },
				{ id: 'd', type: 'tiles', title: 'D', order: 40, revision: 4, draft: false },
				{ id: 'e', type: 'tiles', title: 'E', order: 50, revision: 5, draft: false },
			]);

			// Moving b below c: another client moving e between b and c changes only e's revision, so e must be checked
			await usePagesActions().reorder('b', 'c');

			expect(mockReorder).toHaveBeenCalledWith({
				items: [
					{ id: 'a', order: 10, revision: 1 },
					{ id: 'c', order: 20, revision: 3 },
					{ id: 'b', order: 30, revision: 2 },
					{ id: 'd', order: 40, revision: 4 },
					{ id: 'e', order: 50, revision: 5 },
				],
			});
		});

		it('changes only the pages between the two positions, and checks the rest, when the orders leave room', async () => {
			mockFindAll.mockReturnValue(
				Array.from({ length: 40 }, (_, index) => ({
					id: `p${index}`,
					type: 'tiles',
					title: `Page ${index}`,
					order: (index + 1) * 10,
					revision: 1,
					draft: false,
				}))
			);

			await usePagesActions().reorder('p20', 'p18');

			const items = mockReorder.mock.calls[0]![0].items as { id: string; order: number; revision: number }[];

			expect(items).toHaveLength(40);
			expect(items.slice(17, 22)).toEqual([
				{ id: 'p17', order: 180, revision: 1 },
				{ id: 'p20', order: 190, revision: 1 },
				{ id: 'p18', order: 200, revision: 1 },
				{ id: 'p19', order: 210, revision: 1 },
				{ id: 'p21', order: 220, revision: 1 },
			]);
			// Only the moved span gets a new order; every other page is sent with the order it holds, to be checked
			expect(items.filter((item, index) => item.order !== (index + 1) * 10 || item.id !== `p${index}`).map((item) => item.id)).toEqual([
				'p20',
				'p18',
				'p19',
			]);
		});

		it('waits as long as the backend asks when the reorder is throttled, then sends the same revisions again', async () => {
			vi.useFakeTimers();

			try {
				mockReorder.mockRejectedValueOnce(new DashboardApiException('Too many requests', 429, null, '30'));

				const actions = usePagesActions();
				const move = actions.reorder('c', 'b');

				await vi.advanceTimersByTimeAsync(29_000);

				expect(mockReorder).toHaveBeenCalledTimes(1);
				expect(actions.reordering.value).toBe(true);

				// Another client changed c while the move waited: the retry is still based on what the move read, so the
				// backend can refuse it instead of overwriting that change
				mockFindAll.mockReturnValue(pages.map((page) => (page.id === 'c' ? { ...page, revision: 8 } : page)));

				await vi.advanceTimersByTimeAsync(1_000);
				await move;

				expect(mockReorder).toHaveBeenCalledTimes(2);
				expect(mockReorder.mock.calls[1]).toEqual(mockReorder.mock.calls[0]);
				expect(mockReorder.mock.calls[1]![0].items).toContainEqual({ id: 'c', order: 2, revision: 7 });
				expect(actions.reordering.value).toBe(false);
			} finally {
				vi.useRealTimers();
			}
		});

		it('keeps negative orders as they are when the orders leave room', async () => {
			mockFindAll.mockReturnValue([
				{ id: 'a', type: 'tiles', title: 'A', order: -1, revision: 2, draft: false },
				{ id: 'b', type: 'tiles', title: 'B', order: 0, revision: 3, draft: false },
				{ id: 'c', type: 'tiles', title: 'C', order: 1, revision: 4, draft: false },
			]);

			await usePagesActions().reorder('c', 'a');

			expect(mockReorder).toHaveBeenCalledWith({
				items: [
					{ id: 'c', order: -1, revision: 4 },
					{ id: 'a', order: 0, revision: 2 },
					{ id: 'b', order: 1, revision: 3 },
				],
			});
		});
	});

	describe('withThrottleRetry', () => {
		it('waits out a Retry-After longer than a minute in full', async () => {
			vi.useFakeTimers();

			try {
				const save = vi
					.fn()
					.mockRejectedValueOnce(new DashboardApiException('Too many requests', 429, null, '90'))
					.mockResolvedValueOnce('saved');

				const result = withThrottleRetry(save);

				await vi.advanceTimersByTimeAsync(89_000);

				expect(save).toHaveBeenCalledTimes(1);

				await vi.advanceTimersByTimeAsync(1_000);

				await expect(result).resolves.toBe('saved');
				expect(save).toHaveBeenCalledTimes(2);
			} finally {
				vi.useRealTimers();
			}
		});

		it('gives up rather than retrying early when the Retry-After is longer than it waits', async () => {
			const error = new DashboardApiException('Too many requests', 429, null, '900');
			const save = vi.fn().mockRejectedValue(error);

			await expect(withThrottleRetry(save)).rejects.toBe(error);
			expect(save).toHaveBeenCalledTimes(1);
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
