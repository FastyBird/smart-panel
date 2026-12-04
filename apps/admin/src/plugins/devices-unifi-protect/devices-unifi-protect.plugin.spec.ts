import type { App } from 'vue';

import { createPinia } from 'pinia';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { IPluginOptions } from '../../app.types';
import { CONFIG_MODULE_PLUGIN_TYPE } from '../../modules/config';

import { useDevicesWizard } from './composables/composables';
import { DEVICES_UNIFI_PROTECT_TYPE } from './devices-unifi-protect.constants';
import DevicesUnifiProtectPlugin from './devices-unifi-protect.plugin';
import { protectInventoryStoreKey } from './store/keys';

const mocks = vi.hoisted(() => ({
	addPlugin: vi.fn(),
	addStore: vi.fn(),
	peek: vi.fn(),
}));

vi.mock('./store/protect-discovery.store', () => ({
	registerProtectDiscoveryStore: () => ({ peek: mocks.peek }),
}));

vi.mock('../../common', async () => {
	const actual = await vi.importActual('../../common');

	return {
		...actual,
		useBackend: () => ({ client: {} }),
		useLogger: () => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
		injectStoresManager: () => ({ getStore: vi.fn(), addStore: mocks.addStore }),
		injectPluginsManager: () => ({ addPlugin: mocks.addPlugin }),
		injectDataRefreshRegistry: () => ({ register: vi.fn() }),
	};
});

const app = { provide: vi.fn() } as unknown as App;

const options = () =>
	({ i18n: { global: { getLocaleMessage: vi.fn(() => ({})), setLocaleMessage: vi.fn() } }, store: createPinia() }) as unknown as IPluginOptions;

describe('DevicesUnifiProtectPlugin', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it('registers the device wizard with its picker tile and adapter', () => {
		DevicesUnifiProtectPlugin.install(app, options());

		const registration = mocks.addPlugin.mock.calls[0]?.[1];
		const element = registration.elements.find((item: { type: string }) => item.type === DEVICES_UNIFI_PROTECT_TYPE);

		expect(element.components.deviceWizard).toMatchObject({
			selection: { kind: 'integration', icon: 'mdi:cctv', order: 45, description: 'devicesUnifiProtectPlugin.wizard.selection.description' },
			props: { adapterFactory: useDevicesWizard },
			capabilities: { discovery: true, batch: true },
		});
	});

	it('registers the inventory store with the stores manager', () => {
		DevicesUnifiProtectPlugin.install(app, options());

		expect(mocks.addStore).toHaveBeenCalledWith(protectInventoryStoreKey, expect.anything());
	});

	it('registers the onboarding hook on the config element', () => {
		DevicesUnifiProtectPlugin.install(app, options());

		const registration = mocks.addPlugin.mock.calls[0]?.[1];
		const element = registration.elements.find((item: { type: string }) => item.type === CONFIG_MODULE_PLUGIN_TYPE);

		expect(typeof element.onboarding.suggest).toBe('function');
	});

	it('reads the cached discovery through the registered onboarding hook', async () => {
		mocks.peek.mockResolvedValue({ status: 'completed', consoles: [] });
		DevicesUnifiProtectPlugin.install(app, options());

		const registration = mocks.addPlugin.mock.calls[0]?.[1];
		const element = registration.elements.find((item: { type: string }) => item.type === CONFIG_MODULE_PLUGIN_TYPE);

		await element.onboarding.suggest();

		expect(mocks.peek).toHaveBeenCalledTimes(1);
	});
});
