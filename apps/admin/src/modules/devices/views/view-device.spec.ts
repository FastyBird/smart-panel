/* eslint-disable vue/one-component-per-file */
import { type App, type Component, defineComponent, h, nextTick, ref } from 'vue';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { flushPromises, shallowMount } from '@vue/test-utils';

import type { IPluginOptions } from '../../../app.types';
import { PluginsManager } from '../../../common/services/plugins';
import { DEVICES_VIRTUAL_TYPE } from '../../../plugins/devices-virtual/devices-virtual.constants';
import DevicesVirtualPlugin from '../../../plugins/devices-virtual/devices-virtual.plugin';
import { displayRegistrationRoute } from '../../displays/display-hardware';
import { RouteNames } from '../devices.constants';
import type { IDevice } from '../store/devices.store.types';

import ViewDevice from './view-device.vue';

const mocks = vi.hoisted(() => ({
	device: undefined as unknown as { value: IDevice | null },
	fetch: vi.fn(),
	tab: 'plugin:virtual',
	pluginsManager: undefined as unknown as PluginsManager,
	sections: [] as unknown[],
	push: vi.fn(),
	confirmDiscard: vi.fn(() => Promise.resolve(true)),
	issues: [] as unknown[],
	controls: [] as unknown[],
	canAddAnotherChannel: false,
}));

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));
vi.mock('vue-meta', () => ({ useMeta: () => ({ meta: {} }) }));
vi.mock('vue-router', () => ({
	useRoute: () => ({ name: RouteNames.DEVICE, path: '/devices/test', matched: [], query: { tab: mocks.tab } }),
	useRouter: () => ({ push: mocks.push, replace: vi.fn(), resolve: vi.fn((route) => route) }),
}));

vi.mock('../../../common', async () => {
	const { defineComponent, h, ref: vueRef } = await import('vue');
	const stub = defineComponent({
		setup:
			(_, { slots }) =>
			() =>
				h('div', slots.default?.()),
	});
	return {
		injectPluginsManager: () => mocks.pluginsManager,
		AppBreadcrumbs: stub,
		StateView: defineComponent({
			name: 'StateView',
			props: {
				kind: { type: String, default: 'empty' },
				title: { type: String, default: '' },
				description: { type: String, default: '' },
				headingLevel: { type: Number, default: 2 },
			},
			setup:
				(_, { slots }) =>
				() =>
					h('div', slots.action?.()),
		}),
		StatusTag: stub,
		ViewError: stub,
		EditDrawerLayout: stub,
		ViewHeader: defineComponent({
			name: 'ViewHeader',
			props: { actions: { type: Array, default: () => [] } },
			setup:
				(_, { slots }) =>
				() =>
					h('div', { 'data-test-id': 'view-header' }, slots.actions?.()),
		}),
		// Reads its getter at once, as the real provider does, so a getter declared too late fails the mount
		provideEditDrawer: (open: () => boolean) => ({ opened: open(), inDrawer: vueRef(false), mode: vueRef('page'), drawerSize: vueRef('640px') }),
		useFlashMessage: () => ({ error: vi.fn(), warning: vi.fn(), info: vi.fn() }),
		useUuid: () => ({ validate: () => true }),
	};
});

vi.mock('../components/components', async () => {
	const { defineComponent } = await import('vue');
	const stub = defineComponent({ template: '<div />' });
	return {
		ChannelDetail: stub,
		DeviceDetail: defineComponent({ name: 'DeviceDetail', template: '<div />' }),
		DeviceLiveState: defineComponent({ name: 'DeviceLiveState', template: '<div />' }),
		DeviceRecentActivity: defineComponent({ name: 'DeviceRecentActivity', template: '<div />' }),
		DeviceUsage: defineComponent({ name: 'DeviceUsage', template: '<div />' }),
		DeviceLogs: stub,
		DeviceProperties: defineComponent({ name: 'DeviceProperties', props: { channels: { type: Array, default: () => [] } }, template: '<div />' }),
	};
});
vi.mock('../../../plugins/devices-virtual/components/virtual-device-sources.vue', async () => {
	const { defineComponent } = await import('vue');
	return { default: defineComponent({ name: 'VirtualDeviceSources', props: { device: { type: Object, required: true } }, template: '<div />' }) };
});
vi.mock('../index', async () => ({
	DEVICES_MODULE_NAME: 'devices-module',
	RouteNames: { DEVICES: 'devices_module-devices' },
	...(await import('../schemas/devices.schemas')),
	...(await import('../store/devices.store.schemas')),
	...(await import('../store/channels.store.schemas')),
	...(await import('../store/channels.properties.store.schemas')),
}));
vi.mock('../../../plugins/devices-virtual/components/components', async () => {
	const { defineComponent } = await import('vue');
	const stub = defineComponent({ template: '<div />' });
	return { VirtualDeviceAddForm: stub, VirtualDeviceEditForm: stub };
});
vi.mock('../../config', () => ({ useConfigPlugins: () => ({ enabled: () => false }) }));
vi.mock('../devices.mapping', () => ({ deviceChannelsSpecificationOrder: {} }));
vi.mock('../composables/composables', async () => ({
	useDiscardGuard: () => ({ confirmDiscard: mocks.confirmDiscard }),
	useDevicesPlugins: (await import('../composables/useDevicesPlugins')).useDevicesPlugins,
	useDeviceCategorySections: () => ref(mocks.sections),
	useDevice: () => ({ device: mocks.device, isLoading: ref(false), fetchDevice: mocks.fetch }),
	useDeviceValidation: () => ({ issues: ref(mocks.issues), fetchValidation: mocks.fetch }),
	useDeviceLogs: () => ({
		alertCount: ref(0),
		hasAlerts: ref(false),
		fetchLogs: mocks.fetch,
		live: ref(false),
		logs: ref([]),
		loaded: ref(true),
		failed: ref(false),
		hasMore: ref(false),
		isLoading: ref(false),
	}),
	useDeviceSpecification: () => ({ canAddAnotherChannel: ref(mocks.canAddAnotherChannel) }),
	useChannels: () => ({ channels: ref([]), fetchChannels: mocks.fetch }),
	useDeviceControls: () => ({ controls: ref(mocks.controls), fetchControls: mocks.fetch }),
	useChannelsActions: () => ({ remove: vi.fn() }),
	useChannelsPropertiesActions: () => ({ remove: vi.fn() }),
}));

const device = (type: string, id = 'device-id'): IDevice => ({ id, type, name: 'Device', category: 'lighting' }) as IDevice;
const mountView = (stubs: Record<string, Component | boolean> = {}) =>
	shallowMount(ViewDevice, { props: { id: 'device-id' }, global: { renderStubDefaultSlot: true, stubs } });

// Renders its trigger and its menu, so the header's more menu can be read
const DropdownStub = defineComponent({
	name: 'ElDropdown',
	setup:
		(_, { slots }) =>
		() =>
			h('div', [slots.default?.(), slots.dropdown?.()]),
});

describe('ViewDevice plugin detail section mount gate', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.fetch.mockResolvedValue(undefined);
		mocks.tab = 'plugin:virtual';
		mocks.pluginsManager = new PluginsManager();
		DevicesVirtualPlugin.install(
			{} as App,
			{
				i18n: { global: { getLocaleMessage: () => ({}), setLocaleMessage: vi.fn() } },
				router: { getRoutes: () => [] },
			} as unknown as IPluginOptions
		);
		mocks.device = ref<IDevice | null>(device(DEVICES_VIRTUAL_TYPE));
		mocks.sections = [];
		mocks.issues = [];
		mocks.controls = [];
		mocks.canAddAnotherChannel = false;
	});

	it('mounts the virtual sources section for an existing virtual device even with the plugin disabled', async () => {
		const wrapper = mountView();
		await flushPromises();
		const section = wrapper.findComponent({ name: 'VirtualDeviceSources' });
		expect(section.exists()).toBe(true);
		expect(section.props('device')).toEqual(mocks.device.value);
	});

	it.each(['devices-shelly-ng', 'devices-home-assistant'])('does not mount virtual sources for %s', async (type) => {
		mocks.device.value = device(type);
		const wrapper = mountView();
		await flushPromises();
		expect(wrapper.findComponent({ name: 'VirtualDeviceSources' }).exists()).toBe(false);
		expect(wrapper.findComponent({ name: 'DeviceDetail' }).exists()).toBe(true);
	});

	it('renders an arbitrary plugin section using its device-type metadata', async () => {
		const registered = mocks.pluginsManager.getPlugins()[0]!;
		mocks.pluginsManager.addPlugin(Symbol('custom-detail'), {
			...registered,
			type: 'custom-plugin',
			elements: [
				{
					type: 'custom-device',
					components: {
						deviceDetailTabs: [
							{ id: 'custom', label: 'Custom', icon: 'mdi:test', component: defineComponent({ name: 'CustomDetailSection', template: '<div />' }) },
						],
					},
				},
			],
		});
		mocks.device.value = device('custom-device');
		mocks.tab = 'plugin:custom';
		const wrapper = mountView();
		await flushPromises();
		expect(wrapper.findComponent({ name: 'CustomDetailSection' }).exists()).toBe(true);
		expect(wrapper.findComponent({ name: 'VirtualDeviceSources' }).exists()).toBe(false);
	});

	// Not found hides the view header, and the device route has no parent view, so the state is the page's only heading
	it('heads the not-found state with an h1 as no view header is left on the page', async () => {
		mocks.device.value = null;
		const wrapper = mountView();
		await flushPromises();
		const notFound = wrapper.findAllComponents({ name: 'StateView' }).find((view) => view.props('kind') === 'not-found');
		expect(notFound?.props('headingLevel')).toBe(1);
		expect(wrapper.findComponent({ name: 'ViewHeader' }).exists()).toBe(false);
	});

	// `sortedChannels` is always an array: an empty one must still show the empty state and its Add channel
	it('shows the empty state with Add channel for a device without channels', async () => {
		mocks.tab = 'channels';
		const wrapper = mountView();
		await flushPromises();
		const empty = wrapper.findAllComponents({ name: 'StateView' }).find((view) => view.props('title') === 'devicesModule.texts.devices.noChannels');
		expect(empty?.props('kind')).toBe('empty');
		expect(wrapper.findComponent({ name: 'ElSpace' }).exists()).toBe(false);
	});

	it('has the Overview, Channels with its count, Properties and Logs tabs, then the plugin tabs', async () => {
		mocks.tab = 'overview';
		const wrapper = mountView();
		await flushPromises();
		expect(wrapper.findAllComponents({ name: 'ElTabPane' }).map((pane) => pane.props('name'))).toEqual([
			'overview',
			'channels',
			'properties',
			'logs',
			'plugin:virtual',
		]);
		expect(wrapper.findComponent({ name: 'DeviceProperties' }).exists()).toBe(true);
	});

	it('lands an old link to the validation tab on the overview', async () => {
		mocks.tab = 'validation';
		const wrapper = mountView();
		await flushPromises();
		expect(wrapper.findComponent({ name: 'ElTabs' }).props('modelValue')).toBe('overview');
	});

	it('heads the overview with the validation issues while there are any', async () => {
		mocks.tab = 'overview';
		mocks.issues = [{ type: 'missing_channel', severity: 'error', message: 'Missing channel' }];
		const wrapper = mountView({ ElTable: defineComponent({ template: '<div data-test-id="validation-table" />' }) });
		await flushPromises();
		expect(wrapper.find('[data-test-id="device-validation"]').exists()).toBe(true);
	});

	it('shows the values, the usage and the activity of the device in the overview', async () => {
		mocks.tab = 'overview';
		const wrapper = mountView();
		await flushPromises();
		expect(wrapper.find('[data-test-id="device-validation"]').exists()).toBe(false);
		expect(['DeviceLiveState', 'DeviceUsage', 'DeviceRecentActivity'].map((name) => wrapper.findAllComponents({ name }).length)).toEqual([1, 1, 1]);
	});

	it('puts a labelled Edit and one more menu with Add channel, Control and the controls in the header', async () => {
		mocks.canAddAnotherChannel = true;
		mocks.controls = [{ id: 'control-1', name: 'reboot' }];
		const wrapper = mountView({ ViewHeader: false, ElDropdown: DropdownStub });
		await flushPromises();
		const header = wrapper.get('[data-test-id="view-header"]');
		expect(header.find('[data-test-id="device-edit"]').exists()).toBe(true);
		expect(header.find('[data-test-id="device-more"]').exists()).toBe(true);
		expect(header.find('[data-test-id="device-more-add-channel"]').exists()).toBe(true);
		expect(header.find('[data-test-id="device-more-control"]').exists()).toBe(true);
		expect(header.text()).toContain('reboot');
	});

	// The phone app bar shows only the actions and hides the header slot, so Control, which lived only in the slot's
	// more menu, could not be reached on phone
	it('keeps Add channel and Control reachable from the phone app bar', async () => {
		mocks.canAddAnotherChannel = true;
		const wrapper = mountView({ ViewHeader: false });
		await flushPromises();
		const actions = wrapper.findComponent({ name: 'ViewHeader' }).props('actions') as { label: string; menu?: { label: string }[] }[];
		expect(actions.length).toBeLessThanOrEqual(2);
		expect(actions.map((action) => action.label)).toEqual(['devicesModule.buttons.edit.title', 'devicesModule.buttons.more.title']);
		expect(actions[1]?.menu?.map((item) => item.label)).toEqual(['devicesModule.buttons.addChannel.title', 'devicesModule.buttons.control.title']);
	});

	it('leaves Add channel out of the phone menu when the device takes no more channels', async () => {
		const wrapper = mountView({ ViewHeader: false });
		await flushPromises();
		const actions = wrapper.findComponent({ name: 'ViewHeader' }).props('actions') as { label: string; menu?: { label: string }[] }[];
		expect(actions[1]?.menu?.map((item) => item.label)).toEqual(['devicesModule.buttons.control.title']);
	});

	it('renders the shared detail card and tabs when the device plugin is absent', async () => {
		mocks.pluginsManager = new PluginsManager();
		const wrapper = mountView();
		await flushPromises();
		expect(wrapper.findComponent({ name: 'VirtualDeviceSources' }).exists()).toBe(false);
		expect(wrapper.findComponent({ name: 'DeviceDetail' }).exists()).toBe(true);
		expect(wrapper.findComponent({ name: 'ElTabs' }).exists()).toBe(true);
	});

	it('unmounts the virtual section when the reactive device is replaced by a physical device', async () => {
		const wrapper = mountView();
		await flushPromises();
		expect(wrapper.findComponent({ name: 'VirtualDeviceSources' }).exists()).toBe(true);
		mocks.device.value = device('devices-shelly-ng');
		await nextTick();
		expect(wrapper.findComponent({ name: 'VirtualDeviceSources' }).exists()).toBe(false);
	});
	it('keeps plugin content out of the shared overview until its tab is selected', async () => {
		mocks.tab = 'overview';
		const wrapper = mountView();
		await flushPromises();
		expect(wrapper.findComponent({ name: 'VirtualDeviceSources' }).exists()).toBe(false);
		expect(wrapper.findComponent({ name: 'DeviceDetail' }).exists()).toBe(true);
	});

	it.each([
		['overview', true],
		['logs', false],
	])('tells the category sections whether the overview tab is active (%s)', async (tab, active) => {
		const CategorySection = defineComponent({
			name: 'CategorySection',
			props: { device: { type: Object, required: true }, active: Boolean },
			template: '<div />',
		});

		mocks.sections = [{ id: 'camera', categories: ['lighting'], component: CategorySection }];
		mocks.tab = tab;

		const wrapper = mountView();
		await flushPromises();

		const section = wrapper.findComponent({ name: 'CategorySection' });

		expect(section.exists()).toBe(true);
		expect(section.props('active')).toBe(active);
	});

	it('keeps only the registration link on desktop and phone for a managed display', async () => {
		mocks.tab = 'overview';
		mocks.device.value = { ...device('devices-display'), identifier: 'registration' };
		mocks.sections = [
			{
				id: 'registered-display',
				component: defineComponent({ template: '<div />' }),
				link: {
					label: 'openDisplay',
					icon: 'mdi:monitor',
					to: displayRegistrationRoute,
				},
			},
		];
		const wrapper = mountView({ ViewHeader: false, ElDropdown: DropdownStub });
		await flushPromises();
		expect(wrapper.find('[data-test-id="device-edit"]').exists()).toBe(false);
		expect(wrapper.find('[data-test-id="device-more"]').exists()).toBe(false);
		expect(wrapper.find('[data-test-id="device-add-channel"]').exists()).toBe(false);
		expect(wrapper.findComponent({ name: 'DeviceLiveState' }).exists()).toBe(false);
		expect(wrapper.getComponent({ name: 'ViewHeader' }).props('actions')).toEqual([expect.objectContaining({ label: 'openDisplay' })]);
		await wrapper.get('[data-test-id="device-section-link"]').trigger('click');
		expect(mocks.push).toHaveBeenCalledWith({ name: 'displays_module-display', params: { id: 'registration' } });
	});

	it('links the page of the module that adds a category section', async () => {
		const to = (device: IDevice) => ({ name: 'cameras', query: { camera: device.id } });

		mocks.sections = [
			{ id: 'camera', categories: ['lighting'], component: defineComponent({ template: '<div />' }), link: { label: 'open', icon: 'mdi:cctv', to } },
		];

		const wrapper = mountView({ ViewHeader: false });
		await flushPromises();

		const actions = wrapper.findComponent({ name: 'ViewHeader' }).props('actions') as { menu?: { label: string }[] }[];

		expect(actions[1].menu?.[0].label).toBe('open');

		await wrapper.find('[data-test-id="device-section-link"]').trigger('click');

		expect(mocks.push).toHaveBeenCalledWith({ name: 'cameras', query: { camera: 'device-id' } });
	});

	it('asks before the link of a category section leaves a changed form', async () => {
		mocks.push.mockClear();
		mocks.sections = [
			{
				id: 'camera',
				categories: ['lighting'],
				component: defineComponent({ template: '<div />' }),
				link: { label: 'open', icon: 'mdi:cctv', to: () => ({ name: 'cameras' }) },
			},
		];

		const wrapper = mountView({ ViewHeader: false });
		await flushPromises();
		Object.assign(wrapper.vm, { showDrawer: true, remoteFormChanged: true });

		const actions = wrapper.findComponent({ name: 'ViewHeader' }).props('actions') as { menu?: { handler: () => void }[] }[];

		mocks.confirmDiscard.mockResolvedValueOnce(false).mockResolvedValueOnce(false);
		await wrapper.find('[data-test-id="device-section-link"]').trigger('click');
		actions[1].menu?.[0].handler();
		await flushPromises();

		expect(mocks.confirmDiscard).toHaveBeenCalledTimes(2);
		expect(mocks.push).not.toHaveBeenCalled();

		await wrapper.find('[data-test-id="device-section-link"]').trigger('click');
		await flushPromises();

		expect(mocks.push).toHaveBeenCalledWith({ name: 'cameras' });
	});

	it('leaves the link out when the module has no page for the device', async () => {
		mocks.sections = [
			{
				id: 'camera',
				categories: ['lighting'],
				component: defineComponent({ template: '<div />' }),
				link: { label: 'open', icon: 'mdi:cctv', to: () => null },
			},
		];

		const wrapper = mountView({ ViewHeader: false });
		await flushPromises();

		expect(wrapper.find('[data-test-id="device-section-link"]').exists()).toBe(false);
	});
});
