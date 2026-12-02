import type { App } from 'vue';

import type { Pinia } from 'pinia';

import PluginFormSection from './components/plugin-form-section.vue';
import SecretInput from './components/secret-input.vue';
import StatusTag from './components/status-tag.vue';
import TestConnection from './components/test-connection.vue';
import { injectStoresManager } from './services/store';
import { listQueryStoreKey } from './store/keys';
import { registerListQueryStore } from './store/list.query.store';

/*
 * The components a plugin draws its slots with (docs/admin-ui-design-spec.md, section 7). They are registered globally
 * because an extension is built outside the admin and cannot import them: its templates use <plugin-form-section>,
 * <secret-input>, <test-connection> and <status-tag> by name. Their props are typed in the extension SDK.
 */
export const PLUGIN_SLOT_COMPONENTS = {
	PluginFormSection,
	SecretInput,
	StatusTag,
	TestConnection,
};

export default {
	install: (app: App, options: { store: Pinia }): void => {
		const storesManager = injectStoresManager(app);

		const listQueryStore = registerListQueryStore(options.store);

		app.provide(listQueryStoreKey, listQueryStore);
		storesManager.addStore(listQueryStoreKey, listQueryStore);

		for (const [name, component] of Object.entries(PLUGIN_SLOT_COMPONENTS)) {
			app.component(name, component);
		}
	},
};
