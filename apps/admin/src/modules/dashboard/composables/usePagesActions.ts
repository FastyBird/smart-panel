import { ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElMessageBox } from 'element-plus';
import { orderBy } from 'natural-orderby';

import { injectStoresManager, useFlashMessage } from '../../../common';
import { DashboardApiException, DashboardException } from '../dashboard.exceptions';
import { pagesStoreKey } from '../store/keys';
import type { IPage } from '../store/pages.store.types';

import type { IUsePagesActions } from './types';

// The swipe order is the same for every list, so one reorder runs at a time across all of them
const reordering = ref<boolean>(false);

// One page a move saved: the order it had (kept apart from the page, so it stays the one the move read) and the new one
type ReorderChange = { page: IPage; previous: number; order: number };

// Saves a failed move could not put back; the next move puts them back first
let pendingPutBacks: ReorderChange[] = [];

// The order the pages list shows when sorted by order, ties included, so a move acts on the rows the user sees
export const pagesInSwipeOrder = (pages: IPage[]): IPage[] =>
	orderBy<IPage>(pages, [(page: IPage) => page.order, (page: IPage) => page.title, (page: IPage) => page.id], ['asc', 'asc', 'asc']);

// How many times one throttled save is tried again, and the wait when the backend gives no Retry-After (doubled on
// each try, up to the cap)
const THROTTLE_RETRIES = 4;
const THROTTLE_FALLBACK_WAIT_SECONDS = 5;
const THROTTLE_FALLBACK_MAX_WAIT_SECONDS = 60;
// The longest Retry-After waited out. The move holds the list for the wait, so a longer one fails the save instead
const THROTTLE_MAX_RETRY_AFTER_SECONDS = 300;

const wait = (seconds: number): Promise<void> => new Promise((resolve) => window.setTimeout(resolve, seconds * 1000));

// Run a page save, and when the backend throttles it (429), wait as long as it asks (or back off) and run it again
export const withThrottleRetry = async <T>(save: () => Promise<T>): Promise<T> => {
	for (let attempt = 0; ; attempt++) {
		try {
			return await save();
		} catch (error: unknown) {
			if (!(error instanceof DashboardApiException) || error.code !== 429 || attempt >= THROTTLE_RETRIES) {
				throw error;
			}

			// The backend's Retry-After is waited out in full: retrying sooner would only be throttled again
			if (error.retryAfterSeconds !== null && error.retryAfterSeconds > THROTTLE_MAX_RETRY_AFTER_SECONDS) {
				throw error;
			}

			await wait(error.retryAfterSeconds ?? Math.min(THROTTLE_FALLBACK_WAIT_SECONDS * 2 ** attempt, THROTTLE_FALLBACK_MAX_WAIT_SECONDS));
		}
	}
};

/*
 * The orders the pages get, by position, once the page at `from` moves to `to`. `orders` are the pages' orders in the
 * swipe order before the move. When they rise strictly from just before `from`/`to` to just after, each position keeps
 * the order it held and only the pages between the two positions take a new one, so the rest are not saved. With ties
 * or equal neighbours there is no room for that, and every page is renumbered 1..n.
 */
export const reorderedOrders = (orders: number[], from: number, to: number): number[] => {
	const low = Math.max(Math.min(from, to) - 1, 0);
	const high = Math.min(Math.max(from, to) + 1, orders.length - 1);

	for (let index = low + 1; index <= high; index++) {
		if (orders[index]! <= orders[index - 1]!) {
			return orders.map((_, position) => position + 1);
		}
	}

	return [...orders];
};

export const usePagesActions = (): IUsePagesActions => {
	const { t } = useI18n();

	const flashMessage = useFlashMessage();

	const storesManager = injectStoresManager();

	const pagesStore = storesManager.getStore(pagesStoreKey);

	/*
	 * Write a page's order, re-reading the page right before each attempt, the first and every retry after a throttle
	 * wait. Moving a page forward needs it still holding the order the move read: any other order, the move's new one
	 * included, was set some other way meanwhile (its edit form, another client), as a save of this move that failed
	 * leaves the page as the backend holds it, and an independent change that happens to match must not be counted as
	 * this move's and later put back. Putting it back needs it holding the move's order (or the old one already). A
	 * page changed or gone is skipped and null returned, as is one removed while its save was on its way.
	 */
	const writeOrder = (change: ReorderChange, order: number): Promise<IPage | null> =>
		withThrottleRetry(async (): Promise<IPage | null> => {
			const current = pagesStore.findById(change.page.id);

			const expected = order === change.previous ? [change.order, change.previous] : [change.previous];

			if (current === null || !expected.includes(current.order)) {
				return null;
			}

			return pagesStore.setOrder({ id: change.page.id, order });
		});

	/*
	 * Put back what was saved, newest first; the entries not confirmed put back are returned. That is a failed write, and
	 * a skipped one too: a page changed only in this store (an edit still saving shows its values ahead of the backend)
	 * may still hold the move's order on the backend, so it stays tracked until a reload shows which it is.
	 */
	const putBack = async (changes: ReorderChange[]): Promise<ReorderChange[]> => {
		const notPutBack: ReorderChange[] = [];

		for (const change of [...changes].reverse()) {
			try {
				if ((await writeOrder(change, change.previous)) === null) {
					notPutBack.push(change);
				}
			} catch {
				notPutBack.push(change);
			}
		}

		return notPutBack.reverse();
	};

	// A page still holding the order its move gave it, so putting it back undoes only that move
	const holdsMoveOrder = (change: ReorderChange): boolean => {
		const current = pagesStore.findById(change.page.id);

		return current !== null && current.order === change.order;
	};

	/*
	 * Settle, after a reload, the saves not yet put back: those whose page still holds the move's order are put back, and
	 * those whose page shows another order are dropped, as the reload showed it put back or changed some other way. Only
	 * a page the reload could settle counts: while a change of the page is still saving, the store shows that change
	 * ahead of the backend (the reload left it so), so the entry is kept and checked again on the next reload.
	 */
	const settleAfterReload = async (changes: ReorderChange[]): Promise<ReorderChange[]> => {
		const unsettled = changes.filter((change) => pagesStore.saving(change.page.id));

		const notPutBack = await putBack(changes.filter((change) => !unsettled.includes(change) && holdsMoveOrder(change)));

		return changes.filter((change) => unsettled.includes(change) || notPutBack.includes(change));
	};

	// Put back what a move saved, take whatever the backend holds now, and once loaded put back once more the pages
	// still holding the move's order (also those skipped before); the loaded page settles the rest
	const undo = async (saved: ReorderChange[]): Promise<{ notPutBack: ReorderChange[]; reloaded: boolean }> => {
		let notPutBack = await putBack(saved);
		let reloaded = true;

		try {
			// A read of its own, sent after the put-backs: one already on its way may predate them and would drop a page
			// still holding the move's order on the backend
			await withThrottleRetry(() => pagesStore.fetch({ fresh: true }));
		} catch {
			reloaded = false;
		}

		if (reloaded && notPutBack.length > 0) {
			notPutBack = await settleAfterReload(notPutBack);
		}

		return { notPutBack, reloaded };
	};

	const remove = async (id: IPage['id']): Promise<void> => {
		const page = pagesStore.findById(id);

		if (page === null) {
			throw new DashboardException("Something went wrong, page can't be loaded");
		}

		ElMessageBox.confirm(t('dashboardModule.texts.pages.confirmRemove', { page: page.title }), t('dashboardModule.headings.pages.remove'), {
			confirmButtonText: t('dashboardModule.buttons.yes.title'),
			cancelButtonText: t('dashboardModule.buttons.no.title'),
			type: 'warning',
		})
			.then(async (): Promise<void> => {
				try {
					await pagesStore.remove({ id: page.id });

					flashMessage.success(
						t('dashboardModule.messages.pages.removed', {
							page: page.title,
						})
					);
				} catch (error: unknown) {
					if (error instanceof DashboardApiException && error.code === 404) {
						const errorMessage = t('dashboardModule.messages.pages.notFound', {
							page: page.title,
						});

						flashMessage.error(errorMessage);
					} else {
						if (error instanceof DashboardApiException && error.code === 422) {
							flashMessage.error(error.message);
						} else {
							const errorMessage = t('dashboardModule.messages.pages.notRemoved', {
								page: page.title,
							});

							flashMessage.error(errorMessage);
						}
					}
				}
			})
			.catch((): void => {
				flashMessage.info(
					t('dashboardModule.messages.pages.removeCanceled', {
						page: page.title,
					})
				);
			});
	};

	const bulkRemove = async (pages: IPage[]): Promise<void> => {
		if (pages.length === 0) {
			return;
		}

		try {
			await ElMessageBox.confirm(
				t('dashboardModule.texts.pages.confirmBulkRemove', { count: pages.length }),
				t('dashboardModule.headings.pages.bulkRemove'),
				{
					confirmButtonText: t('dashboardModule.buttons.yes.title'),
					cancelButtonText: t('dashboardModule.buttons.no.title'),
					type: 'warning',
				}
			);
		} catch {
			// User cancelled - do nothing
			return;
		}

		// One request for the whole selection. Sending one per page tripped the
		// backend's shared rate limit once a selection went past thirty, which left
		// the rest of the selection silently unprocessed.
		try {
			const result = await pagesStore.bulkRemove({ ids: pages.map((page) => page.id) });

			if (result.succeeded.length > 0) {
				flashMessage.success(t('dashboardModule.messages.pages.bulkRemoved', { count: result.succeeded.length }));
			}

			if (result.failed.length > 0) {
				flashMessage.error(t('dashboardModule.messages.pages.bulkRemoveFailed', { count: result.failed.length }));
			}
		} catch {
			flashMessage.error(t('dashboardModule.messages.pages.bulkRemoveFailed', { count: pages.length }));
		}
	};

	/*
	 * Move a page to where another one is (above it when moving up, below it when moving down) and save the new order,
	 * the order the display swipes through the pages. Only the pages whose order changes are saved, one by one through
	 * the page update. There is no bulk endpoint, so a failed save puts the pages saved before it back to their old order
	 * and reloads the pages, leaving the order as it was before the move. Every write re-reads the page first, so an
	 * order changed some other way meanwhile, also during a throttle wait, is never overwritten: a queued page found
	 * changed (or gone), or a save that answers with a newer page whose order is not the one it sent, stops the move as
	 * a conflict, the pages already saved are put back the same way and the pages reload, and the user is told the order changed elsewhere and the move was undone. The page update is rate limited,
	 * so a throttled save waits as long as the backend asks and tries again, both while moving and while putting the
	 * order back; the move counts as saving until the order is settled. A save that cannot be put back is tried once more
	 * after the pages reload; one that still cannot leaves the order partly saved: the user is told which pages, they are
	 * kept, and the next move first reloads the pages and puts back those still holding the move's order (and is not made
	 * while the reload or a put-back still fails; a kept page is dropped only once the reloaded page shows it put back or
	 * changed some other way, never while a change of the page is still saving). When the reload
	 * failed too moving stays off until the pages are loaded again from the backend. A move asked for while another one
	 * is still saving is ignored.
	 */
	const reorder = async (id: IPage['id'], targetId: IPage['id']): Promise<void> => {
		if (id === targetId || reordering.value) {
			return;
		}

		// The saves a failed move could not put back, so the order on the backend is partly the new one
		let notPutBack: ReorderChange[] = [];
		let reloaded = true;

		reordering.value = true;

		try {
			/*
			 * Put back first what an earlier move could not, as long as the page still holds that move's order. The store
			 * is not proof of that (a failed save whose refresh failed too leaves it unconfirmed), so the pages are loaded
			 * from the backend first. An entry is dropped only once the loaded page shows it put back or changed some other
			 * way, and a page with a change still saving is not settled by the load; while the pages cannot be loaded, or an
			 * entry still cannot be put back or settled, the entries are kept and the move is not made.
			 */
			if (pendingPutBacks.length > 0) {
				let verified = true;

				try {
					await withThrottleRetry(() => pagesStore.fetch({ fresh: true }));
				} catch {
					verified = false;
				}

				if (verified) {
					pendingPutBacks = await settleAfterReload(pendingPutBacks);
				}

				if (pendingPutBacks.length > 0) {
					flashMessage.error(
						t('dashboardModule.messages.pages.reorderPartlySaved', {
							pages: pendingPutBacks.map((change) => change.page.title).join(', '),
						})
					);

					return;
				}
			}

			const ordered = pagesInSwipeOrder(pagesStore.findAll().filter((page) => !page.draft));

			const from = ordered.findIndex((page) => page.id === id);
			const to = ordered.findIndex((page) => page.id === targetId);

			// A page removed meanwhile (another tab, the websocket) leaves nothing to move
			if (from === -1 || to === -1) {
				return;
			}

			const orders = reorderedOrders(
				ordered.map((page) => page.order),
				from,
				to
			);

			const [moved] = ordered.splice(from, 1);

			ordered.splice(to, 0, moved!);

			const changes = ordered
				.map((page, index): ReorderChange => ({ page, previous: page.order, order: orders[index]! }))
				.filter((change) => change.previous !== change.order);

			const saved: ReorderChange[] = [];
			let conflict = false;

			try {
				for (const change of changes) {
					// Counted before the request: a save that commits but whose answer is lost still has to be put back
					saved.push(change);

					const written = await writeOrder(change, change.order);

					if (written === null) {
						// Changed some other way meanwhile: nothing was written, and going on would save a mixed order
						saved.pop();

						conflict = true;

						break;
					}

					if (written.order !== change.order) {
						// Saved, but a newer change replaced the page while the save was on its way: the save stays counted, so
						// it is put back like the others, and going on would order the rest around a page no longer there
						conflict = true;

						break;
					}
				}
			} catch (error: unknown) {
				if (error instanceof DashboardApiException && error.code === 422) {
					flashMessage.error(error.message);
				} else {
					flashMessage.error(t('dashboardModule.messages.pages.notReordered', { page: moved!.title }));
				}

				// The failed page is still in `saved`, as its save may have committed
				({ notPutBack, reloaded } = await undo(saved));
			}

			if (conflict) {
				flashMessage.error(t('dashboardModule.messages.pages.reorderConflict', { page: moved!.title }));

				({ notPutBack, reloaded } = await undo(saved));
			}

			if (notPutBack.length > 0) {
				pendingPutBacks = notPutBack;

				flashMessage.error(
					t('dashboardModule.messages.pages.reorderPartlySaved', {
						pages: notPutBack.map((change) => change.page.title).join(', '),
					})
				);
			}
		} finally {
			if (notPutBack.length > 0 && !reloaded) {
				// The list may not show the order the backend holds, so moving stays off until the pages load again (the
				// list's refresh)
				const stop = watch(
					(): boolean => pagesStore.firstLoadFinished(),
					(loaded): void => {
						if (loaded) {
							reordering.value = false;

							stop();
						}
					}
				);
			} else {
				reordering.value = false;
			}
		}
	};

	return {
		remove,
		bulkRemove,
		reorder,
		reordering,
	};
};
