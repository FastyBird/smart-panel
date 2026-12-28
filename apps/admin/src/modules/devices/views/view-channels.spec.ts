/* eslint-disable vue/one-component-per-file -- stubs of the child components */
import { describe, expect, it, vi } from 'vitest';

import { flushPromises, mount } from '@vue/test-utils';

import { RouteNames } from '../devices.constants';
import { channelsStoreKey, devicesStoreKey } from '../store/keys';

import ViewChannels from './view-channels.vue';

const mocks = vi.hoisted(() => ({
	route: { path: '/channels', name: 'channels', matched: [] as { name: string }[], meta: {} },
	routerReplace: vi.fn(),
	routerPush: vi.fn(),
	confirmDiscard: vi.fn(() => Promise.resolve(true)),
	fetchDevices: vi.fn(() => Promise.resolve()),
	leaveGuard: (): Promise<boolean> => Promise.resolve(true),
	channels: [
		{ id: 'channel-1', device: 'device-1', category: 'light', draft: false },
		{ id: 'channel-2', device: 'device-1', category: 'switcher', draft: false },
		{ id: 'channel-3', device: 'device-2', category: 'light', draft: false },
	],
}));

vi.mock('vue-i18n', () => ({
	useI18n: () => ({ t: (key: string, params?: Record<string, unknown>) => (params ? `${key} ${Object.values(params).join(' ')}` : key) }),
}));

vi.mock('vue-meta', () => ({
	useMeta: () => ({}),
}));

vi.mock('vue-router', () => ({
	onBeforeRouteLeave: (guard: () => Promise<boolean>) => (mocks.leaveGuard = guard),
	useRoute: () => mocks.route,
	useRouter: () => ({
		// Resolves to the path of the base route the page is on
		resolve: (to: { name: string }) => ({ path: to.name === RouteNames.CHANNELS ? '/channels' : `/other/${to.name}` }),
		replace: mocks.routerReplace,
		push: mocks.routerPush,
	}),
}));

vi.mock('../../../common', async () => {
	const { defineComponent, h, ref } = await import('vue');

	const stub = defineComponent({
		setup:
			(_, { slots }) =>
			() =>
				h('div', slots.default?.()),
	});

	return {
		AppBreadcrumbs: stub,
		EditDrawerLayout: stub,
		ViewError: stub,
		ViewHeader: defineComponent({ name: 'ViewHeader', props: ['subtitle', 'actions'], template: '<div />' }),
		injectStoresManager: () => ({
			getStore: (key: symbol) => ({
				fetch: mocks.fetchDevices,
				findAll: () =>
					key === channelsStoreKey
						? mocks.channels
						: key === devicesStoreKey
							? [{ id: 'device-1', name: 'Lamp', draft: false, hidden: true }]
							: [
									{ id: 'property-1', channel: 'channel-1' },
									{ id: 'property-2', channel: 'channel-1' },
									{ id: 'property-3', channel: 'channel-3' },
								],
			}),
		}),
		provideEditDrawer: (open: () => boolean) => ({ opened: open(), inDrawer: ref(true), mode: ref('drawer'), drawerSize: ref('640px') }),
	};
});

vi.mock('../components/components', async () => {
	const { defineComponent } = await import('vue');

	return {
		ListChannels: defineComponent({
			name: 'ListChannels',
			props: ['devices', 'propertiesCount', 'categories'],
			template: '<div />',
		}),
	};
});

vi.mock('../composables/composables', async () => {
	const { ref } = await import('vue');

	return {
		useChannelsActions: () => ({ remove: vi.fn() }),
		useChannelsDataSource: () => ({
			fetchChannels: vi.fn(() => Promise.resolve()),
			channels: ref([]),
			channelsPaginated: ref([]),
			totalRows: ref(0),
			filters: ref({ devices: [], categories: ['valve'] }),
			filtersActive: ref(false),
			sortBy: ref(undefined),
			sortDir: ref(null),
			paginateSize: ref(10),
			paginatePage: ref(1),
			areLoading: ref(false),
			resetFilter: vi.fn(),
		}),
		useDiscardGuard: () => ({ confirmDiscard: mocks.confirmDiscard }),
	};
});

const render = async () => {
	const wrapper = mount(ViewChannels, { global: { stubs: { RouterView: true } } });

	await flushPromises();

	return wrapper;
};

describe('ViewChannels', () => {
	it('gives the list the devices, the number of properties and the categories in use', async () => {
		const list = (await render()).findComponent({ name: 'ListChannels' });

		// A hidden device too: its channels are listed, so they say whose they are
		expect(list.props('devices')).toEqual([expect.objectContaining({ id: 'device-1', hidden: true })]);
		expect(list.props('propertiesCount')).toEqual({ 'channel-1': 2, 'channel-3': 1 });
		// The category filtered by stays an option even when no channel has it any more
		expect(list.props('categories')).toEqual(['light', 'switcher', 'valve']);
	});

	it('says how many channels are on how many devices', async () => {
		const subtitle = (await render()).findComponent({ name: 'ViewHeader' }).props('subtitle') as string;

		expect(subtitle).toContain('countChannels 3');
		expect(subtitle).toContain('countDevices 2');
	});

	it('stays usable when the devices cannot be read, says so and reads them again', async () => {
		mocks.fetchDevices.mockRejectedValueOnce(new Error('unreachable'));

		const wrapper = await render();

		expect(wrapper.findComponent({ name: 'ListChannels' }).exists()).toBe(true);

		await wrapper.get('[data-test-id="channels-devices-error"] button').trigger('click');
		await flushPromises();

		expect(wrapper.find('[data-test-id="channels-devices-error"]').exists()).toBe(false);
	});

	it('asks before a link out of the list drops a changed form', async () => {
		const wrapper = await render();
		const vm = wrapper.vm as unknown as { showDrawer: boolean; remoteFormChanged: boolean };

		vm.showDrawer = true;

		expect(await mocks.leaveGuard()).toBe(true);
		expect(mocks.confirmDiscard).not.toHaveBeenCalled();

		vm.remoteFormChanged = true;
		mocks.confirmDiscard.mockResolvedValueOnce(false);

		expect(await mocks.leaveGuard()).toBe(false);
	});
});
