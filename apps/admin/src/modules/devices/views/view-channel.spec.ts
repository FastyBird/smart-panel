/* eslint-disable vue/one-component-per-file -- stubs of the child components */
import type { Ref } from 'vue';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { flushPromises, shallowMount } from '@vue/test-utils';

import { RouteNames } from '../devices.constants';

import ViewChannel from './view-channel.vue';

const CHANNEL_ID = '00000000-0000-4000-8000-000000000003';

const mocks = vi.hoisted(() => ({
	route: { path: '/channel/00000000-0000-4000-8000-000000000003', name: 'channel', matched: [] as { name: string }[], meta: {} },
	routerReplace: vi.fn(),
	routerPush: vi.fn(),
	confirmDiscard: vi.fn(() => Promise.resolve(true)),
	validUuid: true,
	canAddProperty: true,
	removeChannel: vi.fn<() => Promise<boolean>>(() => Promise.resolve(true)),
	channel: null as unknown as Ref<{ id: string; name: string } | null>,
	warning: vi.fn(),
}));

vi.mock('vue-i18n', () => ({
	useI18n: () => ({ t: (key: string) => key }),
}));

vi.mock('vue-meta', () => ({
	useMeta: () => ({ meta: {} }),
}));

vi.mock('vue-router', () => ({
	useRoute: () => mocks.route,
	useRouter: () => ({
		// Resolves to the path of the channel page the view is on
		resolve: (to: { name: string }) => ({ path: to.name === RouteNames.CHANNEL ? mocks.route.path : `/other/${to.name}` }),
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
		StateView: defineComponent({
			name: 'StateView',
			props: { kind: { type: String, default: 'empty' }, headingLevel: { type: Number, default: 2 } },
			setup:
				(_, { slots }) =>
				() =>
					h('div', slots.action?.()),
		}),
		ViewError: stub,
		ViewHeader: defineComponent({
			name: 'ViewHeader',
			props: ['actions'],
			setup:
				(_, { slots }) =>
				() =>
					h('div', slots.default?.()),
		}),
		provideEditDrawer: (open: () => boolean) => ({ opened: open(), inDrawer: ref(true), mode: ref('drawer'), drawerSize: ref('640px') }),
		useFlashMessage: () => ({ success: vi.fn(), error: vi.fn(), warning: mocks.warning, info: vi.fn() }),
		useUuid: () => ({ validate: () => mocks.validUuid }),
	};
});

vi.mock('../components/components', async () => {
	const { defineComponent } = await import('vue');

	return {
		ChannelSummary: defineComponent({ name: 'ChannelSummary', template: '<div />' }),
		ListChannelsProperties: defineComponent({ name: 'ListChannelsProperties', template: '<div />' }),
		ListChannelsPropertiesAdjust: defineComponent({ name: 'ListChannelsPropertiesAdjust', template: '<div />' }),
	};
});

vi.mock('../composables/composables', async () => {
	const { ref } = await import('vue');

	return {
		channelIcon: () => 'mdi:chip',
		useChannel: () => ({
			channel: (mocks.channel = ref({ id: '00000000-0000-4000-8000-000000000003', name: 'Light' })),
			isLoading: ref(false),
			fetchChannel: vi.fn(() => Promise.resolve()),
		}),
		useChannelSpecification: () => ({ canAddAnotherProperty: ref(mocks.canAddProperty) }),
		useChannelsActions: () => ({ remove: mocks.removeChannel }),
		useChannelsPropertiesActions: () => ({ remove: vi.fn() }),
		useChannelsPropertiesDataSource: () => ({
			properties: ref([]),
			propertiesPaginated: ref([]),
			totalRows: ref(0),
			filters: ref({}),
			filtersActive: ref(false),
			sortBy: ref(undefined),
			sortDir: ref(null),
			paginateSize: ref(10),
			paginatePage: ref(1),
			areLoading: ref(false),
			loaded: ref(false),
			fetchProperties: vi.fn(() => Promise.resolve()),
			resetFilter: vi.fn(),
		}),
		useDiscardGuard: () => ({ confirmDiscard: mocks.confirmDiscard }),
	};
});

describe('ViewChannel', () => {
	afterEach(() => {
		mocks.validUuid = true;
		mocks.canAddProperty = true;
		vi.clearAllMocks();
	});

	it('asks about a changed form before it removes the channel', async () => {
		const wrapper = shallowMount(ViewChannel, { props: { id: CHANNEL_ID } });

		await flushPromises();

		const vm = wrapper.vm as unknown as { onChannelRemove: () => Promise<void>; showDrawer: boolean; remoteFormChanged: boolean };

		vm.showDrawer = true;
		vm.remoteFormChanged = true;
		mocks.confirmDiscard.mockResolvedValueOnce(false);

		await vm.onChannelRemove();

		expect(mocks.removeChannel).not.toHaveBeenCalled();
	});

	it.each([true, false])('leaves the page only once its channel is really removed: %s', async (removed) => {
		let answer: (removed: boolean) => void = () => {};

		mocks.removeChannel.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));

		const wrapper = shallowMount(ViewChannel, { props: { id: CHANNEL_ID } });

		await flushPromises();

		const channel = mocks.channel.value;

		void (wrapper.vm as unknown as { onChannelRemove: () => Promise<void> }).onChannelRemove();
		await flushPromises();

		// The store drops the channel at once
		mocks.channel.value = null;
		await flushPromises();

		expect(mocks.routerPush).not.toHaveBeenCalled();
		expect(mocks.routerReplace).not.toHaveBeenCalled();

		mocks.channel.value = removed ? null : channel;
		answer(removed);
		await flushPromises();

		expect(mocks.routerPush.mock.calls).toEqual(removed ? [[{ name: RouteNames.CHANNELS }]] : []);
		expect(mocks.warning).not.toHaveBeenCalled();
	});

	it('removes once at a time and stays on the page opened meanwhile', async () => {
		let answer: (removed: boolean) => void = () => {};

		mocks.removeChannel.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));

		const wrapper = shallowMount(ViewChannel, { props: { id: CHANNEL_ID } });

		await flushPromises();

		const vm = wrapper.vm as unknown as { onChannelRemove: () => Promise<void> };

		void vm.onChannelRemove();
		await flushPromises();
		await vm.onChannelRemove();

		expect(mocks.removeChannel).toHaveBeenCalledTimes(1);

		wrapper.unmount();
		answer(true);
		await flushPromises();

		expect(mocks.routerPush).not.toHaveBeenCalled();
	});

	it.each([true, false])('edits and removes the channel from the phone app bar, with a property left to add or not: %s', async (canAddProperty) => {
		mocks.canAddProperty = canAddProperty;

		const wrapper = shallowMount(ViewChannel, { props: { id: CHANNEL_ID } });

		await flushPromises();

		const [edit, more] = wrapper.findComponent({ name: 'ViewHeader' }).props('actions') as {
			label: string;
			menu?: { label: string; handler: () => void }[];
		}[];

		expect(edit?.label).toBe('devicesModule.buttons.edit.title');
		expect(more?.menu?.map((item) => item.label)).toEqual([
			...(canAddProperty ? ['devicesModule.buttons.addProperty.title'] : []),
			'devicesModule.buttons.remove.title',
		]);

		more?.menu?.at(-1)?.handler();
		await flushPromises();

		expect(mocks.removeChannel).toHaveBeenCalledWith(CHANNEL_ID);
	});

	// Not found hides the view header, and the channel route has no parent view, so the state is the page's only heading
	it('heads the not-found state with an h1 as no view header is left on the page', async () => {
		mocks.validUuid = false;

		const wrapper = shallowMount(ViewChannel, { props: { id: 'not-a-uuid' } });

		await flushPromises();

		const notFound = wrapper.findComponent({ name: 'StateView' });

		expect(notFound.props('kind')).toBe('not-found');
		expect(notFound.props('headingLevel')).toBe(1);
		expect(wrapper.findComponent({ name: 'ViewHeader' }).exists()).toBe(false);
	});

	// The property-list adjustment has no route of its own: on the base channel route it opens at once
	it('opens the property list adjustment from the channel page', async () => {
		const wrapper = shallowMount(ViewChannel, { props: { id: CHANNEL_ID } });

		await flushPromises();

		const vm = wrapper.vm as unknown as { onAdjustList: () => Promise<void>; showDrawer: boolean; adjustList: boolean };

		await vm.onAdjustList();

		expect(vm.showDrawer).toBe(true);
		expect(vm.adjustList).toBe(true);
		expect(mocks.confirmDiscard).not.toHaveBeenCalled();
		expect(mocks.routerReplace).not.toHaveBeenCalled();
	});
});
