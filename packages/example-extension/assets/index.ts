import type { App } from 'vue';

import type { I18n } from 'vue-i18n';
import { z } from 'zod';

import { ADMIN_CONFIG_MODULE_NAME, ADMIN_CONFIG_PLUGIN_ELEMENT_TYPE } from '@fastybird/smart-panel-extension-sdk';

import ExampleExtensionConfigForm from './example-config-form.vue';
import { exampleExtensionMessages } from './locales';

const EXAMPLE_EXTENSION_PLUGIN_NAME = 'example-extension';

/*
 * The config as the admin keeps it. The admin parses every plugin config with the plugin's own schema and drops any
 * field the schema does not name, so a form only sees the fields listed here (camel case; the API token only as
 * `apiTokenConfigured`, the token itself is never returned).
 */
const ExampleExtensionConfigSchema = z.object({
	type: z.string(),
	enabled: z.boolean().default(false),
	endpoint: z.string().nullable().default(null),
	apiTokenConfigured: z.boolean().optional(),
});

interface IPluginsManager {
	addPlugin: (key: symbol, plugin: Record<string, unknown>) => void;
}

/**
 * The admin side of the example extension: one settings form in the `pluginConfigEditForm` slot. The admin installs
 * it with `app.use()`; its plugins manager is on the app's global properties.
 */
export default {
	install(app: App, options?: { i18n?: I18n }): void {
		for (const [locale, messages] of Object.entries(exampleExtensionMessages)) {
			options?.i18n?.global.mergeLocaleMessage(locale, { exampleExtension: messages });
		}

		const pluginsManager = app.config.globalProperties['pluginsManager'] as IPluginsManager;

		pluginsManager.addPlugin(Symbol(EXAMPLE_EXTENSION_PLUGIN_NAME), {
			type: EXAMPLE_EXTENSION_PLUGIN_NAME,
			source: '@fastybird/smart-panel-extension-example',
			name: 'Example Extension',
			description: 'Shows how to build a minimal extension for Smart Panel.',
			links: {
				documentation: 'https://smart-panel.fastybird.com',
				devDocumentation: 'https://github.com/FastyBird/smart-panel/blob/main/docs/extensions.md',
				bugsTracking: 'https://github.com/FastyBird/smart-panel/issues',
			},
			elements: [
				{
					type: ADMIN_CONFIG_PLUGIN_ELEMENT_TYPE,
					components: { pluginConfigEditForm: ExampleExtensionConfigForm },
					schemas: { pluginConfigSchema: ExampleExtensionConfigSchema },
					modules: [ADMIN_CONFIG_MODULE_NAME],
				},
			],
			isCore: false,
		});
	},
};
