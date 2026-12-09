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

// The order the pages list shows when sorted by order, ties included, so a move acts on the rows the user sees
export const pagesInSwipeOrder = (pages: IPage[]): IPage[] =>
	orderBy<IPage>(pages, [(page: IPage) => page.order, (page: IPage) => page.title, (page: IPage) => page.id], ['asc', 'asc', 'asc']);

// How many times one throttled save is tried again, and the wait when the backend gives no Retry-After
const THROTTLE_RETRIES = 4;
const THROTTLE_FALLBACK_WAIT_SECONDS = 5;
const THROTTLE_MAX_WAIT_SECONDS = 60;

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

			await wait(Math.min(error.retryAfterSeconds ?? THROTTLE_FALLBACK_WAIT_SECONDS * 2 ** attempt, THROTTLE_MAX_WAIT_SECONDS));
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
	 * the order the display swipes through the pages. Only the pages whose order changes are saved, one by one through
	 * the page update. There is no bulk endpoint, so a failed save puts the pages saved before it back to their old order
	 * and reloads the pages, leaving the order as it was before the move. A page whose order was changed some other way
	 * while the move saved is not put back. The page update is rate limited, so a throttled save waits as long as the
	 * backend asks and tries again, both while moving and while putting the order back; the move counts as saving until
	 * the order is settled. When a save cannot be put back the order may be partly saved: the user is told so and moving
	 * stays off until the pages are loaded again from the backend. A move asked for while another one is still saving is
	 * ignored.
	 */
	const reorder = async (id: IPage['id'], targetId: IPage['id']): Promise<void> => {
		if (id === targetId || reordering.value) {
			return;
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
			.map((page, index): { page: IPage; order: number } => ({ page, order: orders[index]! }))
			.filter((change) => change.page.order !== change.order);

		const saved: { page: IPage; order: number }[] = [];

		// Set when a save could not be put back, so the order on the backend is partly the new one
		let rollbackFailed = false;
		let reloaded = true;

		reordering.value = true;

		try {
			for (const change of changes) {
				// Counted before the request: a save that commits but whose answer is lost still has to be put back
				saved.push(change);

				await withThrottleRetry(() => pagesStore.setOrder({ id: change.page.id, order: change.order }));
			}
		} catch (error: unknown) {
			if (error instanceof DashboardApiException && error.code === 422) {
				flashMessage.error(error.message);
			} else {
				flashMessage.error(t('dashboardModule.messages.pages.notReordered', { page: moved!.title }));
			}

			// Put back what was already saved, and the failed page as its save may have committed, newest first, then take
			// whatever the backend holds now. A page whose order is now neither the one it had nor the one the move gave it
			// was changed meanwhile (its edit form, another client) and keeps that change
			for (const change of saved.reverse()) {
				const current = pagesStore.findById(change.page.id);

				if (current !== null && current.order !== change.order && current.order !== change.page.order) {
					continue;
				}

				try {
					await withThrottleRetry(() => pagesStore.setOrder({ id: change.page.id, order: change.page.order }));
				} catch {
					rollbackFailed = true;
				}
			}

			if (rollbackFailed) {
				flashMessage.error(t('dashboardModule.messages.pages.reorderPartlySaved'));
			}

			try {
				await withThrottleRetry(() => pagesStore.fetch());
			} catch {
				reloaded = false;
			}
		} finally {
			if (rollbackFailed && !reloaded) {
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
