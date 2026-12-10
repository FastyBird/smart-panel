import type { App } from 'vue';
import type { RouteRecordRaw } from 'vue-router';

import { defaultsDeep } from 'lodash';

import { RouteNames as AppRouteNames } from '../../app.constants';
import type { IModuleOptions } from '../../app.types';
import {
	type IModule,
	type ModuleInjectionKey,
	injectDataRefreshRegistry,
	injectLogger,
	injectModulesManager,
	injectSockets,
	injectStoresManager,
	refreshLoadedStores,
} from '../../common';

import { EXTENSIONS_MODULE_NAME } from './extensions.constants';
import { locales } from './locales';
import { ModuleRoutes } from './router';
import { registerDiscoveredExtensionsStore } from './store/discovered-extensions.store';
import { registerExtensionsStore } from './store/extensions.store';
import { discoveredExtensionsStoreKey, extensionsStoreKey, servicesStoreKey } from './store/keys';
import { registerServicesStore } from './store/services.store';
import { handleExtensionChangeEvent } from './utils/extension-change-event';

const extensionsAdminModuleKey: ModuleInjectionKey<IModule> = Symbol('FB-Module-Extensions');

export default {
	install: (app: App, options: IModuleOptions): void => {
		const storesManager = injectStoresManager(app);
		const sockets = injectSockets(app);
		const logger = injectLogger(app);
		const modulesManager = injectModulesManager(app);
		const dataRefreshRegistry = injectDataRefreshRegistry(app);

		for (const [locale, translations] of Object.entries(locales)) {
			const currentMessages = options.i18n.global.getLocaleMessage(locale);
			const mergedMessages = defaultsDeep(currentMessages, { extensionsModule: translations });

			options.i18n.global.setLocaleMessage(locale, mergedMessages);
		}

		const extensionsStore = registerExtensionsStore(options.store);

		app.provide(extensionsStoreKey, extensionsStore);
		storesManager.addStore(extensionsStoreKey, extensionsStore);

		const discoveredExtensionsStore = registerDiscoveredExtensionsStore(options.store);

		app.provide(discoveredExtensionsStoreKey, discoveredExtensionsStore);
		storesManager.addStore(discoveredExtensionsStoreKey, discoveredExtensionsStore);

		const servicesStore = registerServicesStore(options.store);

		app.provide(servicesStoreKey, servicesStore);
		storesManager.addStore(servicesStoreKey, servicesStore);

		modulesManager.addModule(extensionsAdminModuleKey, {
			type: EXTENSIONS_MODULE_NAME,
			name: 'Extensions',
			description: 'Manage application modules and plugins',
			elements: [],
			isCore: true,
		});

		const rootRoute = options.router.getRoutes().find((route) => route.name === AppRouteNames.ROOT);

		if (rootRoute) {
			ModuleRoutes.forEach((route: RouteRecordRaw): void => {
				options.router.addRoute(AppRouteNames.ROOT, route);
			});
		}

		// Events emitted while the browser was suspended are gone for good - re-read what we hold.
		dataRefreshRegistry.register(extensionsAdminModuleKey, (): Promise<void> => refreshLoadedStores([extensionsStore]));

		sockets.on('event', (data: { event: string; payload: Record<string, unknown>; metadata: object }): void =>
			handleExtensionChangeEvent(data, { extensionsStore, logger })
		);

		logger.info('Extensions module has been installed');
	},
};
