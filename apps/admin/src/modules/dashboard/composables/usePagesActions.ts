import { ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElMessageBox } from 'element-plus';
import { orderBy } from 'natural-orderby';

import { injectStoresManager, useFlashMessage } from '../../../common';
import { DashboardApiException, DashboardException } from '../dashboard.exceptions';
import { pagesStoreKey } from '../store/keys';
import type { IPage } from '../store/pages.store.types';

import type { IUsePagesActions } from './types';

// The swipe order is the same for every list, so one reorder runs at a time across all of them. It also stays set
// after a reorder whose result is unknown until the pages are read again (see `recoverOrder`)
const reordering = ref<boolean>(false);

// Whether the pages are being read again after a reorder whose result is unknown
let recovering = false;

// The most pages one reorder request can list, as the backend's REORDER_PAGES_MAX_ITEMS caps it
export const REORDER_PAGES_MAX_ITEMS = 2000;

// The wait before reading the pages again after a failed read, while the order is unknown (doubled each try, capped)
const RECOVER_WAIT_SECONDS = 5;
const RECOVER_MAX_WAIT_SECONDS = 60;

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
	 * the order the display swipes through the pages. Every page of the list is sent, in one reorder request that the
	 * backend saves whole or not at all, each with the revision it had when the move read it: the pages whose order
	 * changes with their new order, the rest with the order they hold, which the backend only checks. A page changed
	 * elsewhere meanwhile (its edit form, another client), also during a throttle wait, holds a newer revision, so the
	 * backend refuses the reorder (409) instead of overwriting that change; a page removed meanwhile refuses it too (404).
	 * Checking every page, not only the moved span, also catches a page another client moved into the span. A page
	 * another client created meanwhile is not listed and so not checked; it keeps the order it was given. Then the pages
	 * reload and the user is told the order changed elsewhere. Any other failure reloads the pages as well, as an
	 * unanswered request may or may not have been saved. When that reload fails after a refused (409/404) or unanswered
	 * reorder, the list is known stale or may be, so moves stay disabled until the pages are read again. The reorder is
	 * rate limited,
	 * so a throttled request waits as long as the backend asks and is sent again. A move asked for while another one is
	 * still saving is ignored.
	 */
	const reorder = async (id: IPage['id'], targetId: IPage['id']): Promise<void> => {
		if (id === targetId || reordering.value) {
			return;
		}

		reordering.value = true;

		try {
			const ordered = pagesInSwipeOrder(pagesStore.findAll().filter((page) => !page.draft));

			const from = ordered.findIndex((page) => page.id === id);
			const to = ordered.findIndex((page) => page.id === targetId);

			// A page removed meanwhile (another tab, the websocket) leaves nothing to move
			if (from === -1 || to === -1) {
				return;
			}

			const previousOrders = ordered.map((page) => page.order);

			const orders = reorderedOrders(previousOrders, from, to);

			const [moved] = ordered.splice(from, 1);

			ordered.splice(to, 0, moved!);

			// The revisions are read here, once: a retry after a throttle wait must still be based on what this move saw.
			// Every page is sent, the ones the move leaves at their order too: the backend does not change those but still
			// checks their revision, so a move based on a list changed meanwhile, anywhere in it, is refused. Checking only
			// the moved span would miss a page from outside it that another client moved into the span
			const positions = ordered.map((page, index) => ({ page, order: orders[index]! }));

			if (positions.every(({ page, order }) => page.order === order)) {
				return;
			}

			const items = positions.map(({ page, order }) => ({ id: page.id, order, revision: page.revision }));

			if (items.length > REORDER_PAGES_MAX_ITEMS) {
				flashMessage.error(t('dashboardModule.messages.pages.tooManyToReorder', { count: REORDER_PAGES_MAX_ITEMS }));

				return;
			}

			try {
				await withThrottleRetry(() => pagesStore.reorder({ items: items as [(typeof items)[number], ...typeof items] }));
			} catch (error: unknown) {
				if (staleList(error)) {
					flashMessage.error(t('dashboardModule.messages.pages.reorderConflict', { page: moved!.title }));
				} else if (error instanceof DashboardApiException && error.code === 422) {
					flashMessage.error(error.message);
				} else {
					flashMessage.error(t('dashboardModule.messages.pages.notReordered', { page: moved!.title }));
				}

				try {
					// Shows the order the backend holds: the one before the move, or another client's
					await withThrottleRetry(() => pagesStore.fetch({ fresh: true }));
				} catch {
					// A reorder refused as stale (409) or missing a page (404) means the list is known to differ from what the
					// backend holds, and one without a readable answer (network, server error) may have been saved: either way
					// the list may be stale, so moves stay disabled until the pages are read again. A reorder refused for
					// another reason (422, throttled) saved nothing and says nothing about the list, so moving goes on
					if (staleList(error) || unknownResult(error)) {
						recoverOrder();

						return;
					}
				}
			}
		} finally {
			if (!recovering) {
				reordering.value = false;
			}
		}
	};

	// Whether a failed reorder says the list differs from the pages the backend holds: one changed or removed elsewhere
	const staleList = (error: unknown): boolean => error instanceof DashboardApiException && (error.code === 409 || error.code === 404);

	// Whether a failed reorder may still have been saved: no answer, an answer that could not be read, a server error
	const unknownResult = (error: unknown): boolean =>
		error instanceof DashboardApiException ? error.code === null || error.code >= 500 : !(error instanceof DashboardException);

	/*
	 * Keep moves disabled and read the pages again until a read succeeds, as only a fresh list says which order the
	 * backend holds. A read made by anything else (a reload, a reconnect) that succeeds ends it too.
	 */
	const recoverOrder = (): void => {
		if (recovering) {
			return;
		}

		recovering = true;

		reordering.value = true;

		let timer: number | undefined;
		let attempt = 0;

		const done = (): void => {
			window.clearTimeout(timer);

			stopWatching();

			recovering = false;

			reordering.value = false;
		};

		const stopWatching = watch(
			() => pagesStore.firstLoadFinished(),
			(loaded) => {
				if (loaded && recovering) {
					done();
				}
			}
		);

		const retry = (): void => {
			timer = window.setTimeout(
				async (): Promise<void> => {
					try {
						await pagesStore.fetch({ fresh: true });

						if (recovering) {
							done();
						}
					} catch {
						if (recovering) {
							retry();
						}
					}
				},
				Math.min(RECOVER_WAIT_SECONDS * 2 ** attempt++, RECOVER_MAX_WAIT_SECONDS) * 1000
			);
		};

		retry();
	};

	return {
		remove,
		bulkRemove,
		reorder,
		reordering,
	};
};
