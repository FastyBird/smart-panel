import type { App } from 'vue';
import type { RouteRecordRaw } from 'vue-router';

import { defaultsDeep } from 'lodash';

import { RouteNames as AppRouteNames } from '../../app.constants';
import type { IModuleOptions } from '../../app.types';
import {
	type IModule,
	type ModuleInjectionKey,
	injectDataRefreshRegistry,
	injectModulesManager,
	injectSockets,
	injectStoresManager,
	refreshLoadedStores,
} from '../../common';
import { CONFIG_MODULE_MODULE_TYPE, CONFIG_MODULE_NAME } from '../config';

import { ScenesConfigForm } from './components/components';
import { locales } from './locales';
import { ModuleRoutes } from './router';
import { SCENES_MODULE_NAME } from './scenes.constants';
import { type IScenesSocketEvent, handleScenesSocketEvent } from './scenes.events';
import { ScenesConfigEditFormSchema } from './schemas/config.schemas';
import { ScenesConfigSchema, ScenesConfigUpdateReqSchema } from './store/config.store.schemas';
import { scenesActionsStoreKey, scenesStoreKey } from './store/keys';
import { registerScenesActionsStore } from './store/scenes.actions.store';
import { registerScenesStore } from './store/scenes.store';

const scenesAdminModuleKey: ModuleInjectionKey<IModule> = Symbol('FB-Module-Scenes');

export default {
	install: (app: App, options: IModuleOptions): void => {
		const storesManager = injectStoresManager(app);
		const sockets = injectSockets(app);
		const modulesManager = injectModulesManager(app);
		const dataRefreshRegistry = injectDataRefreshRegistry(app);

		for (const [locale, translations] of Object.entries(locales)) {
			const currentMessages = options.i18n.global.getLocaleMessage(locale);
			const mergedMessages = defaultsDeep(currentMessages, translations);

			options.i18n.global.setLocaleMessage(locale, mergedMessages);
		}

		const scenesStore = registerScenesStore(options.store);
		const scenesActionsStore = registerScenesActionsStore(options.store);

		app.provide(scenesStoreKey, scenesStore);
		storesManager.addStore(scenesStoreKey, scenesStore);

		app.provide(scenesActionsStoreKey, scenesActionsStore);
		storesManager.addStore(scenesActionsStoreKey, scenesActionsStore);

		modulesManager.addModule(scenesAdminModuleKey, {
			type: SCENES_MODULE_NAME,
			name: 'Scenes',
			description: 'Manage one-tap scenes for your smart home.',
			elements: [
				{
					type: CONFIG_MODULE_MODULE_TYPE,
					components: {
						moduleConfigEditForm: ScenesConfigForm,
					},
					schemas: {
						moduleConfigSchema: ScenesConfigSchema,
						moduleConfigEditFormSchema: ScenesConfigEditFormSchema,
						moduleConfigUpdateReqSchema: ScenesConfigUpdateReqSchema,
					},
					modules: [CONFIG_MODULE_NAME],
				},
			],
			modules: [CONFIG_MODULE_NAME],
			isCore: true,
		});

		const rootRoute = options.router.getRoutes().find((route) => route.name === AppRouteNames.ROOT);

		if (rootRoute) {
			ModuleRoutes.forEach((route: RouteRecordRaw): void => {
				options.router.addRoute(AppRouteNames.ROOT, route);
			});
		}

		// Events emitted while the browser was suspended are gone for good - re-read what we hold.
		dataRefreshRegistry.register(scenesAdminModuleKey, (): Promise<void> => refreshLoadedStores([scenesStore]));

		sockets.on('event', (data: IScenesSocketEvent): void => {
			handleScenesSocketEvent(data, scenesStore, scenesActionsStore);
		});
	},
};
