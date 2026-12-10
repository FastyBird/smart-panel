import { reactive } from 'vue';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Icon } from '@iconify/vue';
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';

import { ApiRequestTimeoutError, isApiRequestTimeout } from '../../../common';
import {
	DevicesModuleDevicesHiddenFilter,
	DevicesUnifiProtectPluginDiscoveryStatus,
	DevicesUnifiProtectPluginProbeProtect,
} from '../../../openapi.constants';
import { DEVICES_HOMEY_PLUGIN_NAME } from '../../../plugins/devices-homey/devices-homey.constants';
import { suggestProtectInOnboarding } from '../../../plugins/devices-unifi-protect/composables/protect-onboarding';
import {
	DEVICES_UNIFI_PROTECT_PLUGIN_NAME,
	DEVICES_UNIFI_PROTECT_TYPE,
} from '../../../plugins/devices-unifi-protect/devices-unifi-protect.constants';
import type { IProtectDiscoveredConsole, IProtectDiscovery } from '../../../plugins/devices-unifi-protect/store/protect.types';
import { ConfigApiException } from '../../config/config.exceptions';
import { configPluginsStoreKey } from '../../config/store/keys';
import { devicesStoreKey } from '../../devices/store/keys';
import { EXTENSION_TOGGLE_SETTLE_TIMEOUT_MS, ExtensionKind } from '../../extensions/extensions.constants';
import type { IExtension } from '../../extensions/store/extensions.store.types';
import { extensionsStoreKey } from '../../extensions/store/keys';
import { ONBOARDING_ENABLE_DEADLINE_MS, ONBOARDING_SUGGESTION_DEADLINE_MS } from '../onboarding.constants';

import StepIntegrations from './step-integrations.vue';

// devices-virtual is the one plugin where the device type ('virtual') is not the plugin's
// '-plugin'-stripped prefix ('devices-virtual') — every other devices-* plugin satisfies
// TYPE === PREFIX, which is why a naive string-derived match works for them by coincidence.
const VIRTUAL_PLUGIN_TYPE = 'devices-virtual';
const VIRTUAL_DEVICE_TYPE = 'virtual';

// Shaped like a plugin that satisfies TYPE === PREFIX (e.g. devices-home-assistant), used to prove
// the registry-based fix keeps matching the seven plugins that used to work via the old heuristic.
const OTHER_PLUGIN_TYPE = 'devices-other-plugin';
const OTHER_DEVICE_TYPE = 'devices-other';

const { mockGetByName, flashError } = vi.hoisted(() => ({ mockGetByName: vi.fn(), flashError: vi.fn() }));

const mockRemove = vi.fn().mockResolvedValue(true);

// Reactive, as the real store is: a late commit is simulated by setting `data[type].enabled`, which the follow-up watches
const mockExtensionsStore = reactive({
	data: {} as Record<string, IExtension>,
	semaphore: { updating: [] as string[] },
	fetch: vi.fn().mockResolvedValue(undefined),
	update: vi.fn().mockResolvedValue(undefined),
	get: vi.fn().mockResolvedValue(undefined),
});

const mockDevicesStore = {
	findAll: vi.fn(() => [] as { id: string; type: string }[]),
	remove: mockRemove,
	// The cleanup acts on what its own request answered, not on the shared cache, so the fetch's return
	// value is what these tests arrange. `set` seeds a row the store may not hold, which is what a
	// superseded response leaves behind.
	fetch: vi.fn().mockResolvedValue([]),
	set: vi.fn(),
};

const mockConfigPluginsStore = {
	get: vi.fn().mockResolvedValue(null),
};

vi.mock('../../../common', async () => {
	const actual = await vi.importActual('../../../common');

	return {
		...actual,
		useFlashMessage: () => ({ error: flashError }),
		injectStoresManager: () => ({
			getStore: (key: unknown) => {
				if (key === extensionsStoreKey) return mockExtensionsStore;
				if (key === devicesStoreKey) return mockDevicesStore;
				if (key === configPluginsStoreKey) return mockConfigPluginsStore;

				throw new Error(`Unexpected store key requested in test: ${String(key)}`);
			},
		}),
	};
});

vi.mock('../../../modules/config/composables/usePlugins', () => ({
	usePlugins: () => ({
		getByName: mockGetByName,
	}),
}));

// The fix under test: resolve a plugin's device type(s) from the plugin registry instead of
// deriving them from the plugin's own type string, which is what broke devices-virtual.
vi.mock('../../../modules/devices/composables/useDevicesPlugins', () => ({
	useDevicesPlugins: () => ({
		getByPluginType: (type: string) => {
			if (type === VIRTUAL_PLUGIN_TYPE) {
				return {
					type: VIRTUAL_PLUGIN_TYPE,
					elements: [{ type: VIRTUAL_DEVICE_TYPE, modules: ['devices-module'] }],
				};
			}

			if (type === OTHER_PLUGIN_TYPE) {
				return {
					type: OTHER_PLUGIN_TYPE,
					elements: [{ type: OTHER_DEVICE_TYPE, modules: ['devices-module'] }],
				};
			}

			if (type === DEVICES_UNIFI_PROTECT_PLUGIN_NAME) {
				return {
					type: DEVICES_UNIFI_PROTECT_PLUGIN_NAME,
					elements: [{ type: DEVICES_UNIFI_PROTECT_TYPE, modules: ['devices-module'] }],
				};
			}

			return undefined;
		},
	}),
}));

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({
		// Embed interpolation params in the rendered text so count-dependent assertions can read them.
		t: (key: string, params?: Record<string, unknown>) => (params ? `${key}(${JSON.stringify(params)})` : key),
	}),
}));

const buildExtension = (overrides: Partial<IExtension> = {}): IExtension => ({
	type: VIRTUAL_PLUGIN_TYPE,
	kind: ExtensionKind.plugin,
	name: 'Virtual Devices',
	enabled: true,
	isCore: true,
	canToggleEnabled: true,
	...overrides,
});

// A configured plugin starts discovery, whose first devices fetch waits on a real 2 s timer. Unmounting cancels it, so
// it cannot land in a later test that counts devices fetches.
enableAutoUnmount(afterEach);

describe('StepIntegrations.vue', () => {
	beforeEach(() => {
		vi.clearAllMocks();

		mockGetByName.mockReturnValue(undefined);
		mockExtensionsStore.data = {};
		mockExtensionsStore.semaphore.updating = [];
		mockDevicesStore.findAll.mockReturnValue([]);
		mockDevicesStore.fetch.mockResolvedValue([]);
		mockExtensionsStore.fetch.mockResolvedValue(undefined);
		// Like the real store, an answered update leaves the shared record with the state the backend reported
		mockExtensionsStore.update.mockImplementation(async ({ type, data }: { type: string; data: Partial<IExtension> }) => {
			if (mockExtensionsStore.data[type]) mockExtensionsStore.data[type] = { ...mockExtensionsStore.data[type], ...data };
		});
		mockExtensionsStore.get.mockResolvedValue(undefined);
		mockConfigPluginsStore.get.mockResolvedValue(null);
		mockRemove.mockResolvedValue(true);
	});

	it('counts a virtual device even though its type does not start with the plugin prefix', async () => {
		mockExtensionsStore.data = { [VIRTUAL_PLUGIN_TYPE]: buildExtension() };
		mockDevicesStore.findAll.mockReturnValue([{ id: 'virtual-device-1', type: VIRTUAL_DEVICE_TYPE }]);

		const wrapper = mount(StepIntegrations, {
			global: {
				stubs: {
					IntegrationConfigDialog: true,
				},
			},
		});

		await flushPromises();

		// The bottom summary bar's total is driven purely by deviceCountsByPlugin, independent of
		// the per-plugin discovery-in-progress UI state, so it is a stable signal for this assertion.
		expect(wrapper.text()).toContain('onboardingModule.integrations.totalDevices({"count":1})');
	});

	it('still counts devices for a plugin whose device type equals its prefix, like the seven non-virtual plugins', async () => {
		mockExtensionsStore.data = { [OTHER_PLUGIN_TYPE]: buildExtension({ type: OTHER_PLUGIN_TYPE, name: 'Other Devices' }) };
		mockDevicesStore.findAll.mockReturnValue([
			{ id: 'other-device-1', type: OTHER_DEVICE_TYPE },
			{ id: 'other-device-2', type: OTHER_DEVICE_TYPE },
		]);

		const wrapper = mount(StepIntegrations, {
			global: {
				stubs: {
					IntegrationConfigDialog: true,
				},
			},
		});

		await flushPromises();

		expect(wrapper.text()).toContain('onboardingModule.integrations.totalDevices({"count":2})');
	});

	it('prompts for Homey setup when an enabled profile is incomplete', async () => {
		mockExtensionsStore.data = {
			[DEVICES_HOMEY_PLUGIN_NAME]: buildExtension({ type: DEVICES_HOMEY_PLUGIN_NAME, name: 'Homey' }),
		};
		mockConfigPluginsStore.get.mockResolvedValue({
			type: DEVICES_HOMEY_PLUGIN_NAME,
			enabled: true,
			mode: 'cloud',
		});

		const wrapper = mount(StepIntegrations, {
			global: { stubs: { IntegrationConfigDialog: true } },
		});

		await flushPromises();

		expect(wrapper.text()).toContain('onboardingModule.integrations.configRequired');

		const setupButton = wrapper.findAllComponents({ name: 'ElButton' }).find((button) => button.text() === 'onboardingModule.integrations.setupNow');

		expect(setupButton).toBeDefined();
		await setupButton?.trigger('click');
		wrapper.getComponent({ name: 'IntegrationConfigDialog' }).vm.$emit('saved');
		await flushPromises();

		expect(mockConfigPluginsStore.get).toHaveBeenCalledTimes(2);
		expect(wrapper.text()).toContain('onboardingModule.integrations.configRequired');
	});

	it('recognizes a complete local Homey profile during onboarding', async () => {
		mockExtensionsStore.data = {
			[DEVICES_HOMEY_PLUGIN_NAME]: buildExtension({ type: DEVICES_HOMEY_PLUGIN_NAME, name: 'Homey' }),
		};
		mockConfigPluginsStore.get.mockResolvedValue({
			type: DEVICES_HOMEY_PLUGIN_NAME,
			enabled: true,
			mode: 'local',
			url: 'http://homey.local:4859',
			apiKeyConfigured: true,
		});

		const wrapper = mount(StepIntegrations, {
			global: { stubs: { IntegrationConfigDialog: true } },
		});

		await flushPromises();

		expect(wrapper.text()).not.toContain('onboardingModule.integrations.configRequired');
	});

	describe('UniFi Protect', () => {
		const mountProtect = async (config: Record<string, unknown> | null) => {
			mockExtensionsStore.data = {
				[DEVICES_UNIFI_PROTECT_PLUGIN_NAME]: buildExtension({ type: DEVICES_UNIFI_PROTECT_PLUGIN_NAME, name: 'UniFi Protect' }),
			};
			mockConfigPluginsStore.get.mockResolvedValue(config);

			const wrapper = mount(StepIntegrations, { global: { stubs: { IntegrationConfigDialog: true } } });

			await flushPromises();

			return wrapper;
		};

		it('lists the unifi protect plugin with its icon', async () => {
			const wrapper = await mountProtect({ type: DEVICES_UNIFI_PROTECT_PLUGIN_NAME, enabled: true, host: '192.168.1.1', apiKeyConfigured: true });

			expect(wrapper.text()).toContain('UniFi Protect');
			expect(wrapper.findAllComponents(Icon).some((icon) => icon.props('icon') === 'mdi:cctv')).toBe(true);
		});

		it('asks to set up a protect plugin without a host or key', async () => {
			const wrapper = await mountProtect({
				type: DEVICES_UNIFI_PROTECT_PLUGIN_NAME,
				enabled: true,
				host: '',
				apiKeyConfigured: false,
				verifyTls: true,
			});

			expect(wrapper.text()).toContain('onboardingModule.integrations.configRequired');
		});

		it.each([
			['a host but no stored key', { host: '192.168.1.1', apiKeyConfigured: false }],
			['a stored key but a whitespace-only host', { host: '   ', apiKeyConfigured: true }],
		])('asks to set up a protect plugin with %s', async (_label, values) => {
			const wrapper = await mountProtect({ type: DEVICES_UNIFI_PROTECT_PLUGIN_NAME, enabled: true, ...values });

			expect(wrapper.text()).toContain('onboardingModule.integrations.configRequired');
		});

		it('treats a protect plugin with host and stored key as configured', async () => {
			const wrapper = await mountProtect({ type: DEVICES_UNIFI_PROTECT_PLUGIN_NAME, enabled: true, host: '192.168.1.1', apiKeyConfigured: true });

			expect(wrapper.text()).not.toContain('onboardingModule.integrations.configRequired');
		});
	});

	describe('suggestions', () => {
		const REASON = { reasonKey: 'k.found', reasonParams: { host: '192.168.1.10' } };

		const registryWith = (suggest: () => Promise<unknown>, type = DEVICES_UNIFI_PROTECT_PLUGIN_NAME) => {
			mockGetByName.mockImplementation((requested: string) =>
				requested === type ? { type, elements: [{ type: 'config', onboarding: { suggest } }] } : undefined
			);
		};

		const mountSuggested = async (overrides: Partial<IExtension> = {}) => {
			mockExtensionsStore.data = {
				[DEVICES_UNIFI_PROTECT_PLUGIN_NAME]: buildExtension({
					type: DEVICES_UNIFI_PROTECT_PLUGIN_NAME,
					name: 'UniFi Protect',
					enabled: false,
					...overrides,
				}),
			};

			const wrapper = mount(StepIntegrations, { global: { stubs: { IntegrationConfigDialog: true } } });

			await flushPromises();

			return wrapper;
		};

		const deferred = () => {
			let resolve!: (value: unknown) => void;
			const promise = new Promise((r) => {
				resolve = r;
			});

			return { promise, resolve };
		};

		it('pre-ticks a suggested plugin with its reason and enables nothing', async () => {
			registryWith(vi.fn().mockResolvedValue(REASON));

			const wrapper = await mountSuggested();

			expect(wrapper.findComponent({ name: 'ElSwitch' }).props('modelValue')).toBe(true);
			expect(wrapper.find('[data-test-id="integration-suggestion-reason"]').text()).toBe('k.found({"host":"192.168.1.10"})');
			expect(wrapper.text()).toContain('onboardingModule.integrations.suggestedHint');
			expect(mockExtensionsStore.update).not.toHaveBeenCalled();
		});

		it('drops the suggestion without a request when the switch is turned off', async () => {
			registryWith(vi.fn().mockResolvedValue(REASON));

			const wrapper = await mountSuggested();

			wrapper.findComponent({ name: 'ElSwitch' }).vm.$emit('update:model-value', false);
			await flushPromises();

			expect(mockExtensionsStore.update).not.toHaveBeenCalled();
			expect(wrapper.findComponent({ name: 'ElSwitch' }).props('modelValue')).toBe(false);
			expect(wrapper.find('[data-test-id="integration-suggestion-reason"]').exists()).toBe(false);
		});

		it.each([
			['returns null', () => Promise.resolve(null)],
			['rejects', () => Promise.reject(new Error('console unreachable'))],
		])('shows no suggestion when the hook %s', async (_label, suggest) => {
			registryWith(suggest);

			const wrapper = await mountSuggested();

			expect(wrapper.findComponent({ name: 'ElSwitch' }).props('modelValue')).toBe(false);
			expect(wrapper.find('[data-test-id="integration-suggestion-reason"]').exists()).toBe(false);
			expect(wrapper.text()).not.toContain('console unreachable');
		});

		it('does not call the hook for a plugin that is already enabled', async () => {
			const suggest = vi.fn().mockResolvedValue(REASON);
			registryWith(suggest);

			await mountSuggested({ enabled: true });

			expect(suggest).not.toHaveBeenCalled();
		});

		it('does not call the hook for a configured plugin', async () => {
			const suggest = vi.fn().mockResolvedValue(REASON);
			registryWith(suggest);
			mockConfigPluginsStore.get.mockResolvedValue({ host: 'h', apiKeyConfigured: true });

			await mountSuggested();

			expect(suggest).not.toHaveBeenCalled();
		});

		it('renders the list while the hook is still pending', async () => {
			registryWith(() => new Promise(() => {}));

			const wrapper = await mountSuggested();

			expect(wrapper.text()).toContain('UniFi Protect');
			expect(wrapper.findComponent({ name: 'ElSwitch' }).props('modelValue')).toBe(false);
		});

		it('commit enables the pending plugin and resolves true', async () => {
			registryWith(vi.fn().mockResolvedValue(REASON));
			mockExtensionsStore.update.mockImplementation(async ({ type }: { type: string }) => {
				mockExtensionsStore.data[type] = { ...mockExtensionsStore.data[type], enabled: true };
			});

			const wrapper = await mountSuggested();
			const result = await (wrapper.vm as unknown as { commit: () => Promise<boolean> }).commit();

			expect(result).toBe(true);
			expect(mockExtensionsStore.update).toHaveBeenCalledTimes(1);
			expect(mockExtensionsStore.update.mock.lastCall?.[0]).toEqual({ type: DEVICES_UNIFI_PROTECT_PLUGIN_NAME, data: { enabled: true } });
			expect(flashError).not.toHaveBeenCalled();
		});

		it('commit resolves false and shows the generic enableFailed flash while the plugin stays disabled', async () => {
			registryWith(vi.fn().mockResolvedValue(REASON));
			mockExtensionsStore.update.mockRejectedValue(new Error('backend said no: secret detail'));

			const wrapper = await mountSuggested();
			const result = await (wrapper.vm as unknown as { commit: () => Promise<boolean> }).commit();

			expect(result).toBe(false);
			expect(flashError).toHaveBeenCalledTimes(1);
			expect(flashError).toHaveBeenCalledWith('onboardingModule.integrations.enableFailed');
			expect(wrapper.findComponent({ name: 'ElSwitch' }).props('modelValue')).toBe(true);
		});

		it('discards a suggestion that resolves after the row was switched on and off', async () => {
			const pending = deferred();
			registryWith(() => pending.promise);

			const wrapper = await mountSuggested();
			const toggle = wrapper.findComponent({ name: 'ElSwitch' });

			toggle.vm.$emit('update:model-value', true);
			await flushPromises();
			toggle.vm.$emit('update:model-value', false);
			await flushPromises();
			mockExtensionsStore.update.mockClear();

			pending.resolve(REASON);
			await flushPromises();

			expect(wrapper.findComponent({ name: 'ElSwitch' }).props('modelValue')).toBe(false);
			expect(await (wrapper.vm as unknown as { commit: () => Promise<boolean> }).commit()).toBe(true);
			expect(mockExtensionsStore.update).not.toHaveBeenCalled();
		});

		it('keeps a suggestion that resolves for an untouched row', async () => {
			const pending = deferred();
			registryWith(() => pending.promise);
			mockExtensionsStore.data = {
				[OTHER_PLUGIN_TYPE]: buildExtension({ type: OTHER_PLUGIN_TYPE, name: 'Other', enabled: false }),
				[DEVICES_UNIFI_PROTECT_PLUGIN_NAME]: buildExtension({ type: DEVICES_UNIFI_PROTECT_PLUGIN_NAME, name: 'UniFi Protect', enabled: false }),
			};

			const wrapper = mount(StepIntegrations, { global: { stubs: { IntegrationConfigDialog: true } } });

			await flushPromises();

			// Rows are sorted by name, so the first switch is the other plugin's
			wrapper.findAllComponents({ name: 'ElSwitch' })[0].vm.$emit('update:model-value', true);
			await flushPromises();

			pending.resolve(REASON);
			await flushPromises();

			expect(wrapper.find('[data-test-id="integration-suggestion-reason"]').exists()).toBe(true);
		});

		it('does not call the hook for a plugin whose switch is locked', async () => {
			const suggest = vi.fn().mockResolvedValue(REASON);
			registryWith(suggest);

			const wrapper = await mountSuggested({ canToggleEnabled: false });

			expect(suggest).not.toHaveBeenCalled();
			expect(wrapper.findComponent({ name: 'ElSwitch' }).props('modelValue')).toBe(false);
		});

		it('shows no suggestion and no error when the hook throws synchronously', async () => {
			registryWith(() => {
				throw new Error('sync boom');
			});

			const wrapper = await mountSuggested();

			expect(wrapper.findComponent({ name: 'ElSwitch' }).props('modelValue')).toBe(false);
			expect(wrapper.find('[data-test-id="integration-suggestion-reason"]').exists()).toBe(false);
			expect(wrapper.text()).not.toContain('sync boom');
			expect(flashError).not.toHaveBeenCalled();
		});

		it('discards a suggestion that resolves while commit is in flight, without an enableFailed flash', async () => {
			const late = deferred();
			const protectUpdate = deferred();
			mockGetByName.mockImplementation((requested: string) => {
				if (requested === DEVICES_UNIFI_PROTECT_PLUGIN_NAME) {
					return { type: requested, elements: [{ type: 'config', onboarding: { suggest: () => Promise.resolve(REASON) } }] };
				}

				if (requested === OTHER_PLUGIN_TYPE) {
					return { type: requested, elements: [{ type: 'config', onboarding: { suggest: () => late.promise } }] };
				}

				return undefined;
			});
			mockExtensionsStore.data = {
				[OTHER_PLUGIN_TYPE]: buildExtension({ type: OTHER_PLUGIN_TYPE, name: 'Other', enabled: false }),
				[DEVICES_UNIFI_PROTECT_PLUGIN_NAME]: buildExtension({ type: DEVICES_UNIFI_PROTECT_PLUGIN_NAME, name: 'UniFi Protect', enabled: false }),
			};
			mockExtensionsStore.update.mockImplementation(async ({ type }: { type: string }) => {
				await protectUpdate.promise;
				mockExtensionsStore.data[type] = { ...mockExtensionsStore.data[type], enabled: true };
			});

			const wrapper = mount(StepIntegrations, { global: { stubs: { IntegrationConfigDialog: true } } });

			await flushPromises();

			const committing = (wrapper.vm as unknown as { commit: () => Promise<boolean> }).commit();

			await flushPromises();

			late.resolve(REASON);
			await flushPromises();
			protectUpdate.resolve(undefined);

			expect(await committing).toBe(true);
			expect(flashError).not.toHaveBeenCalled();
			expect(mockExtensionsStore.update).toHaveBeenCalledTimes(1);
			expect(wrapper.find('[data-test-id="integration-suggestion-reason"]').exists()).toBe(false);
		});

		it('stops committing and shows no flash when the step is unmounted during an enable', async () => {
			const pending = deferred();
			mockGetByName.mockImplementation((requested: string) => ({
				type: requested,
				elements: [{ type: 'config', onboarding: { suggest: () => Promise.resolve(REASON) } }],
			}));
			mockExtensionsStore.data = {
				[OTHER_PLUGIN_TYPE]: buildExtension({ type: OTHER_PLUGIN_TYPE, name: 'Other', enabled: false }),
				[DEVICES_UNIFI_PROTECT_PLUGIN_NAME]: buildExtension({ type: DEVICES_UNIFI_PROTECT_PLUGIN_NAME, name: 'UniFi Protect', enabled: false }),
			};
			mockExtensionsStore.update.mockImplementation(async ({ type }: { type: string }) => {
				await pending.promise;
				mockExtensionsStore.data[type] = { ...mockExtensionsStore.data[type], enabled: true };
			});

			const wrapper = mount(StepIntegrations, { global: { stubs: { IntegrationConfigDialog: true } } });

			await flushPromises();

			const committing = (wrapper.vm as unknown as { commit: () => Promise<boolean> }).commit();

			await flushPromises();
			expect(mockExtensionsStore.update).toHaveBeenCalledTimes(1);

			const configReads = mockConfigPluginsStore.get.mock.calls.length;

			wrapper.unmount();
			pending.resolve(undefined);
			await committing;
			await flushPromises();

			expect(mockExtensionsStore.update).toHaveBeenCalledTimes(1);
			expect(flashError).not.toHaveBeenCalled();
			// The interrupted enable neither reads the configuration nor starts discovery after the cleanup
			expect(mockConfigPluginsStore.get).toHaveBeenCalledTimes(configReads);
		});

		it('skips a suggestion switched off while an earlier one is being enabled', async () => {
			const first = deferred();
			mockGetByName.mockImplementation((requested: string) => ({
				type: requested,
				elements: [{ type: 'config', onboarding: { suggest: () => Promise.resolve(REASON) } }],
			}));
			mockExtensionsStore.data = {
				[OTHER_PLUGIN_TYPE]: buildExtension({ type: OTHER_PLUGIN_TYPE, name: 'Other', enabled: false }),
				[DEVICES_UNIFI_PROTECT_PLUGIN_NAME]: buildExtension({ type: DEVICES_UNIFI_PROTECT_PLUGIN_NAME, name: 'UniFi Protect', enabled: false }),
			};
			mockExtensionsStore.update.mockImplementation(async ({ type }: { type: string }) => {
				await first.promise;
				mockExtensionsStore.data[type] = { ...mockExtensionsStore.data[type], enabled: true };
			});

			const wrapper = mount(StepIntegrations, { global: { stubs: { IntegrationConfigDialog: true } } });

			await flushPromises();

			const committing = (wrapper.vm as unknown as { commit: () => Promise<boolean> }).commit();

			await flushPromises();
			expect(mockExtensionsStore.update).toHaveBeenCalledTimes(1);

			// Rows are sorted by name: the first switch is the other plugin's, the second Protect's
			const enabling = mockExtensionsStore.update.mock.calls[0][0].type;
			wrapper.findAllComponents({ name: 'ElSwitch' })[enabling === OTHER_PLUGIN_TYPE ? 1 : 0].vm.$emit('update:model-value', false);
			await flushPromises();

			first.resolve(undefined);

			expect(await committing).toBe(true);
			expect(mockExtensionsStore.update).toHaveBeenCalledTimes(1);
			expect(mockExtensionsStore.update.mock.lastCall?.[0]).toEqual({ type: enabling, data: { enabled: true } });
			expect(flashError).not.toHaveBeenCalled();
		});

		it('commit resolves true and sends nothing when nothing is pending', async () => {
			const wrapper = await mountSuggested();

			expect(await (wrapper.vm as unknown as { commit: () => Promise<boolean> }).commit()).toBe(true);
			expect(mockExtensionsStore.update).not.toHaveBeenCalled();
		});

		const loadingOf = (wrapper: Awaited<ReturnType<typeof mountSuggested>>) =>
			(wrapper.vm as unknown as { suggestionsLoading: boolean }).suggestionsLoading;

		it('reports the suggestions as loading while the hook is pending and as done after it resolves', async () => {
			const pending = deferred();
			registryWith(() => pending.promise);

			const wrapper = await mountSuggested();

			expect(loadingOf(wrapper)).toBe(true);

			pending.resolve(REASON);
			await flushPromises();

			expect(loadingOf(wrapper)).toBe(false);
			expect(wrapper.findComponent({ name: 'ElSwitch' }).props('modelValue')).toBe(true);
		});

		it('frees the wait after the deadline with no suggestion when the hook never resolves', async () => {
			vi.useFakeTimers();

			try {
				registryWith(() => new Promise(() => {}));

				const wrapper = await mountSuggested();

				expect(loadingOf(wrapper)).toBe(true);

				await vi.advanceTimersByTimeAsync(ONBOARDING_SUGGESTION_DEADLINE_MS - 1);

				expect(loadingOf(wrapper)).toBe(true);

				await vi.advanceTimersByTimeAsync(1);

				expect(loadingOf(wrapper)).toBe(false);
				expect(wrapper.findComponent({ name: 'ElSwitch' }).props('modelValue')).toBe(false);
			} finally {
				vi.useRealTimers();
			}
		});

		it('frees the wait after the deadline when the configuration read never resolves', async () => {
			vi.useFakeTimers();

			try {
				const suggest = vi.fn().mockResolvedValue(REASON);
				registryWith(suggest);
				mockConfigPluginsStore.get.mockReturnValue(new Promise(() => {}));

				const wrapper = await mountSuggested();

				await vi.advanceTimersByTimeAsync(ONBOARDING_SUGGESTION_DEADLINE_MS);

				expect(loadingOf(wrapper)).toBe(false);
				expect(suggest).not.toHaveBeenCalled();
			} finally {
				vi.useRealTimers();
			}
		});

		it('holds the wait while the integrations list is still loading, and frees it once the lookups finish', async () => {
			const list = deferred();
			mockExtensionsStore.fetch.mockReturnValue(list.promise);
			registryWith(vi.fn().mockResolvedValue(null));

			mockExtensionsStore.data = {
				[DEVICES_UNIFI_PROTECT_PLUGIN_NAME]: buildExtension({ type: DEVICES_UNIFI_PROTECT_PLUGIN_NAME, name: 'UniFi Protect', enabled: false }),
			};

			const wrapper = mount(StepIntegrations, { global: { stubs: { IntegrationConfigDialog: true } } });

			await flushPromises();

			expect(loadingOf(wrapper)).toBe(true);

			list.resolve(undefined);
			await flushPromises();

			expect(loadingOf(wrapper)).toBe(false);
		});

		it('frees the wait after the deadline when the integrations list never loads', async () => {
			vi.useFakeTimers();

			try {
				mockExtensionsStore.fetch.mockReturnValue(new Promise(() => {}));

				const wrapper = mount(StepIntegrations, { global: { stubs: { IntegrationConfigDialog: true } } });

				await vi.advanceTimersByTimeAsync(ONBOARDING_SUGGESTION_DEADLINE_MS - 1);

				expect(loadingOf(wrapper)).toBe(true);

				await vi.advanceTimersByTimeAsync(1);

				expect(loadingOf(wrapper)).toBe(false);
			} finally {
				vi.useRealTimers();
			}
		});

		it('stops loading and starts no discovery when the configuration read fails after a manual enable', async () => {
			vi.useFakeTimers();

			try {
				mockExtensionsStore.update.mockImplementation(async ({ type }: { type: string }) => {
					mockExtensionsStore.data[type] = { ...mockExtensionsStore.data[type], enabled: true };
				});
				mockConfigPluginsStore.get.mockRejectedValue(new ConfigApiException('Plugin config read timed out.', null));

				const wrapper = await mountSuggested();

				wrapper.findComponent({ name: 'ElSwitch' }).vm.$emit('update:model-value', true);
				await flushPromises();

				expect(wrapper.findComponent({ name: 'ElSwitch' }).props('loading')).toBe(false);

				await vi.advanceTimersByTimeAsync(35_000);

				expect(mockDevicesStore.fetch).not.toHaveBeenCalled();
				expect(wrapper.text()).not.toContain('onboardingModule.integrations.searching');
			} finally {
				vi.useRealTimers();
			}
		});

		describe('after the configuration dialog saves', () => {
			const registryWithForm = (suggest: () => Promise<unknown> = vi.fn().mockResolvedValue(null)) => {
				mockGetByName.mockImplementation((requested: string) =>
					requested === DEVICES_UNIFI_PROTECT_PLUGIN_NAME
						? {
								type: requested,
								elements: [{ type: 'config', components: { pluginConfigEditForm: {} }, onboarding: { suggest } }],
							}
						: undefined
				);
			};

			const configuredProtect = { type: DEVICES_UNIFI_PROTECT_PLUGIN_NAME, host: '192.168.1.10', apiKeyConfigured: true };

			const saveDialog = async (wrapper: Awaited<ReturnType<typeof mountSuggested>>) => {
				const configure = wrapper
					.findAllComponents({ name: 'ElButton' })
					.find((button) => button.text().includes('onboardingModule.integrations.configure'));

				await configure!.trigger('click');
				wrapper.findComponent({ name: 'IntegrationConfigDialog' }).vm.$emit('saved');
				await flushPromises();
			};

			it('keeps the configured state and the running discovery when the confirmation read fails', async () => {
				vi.useFakeTimers();

				try {
					registryWithForm();
					mockConfigPluginsStore.get.mockResolvedValue(configuredProtect);

					const wrapper = await mountSuggested({ enabled: true });

					expect(wrapper.text()).toContain('onboardingModule.integrations.searching');

					mockConfigPluginsStore.get.mockRejectedValue(new ConfigApiException('Plugin config read timed out.', null));
					await saveDialog(wrapper);

					expect(wrapper.text()).toContain('onboardingModule.integrations.searching');
					expect(wrapper.text()).not.toContain('onboardingModule.integrations.configRequired');
				} finally {
					vi.useRealTimers();
				}
			});

			it('clears the configured state when the read answers 404', async () => {
				vi.useFakeTimers();

				try {
					registryWithForm();
					mockConfigPluginsStore.get.mockResolvedValue(configuredProtect);

					const wrapper = await mountSuggested({ enabled: true });

					expect(wrapper.text()).not.toContain('onboardingModule.integrations.configRequired');

					mockConfigPluginsStore.get.mockRejectedValue(new ConfigApiException('Not found', 404));
					await saveDialog(wrapper);

					expect(wrapper.text()).toContain('onboardingModule.integrations.configRequired');
				} finally {
					vi.useRealTimers();
				}
			});

			it('does not pre-tick a suggestion for a plugin configured while its hook was pending', async () => {
				const pending = deferred();
				registryWithForm(() => pending.promise);

				const wrapper = await mountSuggested();

				(wrapper.vm as unknown as { openConfigDialog: (type: string, name: string) => void }).openConfigDialog(
					DEVICES_UNIFI_PROTECT_PLUGIN_NAME,
					'UniFi Protect'
				);
				mockConfigPluginsStore.get.mockResolvedValue(configuredProtect);
				wrapper.findComponent({ name: 'IntegrationConfigDialog' }).vm.$emit('saved');
				await flushPromises();

				pending.resolve(REASON);
				await flushPromises();

				expect(wrapper.findComponent({ name: 'ElSwitch' }).props('modelValue')).toBe(false);
				expect(wrapper.find('[data-test-id="integration-suggestion-reason"]').exists()).toBe(false);
			});
		});

		describe('enable deadline', () => {
			const commitOf = (wrapper: Awaited<ReturnType<typeof mountSuggested>>) =>
				(wrapper.vm as unknown as { commit: () => Promise<boolean> }).commit();

			it('resolves false with the flash when an enable never finishes, and keeps the row ticked and loading', async () => {
				vi.useFakeTimers();

				try {
					registryWith(vi.fn().mockResolvedValue(REASON));
					mockExtensionsStore.update.mockReturnValue(new Promise(() => {}));

					const wrapper = await mountSuggested();

					let result: boolean | undefined;
					void commitOf(wrapper).then((value) => (result = value));

					await vi.advanceTimersByTimeAsync(ONBOARDING_ENABLE_DEADLINE_MS - 1);

					expect(result).toBeUndefined();
					expect(flashError).not.toHaveBeenCalled();

					await vi.advanceTimersByTimeAsync(1);

					expect(result).toBe(false);
					expect(flashError).toHaveBeenCalledTimes(1);
					expect(flashError).toHaveBeenCalledWith('onboardingModule.integrations.enableFailed');
					expect(wrapper.findComponent({ name: 'ElSwitch' }).props('modelValue')).toBe(true);
					expect(wrapper.findComponent({ name: 'ElSwitch' }).props('loading')).toBe(true);
				} finally {
					vi.useRealTimers();
				}
			});

			it('drops the suggestion when a timed-out enable succeeds later, so switching off disables the plugin', async () => {
				vi.useFakeTimers();

				try {
					registryWith(vi.fn().mockResolvedValue(REASON));
					const late = deferred();
					mockExtensionsStore.update.mockImplementationOnce(async ({ type }: { type: string }) => {
						await late.promise;
						mockExtensionsStore.data[type] = { ...mockExtensionsStore.data[type], enabled: true };
					});

					const wrapper = await mountSuggested();
					const first = commitOf(wrapper);

					await vi.advanceTimersByTimeAsync(ONBOARDING_ENABLE_DEADLINE_MS);
					expect(await first).toBe(false);

					late.resolve(undefined);
					await flushPromises();

					expect(wrapper.find('[data-test-id="integration-suggestion-reason"]').exists()).toBe(false);

					mockExtensionsStore.update.mockResolvedValue(undefined);
					wrapper.findComponent({ name: 'ElSwitch' }).vm.$emit('update:modelValue', false);
					await flushPromises();

					expect(mockExtensionsStore.update.mock.lastCall?.[0]).toEqual({ type: DEVICES_UNIFI_PROTECT_PLUGIN_NAME, data: { enabled: false } });
				} finally {
					vi.useRealTimers();
				}
			});

			it('starts no second request when commit runs again while the first enable is still running', async () => {
				vi.useFakeTimers();

				try {
					registryWith(vi.fn().mockResolvedValue(REASON));
					mockExtensionsStore.update.mockReturnValue(new Promise(() => {}));

					const wrapper = await mountSuggested();

					const first = commitOf(wrapper);

					await vi.advanceTimersByTimeAsync(ONBOARDING_ENABLE_DEADLINE_MS);
					expect(await first).toBe(false);

					flashError.mockClear();

					expect(await commitOf(wrapper)).toBe(false);
					expect(mockExtensionsStore.update).toHaveBeenCalledTimes(1);
					expect(flashError).toHaveBeenCalledWith('onboardingModule.integrations.enableFailed');
				} finally {
					vi.useRealTimers();
				}
			});
		});

		describe('cancelling an enable', () => {
			const commitOf = (wrapper: Awaited<ReturnType<typeof mountSuggested>>) =>
				(wrapper.vm as unknown as { commit: () => Promise<boolean> }).commit();

			// The update honours its signal, like the real client does
			const updateHonouringSignal = () =>
				mockExtensionsStore.update.mockImplementation(
					(_payload: unknown, options?: { signal?: AbortSignal }) =>
						new Promise((_resolve, reject) => {
							options?.signal?.addEventListener('abort', () => reject(options.signal?.reason));
						})
				);

			const lastSignal = (): AbortSignal => mockExtensionsStore.update.mock.lastCall?.[1]?.signal;

			it('passes a signal to every enable', async () => {
				registryWith(vi.fn().mockResolvedValue(REASON));
				mockExtensionsStore.update.mockImplementation(async ({ type }: { type: string }) => {
					mockExtensionsStore.data[type] = { ...mockExtensionsStore.data[type], enabled: true };
				});

				const wrapper = await mountSuggested();
				await commitOf(wrapper);

				expect(mockExtensionsStore.update).toHaveBeenCalledWith(
					{ type: DEVICES_UNIFI_PROTECT_PLUGIN_NAME, data: { enabled: true } },
					expect.objectContaining({ signal: expect.any(AbortSignal) })
				);
			});

			describe('at the deadline', () => {
				const runToDeadline = async (afterAbort?: () => void) => {
					registryWith(vi.fn().mockResolvedValue(REASON));
					updateHonouringSignal();
					afterAbort?.();

					const wrapper = await mountSuggested();
					const first = commitOf(wrapper);
					const configReads = mockConfigPluginsStore.get.mock.calls.length;

					await vi.advanceTimersByTimeAsync(ONBOARDING_ENABLE_DEADLINE_MS);

					return { wrapper, first, configReads };
				};

				beforeEach(() => {
					vi.useFakeTimers();
				});

				afterEach(() => {
					vi.useRealTimers();
				});

				it('aborts the enable with ApiRequestTimeoutError and re-reads the plugin', async () => {
					const { first } = await runToDeadline();

					expect(await first).toBe(false);
					expect(flashError).toHaveBeenCalledTimes(1);
					expect(flashError).toHaveBeenCalledWith('onboardingModule.integrations.enableFailed');
					expect(lastSignal().aborted).toBe(true);
					expect(isApiRequestTimeout(lastSignal().reason)).toBe(true);
					expect(mockExtensionsStore.get).toHaveBeenCalledTimes(1);
					expect(mockExtensionsStore.get).toHaveBeenCalledWith({ type: DEVICES_UNIFI_PROTECT_PLUGIN_NAME });
				});

				it('drops the suggestion and starts discovery when the read after the deadline shows the plugin enabled', async () => {
					mockExtensionsStore.get.mockImplementation(async ({ type }: { type: string }) => {
						mockExtensionsStore.data[type] = { ...mockExtensionsStore.data[type], enabled: true };
					});

					const { wrapper, first, configReads } = await runToDeadline();
					await first;
					await flushPromises();

					expect(wrapper.find('[data-test-id="integration-suggestion-reason"]').exists()).toBe(false);
					expect(wrapper.findComponent({ name: 'ElSwitch' }).props('loading')).toBe(false);
					// The configuration is read as after a success
					expect(mockConfigPluginsStore.get.mock.calls.length).toBeGreaterThan(configReads);
				});

				it('releases the row after one read that still shows the plugin disabled', async () => {
					const { wrapper, first } = await runToDeadline();
					await first;
					await flushPromises();

					expect(mockExtensionsStore.get).toHaveBeenCalledTimes(1);
					expect(wrapper.findComponent({ name: 'ElSwitch' }).props('modelValue')).toBe(true);
					expect(wrapper.findComponent({ name: 'ElSwitch' }).props('loading')).toBe(false);

					const second = commitOf(wrapper);
					await vi.advanceTimersByTimeAsync(ONBOARDING_ENABLE_DEADLINE_MS);
					await second;

					expect(mockExtensionsStore.update).toHaveBeenCalledTimes(2);
				});

				it.each([true, false])(
					'starts nothing for a toggle that a newer one replaced during the first read (read shows enabled: %s)',
					async (shown) => {
						const read = deferred();
						mockExtensionsStore.get.mockImplementation(() => read.promise);

						const { wrapper, first, configReads } = await runToDeadline();
						await flushPromises();
						expect(mockExtensionsStore.get).toHaveBeenCalledTimes(1);

						// Another view's toggle starts and ends while the read is pending
						mockExtensionsStore.semaphore.updating.push(DEVICES_UNIFI_PROTECT_PLUGIN_NAME);
						mockExtensionsStore.semaphore.updating = [];
						mockExtensionsStore.data[DEVICES_UNIFI_PROTECT_PLUGIN_NAME]!.enabled = shown;

						read.resolve(undefined);
						await first;
						await flushPromises();

						// A state that comes up afterwards is not this toggle's commit either
						mockExtensionsStore.data[DEVICES_UNIFI_PROTECT_PLUGIN_NAME]!.enabled = true;
						await flushPromises();

						expect(mockConfigPluginsStore.get.mock.calls.length).toBe(configReads);
						expect(wrapper.findComponent({ name: 'ElSwitch' }).props('loading')).toBe(false);
					}
				);

				it('starts nothing for a toggle whose event came first and that a newer one replaced during the read', async () => {
					const read = deferred();
					mockExtensionsStore.get.mockImplementation(() => read.promise);

					// The event of the enable arrives while its request still runs
					const { first, configReads } = await runToDeadline(() => {
						mockExtensionsStore.update.mockImplementation(
							({ type }: { type: string }, options?: { signal?: AbortSignal }) =>
								new Promise((_resolve, reject) => {
									mockExtensionsStore.data[type]!.enabled = true;
									options?.signal?.addEventListener('abort', () => reject(options.signal?.reason));
								})
						);
					});
					await flushPromises();
					expect(mockExtensionsStore.get).toHaveBeenCalledTimes(1);

					mockExtensionsStore.semaphore.updating.push(DEVICES_UNIFI_PROTECT_PLUGIN_NAME);
					mockExtensionsStore.semaphore.updating = [];

					read.resolve(undefined);
					await first;
					await flushPromises();

					expect(mockConfigPluginsStore.get.mock.calls.length).toBe(configReads);
				});

				it('drops the suggestion and starts discovery when the enable commits later', async () => {
					const { wrapper, first, configReads } = await runToDeadline();
					await first;
					await flushPromises();

					expect(wrapper.find('[data-test-id="integration-suggestion-reason"]').exists()).toBe(true);
					expect(mockConfigPluginsStore.get.mock.calls.length).toBe(configReads);

					mockExtensionsStore.data[DEVICES_UNIFI_PROTECT_PLUGIN_NAME]!.enabled = true;
					await flushPromises();

					expect(wrapper.find('[data-test-id="integration-suggestion-reason"]').exists()).toBe(false);
					expect(mockConfigPluginsStore.get.mock.calls.length).toBeGreaterThan(configReads);
				});

				it('keeps the suggestion and starts nothing when the late enable is reversed before its follow-up runs', async () => {
					const { wrapper, first, configReads } = await runToDeadline();
					await first;
					await flushPromises();

					// Both events arrive in one task: the wait has seen the enable, its follow-up has not run yet
					mockExtensionsStore.data[DEVICES_UNIFI_PROTECT_PLUGIN_NAME]!.enabled = true;
					mockExtensionsStore.data[DEVICES_UNIFI_PROTECT_PLUGIN_NAME]!.enabled = false;
					await flushPromises();

					expect(wrapper.find('[data-test-id="integration-suggestion-reason"]').exists()).toBe(true);
					expect(mockConfigPluginsStore.get.mock.calls.length).toBe(configReads);
				});

				it('keeps the suggestion and starts nothing when a newer toggle starts before the follow-up of the late enable', async () => {
					const { wrapper, first, configReads } = await runToDeadline();
					await first;
					await flushPromises();

					mockExtensionsStore.data[DEVICES_UNIFI_PROTECT_PLUGIN_NAME]!.enabled = true;
					mockExtensionsStore.semaphore.updating.push(DEVICES_UNIFI_PROTECT_PLUGIN_NAME);
					await flushPromises();

					// An enabled row hides its suggestion, so the newer toggle has to finish before it can be seen
					mockExtensionsStore.data[DEVICES_UNIFI_PROTECT_PLUGIN_NAME]!.enabled = false;
					mockExtensionsStore.semaphore.updating = [];
					await flushPromises();

					expect(wrapper.find('[data-test-id="integration-suggestion-reason"]').exists()).toBe(true);
					expect(mockConfigPluginsStore.get.mock.calls.length).toBe(configReads);
				});
			});

			it('aborts a running enable when the step is unmounted and re-reads the plugin without starting anything', async () => {
				registryWith(vi.fn().mockResolvedValue(REASON));
				updateHonouringSignal();
				mockExtensionsStore.get.mockImplementation(async ({ type }: { type: string }) => {
					mockExtensionsStore.data[type] = { ...mockExtensionsStore.data[type], enabled: true };
				});

				const wrapper = await mountSuggested();
				const committing = commitOf(wrapper);

				await flushPromises();
				expect(mockExtensionsStore.update).toHaveBeenCalledTimes(1);

				const configReads = mockConfigPluginsStore.get.mock.calls.length;
				const devicesFetches = mockDevicesStore.fetch.mock.calls.length;
				const signal = lastSignal();

				wrapper.unmount();

				expect(signal.aborted).toBe(true);

				await committing;
				await flushPromises();

				expect(mockExtensionsStore.get).toHaveBeenCalledWith({ type: DEVICES_UNIFI_PROTECT_PLUGIN_NAME });
				expect(flashError).not.toHaveBeenCalled();
				expect(mockConfigPluginsStore.get).toHaveBeenCalledTimes(configReads);
				expect(mockDevicesStore.fetch).toHaveBeenCalledTimes(devicesFetches);
			});

			it('aborts a manual toggle when the step is unmounted', async () => {
				updateHonouringSignal();
				// The read shows the change applied, so no late follow-up outlives the test
				mockExtensionsStore.get.mockImplementation(async ({ type }: { type: string }) => {
					mockExtensionsStore.data[type] = { ...mockExtensionsStore.data[type], enabled: true };
				});
				mockExtensionsStore.data = {
					[DEVICES_UNIFI_PROTECT_PLUGIN_NAME]: buildExtension({ type: DEVICES_UNIFI_PROTECT_PLUGIN_NAME, name: 'UniFi Protect', enabled: false }),
				};

				const wrapper = mount(StepIntegrations, { global: { stubs: { IntegrationConfigDialog: true } } });
				await flushPromises();

				wrapper.findComponent({ name: 'ElSwitch' }).vm.$emit('update:model-value', true);
				await flushPromises();

				const signal = lastSignal();
				expect(signal.aborted).toBe(false);

				wrapper.unmount();
				await flushPromises();

				expect(signal.aborted).toBe(true);
				expect(mockExtensionsStore.get).toHaveBeenCalledWith({ type: DEVICES_UNIFI_PROTECT_PLUGIN_NAME });
			});
		});

		describe('a manual toggle that hits the client request limit', () => {
			const mountWith = async (enabled: boolean) => {
				mockExtensionsStore.data = {
					[DEVICES_UNIFI_PROTECT_PLUGIN_NAME]: buildExtension({ type: DEVICES_UNIFI_PROTECT_PLUGIN_NAME, name: 'UniFi Protect', enabled }),
				};

				const wrapper = mount(StepIntegrations, { global: { stubs: { IntegrationConfigDialog: true } } });
				await flushPromises();

				return wrapper;
			};

			// Each read reports the next state, as the backend would while the timed-out update commits
			const readsReporting = (...states: boolean[]) =>
				mockExtensionsStore.get.mockImplementation(async ({ type }: { type: string }) => {
					mockExtensionsStore.data[type] = {
						...mockExtensionsStore.data[type],
						enabled: states.shift() ?? !!mockExtensionsStore.data[type]?.enabled,
					};
				});

			beforeEach(() => {
				vi.useFakeTimers();
				mockExtensionsStore.update.mockRejectedValue(new ApiRequestTimeoutError(30_000));
			});

			afterEach(() => {
				vi.useRealTimers();
			});

			it('re-reads the plugin and carries on as after a success when the enable was applied', async () => {
				readsReporting(true);

				const wrapper = await mountWith(false);
				const configReads = mockConfigPluginsStore.get.mock.calls.length;

				wrapper.findComponent({ name: 'ElSwitch' }).vm.$emit('update:model-value', true);
				await flushPromises();

				expect(mockExtensionsStore.get).toHaveBeenCalledWith({ type: DEVICES_UNIFI_PROTECT_PLUGIN_NAME });
				expect(mockConfigPluginsStore.get.mock.calls.length).toBeGreaterThan(configReads);
				expect(wrapper.findComponent({ name: 'ElSwitch' }).props('loading')).toBe(false);
				expect(flashError).toHaveBeenCalledWith('application.messages.requestTimedOut');
			});

			it('removes the plugin devices when a disable commits after the read', async () => {
				readsReporting(true);
				mockDevicesStore.fetch.mockImplementation(async (payload?: { hidden?: unknown }) =>
					payload?.hidden === DevicesModuleDevicesHiddenFilter.all
						? [
								{ id: 'protect-device-1', type: DEVICES_UNIFI_PROTECT_TYPE },
								{ id: 'protect-device-2', type: DEVICES_UNIFI_PROTECT_TYPE },
							]
						: []
				);

				const wrapper = await mountWith(true);
				const devicesFetches = mockDevicesStore.fetch.mock.calls.length;

				wrapper.findComponent({ name: 'ElSwitch' }).vm.$emit('update:model-value', false);
				await flushPromises();

				// The read still saw the plugin enabled: the row is released and the follow-up waits for the commit
				expect(mockRemove).not.toHaveBeenCalled();
				expect(mockExtensionsStore.get).toHaveBeenCalledTimes(1);
				expect(mockDevicesStore.fetch).toHaveBeenCalledTimes(devicesFetches);
				expect(wrapper.findComponent({ name: 'ElSwitch' }).props('loading')).toBe(false);

				mockExtensionsStore.data[DEVICES_UNIFI_PROTECT_PLUGIN_NAME]!.enabled = false;
				await flushPromises();

				expect(mockExtensionsStore.get).toHaveBeenCalledTimes(1);
				expect(mockDevicesStore.fetch).toHaveBeenCalledWith({ hidden: DevicesModuleDevicesHiddenFilter.all });
				expect(mockRemove).toHaveBeenCalledTimes(2);
				expect(mockRemove).toHaveBeenCalledWith({ id: 'protect-device-1' });
				expect(mockRemove).toHaveBeenCalledWith({ id: 'protect-device-2' });
			});

			it('removes nothing when the plugin is switched on again before a late disable commits', async () => {
				readsReporting(true);

				const wrapper = await mountWith(true);
				const devicesFetches = mockDevicesStore.fetch.mock.calls.length;

				wrapper.findComponent({ name: 'ElSwitch' }).vm.$emit('update:model-value', false);
				await flushPromises();

				// The newer enable is in flight, as the real store marks it
				mockExtensionsStore.update.mockImplementation(async ({ type }: { type: string }) => {
					mockExtensionsStore.semaphore.updating.push(type);

					await new Promise(() => {});
				});

				wrapper.findComponent({ name: 'ElSwitch' }).vm.$emit('update:model-value', true);
				await flushPromises();

				mockExtensionsStore.data[DEVICES_UNIFI_PROTECT_PLUGIN_NAME]!.enabled = false;
				await flushPromises();

				expect(mockExtensionsStore.update).toHaveBeenCalledTimes(2);
				expect(mockDevicesStore.fetch).toHaveBeenCalledTimes(devicesFetches);
				expect(mockRemove).not.toHaveBeenCalled();
			});

			it('removes nothing when no event arrives and the final read still shows the plugin enabled', async () => {
				readsReporting(true, true);

				const wrapper = await mountWith(true);
				const devicesFetches = mockDevicesStore.fetch.mock.calls.length;

				wrapper.findComponent({ name: 'ElSwitch' }).vm.$emit('update:model-value', false);
				await flushPromises();

				await vi.advanceTimersByTimeAsync(EXTENSION_TOGGLE_SETTLE_TIMEOUT_MS);
				await flushPromises();

				expect(mockExtensionsStore.get).toHaveBeenCalledTimes(2);
				expect(mockDevicesStore.fetch).toHaveBeenCalledTimes(devicesFetches);
				expect(mockRemove).not.toHaveBeenCalled();
				expect(wrapper.findComponent({ name: 'ElSwitch' }).props('loading')).toBe(false);
			});

			it('removes the plugin devices when no event arrives but the final read shows the disable applied', async () => {
				readsReporting(true, false);

				const wrapper = await mountWith(true);

				wrapper.findComponent({ name: 'ElSwitch' }).vm.$emit('update:model-value', false);
				await flushPromises();

				await vi.advanceTimersByTimeAsync(EXTENSION_TOGGLE_SETTLE_TIMEOUT_MS);
				await flushPromises();

				expect(mockExtensionsStore.get).toHaveBeenCalledTimes(2);
				expect(mockDevicesStore.fetch).toHaveBeenCalledWith({ hidden: DevicesModuleDevicesHiddenFilter.all });
			});

			it('cleans nothing up when a late disable is reversed before its follow-up runs', async () => {
				readsReporting(true);

				const wrapper = await mountWith(true);
				const devicesFetches = mockDevicesStore.fetch.mock.calls.length;

				wrapper.findComponent({ name: 'ElSwitch' }).vm.$emit('update:model-value', false);
				await flushPromises();

				mockExtensionsStore.data[DEVICES_UNIFI_PROTECT_PLUGIN_NAME]!.enabled = false;
				mockExtensionsStore.data[DEVICES_UNIFI_PROTECT_PLUGIN_NAME]!.enabled = true;
				await flushPromises();

				expect(mockDevicesStore.fetch).toHaveBeenCalledTimes(devicesFetches);
				expect(mockRemove).not.toHaveBeenCalled();
			});

			it('cleans nothing up when an answered disable is reversed before its follow-up runs', async () => {
				const wrapper = await mountWith(true);
				const devicesFetches = mockDevicesStore.fetch.mock.calls.length;

				// The request answers, and an event shows the plugin enabled again before the follow-up runs
				mockExtensionsStore.update.mockImplementation(async ({ type }: { type: string }) => {
					mockExtensionsStore.data[type]!.enabled = false;
					mockExtensionsStore.data[type]!.enabled = true;
				});

				wrapper.findComponent({ name: 'ElSwitch' }).vm.$emit('update:model-value', false);
				await flushPromises();

				expect(mockExtensionsStore.update).toHaveBeenCalledTimes(1);
				expect(mockDevicesStore.fetch).toHaveBeenCalledTimes(devicesFetches);
				expect(mockRemove).not.toHaveBeenCalled();
			});

			// The configuration read that follows an enable is held back, so the state can change while it runs
			describe.each([
				['a late enable', true],
				['an answered enable', false],
			])('while the configuration read of %s runs', (_name, late) => {
				const enableReadingConfig = async () => {
					const config = deferred();
					mockConfigPluginsStore.get.mockReturnValue(config.promise);

					if (!late) {
						mockExtensionsStore.update.mockImplementation(async ({ type }: { type: string }) => {
							mockExtensionsStore.data[type] = { ...mockExtensionsStore.data[type]!, enabled: true };
						});
					}

					const wrapper = await mountWith(false);

					wrapper.findComponent({ name: 'ElSwitch' }).vm.$emit('update:model-value', true);
					await flushPromises();

					if (late) {
						mockExtensionsStore.data[DEVICES_UNIFI_PROTECT_PLUGIN_NAME]!.enabled = true;
						await flushPromises();
					}

					expect(mockConfigPluginsStore.get).toHaveBeenCalledTimes(1);

					const finishRead = async () => {
						config.resolve({ type: DEVICES_UNIFI_PROTECT_PLUGIN_NAME, host: '192.168.1.10', apiKeyConfigured: true });
						await flushPromises();
						await vi.advanceTimersByTimeAsync(5_000);
					};

					return { wrapper, finishRead };
				};

				it('starts discovery when nothing changed meanwhile', async () => {
					const { wrapper, finishRead } = await enableReadingConfig();

					await finishRead();

					expect(mockDevicesStore.fetch).toHaveBeenCalledTimes(1);
					expect(wrapper.text()).toContain('onboardingModule.integrations.searching');
				});

				it('starts no discovery when the plugin is disabled meanwhile', async () => {
					const { finishRead } = await enableReadingConfig();

					mockExtensionsStore.data[DEVICES_UNIFI_PROTECT_PLUGIN_NAME]!.enabled = false;
					await finishRead();

					expect(mockDevicesStore.fetch).not.toHaveBeenCalled();
				});

				it('starts no discovery when a newer toggle starts meanwhile', async () => {
					const { finishRead } = await enableReadingConfig();

					mockExtensionsStore.semaphore.updating.push(DEVICES_UNIFI_PROTECT_PLUGIN_NAME);
					await finishRead();

					expect(mockDevicesStore.fetch).not.toHaveBeenCalled();
				});
			});
		});

		describe('switching a plugin off by hand', () => {
			// A disable whose request the unmount aborts, and re-reads that report the given states in turn
			const disableThenUnmount = async (...states: boolean[]): Promise<void> => {
				mockExtensionsStore.update.mockImplementation(
					(_payload: unknown, options?: { signal?: AbortSignal }) =>
						new Promise((_resolve, reject) => {
							options?.signal?.addEventListener('abort', () => reject(options.signal?.reason));
						})
				);
				mockExtensionsStore.get.mockImplementation(async ({ type }: { type: string }) => {
					const state = states.shift();

					if (state === undefined) throw new Error('read failed');

					mockExtensionsStore.data[type] = { ...mockExtensionsStore.data[type], enabled: state };
				});
				mockExtensionsStore.data = {
					[OTHER_PLUGIN_TYPE]: buildExtension({ type: OTHER_PLUGIN_TYPE, name: 'Other Devices', enabled: true }),
				};

				const wrapper = mount(StepIntegrations, { global: { stubs: { IntegrationConfigDialog: true } } });
				await flushPromises();

				wrapper.findComponent({ name: 'ElSwitch' }).vm.$emit('update:model-value', false);
				await flushPromises();

				const signal: AbortSignal = mockExtensionsStore.update.mock.lastCall?.[1]?.signal;

				expect(mockExtensionsStore.update).toHaveBeenCalledWith({ type: OTHER_PLUGIN_TYPE, data: { enabled: false } }, expect.anything());
				expect(signal.aborted).toBe(false);

				wrapper.unmount();
				await flushPromises();

				expect(signal.aborted).toBe(true);
			};

			const otherDevices = [
				{ id: 'other-device-1', type: OTHER_DEVICE_TYPE },
				{ id: 'other-device-2', type: OTHER_DEVICE_TYPE },
			];

			// What the cleanup's own device list request answers, after `onListed` ran
			const cleanupListing = (onListed: () => void = () => {}): void => {
				mockDevicesStore.fetch.mockImplementation(async (payload?: { hidden?: unknown }) => {
					if (payload?.hidden !== DevicesModuleDevicesHiddenFilter.all) return [];

					onListed();

					return otherDevices;
				});
			};

			beforeEach(() => {
				vi.useFakeTimers();
				cleanupListing();
			});

			afterEach(() => {
				vi.useRealTimers();
			});

			it('removes nothing when the plugin is enabled again before the cleanup deletes a device', async () => {
				// A later step instance or the extensions page enables the plugin while the cleanup lists its devices
				cleanupListing(() => {
					mockExtensionsStore.data[OTHER_PLUGIN_TYPE] = { ...mockExtensionsStore.data[OTHER_PLUGIN_TYPE]!, enabled: true };
				});

				await disableThenUnmount(false);

				expect(mockDevicesStore.fetch).toHaveBeenCalledWith({ hidden: DevicesModuleDevicesHiddenFilter.all });
				expect(mockRemove).not.toHaveBeenCalled();
			});

			it('removes nothing while an enable of the plugin is still in flight', async () => {
				cleanupListing(() => {
					mockExtensionsStore.semaphore.updating = [OTHER_PLUGIN_TYPE];
				});

				await disableThenUnmount(false);

				expect(mockDevicesStore.fetch).toHaveBeenCalledWith({ hidden: DevicesModuleDevicesHiddenFilter.all });
				expect(mockRemove).not.toHaveBeenCalled();
			});

			it('stops removing devices once the plugin is enabled again during the cleanup', async () => {
				mockRemove.mockImplementation(async () => {
					mockExtensionsStore.data[OTHER_PLUGIN_TYPE] = { ...mockExtensionsStore.data[OTHER_PLUGIN_TYPE]!, enabled: true };

					return true;
				});

				await disableThenUnmount(false);

				expect(mockRemove).toHaveBeenCalledTimes(1);
				expect(mockRemove).toHaveBeenCalledWith({ id: 'other-device-1' });
				expect(mockRemove).not.toHaveBeenCalledWith({ id: 'other-device-2' });
			});

			it('removes the plugin devices when the step is unmounted during a disable the re-read confirms', async () => {
				await disableThenUnmount(false);

				expect(mockExtensionsStore.get).toHaveBeenCalledWith({ type: OTHER_PLUGIN_TYPE });
				expect(mockDevicesStore.fetch).toHaveBeenCalledWith({ hidden: DevicesModuleDevicesHiddenFilter.all });
				expect(mockRemove).toHaveBeenCalledWith({ id: 'other-device-1' });
			});

			it('removes the plugin devices when a disable commits after the step is unmounted', async () => {
				await disableThenUnmount(true);

				expect(mockRemove).not.toHaveBeenCalled();

				mockExtensionsStore.data[OTHER_PLUGIN_TYPE]!.enabled = false;
				await flushPromises();

				expect(mockExtensionsStore.get).toHaveBeenCalledTimes(1);
				expect(mockRemove).toHaveBeenCalledWith({ id: 'other-device-1' });
				expect(mockRemove).toHaveBeenCalledWith({ id: 'other-device-2' });
			});

			it('does not start discovery when an enable commits after the step is unmounted', async () => {
				mockExtensionsStore.update.mockImplementation(
					(_payload: unknown, options?: { signal?: AbortSignal }) =>
						new Promise((_resolve, reject) => {
							options?.signal?.addEventListener('abort', () => reject(options.signal?.reason));
						})
				);
				mockExtensionsStore.data = {
					[DEVICES_UNIFI_PROTECT_PLUGIN_NAME]: buildExtension({ type: DEVICES_UNIFI_PROTECT_PLUGIN_NAME, name: 'UniFi Protect', enabled: false }),
				};

				const wrapper = mount(StepIntegrations, { global: { stubs: { IntegrationConfigDialog: true } } });
				await flushPromises();

				wrapper.findComponent({ name: 'ElSwitch' }).vm.$emit('update:model-value', true);
				await flushPromises();

				wrapper.unmount();
				await flushPromises();

				expect(mockExtensionsStore.get).toHaveBeenCalledTimes(1);

				const configReads = mockConfigPluginsStore.get.mock.calls.length;
				const devicesFetches = mockDevicesStore.fetch.mock.calls.length;

				mockExtensionsStore.data[DEVICES_UNIFI_PROTECT_PLUGIN_NAME]!.enabled = true;
				await flushPromises();

				expect(mockConfigPluginsStore.get).toHaveBeenCalledTimes(configReads);
				expect(mockDevicesStore.fetch).toHaveBeenCalledTimes(devicesFetches);
			});

			it('removes nothing when no event arrives after the unmount and the final read still shows the plugin enabled', async () => {
				const devicesFetches = mockDevicesStore.fetch.mock.calls.length;

				await disableThenUnmount(true, true);
				await vi.advanceTimersByTimeAsync(EXTENSION_TOGGLE_SETTLE_TIMEOUT_MS);
				await flushPromises();

				expect(mockExtensionsStore.get).toHaveBeenCalledTimes(2);
				expect(mockDevicesStore.fetch).toHaveBeenCalledTimes(devicesFetches);
				expect(mockRemove).not.toHaveBeenCalled();
			});

			it('removes nothing when no event arrives after the unmount and the reads cannot tell', async () => {
				const devicesFetches = mockDevicesStore.fetch.mock.calls.length;

				await disableThenUnmount();
				await vi.advanceTimersByTimeAsync(EXTENSION_TOGGLE_SETTLE_TIMEOUT_MS);
				await flushPromises();

				expect(mockExtensionsStore.get).toHaveBeenCalledTimes(2);
				expect(mockDevicesStore.fetch).toHaveBeenCalledTimes(devicesFetches);
				expect(mockRemove).not.toHaveBeenCalled();
			});
		});

		it('discards a suggestion that resolves after the deadline', async () => {
			vi.useFakeTimers();

			try {
				const late = deferred();
				registryWith(() => late.promise);

				const wrapper = await mountSuggested();

				await vi.advanceTimersByTimeAsync(ONBOARDING_SUGGESTION_DEADLINE_MS);
				late.resolve(REASON);
				await flushPromises();

				expect(wrapper.findComponent({ name: 'ElSwitch' }).props('modelValue')).toBe(false);
				expect(wrapper.find('[data-test-id="integration-suggestion-reason"]').exists()).toBe(false);
			} finally {
				vi.useRealTimers();
			}
		});

		it('pre-ticks when the lookup finishes before the deadline', async () => {
			vi.useFakeTimers();

			try {
				const pending = deferred();
				registryWith(() => pending.promise);

				const wrapper = await mountSuggested();

				await vi.advanceTimersByTimeAsync(ONBOARDING_SUGGESTION_DEADLINE_MS - 1000);
				pending.resolve(REASON);
				await flushPromises();
				await vi.advanceTimersByTimeAsync(ONBOARDING_SUGGESTION_DEADLINE_MS);

				expect(loadingOf(wrapper)).toBe(false);
				expect(wrapper.findComponent({ name: 'ElSwitch' }).props('modelValue')).toBe(true);
			} finally {
				vi.useRealTimers();
			}
		});

		it('pre-ticks a plugin whose configuration does not exist yet (404)', async () => {
			const suggest = vi.fn().mockResolvedValue(REASON);
			registryWith(suggest);
			mockConfigPluginsStore.get.mockRejectedValue(new ConfigApiException('Not found', 404));

			const wrapper = await mountSuggested();

			expect(suggest).toHaveBeenCalledTimes(1);
			expect(wrapper.findComponent({ name: 'ElSwitch' }).props('modelValue')).toBe(true);
			expect(mockExtensionsStore.update).not.toHaveBeenCalled();
		});

		it('shows no suggestion when the configuration read fails, even though the hook would find a console', async () => {
			const suggest = vi.fn().mockResolvedValue(REASON);
			registryWith(suggest);
			mockConfigPluginsStore.get.mockRejectedValue(new Error('config unreadable'));

			const wrapper = await mountSuggested();

			expect(suggest).not.toHaveBeenCalled();
			expect(loadingOf(wrapper)).toBe(false);
			expect(wrapper.findComponent({ name: 'ElSwitch' }).props('modelValue')).toBe(false);
			expect(await (wrapper.vm as unknown as { commit: () => Promise<boolean> }).commit()).toBe(true);
			expect(mockExtensionsStore.update).not.toHaveBeenCalled();
		});
	});

	// The issue's acceptance cases, run through the real Protect suggestion with only the cached-discovery read mocked.
	describe('UniFi Protect onboarding suggestion', () => {
		const consoleWith = (protect: DevicesUnifiProtectPluginProbeProtect): IProtectDiscoveredConsole =>
			({
				mac: 'aa:bb:cc:dd:ee:ff',
				host: '192.168.1.10',
				addresses: ['192.168.1.10'],
				hostname: 'console',
				model: 'UDM-Pro',
				firmware: '4.0.1',
				probe: { host: '192.168.1.10', port: 443, status: 'console', protect, name: 'Console', mac: 'aa:bb:cc:dd:ee:ff', preferredHost: null },
			}) as unknown as IProtectDiscoveredConsole;

		const discoveryOf = (consoles: IProtectDiscoveredConsole[]): IProtectDiscovery =>
			({
				status: DevicesUnifiProtectPluginDiscoveryStatus.completed,
				warnings: [],
				interfaces: [],
				consoles,
				otherUnifiDevices: 0,
			}) as unknown as IProtectDiscovery;

		const peekFor = (discovery: IProtectDiscovery) => vi.fn().mockResolvedValue(discovery);

		const registryFor = (peek: () => Promise<IProtectDiscovery>) => {
			mockGetByName.mockImplementation((requested: string) =>
				requested === DEVICES_UNIFI_PROTECT_PLUGIN_NAME
					? {
							type: DEVICES_UNIFI_PROTECT_PLUGIN_NAME,
							elements: [
								{
									type: 'config',
									components: { pluginConfigEditForm: {} },
									onboarding: { suggest: () => suggestProtectInOnboarding(peek) },
								},
							],
						}
					: undefined
			);
		};

		const mountProtect = async (enabled = false) => {
			mockExtensionsStore.data = {
				[DEVICES_UNIFI_PROTECT_PLUGIN_NAME]: buildExtension({ type: DEVICES_UNIFI_PROTECT_PLUGIN_NAME, name: 'UniFi Protect', enabled }),
			};

			const wrapper = mount(StepIntegrations, { global: { stubs: { IntegrationConfigDialog: true } } });

			await flushPromises();

			return wrapper;
		};

		const commitOf = (wrapper: Awaited<ReturnType<typeof mountProtect>>) => (wrapper.vm as unknown as { commit: () => Promise<boolean> }).commit();

		it('found: pre-ticks Protect with the console address and enables nothing', async () => {
			const peek = peekFor(discoveryOf([consoleWith(DevicesUnifiProtectPluginProbeProtect.present)]));
			registryFor(peek);

			const wrapper = await mountProtect();

			expect(peek).toHaveBeenCalledTimes(1);
			expect(wrapper.findComponent({ name: 'ElSwitch' }).props('modelValue')).toBe(true);
			expect(wrapper.find('[data-test-id="integration-suggestion-reason"]').text()).toContain('192.168.1.10');
			expect(mockExtensionsStore.update).not.toHaveBeenCalled();
		});

		it('counts the pre-ticked row in the summary and offers Configure', async () => {
			registryFor(peekFor(discoveryOf([consoleWith(DevicesUnifiProtectPluginProbeProtect.present)])));

			const wrapper = await mountProtect();

			expect(wrapper.text()).toContain('onboardingModule.integrations.summary({"count":1})');
			expect(wrapper.text()).toContain('onboardingModule.integrations.configure');
		});

		it.each([
			['no console', discoveryOf([])],
			['a console without protect', discoveryOf([consoleWith(DevicesUnifiProtectPluginProbeProtect.absent)])],
		])('not found: leaves Protect unticked for %s', async (_label, discovery) => {
			const peek = peekFor(discovery);
			registryFor(peek);

			const wrapper = await mountProtect();

			expect(peek).toHaveBeenCalledTimes(1);
			expect(wrapper.findComponent({ name: 'ElSwitch' }).props('modelValue')).toBe(false);
			expect(wrapper.find('[data-test-id="integration-suggestion-reason"]').exists()).toBe(false);
			expect(mockExtensionsStore.update).not.toHaveBeenCalled();
		});

		it('already configured: does not suggest', async () => {
			const peek = peekFor(discoveryOf([consoleWith(DevicesUnifiProtectPluginProbeProtect.present)]));
			registryFor(peek);
			mockConfigPluginsStore.get.mockResolvedValue({ type: DEVICES_UNIFI_PROTECT_PLUGIN_NAME, host: '192.168.1.10', apiKeyConfigured: true });

			const wrapper = await mountProtect();

			expect(peek).not.toHaveBeenCalled();
			expect(wrapper.findComponent({ name: 'ElSwitch' }).props('modelValue')).toBe(false);
			expect(wrapper.find('[data-test-id="integration-suggestion-reason"]').exists()).toBe(false);
		});

		it('already enabled: does not suggest', async () => {
			const peek = peekFor(discoveryOf([consoleWith(DevicesUnifiProtectPluginProbeProtect.present)]));
			registryFor(peek);

			const wrapper = await mountProtect(true);

			expect(peek).not.toHaveBeenCalled();
			expect(wrapper.find('[data-test-id="integration-suggestion-reason"]').exists()).toBe(false);
		});

		it('saving the config dialog on a pending row starts no discovery until commit enables it', async () => {
			vi.useFakeTimers();

			try {
				registryFor(peekFor(discoveryOf([consoleWith(DevicesUnifiProtectPluginProbeProtect.present)])));
				mockExtensionsStore.update.mockImplementation(async ({ type }: { type: string }) => {
					mockExtensionsStore.data[type] = { ...mockExtensionsStore.data[type], enabled: true };
				});

				const wrapper = await mountProtect();
				const configure = wrapper
					.findAllComponents({ name: 'ElButton' })
					.find((button) => button.text().includes('onboardingModule.integrations.configure'));

				// What the dialog just saved: the plugin is now configured
				mockConfigPluginsStore.get.mockResolvedValue({ type: DEVICES_UNIFI_PROTECT_PLUGIN_NAME, host: '192.168.1.10', apiKeyConfigured: true });
				await configure!.trigger('click');
				wrapper.findComponent({ name: 'IntegrationConfigDialog' }).vm.$emit('saved');
				await flushPromises();
				await vi.advanceTimersByTimeAsync(35000);

				expect(mockDevicesStore.fetch).not.toHaveBeenCalled();
				expect(wrapper.text()).not.toContain('onboardingModule.integrations.searching');

				expect(await commitOf(wrapper)).toBe(true);
				await vi.advanceTimersByTimeAsync(2500);

				expect(mockDevicesStore.fetch).toHaveBeenCalled();
			} finally {
				vi.useRealTimers();
			}
		});

		it('can be unticked, and Next then enables nothing', async () => {
			registryFor(peekFor(discoveryOf([consoleWith(DevicesUnifiProtectPluginProbeProtect.present)])));

			const wrapper = await mountProtect();

			wrapper.findComponent({ name: 'ElSwitch' }).vm.$emit('update:model-value', false);
			await flushPromises();

			expect(wrapper.findComponent({ name: 'ElSwitch' }).props('modelValue')).toBe(false);
			expect(await commitOf(wrapper)).toBe(true);
			expect(mockExtensionsStore.update).not.toHaveBeenCalled();
		});
	});

	// Toggling an integration off deletes the devices it owns, which is a cache-clear for anything
	// that finds its own hardware. A virtual device is authored in the wizard and no scan can bring
	// it back, so the same toggle would be silent, unconfirmed, unrecoverable data loss.
	it.each([true, false])('does not start virtual discovery on initial enabled state %s or later enabling', async (initiallyEnabled) => {
		vi.useFakeTimers();
		mockExtensionsStore.data = { [VIRTUAL_PLUGIN_TYPE]: buildExtension({ enabled: initiallyEnabled }) };
		const wrapper = mount(StepIntegrations, { global: { stubs: { IntegrationConfigDialog: true } } });

		try {
			await flushPromises();
			if (!initiallyEnabled) {
				wrapper.findComponent({ name: 'ElSwitch' }).vm.$emit('update:model-value', true);
				await flushPromises();
			}

			expect(wrapper.text()).not.toContain('onboardingModule.integrations.searching');
			expect(wrapper.text()).not.toContain('onboardingModule.integrations.stopScan');
			await vi.advanceTimersByTimeAsync(35000);
			expect(mockDevicesStore.fetch).not.toHaveBeenCalled();
			expect(mockRemove).not.toHaveBeenCalled();
		} finally {
			wrapper.unmount();
			vi.useRealTimers();
		}
	});

	it('keeps hand-built virtual devices when the integration is toggled off', async () => {
		mockExtensionsStore.data = { [VIRTUAL_PLUGIN_TYPE]: buildExtension() };
		mockDevicesStore.findAll.mockReturnValue([{ id: 'virtual-device-1', type: VIRTUAL_DEVICE_TYPE }]);

		const wrapper = mount(StepIntegrations, {
			global: {
				stubs: {
					IntegrationConfigDialog: true,
				},
			},
		});

		await flushPromises();

		const toggle = wrapper.findComponent({ name: 'ElSwitch' });

		await toggle.vm.$emit('update:model-value', false);
		await flushPromises();

		expect(mockExtensionsStore.update.mock.lastCall?.[0]).toEqual({ type: VIRTUAL_PLUGIN_TYPE, data: { enabled: false } });
		expect(mockRemove).not.toHaveBeenCalled();
	});

	// The devices endpoint returns visible devices unless told otherwise, so the shared cache holds none
	// of the hidden ones — and a discovered device is hidden precisely when a virtual device has taken
	// its place. Cleaning up only what happened to be cached leaves those behind, owned by a plugin that
	// is no longer running.
	it('asks for hidden devices before cleaning a plugin up', async () => {
		mockExtensionsStore.data = { [OTHER_PLUGIN_TYPE]: buildExtension({ type: OTHER_PLUGIN_TYPE, name: 'Other Devices' }) };
		mockDevicesStore.findAll.mockReturnValue([{ id: 'other-device-1', type: OTHER_DEVICE_TYPE }]);

		const wrapper = mount(StepIntegrations, {
			global: {
				stubs: {
					IntegrationConfigDialog: true,
				},
			},
		});

		await flushPromises();

		mockDevicesStore.fetch.mockClear();

		const toggle = wrapper.findComponent({ name: 'ElSwitch' });

		await toggle.vm.$emit('update:model-value', false);
		await flushPromises();

		expect(mockDevicesStore.fetch).toHaveBeenCalledWith({ hidden: DevicesModuleDevicesHiddenFilter.all });
	});

	// A fetch that fails must not abandon the cleanup: whatever the store already holds is still worth
	// removing.
	// The shared cache belongs to whichever `hidden` scope was requested last, so a visible-only fetch
	// starting after this one leaves the store holding no hidden rows however complete this request's
	// own answer was. Acting on the cache in that case leaves behind exactly the devices this exists to
	// clean up: hidden ones, owned by a plugin that is no longer running.
	it('removes the devices its own request answered with, even when the shared cache no longer holds them', async () => {
		mockExtensionsStore.data = { [OTHER_PLUGIN_TYPE]: buildExtension({ type: OTHER_PLUGIN_TYPE, name: 'Other Devices' }) };
		mockDevicesStore.findAll.mockReturnValue([]);
		mockDevicesStore.fetch.mockResolvedValue([{ id: 'hidden-device-1', type: OTHER_DEVICE_TYPE }]);

		const wrapper = mount(StepIntegrations, {
			global: {
				stubs: {
					IntegrationConfigDialog: true,
				},
			},
		});

		await flushPromises();

		const toggle = wrapper.findComponent({ name: 'ElSwitch' });

		await toggle.vm.$emit('update:model-value', false);
		await flushPromises();

		expect(mockRemove).toHaveBeenCalledWith({ id: 'hidden-device-1' });
	});

	it('cleans up what it already knows about when that fetch fails', async () => {
		mockExtensionsStore.data = { [OTHER_PLUGIN_TYPE]: buildExtension({ type: OTHER_PLUGIN_TYPE, name: 'Other Devices' }) };
		mockDevicesStore.findAll.mockReturnValue([{ id: 'other-device-1', type: OTHER_DEVICE_TYPE }]);

		const wrapper = mount(StepIntegrations, {
			global: {
				stubs: {
					IntegrationConfigDialog: true,
				},
			},
		});

		await flushPromises();

		mockDevicesStore.fetch.mockRejectedValue(new Error('offline'));

		const toggle = wrapper.findComponent({ name: 'ElSwitch' });

		await toggle.vm.$emit('update:model-value', false);
		await flushPromises();

		expect(mockRemove).toHaveBeenCalledWith({ id: 'other-device-1' });
	});

	it('still removes devices for a plugin whose device type equals its prefix, like the seven non-virtual plugins', async () => {
		mockExtensionsStore.data = { [OTHER_PLUGIN_TYPE]: buildExtension({ type: OTHER_PLUGIN_TYPE, name: 'Other Devices' }) };
		mockDevicesStore.findAll.mockReturnValue([{ id: 'other-device-1', type: OTHER_DEVICE_TYPE }]);
		// What the cleanup acts on: the rows its own request answered with.
		mockDevicesStore.fetch.mockResolvedValue([{ id: 'other-device-1', type: OTHER_DEVICE_TYPE }]);

		const wrapper = mount(StepIntegrations, {
			global: {
				stubs: {
					IntegrationConfigDialog: true,
				},
			},
		});

		await flushPromises();

		const toggle = wrapper.findComponent({ name: 'ElSwitch' });

		await toggle.vm.$emit('update:model-value', false);
		await flushPromises();

		expect(mockRemove).toHaveBeenCalledWith({ id: 'other-device-1' });
	});
});
