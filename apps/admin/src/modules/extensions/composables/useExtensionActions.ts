import { useI18n } from 'vue-i18n';

import { injectStoresManager, isApiRequestTimeout, useFlashMessage } from '../../../common';
import { ExtensionsApiException } from '../extensions.exceptions';
import type { IExtension } from '../store/extensions.store.types';
import { extensionsStoreKey, servicesStoreKey } from '../store/keys';
import { reconcileExtensionEnabled } from '../utils/reconcile-enabled';

interface IUseExtensionActions {
	toggleEnabled: (type: IExtension['type'], enabled: boolean) => Promise<boolean>;
}

export const useExtensionActions = (): IUseExtensionActions => {
	const { t } = useI18n();

	const storesManager = injectStoresManager();
	const flashMessage = useFlashMessage();

	const extensionsStore = storesManager.getStore(extensionsStoreKey);
	const servicesStore = storesManager.getStore(servicesStoreKey);

	const toggleEnabled = async (type: IExtension['type'], enabled: boolean): Promise<boolean> => {
		try {
			await extensionsStore.update({
				type,
				data: { enabled },
			});

			flashMessage.success(enabled ? t('extensionsModule.messages.extensionEnabled') : t('extensionsModule.messages.extensionDisabled'));

			// After enabling, re-fetch services to check for startup errors
			if (enabled) {
				setTimeout(() => {
					void servicesStore
						.fetch()
						.then(() => {
							const services = servicesStore.findAll().filter((service) => service.extensionType === type);

							for (const service of services) {
								if (service.lastError) {
									flashMessage.warning(service.lastError);
								}
							}
						})
						.catch(() => {
							// Silently ignore — this is a best-effort check for startup errors
						});
				}, 1500);
			}

			return true;
		} catch (error: unknown) {
			if (isApiRequestTimeout(error)) {
				flashMessage.error(t('application.messages.requestTimedOut'));

				// The backend may still apply the change after the client gave up: read it until it shows the requested state or the
				// delayed second read has settled, so the switch ends on what the backend reports
				await reconcileExtensionEnabled(extensionsStore, type, enabled);
			} else if (error instanceof ExtensionsApiException) {
				if (error.code === 400) {
					flashMessage.error(t('extensionsModule.messages.notConfigurableError'));
				} else {
					flashMessage.error(t('extensionsModule.messages.updateError'));
				}
			} else {
				flashMessage.error(t('extensionsModule.messages.updateError'));
			}

			return false;
		}
	};

	return {
		toggleEnabled,
	};
};
