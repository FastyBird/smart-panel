import { nextTick, ref } from 'vue';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DashboardApiException, DashboardException } from '../dashboard.exceptions';

import { reorderedOrders, usePagesActions, withThrottleRetry } from './usePagesActions';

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
const mockSetOrder = vi.fn();

// What the store's setOrder answers once a save goes through: the page with the order it was given
const savedPage = async ({ id, order }: { id: string; order: number }): Promise<{ id: string; order: number }> => ({ id, order });

// What it answers when the test changed the page as the save went: the page as the store holds it then (a newer change
// replaced it), as the real store does
const storedPage = (id: string, order: number): { id: string; order?: number } => mockFindById(id) ?? { id, order };
const mockFetch = vi.fn();
// Whether a change of the page is still saving, so the store shows it ahead of the backend
const mockSaving = vi.fn<(id: string) => boolean>(() => false);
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
		t: (key: string, params?: Record<string, unknown>) =>
			key === 'dashboardModule.messages.pages.reorderPartlySaved' && params ? `${key}: ${params.pages}` : key,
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
				saving: mockSaving,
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

		beforeEach(async () => {
			mockFirstLoad.value = true;

			// The pages a move could not put back are kept across moves (module state), so drop any an earlier test left:
			// with no pages loaded, none holds its move's order any more
			mockFindAll.mockReturnValue([]);
			mockFetch.mockReset();
			mockFetch.mockResolvedValue(undefined);

			await usePagesActions().reorder('drain', 'kept');

			mockEdit.mockReset();
			mockSetOrder.mockReset();
			mockSetOrder.mockImplementation(savedPage);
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
			mockSetOrder.mockImplementationOnce(savedPage).mockRejectedValueOnce(new Error('offline'));

			await usePagesActions().reorder('a', 'c');

			expect(mockSetOrder.mock.calls).toEqual([[{ id: 'b', order: 1 }], [{ id: 'c', order: 2 }], [{ id: 'c', order: 3 }], [{ id: 'b', order: 2 }]]);
			expect(mockFetch).toHaveBeenCalledTimes(1);
			expect(mockError).toHaveBeenCalledWith('dashboardModule.messages.pages.notReordered');
		});

		it('stops the move as a conflict, without putting the page back, when a newer change replaced a page while its save was on its way', async () => {
			const findById = mockFindById.getMockImplementation()!;

			let bOrder = 2;

			// While b's new order was saving, its edit form saved order 7; c still holds the order it had
			mockFindById.mockImplementation((id: string) => (id === 'b' ? { ...pages[1], order: bOrder } : id === 'c' ? pages[2] : findById(id)));
			mockSetOrder
				.mockImplementationOnce(async ({ id, order }: { id: string; order: number }) => {
					bOrder = 7;

					return storedPage(id, order);
				})
				.mockRejectedValueOnce(new Error('offline'));

			try {
				await usePagesActions().reorder('a', 'c');
			} finally {
				mockFindById.mockImplementation(findById);
			}

			// b's save went through but answered the newer order 7: c is not saved around it, and b keeps the newer order
			expect(mockSetOrder.mock.calls).toEqual([[{ id: 'b', order: 1 }]]);
			expect(mockError).toHaveBeenCalledWith('dashboardModule.messages.pages.reorderConflict');
			expect(mockError).not.toHaveBeenCalledWith(expect.stringContaining('reorderPartlySaved'));
			expect(mockFetch).toHaveBeenCalledTimes(1);
			expect(mockFetch).toHaveBeenCalledWith({ fresh: true });
		});

		it('ignores a move asked for while another one is still saving', async () => {
			let release: () => void = () => {};

			mockSetOrder.mockImplementationOnce(
				({ id, order }: { id: string; order: number }) => new Promise((resolve) => (release = () => resolve({ id, order })))
			);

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
					.mockImplementationOnce(savedPage)
					.mockRejectedValueOnce(new Error('offline'))
					.mockImplementationOnce(savedPage)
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
			mockSetOrder.mockImplementationOnce(savedPage).mockRejectedValueOnce(new Error('offline')).mockRejectedValue(new Error('offline'));
			mockFetch.mockImplementation(async () => {
				mockFirstLoad.value = false;

				throw new Error('offline');
			});

			const actions = usePagesActions();

			await actions.reorder('a', 'c');

			// The pages not put back are named
			expect(mockError).toHaveBeenCalledWith('dashboardModule.messages.pages.reorderPartlySaved: Climate, Energy');
			expect(mockFetch).toHaveBeenCalled();
			expect(actions.reordering.value).toBe(true);

			// The list's refresh loads the pages, which shows the order as the backend holds it
			mockFirstLoad.value = true;

			await nextTick();

			expect(actions.reordering.value).toBe(false);
		});

		it('reloads the pages and lets moving go on once they load after a failed rollback', async () => {
			const store = pages.map((page) => ({ ...page }));

			mockFindAll.mockReturnValue(store);
			mockSetOrder.mockImplementationOnce(savedPage).mockRejectedValue(new Error('offline'));
			// The backend holds b's new order; c's save never committed
			mockFetch.mockImplementation(async () => {
				store[1]!.order = 1;
			});

			const actions = usePagesActions();

			await actions.reorder('a', 'c');

			expect(mockError).toHaveBeenCalledWith('dashboardModule.messages.pages.reorderPartlySaved: Climate');
			expect(mockFetch).toHaveBeenCalledTimes(1);
			expect(actions.reordering.value).toBe(false);
		});

		it('puts back, once the pages reload, a page whose rollback was skipped for an edit that then failed', async () => {
			const store = pages.map((page) => ({ ...page }));

			mockFindAll.mockReturnValue(store);
			mockSetOrder
				.mockImplementationOnce(savedPage)
				.mockImplementationOnce(async () => {
					// b's edit form shows order 7 ahead of its save, so the rollback skips b
					store[1]!.order = 7;

					throw new Error('offline');
				})
				.mockImplementation(savedPage);
			// b's edit failed: the backend still holds the move's order 1
			mockFetch.mockImplementation(async () => {
				store[1]!.order = 1;
			});

			const actions = usePagesActions();

			await actions.reorder('a', 'c');

			expect(mockSetOrder.mock.calls).toEqual([
				[{ id: 'b', order: 1 }],
				[{ id: 'c', order: 2 }],
				[{ id: 'c', order: 3 }],
				// Put back once the reload showed the move's order still on the backend
				[{ id: 'b', order: 2 }],
			]);
			expect(mockError).not.toHaveBeenCalledWith(expect.stringContaining('reorderPartlySaved'));
		});

		it('names a page whose rollback was skipped when the pages cannot be reloaded to settle it', async () => {
			const store = pages.map((page) => ({ ...page }));

			mockFindAll.mockReturnValue(store);
			mockSetOrder
				.mockImplementationOnce(async ({ id, order }: { id: string; order: number }) => {
					store[1]!.order = 7;

					return storedPage(id, order);
				})
				.mockRejectedValueOnce(new Error('offline'))
				.mockImplementation(savedPage);
			mockFetch.mockImplementation(async () => {
				mockFirstLoad.value = false;

				throw new Error('offline');
			});

			const actions = usePagesActions();

			await actions.reorder('a', 'c');

			expect(mockError).toHaveBeenCalledWith('dashboardModule.messages.pages.reorderPartlySaved: Climate');

			// The list's refresh loads the pages again, which lets moving go on
			mockFirstLoad.value = true;

			await nextTick();

			expect(actions.reordering.value).toBe(false);
		});

		it('puts back once more, after the pages reload, a page whose rollback failed', async () => {
			const store = pages.map((page) => ({ ...page }));

			mockFindAll.mockReturnValue(store);
			mockSetOrder
				.mockImplementationOnce(savedPage)
				.mockRejectedValueOnce(new Error('offline'))
				.mockImplementationOnce(savedPage)
				.mockRejectedValueOnce(new Error('offline'));
			// The backend holds b's new order and c's old one
			mockFetch.mockImplementation(async () => {
				store[1]!.order = 1;
			});

			const actions = usePagesActions();

			await actions.reorder('a', 'c');

			expect(mockSetOrder.mock.calls).toEqual([
				[{ id: 'b', order: 1 }],
				[{ id: 'c', order: 2 }],
				[{ id: 'c', order: 3 }],
				[{ id: 'b', order: 2 }],
				// Put back again once the pages loaded
				[{ id: 'b', order: 2 }],
			]);
			expect(mockError).not.toHaveBeenCalledWith(expect.stringContaining('reorderPartlySaved'));
			expect(actions.reordering.value).toBe(false);
		});

		it('stops the move, puts back what it saved and says so when a queued page was edited while an earlier save waited out throttling', async () => {
			vi.useFakeTimers();

			try {
				const store = pages.map((page) => ({ ...page }));

				mockFindAll.mockReturnValue(store);
				mockSetOrder
					.mockRejectedValueOnce(new DashboardApiException('Too many requests', 429, null, '10'))
					.mockImplementationOnce(async ({ id, order }: { id: string; order: number }) => {
						store[1]!.order = 1;

						return storedPage(id, order);
					})
					.mockImplementation(async ({ id, order }: { id: string; order: number }) => {
						store.find((page) => page.id === id)!.order = order;
					});

				const actions = usePagesActions();
				const move = actions.reorder('a', 'c');

				await vi.advanceTimersByTimeAsync(5_000);

				// c's edit form saves order 9 during the wait
				store[2]!.order = 9;

				await vi.advanceTimersByTimeAsync(5_000);
				await move;

				// b saved (after the throttle), c found changed, so b is put back and a is never saved
				expect(mockSetOrder.mock.calls).toEqual([[{ id: 'b', order: 1 }], [{ id: 'b', order: 1 }], [{ id: 'b', order: 2 }]]);
				expect(store.map((page) => page.order)).toEqual([1, 2, 9, 0]);
				expect(mockFetch).toHaveBeenCalledTimes(1);
				expect(mockError).toHaveBeenCalledWith('dashboardModule.messages.pages.reorderConflict');
				expect(mockError).not.toHaveBeenCalledWith('dashboardModule.messages.pages.notReordered');
				expect(actions.reordering.value).toBe(false);
			} finally {
				vi.useRealTimers();
			}
		});

		it('stops the move when a queued page is gone by the time its turn comes', async () => {
			const store = pages.map((page) => ({ ...page }));

			mockFindAll.mockReturnValue(store);
			mockSetOrder
				.mockImplementationOnce(async ({ id, order }: { id: string; order: number }) => {
					store[1]!.order = 1;
					// c is removed elsewhere while b saves
					store.splice(2, 1);

					return storedPage(id, order);
				})
				.mockImplementation(savedPage);

			await usePagesActions().reorder('a', 'c');

			expect(mockSetOrder.mock.calls).toEqual([[{ id: 'b', order: 1 }], [{ id: 'b', order: 2 }]]);
			expect(mockError).toHaveBeenCalledWith('dashboardModule.messages.pages.reorderConflict');
		});

		it('keeps the pages it could not put back and puts them back before the next move', async () => {
			const store = pages.map((page) => ({ ...page }));

			mockFindAll.mockReturnValue(store);
			// b saves, c fails, and every put-back fails too; the backend holds b's new order
			mockSetOrder
				.mockImplementationOnce(async ({ id, order }: { id: string; order: number }) => {
					store[1]!.order = 1;

					return storedPage(id, order);
				})
				.mockRejectedValue(new Error('offline'));
			mockFetch.mockResolvedValue(undefined);

			const actions = usePagesActions();

			await actions.reorder('a', 'c');

			expect(mockError).toHaveBeenCalledWith('dashboardModule.messages.pages.reorderPartlySaved: Climate');

			// The backend works again: the next move first puts b back, then makes the move from the order as it was
			mockSetOrder.mockReset();
			mockSetOrder.mockImplementation(async ({ id, order }: { id: string; order: number }) => {
				store.find((page) => page.id === id)!.order = order;

				return { id, order };
			});

			await actions.reorder('c', 'b');

			expect(mockSetOrder.mock.calls).toEqual([[{ id: 'b', order: 2 }], [{ id: 'c', order: 2 }], [{ id: 'b', order: 3 }]]);
			expect(store.map((page) => page.order)).toEqual([1, 3, 2, 0]);
		});

		it('does not make the next move while the pages an earlier one left still cannot be put back', async () => {
			const store = pages.map((page) => ({ ...page }));

			mockFindAll.mockReturnValue(store);
			mockSetOrder
				.mockImplementationOnce(async ({ id, order }: { id: string; order: number }) => {
					store[1]!.order = 1;

					return storedPage(id, order);
				})
				.mockRejectedValue(new Error('offline'));
			mockFetch.mockResolvedValue(undefined);

			const actions = usePagesActions();

			await actions.reorder('a', 'c');

			mockSetOrder.mockClear();
			mockError.mockClear();

			await actions.reorder('c', 'a');

			// Only the put-back is tried; the move is not sent on top of a partly saved order
			expect(mockSetOrder.mock.calls).toEqual([[{ id: 'b', order: 2 }]]);
			expect(mockError).toHaveBeenCalledWith('dashboardModule.messages.pages.reorderPartlySaved: Climate');
			expect(actions.reordering.value).toBe(false);

			// It stays kept for the move after, and is dropped once the page no longer holds the failed move's order
			mockSetOrder.mockReset();
			mockSetOrder.mockImplementation(savedPage);
			store[1]!.order = 5;

			await actions.reorder('c', 'a');

			expect(mockSetOrder.mock.calls).toEqual([[{ id: 'c', order: 1 }], [{ id: 'a', order: 3 }]]);
		});

		it('keeps the pages it could not put back through further failed attempts and puts them back once the backend works', async () => {
			const store = pages.map((page) => ({ ...page }));

			mockFindAll.mockReturnValue(store);
			mockSetOrder
				.mockImplementationOnce(async ({ id, order }: { id: string; order: number }) => {
					store[1]!.order = 1;

					return storedPage(id, order);
				})
				.mockRejectedValue(new Error('offline'));
			mockFetch.mockResolvedValue(undefined);

			const actions = usePagesActions();

			await actions.reorder('a', 'c');

			// The put-back fails again on the next move
			await actions.reorder('c', 'a');

			mockSetOrder.mockReset();
			mockSetOrder.mockImplementation(async ({ id, order }: { id: string; order: number }) => {
				store.find((page) => page.id === id)!.order = order;

				return { id, order };
			});

			await actions.reorder('c', 'b');

			// b is still kept, so it is put back before the move
			expect(mockSetOrder.mock.calls).toEqual([[{ id: 'b', order: 2 }], [{ id: 'c', order: 2 }], [{ id: 'b', order: 3 }]]);
			expect(store.map((page) => page.order)).toEqual([1, 3, 2, 0]);
		});

		it('reloads the pages before dropping a kept page, as the store may not hold what the backend does', async () => {
			const store = pages.map((page) => ({ ...page }));

			mockFindAll.mockReturnValue(store);
			mockSetOrder
				.mockImplementationOnce(async ({ id, order }: { id: string; order: number }) => {
					store[1]!.order = 1;

					return storedPage(id, order);
				})
				.mockRejectedValue(new Error('offline'));
			mockFetch.mockResolvedValue(undefined);

			const actions = usePagesActions();

			await actions.reorder('a', 'c');

			// The store shows b's old order (left by a failed save), while the backend still holds the move's order
			store[1]!.order = 2;
			mockFetch.mockReset();
			mockFetch.mockImplementation(async () => {
				store[1]!.order = 1;
			});
			mockSetOrder.mockReset();
			mockSetOrder.mockImplementation(async ({ id, order }: { id: string; order: number }) => {
				store.find((page) => page.id === id)!.order = order;

				return { id, order };
			});

			await actions.reorder('c', 'b');

			// A read of its own: one already on its way may predate the put-backs
			expect(mockFetch).toHaveBeenCalledWith({ fresh: true });
			expect(mockSetOrder.mock.calls).toEqual([[{ id: 'b', order: 2 }], [{ id: 'c', order: 2 }], [{ id: 'b', order: 3 }]]);
			expect(store.map((page) => page.order)).toEqual([1, 3, 2, 0]);
		});

		it('keeps the kept pages and does not move while the pages cannot be reloaded to check them', async () => {
			const store = pages.map((page) => ({ ...page }));

			mockFindAll.mockReturnValue(store);
			mockSetOrder
				.mockImplementationOnce(async ({ id, order }: { id: string; order: number }) => {
					store[1]!.order = 1;

					return storedPage(id, order);
				})
				.mockRejectedValue(new Error('offline'));
			mockFetch.mockResolvedValue(undefined);

			const actions = usePagesActions();

			await actions.reorder('a', 'c');

			// The store shows b's old order, unconfirmed, and the pages cannot be loaded
			store[1]!.order = 2;
			mockFetch.mockReset();
			mockFetch.mockRejectedValue(new Error('offline'));
			mockSetOrder.mockReset();
			mockSetOrder.mockImplementation(async ({ id, order }: { id: string; order: number }) => {
				store.find((page) => page.id === id)!.order = order;

				return { id, order };
			});
			mockError.mockClear();

			await actions.reorder('c', 'b');

			expect(mockSetOrder).not.toHaveBeenCalled();
			expect(mockError).toHaveBeenCalledWith('dashboardModule.messages.pages.reorderPartlySaved: Climate');
			expect(actions.reordering.value).toBe(false);

			// The pages load again and show the backend still holds b's new order: it is put back, then the move is made
			mockFetch.mockReset();
			mockFetch.mockImplementation(async () => {
				store[1]!.order = 1;
			});

			await actions.reorder('c', 'b');

			expect(mockSetOrder.mock.calls).toEqual([[{ id: 'b', order: 2 }], [{ id: 'c', order: 2 }], [{ id: 'b', order: 3 }]]);
		});

		it('does not put back a page whose order was edited while its rollback waited out throttling', async () => {
			vi.useFakeTimers();

			try {
				const store = pages.map((page) => ({ ...page }));

				mockFindAll.mockReturnValue(store);
				mockSetOrder
					.mockImplementationOnce(async ({ id, order }: { id: string; order: number }) => {
						store[1]!.order = 1;

						return storedPage(id, order);
					})
					.mockRejectedValueOnce(new Error('offline'))
					.mockImplementationOnce(savedPage)
					.mockRejectedValueOnce(new DashboardApiException('Too many requests', 429, null, '10'));

				const actions = usePagesActions();
				const move = actions.reorder('a', 'c');

				await vi.advanceTimersByTimeAsync(5_000);

				// b's edit form saves order 7 while its put-back waits
				store[1]!.order = 7;

				await vi.runAllTimersAsync();
				await move;

				expect(mockSetOrder.mock.calls).toEqual([[{ id: 'b', order: 1 }], [{ id: 'c', order: 2 }], [{ id: 'c', order: 3 }], [{ id: 'b', order: 2 }]]);
				expect(store[1]!.order).toBe(7);
			} finally {
				vi.useRealTimers();
			}
		});

		it('stops the move as a conflict, and never puts it back, when a queued page was edited to the very order the move gives it', async () => {
			vi.useFakeTimers();

			try {
				const store = [...pages.slice(0, 3), { id: 'd', type: 'tiles', title: 'Media', order: 4, draft: false }].map((page) => ({ ...page }));

				mockFindAll.mockReturnValue(store);
				mockSetOrder
					.mockRejectedValueOnce(new DashboardApiException('Too many requests', 429, null, '10'))
					.mockImplementationOnce(async ({ id, order }: { id: string; order: number }) => {
						store.find((page) => page.id === id)!.order = order;

						return storedPage(id, order);
					})
					.mockImplementation(async ({ id, order }: { id: string; order: number }) => {
						if (id === 'd') {
							throw new Error('offline');
						}

						store.find((page) => page.id === id)!.order = order;

						return storedPage(id, order);
					});

				const actions = usePagesActions();
				const move = actions.reorder('a', 'd');

				await vi.advanceTimersByTimeAsync(5_000);

				// c's edit form saves order 2 during the wait: the order the move would give it, but not the move's write
				store[2]!.order = 2;

				await vi.runAllTimersAsync();
				await move;

				// b saved after the throttle, c found changed: b is put back, and c keeps the edit
				expect(mockSetOrder.mock.calls).toEqual([[{ id: 'b', order: 1 }], [{ id: 'b', order: 1 }], [{ id: 'b', order: 2 }]]);
				expect(mockSetOrder).not.toHaveBeenCalledWith({ id: 'c', order: 3 });
				expect(store.map((page) => page.order)).toEqual([1, 2, 2, 4]);
				expect(mockError).toHaveBeenCalledWith('dashboardModule.messages.pages.reorderConflict');
			} finally {
				vi.useRealTimers();
			}
		});

		it('keeps a page the reload could not settle while its edit was still saving, and puts it back once the edit failed', async () => {
			const store = pages.map((page) => ({ ...page }));

			mockFindAll.mockReturnValue(store);
			mockSetOrder
				.mockImplementationOnce(async ({ id, order }: { id: string; order: number }) => {
					store[1]!.order = order;

					return storedPage(id, order);
				})
				.mockRejectedValueOnce(new Error('offline'))
				.mockImplementationOnce(savedPage)
				.mockRejectedValueOnce(new Error('offline'));
			// The backend still holds b's new order 1, but b's edit form shows order 7 ahead of its save, which the reload
			// leaves in the store
			mockFetch.mockImplementation(async () => {
				store[1]!.order = 7;
			});
			mockSaving.mockImplementation((id: string) => id === 'b');

			const actions = usePagesActions();

			try {
				await actions.reorder('a', 'c');

				expect(mockError).toHaveBeenCalledWith('dashboardModule.messages.pages.reorderPartlySaved: Climate');

				// b's edit failed and its refresh shows the move's order 1 again: the next move puts it back first
				mockSaving.mockImplementation(() => false);
				mockFetch.mockReset();
				mockFetch.mockImplementation(async () => {
					store[1]!.order = 1;
				});
				mockSetOrder.mockReset();
				mockSetOrder.mockImplementation(async ({ id, order }: { id: string; order: number }) => {
					store.find((page) => page.id === id)!.order = order;

					return { id, order };
				});

				await actions.reorder('c', 'b');

				expect(mockSetOrder.mock.calls[0]).toEqual([{ id: 'b', order: 2 }]);
			} finally {
				mockSaving.mockImplementation(() => false);
			}
		});

		it('puts back negative orders when a move fails', async () => {
			mockFindAll.mockReturnValue([
				{ id: 'a', type: 'tiles', title: 'A', order: -1, draft: false },
				{ id: 'b', type: 'tiles', title: 'B', order: 0, draft: false },
				{ id: 'c', type: 'tiles', title: 'C', order: 1, draft: false },
			]);
			mockSetOrder.mockImplementationOnce(savedPage).mockRejectedValueOnce(new Error('offline'));

			await usePagesActions().reorder('c', 'a');

			expect(mockSetOrder.mock.calls).toEqual([[{ id: 'c', order: -1 }], [{ id: 'a', order: 0 }], [{ id: 'a', order: -1 }], [{ id: 'c', order: 1 }]]);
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
