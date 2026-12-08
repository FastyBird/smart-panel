import { ref } from 'vue';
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
	 * Move a page to where another one is (above it when moving up, below it when moving down), then renumber the
	 * pages 1..n in that order, the order the display swipes through them. Only the pages whose order changed are
	 * saved, one by one through the page update. There is no bulk endpoint, so a failed save puts the pages saved
	 * before it back to their old order and reloads the pages, leaving the order as it was before the move.
	 * A move asked for while another one is still saving is ignored.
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

		const [moved] = ordered.splice(from, 1);

		ordered.splice(to, 0, moved!);

		const changes = ordered
			.map((page, index): { page: IPage; order: number } => ({ page, order: index + 1 }))
			.filter((change) => change.page.order !== change.order);

		const saved: { page: IPage; order: number }[] = [];

		reordering.value = true;

		try {
			for (const change of changes) {
				// Counted before the request: a save that commits but whose answer is lost still has to be put back
				saved.push(change);

				await pagesStore.setOrder({ id: change.page.id, order: change.order });
			}
		} catch (error: unknown) {
			if (error instanceof DashboardApiException && error.code === 422) {
				flashMessage.error(error.message);
			} else {
				flashMessage.error(t('dashboardModule.messages.pages.notReordered', { page: moved!.title }));
			}

			// Put back what was already saved, and the failed page as its save may have committed, newest first, then take
			// whatever the backend holds now
			for (const change of saved.reverse()) {
				try {
					await pagesStore.setOrder({ id: change.page.id, order: change.page.order });
				} catch {
					// The reload below shows the order as the backend has it
				}
			}

			try {
				await pagesStore.fetch();
			} catch {
				// A fetch already running brings the same data
			}
		} finally {
			reordering.value = false;
		}
	};

	return {
		remove,
		bulkRemove,
		reorder,
		reordering,
	};
};
