import { createApp, defineComponent, h, resolveComponent } from 'vue';

import { createPinia } from 'pinia';

import { describe, expect, it, vi } from 'vitest';

import { ADMIN_CONFIG_MODULE_NAME, ADMIN_CONFIG_PLUGIN_ELEMENT_TYPE } from '@fastybird/smart-panel-extension-sdk';
import { flushPromises } from '@vue/test-utils';

import { CONFIG_MODULE_NAME, CONFIG_MODULE_PLUGIN_TYPE } from '../modules/config/config.constants';

import CommonModule from './common.module';
import { StoresManager, provideStoresManager } from './services/store';

vi.mock('vue-i18n', async () => {
	const actual = await vi.importActual('vue-i18n');

	return { ...actual, useI18n: () => ({ t: (key: string) => key }) };
});

describe('CommonModule', () => {
	it('registers the plugin slot components globally, so an extension template resolves them by name', async () => {
		// An extension component: built outside the admin, it imports none of them
		const ExtensionForm = defineComponent({
			setup: () => () =>
				h(resolveComponent('PluginFormSection') as string, { title: 'Connection' }, () => [
					h(resolveComponent('SecretInput') as string, { name: 'apiKey', savedHint: '' }),
					h(resolveComponent('TestConnection') as string, { run: () => Promise.resolve({ ok: true, message: 'Connected' }) }),
					h(resolveComponent('StatusTag') as string, { status: 'ok', label: 'Online' }),
				]),
		});

		const app = createApp(ExtensionForm);
		const warn = vi.fn();

		app.config.warnHandler = warn;

		provideStoresManager(app, new StoresManager());
		app.use(CommonModule, { store: createPinia() });

		for (const name of ['PluginFormSection', 'SecretInput', 'TestConnection', 'StatusTag']) {
			expect(app.component(name)).toBeDefined();
		}

		const root = document.createElement('div');

		document.body.appendChild(root);
		app.mount(root);
		await flushPromises();

		expect(root.querySelector('[data-test-id="plugin-form-section"] h3')?.textContent?.trim()).toBe('Connection');
		expect(root.querySelector('[data-test-id="secret-input-saved"]')).not.toBeNull();
		expect(root.querySelector('[data-test-id="status-tag"]')?.textContent?.trim()).toBe('Online');
		expect(root.querySelector('[data-test-id="test-connection-button"]')).not.toBeNull();
		expect(warn).not.toHaveBeenCalledWith(expect.stringContaining('Failed to resolve component'), expect.anything(), expect.anything());

		app.unmount();
		root.remove();
	});

	it('gives extensions the same settings form element type and module name the config module reads', () => {
		expect(ADMIN_CONFIG_PLUGIN_ELEMENT_TYPE).toBe(CONFIG_MODULE_PLUGIN_TYPE);
		expect(ADMIN_CONFIG_MODULE_NAME).toBe(CONFIG_MODULE_NAME);
	});
});
