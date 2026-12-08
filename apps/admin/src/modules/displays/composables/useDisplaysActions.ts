import { useI18n } from 'vue-i18n';

import { ElMessageBox } from 'element-plus';

import { injectStoresManager, useFlashMessage } from '../../../common';
import type { IDisplay } from '../store/displays.store.types';
import { displaysStoreKey } from '../store/keys';

import type { IUseDisplaysActions } from './types';

export const useDisplaysActions = (): IUseDisplaysActions => {
	const storesManager = injectStoresManager();

	const displaysStore = storesManager.getStore(displaysStoreKey);

	const { t } = useI18n();
	const flashMessage = useFlashMessage();

	// Resolves true once the display is removed; false when the user cancels or the request fails
	const remove = async (id: IDisplay['id'], options?: { onConfirmed?: () => void }): Promise<boolean> => {
		const display = displaysStore?.findById(id);

		if (!display) {
			flashMessage.error(t('displaysModule.messages.notFound'));
			return false;
		}

		try {
			await ElMessageBox.confirm(
				t('displaysModule.messages.confirmRemove', { name: display.name || display.macAddress }),
				t('displaysModule.headings.removeDisplay'),
				{
					confirmButtonText: t('displaysModule.headings.removeDisplay'),
					cancelButtonText: t('displaysModule.buttons.cancel.title'),
					type: 'warning',
				}
			);
		} catch {
			// User cancelled
			return false;
		}

		options?.onConfirmed?.();

		try {
			await displaysStore.remove({ id });
		} catch {
			flashMessage.error(t('displaysModule.messages.removeFailed'));

			return false;
		}

		flashMessage.success(t('displaysModule.messages.removed'));

		return true;
	};

	const bulkRemove = async (displays: IDisplay[]): Promise<void> => {
		if (displays.length === 0) {
			return;
		}

		try {
			await ElMessageBox.confirm(
				t('displaysModule.messages.confirmBulkRemove', { count: displays.length }),
				t('displaysModule.headings.removeBulkDisplays'),
				{
					confirmButtonText: t('displaysModule.buttons.removeDisplays.title', { count: displays.length }, displays.length),
					cancelButtonText: t('displaysModule.buttons.cancel.title'),
					type: 'warning',
				}
			);
		} catch {
			// User cancelled - do nothing
			return;
		}

		// One request for the whole selection. Sending one per display tripped the
		// backend's shared rate limit once a selection went past thirty, which left
		// the rest of the selection silently unprocessed.
		try {
			const result = await displaysStore.bulkRemove({ ids: displays.map((display) => display.id) });

			if (result.succeeded.length > 0) {
				flashMessage.success(t('displaysModule.messages.bulkRemoved', { count: result.succeeded.length }));
			}

			if (result.failed.length > 0) {
				flashMessage.error(t('displaysModule.messages.bulkRemoveFailed', { count: result.failed.length }));
			}
		} catch {
			flashMessage.error(t('displaysModule.messages.bulkRemoveFailed', { count: displays.length }));
		}
	};

	return {
		remove,
		bulkRemove,
	};
};
