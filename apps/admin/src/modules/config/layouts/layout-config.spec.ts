import { type Ref, computed, nextTick, reactive, ref } from 'vue';
import { type Router, createMemoryHistory, createRouter, onBeforeRouteLeave, onBeforeRouteUpdate } from 'vue-router';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { VueWrapper, enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';

import { ExtensionsModuleServiceState } from '../../../openapi.constants';
import { RouteNames } from '../config.constants';
import { configPluginsStoreKey } from '../store/keys';

import LayoutConfig from './layout-config.vue';

enableAutoUnmount(afterEach);

const mocks = vi.hoisted(() => ({
	size: { value: 'dt' },
	dirty: { value: false },
	loaded: { value: true },
	servicesLoaded: { value: true },
	enabledTypes: new Set<string>(),
	fetchConfigPlugins: vi.fn(),
	fetchExtensions: vi.fn(),
	fetchServices: vi.fn(),
	toggleEnabled: vi.fn(),
	confirmDiscard: vi.fn(),
}));

const services = ref<{ extensionType: string; state: ExtensionsModuleServiceState }[]>([]);
const updating = reactive<string[]>([]);
const savingPlugins = reactive<string[]>([]);
const areServicesLoading = ref<boolean>(false);
const servicesFailed = ref<boolean>(false);

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({ t: (key: string) => key }),
}));

vi.mock('vue-meta', () => ({
	useMeta: () => ({ meta: {} }),
}));

vi.mock('../../../common', async () => {
	const { computed } = await import('vue');
	const actual = await vi.importActual('../../../common');

	return {
		...actual,
		AppBreadcrumbs: { name: 'AppBreadcrumbs', props: ['items'], template: '<div />' },
		ViewHeader: { name: 'ViewHeader', props: ['title', 'back'], template: '<h1 data-test-id="view-header">{{ title }}<slot name="actions" /></h1>' },
		ViewError: { template: '<div><slot /></div>' },
		injectStoresManager: () => ({
			getStore: (key: unknown) => ({ semaphore: { updating: key === configPluginsStoreKey ? savingPlugins : updating } }),
		}),
		useSizeClass: () => ({
			sizeClass: computed(() => mocks.size.value),
			isPhone: computed(() => mocks.size.value === 'phone'),
			isTabletPortrait: computed(() => mocks.size.value === 'tp'),
			isTabletLandscape: computed(() => false),
			isDesktop: computed(() => mocks.size.value === 'dt'),
			isTouch: computed(() => false),
		}),
	};
});

vi.mock('../../extensions/composables/useExtensions', () => ({
	useExtensions: () => ({
		modules: computed(() => [
			{ type: 'system-module', enabled: true, canToggleEnabled: false },
			{ type: 'mdns-module', enabled: true, canToggleEnabled: true },
			{ type: 'devices-module', enabled: true, canToggleEnabled: false },
		]),
		fetchExtensions: mocks.fetchExtensions,
	}),
}));

vi.mock('../../extensions/composables/useExtensionActions', () => ({
	useExtensionActions: () => ({ toggleEnabled: mocks.toggleEnabled }),
}));

vi.mock('../../extensions/composables/useServices', () => ({
	useServices: () => ({
		services,
		areLoading: areServicesLoading,
		loaded: computed(() => mocks.servicesLoaded.value),
		failed: servicesFailed,
		// As the store does: it keeps whether the last read failed
		fetchServices: async (): Promise<void> => {
			try {
				await mocks.fetchServices();
				servicesFailed.value = false;
			} catch (error: unknown) {
				servicesFailed.value = true;

				throw error;
			}
		},
	}),
}));

vi.mock('../composables/useModule', () => ({
	useModule: ({ name }: { name: Ref<string> }) => ({
		element: computed(() =>
			name.value === 'mdns-module' ? { components: { moduleConfigLink: { label: 'mdnsModule.open', icon: 'mdi:x', to: '/mdns' } } } : undefined
		),
	}),
}));

vi.mock('../composables/useModules', () => ({
	useModules: () => ({
		modules: computed(() => [
			{ type: 'mdns-module', name: 'mDNS', description: 'Network discovery' },
			{ type: 'system-module', name: 'System', description: 'Monitor system health' },
		]),
	}),
}));

vi.mock('../composables/usePlugins', () => ({
	usePlugins: () => ({
		plugins: computed(() => [
			{ type: 'devices-shelly-ng', name: 'Shelly NG', description: 'Shelly Gen 2+ devices' },
			{ type: 'notifications-slack', name: 'Slack', description: 'Slack channel' },
			{ type: 'weather-open-meteo', name: 'Open-Meteo', description: 'Free weather' },
		]),
	}),
}));

vi.mock('../composables/useConfigPlugins', () => ({
	useConfigPlugins: () => ({
		enabled: (type: string) => mocks.enabledTypes.has(type),
		loaded: computed(() => mocks.loaded.value),
		fetchConfigPlugins: mocks.fetchConfigPlugins,
	}),
}));

// A routed form as the edit views are: with changes in it, it asks before the route replaces it
const EditForm = {
	name: 'EditForm',
	setup() {
		const confirmLeave = async (): Promise<boolean> => !mocks.dirty.value || mocks.confirmDiscard();

		onBeforeRouteLeave(confirmLeave);
		onBeforeRouteUpdate(confirmLeave);
	},
	template: '<div data-test-id="edit-form" />',
};

const render = async (location: Parameters<Router['push']>[0]): Promise<{ wrapper: VueWrapper; router: Router }> => {
	const router = createRouter({
		history: createMemoryHistory(),
		routes: [
			{
				path: '/config',
				name: RouteNames.CONFIG,
				component: LayoutConfig,
				children: [
					{ path: 'modules', name: RouteNames.CONFIG_MODULES, component: { render: () => null } },
					{ path: 'modules/:module', name: RouteNames.CONFIG_MODULE_EDIT, component: EditForm },
					{ path: 'plugins', name: RouteNames.CONFIG_PLUGINS, component: { render: () => null } },
					{ path: 'plugins/:plugin', name: RouteNames.CONFIG_PLUGIN_EDIT, component: EditForm },
				],
			},
			{ path: '/mdns', component: { render: () => null } },
		],
	});

	await router.push(location);

	const wrapper = mount({ template: '<router-view />' }, { attachTo: document.body, global: { plugins: [router], stubs: { Icon: true } } });

	await flushPromises();

	return { wrapper, router };
};

describe('LayoutConfig.vue', (): void => {
	beforeEach((): void => {
		vi.clearAllMocks();
		mocks.fetchConfigPlugins.mockResolvedValue(undefined);
		mocks.fetchExtensions.mockResolvedValue(undefined);
		mocks.fetchServices.mockResolvedValue(undefined);
		mocks.confirmDiscard.mockResolvedValue(true);
		mocks.enabledTypes.clear();
		mocks.enabledTypes.add('devices-shelly-ng');
		mocks.loaded.value = true;
		mocks.servicesLoaded.value = true;
		servicesFailed.value = false;
		mocks.size.value = 'dt';
		mocks.dirty.value = false;
		services.value = [];
		updating.length = 0;
		savingPlugins.length = 0;
		areServicesLoading.value = false;
		Element.prototype.scrollIntoView = vi.fn();
	});

	const state = (wrapper: VueWrapper, type: string) => wrapper.find(`[data-item-id="${type}"] [data-test-id="config-plugins-state"]`);

	const selectedTab = (wrapper: VueWrapper) => wrapper.find('[role="tab"][aria-selected="true"]').attributes('id');

	it('lists the modules with what they are and how many have settings', async (): Promise<void> => {
		const { wrapper } = await render({ name: RouteNames.CONFIG_MODULES });

		expect(selectedTab(wrapper)).toBe('tab-modules');
		expect(wrapper.findAll('[data-test-id="config-modules-row"]').map((row) => row.attributes('data-item-id'))).toEqual([
			'mdns-module',
			'system-module',
		]);
		expect(wrapper.find('[data-test-id="config-modules-count"]').exists()).toBe(true);
		expect(wrapper.find('[data-test-id="config-plugins-nav"]').exists()).toBe(false);
	});

	it('turns a module on and off in its row, and offers no switch for one that is always on', async (): Promise<void> => {
		const { wrapper, router } = await render({ name: RouteNames.CONFIG_MODULES });

		const switches = wrapper.findAll('[data-test-id="config-modules-enabled"]');

		expect(switches).toHaveLength(1);

		await switches[0]!.find('input').setValue(false);

		expect(mocks.toggleEnabled).toHaveBeenCalledWith('mdns-module', false);
		expect(router.currentRoute.value.name).toBe(RouteNames.CONFIG_MODULES);
	});

	it('opens a module as a page of its own, with a way back to the list', async (): Promise<void> => {
		const { wrapper, router } = await render({ name: RouteNames.CONFIG_MODULES });

		await wrapper.findAll('[data-test-id="config-modules-settings"]')[1]!.trigger('click');
		await flushPromises();

		expect(router.currentRoute.value).toMatchObject({ name: RouteNames.CONFIG_MODULE_EDIT, params: { module: 'system-module' } });
		expect(wrapper.find('[data-test-id="edit-form"]').exists()).toBe(true);
		expect(wrapper.find('[data-test-id="config-modules-table"]').exists()).toBe(false);
		expect(wrapper.findComponent({ name: 'ViewHeader' }).props()).toEqual({ title: 'System', back: { name: RouteNames.CONFIG_MODULES } });
		expect((wrapper.findComponent({ name: 'AppBreadcrumbs' }).props('items') as { label: string }[]).map((item) => item.label)).toEqual([
			'configModule.breadcrumbs.config',
			'System',
		]);
	});

	it('leads from the settings to the page of a module that has one', async (): Promise<void> => {
		const { wrapper, router } = await render({ name: RouteNames.CONFIG_MODULE_EDIT, params: { module: 'system-module' } });

		expect(wrapper.find('[data-test-id="config-module-link"]').exists()).toBe(false);

		await router.push({ name: RouteNames.CONFIG_MODULE_EDIT, params: { module: 'mdns-module' } });
		await flushPromises();

		expect(wrapper.find('[data-test-id="config-module-link"]').text()).toBe('mdnsModule.open');

		await wrapper.find('[data-test-id="config-module-link"]').trigger('click');
		await flushPromises();

		expect(router.currentRoute.value.path).toBe('/mdns');
	});

	it('lists the plugins by family and tells how each one runs', async (): Promise<void> => {
		mocks.enabledTypes.add('weather-open-meteo');
		services.value = [{ extensionType: 'devices-shelly-ng', state: ExtensionsModuleServiceState.error }];

		const { wrapper } = await render({ name: RouteNames.CONFIG_PLUGINS });

		expect(selectedTab(wrapper)).toBe('tab-plugins');
		expect(wrapper.findAll('[data-test-id="config-plugins-group"] h2').map((heading) => heading.text())).toEqual([
			'configModule.families.devices.title',
			'configModule.families.notifications.title',
			'configModule.families.weather.title',
		]);
		expect(state(wrapper, 'devices-shelly-ng').attributes()).toMatchObject({
			'data-status': 'danger',
			'aria-label': 'configModule.pluginStatus.error',
		});
		expect(state(wrapper, 'notifications-slack').attributes()).toMatchObject({
			'data-status': 'info',
			'aria-label': 'configModule.pluginStatus.disabled',
		});
		expect(state(wrapper, 'weather-open-meteo').attributes()).toMatchObject({
			'data-status': 'ok',
			'aria-label': 'configModule.pluginStatus.enabled',
		});
		expect(wrapper.find('[data-test-id="config-no-plugin"]').exists()).toBe(true);
	});

	it('shows no state before the settings are read', async (): Promise<void> => {
		mocks.loaded.value = false;

		const { wrapper } = await render({ name: RouteNames.CONFIG_PLUGINS });

		expect(state(wrapper, 'devices-shelly-ng').exists()).toBe(false);
	});

	it('shows no state for a plugin that is on while its services are not read', async (): Promise<void> => {
		mocks.servicesLoaded.value = false;
		mocks.fetchServices.mockRejectedValue(new Error('No answer'));

		const { wrapper } = await render({ name: RouteNames.CONFIG_PLUGINS });

		expect(state(wrapper, 'devices-shelly-ng').exists()).toBe(false);
		// A plugin that is off is off, whatever its services do
		expect(state(wrapper, 'notifications-slack').attributes('aria-label')).toBe('configModule.pluginStatus.disabled');
	});

	it('finds a plugin by its name or its family', async (): Promise<void> => {
		const { wrapper } = await render({ name: RouteNames.CONFIG_PLUGINS });

		const found = () => wrapper.findAll('[data-test-id="config-plugins-row"]').map((row) => row.attributes('data-item-id'));
		const search = wrapper.find('[data-test-id="config-plugins-nav"] input');

		await search.setValue('slack');
		expect(found()).toEqual(['notifications-slack']);

		await search.setValue('families.weather');
		expect(found()).toEqual(['weather-open-meteo']);

		await search.setValue('nothing like it');
		expect(wrapper.find('[data-test-id="config-plugins-empty"]').exists()).toBe(true);
	});

	it('opens a plugin beside the list and marks it', async (): Promise<void> => {
		const { wrapper, router } = await render({ name: RouteNames.CONFIG_PLUGINS });

		await wrapper.find('[data-item-id="notifications-slack"]').trigger('click');
		await flushPromises();

		expect(router.currentRoute.value).toMatchObject({ name: RouteNames.CONFIG_PLUGIN_EDIT, params: { plugin: 'notifications-slack' } });
		expect(wrapper.find('[data-test-id="edit-form"]').exists()).toBe(true);
		expect(wrapper.find('[data-item-id="notifications-slack"]').attributes('aria-current')).toBe('true');
	});

	it('keeps a changed form when its changes are kept, whether a plugin or a tab would replace it', async (): Promise<void> => {
		const { wrapper, router } = await render({ name: RouteNames.CONFIG_PLUGIN_EDIT, params: { plugin: 'notifications-slack' } });

		mocks.dirty.value = true;
		mocks.confirmDiscard.mockResolvedValue(false);

		await wrapper.find('[data-item-id="weather-open-meteo"]').trigger('click');
		await flushPromises();
		await wrapper.find('#tab-modules').trigger('click');
		await flushPromises();

		expect(mocks.confirmDiscard).toHaveBeenCalledTimes(2);
		expect(router.currentRoute.value.params.plugin).toBe('notifications-slack');
		expect(selectedTab(wrapper)).toBe('tab-plugins');

		mocks.confirmDiscard.mockResolvedValue(true);

		await wrapper.find('#tab-modules').trigger('click');
		await flushPromises();

		expect(router.currentRoute.value.name).toBe(RouteNames.CONFIG_MODULES);
		expect(selectedTab(wrapper)).toBe('tab-modules');
	});

	it('picks the plugin above its settings on tablet portrait', async (): Promise<void> => {
		mocks.size.value = 'tp';

		const { wrapper, router } = await render({ name: RouteNames.CONFIG_PLUGINS });

		expect(wrapper.find('[data-test-id="config-plugins-nav"]').exists()).toBe(false);

		wrapper.findComponent({ name: 'ElSelect' }).vm.$emit('update:modelValue', 'weather-open-meteo');
		await flushPromises();

		expect(router.currentRoute.value.params.plugin).toBe('weather-open-meteo');
		expect(wrapper.find('[data-test-id="edit-form"]').exists()).toBe(true);
	});

	it('shows the settings in place of the list on phone, and the closed plugin in view after it', async (): Promise<void> => {
		mocks.size.value = 'phone';

		const { wrapper, router } = await render({ name: RouteNames.CONFIG_PLUGIN_EDIT, params: { plugin: 'notifications-slack' } });

		expect(wrapper.find('[data-test-id="edit-form"]').exists()).toBe(true);
		expect(wrapper.find('[data-test-id="config-plugins-nav"]').exists()).toBe(false);
		// The form brings its own app bar
		expect(wrapper.find('[data-test-id="view-header"]').exists()).toBe(false);

		await router.push({ name: RouteNames.CONFIG_PLUGINS });
		await flushPromises();

		expect(wrapper.find('[data-test-id="edit-form"]').exists()).toBe(false);
		expect((vi.mocked(Element.prototype.scrollIntoView).mock.contexts.at(-1) as HTMLElement).dataset.itemId).toBe('notifications-slack');
	});

	it('reads how the plugins run again after a save, also one whose form was left before it ended', async (): Promise<void> => {
		const { router } = await render({ name: RouteNames.CONFIG_PLUGIN_EDIT, params: { plugin: 'devices-shelly-ng' } });

		mocks.fetchServices.mockClear();
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

		try {
			savingPlugins.push('devices-shelly-ng');
			await router.push({ name: RouteNames.CONFIG_PLUGINS });
			await nextTick();

			vi.advanceTimersByTime(1500);
			expect(mocks.fetchServices).not.toHaveBeenCalled();

			savingPlugins.length = 0;
			await nextTick();

			// The plugin gets time to start again with its new settings
			expect(mocks.fetchServices).not.toHaveBeenCalled();

			vi.advanceTimersByTime(1500);
			expect(mocks.fetchServices).toHaveBeenCalledTimes(1);
		} finally {
			vi.useRealTimers();
		}
	});

	it('still reads the states when the page is left while the plugin starts again, for the next visit', async (): Promise<void> => {
		const { wrapper } = await render({ name: RouteNames.CONFIG_PLUGINS });

		mocks.fetchServices.mockClear();
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

		try {
			savingPlugins.push('devices-shelly-ng');
			await nextTick();
			savingPlugins.length = 0;
			await nextTick();

			wrapper.unmount();
			vi.advanceTimersByTime(1500);

			expect(mocks.fetchServices).toHaveBeenCalledTimes(1);
		} finally {
			vi.useRealTimers();
		}
	});

	it('says when the states could not be read again, as the ones shown are old', async (): Promise<void> => {
		mocks.fetchServices.mockRejectedValueOnce(new Error('offline'));

		const { wrapper } = await render({ name: RouteNames.CONFIG_PLUGINS });

		expect(state(wrapper, 'devices-shelly-ng').exists()).toBe(true);
		expect(wrapper.find('[data-test-id="config-services-error"]').exists()).toBe(true);
	});

	it('says also when a read that a page left before had started fails', async (): Promise<void> => {
		const { wrapper } = await render({ name: RouteNames.CONFIG_PLUGINS });

		expect(wrapper.find('[data-test-id="config-services-error"]').exists()).toBe(false);

		// The store holds it, whoever asked for the read
		servicesFailed.value = true;
		await nextTick();

		expect(wrapper.find('[data-test-id="config-services-error"]').exists()).toBe(true);
	});

	it('waits for a read already under way, which may tell the state from before the save, and reads again', async (): Promise<void> => {
		await render({ name: RouteNames.CONFIG_PLUGINS });

		let finishFirst: () => void = () => {};

		mocks.fetchServices.mockClear();
		mocks.fetchServices.mockReturnValueOnce(new Promise<void>((resolve) => (finishFirst = resolve)));
		areServicesLoading.value = true;
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

		try {
			savingPlugins.push('devices-shelly-ng');
			await nextTick();
			savingPlugins.length = 0;
			await nextTick();
			vi.advanceTimersByTime(1500);
		} finally {
			vi.useRealTimers();
		}

		await flushPromises();
		expect(mocks.fetchServices).toHaveBeenCalledTimes(1);

		finishFirst();
		await flushPromises();
		expect(mocks.fetchServices).toHaveBeenCalledTimes(2);
	});

	it('says when the states of the plugins could not be read, and reads only them again', async (): Promise<void> => {
		mocks.servicesLoaded.value = false;
		mocks.fetchServices.mockRejectedValueOnce(new Error('offline'));

		const { wrapper } = await render({ name: RouteNames.CONFIG_PLUGINS });

		expect(wrapper.find('[data-test-id="config-load-error"]').exists()).toBe(false);

		await wrapper.find('[data-test-id="config-services-error"] button').trigger('click');
		await flushPromises();

		expect(mocks.fetchServices).toHaveBeenCalledTimes(2);
		expect(mocks.fetchConfigPlugins).toHaveBeenCalledTimes(1);
		expect(wrapper.find('[data-test-id="config-services-error"]').exists()).toBe(false);
	});

	it('says when the settings could not be read, and reads them again', async (): Promise<void> => {
		mocks.fetchExtensions.mockRejectedValueOnce(new Error('offline'));

		const { wrapper } = await render({ name: RouteNames.CONFIG_MODULES });

		const banner = wrapper.find('[data-test-id="config-load-error"]');

		expect(banner.exists()).toBe(true);

		await banner.find('button').trigger('click');
		await flushPromises();

		expect(mocks.fetchExtensions).toHaveBeenCalledTimes(2);
		expect(wrapper.find('[data-test-id="config-load-error"]').exists()).toBe(false);
	});
});
