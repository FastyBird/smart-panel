/* eslint-disable vue/one-component-per-file */
import { ref } from 'vue';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { flushPromises, shallowMount } from '@vue/test-utils';

import ViewSpacePlugin from './view-space-plugin.vue';

const mocks = vi.hoisted(() => ({
	fetchSpace: vi.fn(),
	routerPush: vi.fn(),
	routerReplace: vi.fn(),
	routerResolve: vi.fn((route) => route),
	route: {
		path: '/space/7a1bafdc-8c7d-4d5a-9e2a-4dfdc3c8253d/plugin/spaces-home-control/configure',
		name: 'plugin-configure',
		params: { id: '7a1bafdc-8c7d-4d5a-9e2a-4dfdc3c8253d' },
		matched: [{ name: 'space-plugin' }, { name: 'plugin-configure' }],
	},
	space: null as null | {
		id: string;
		name: string;
		description: string | null;
		icon: string | null;
		category: string | null;
		type: string;
		parentId: string | null;
		suggestionsEnabled: boolean;
	},
	fetching: false,
}));

vi.mock('vue-i18n', () => ({
	useI18n: () => ({
		t: (key: string) => key,
	}),
}));

vi.mock('vue-meta', () => ({
	useMeta: () => ({
		meta: {},
	}),
}));

vi.mock('vue-router', () => ({
	useRoute: () => mocks.route,
	useRouter: () => ({
		push: mocks.routerPush,
		replace: mocks.routerReplace,
		resolve: mocks.routerResolve,
	}),
}));

vi.mock('../../../common', async () => {
	const { defineComponent, h, ref: vueRef } = await import('vue');

	const StubComponent = defineComponent({
		props: {
			items: { type: Array, required: false, default: () => [] },
			message: { type: String, required: false, default: '' },
			buttonLabel: { type: String, required: false, default: '' },
			icon: { type: String, required: false, default: '' },
			heading: { type: String, required: false, default: '' },
			subHeading: { type: String, required: false, default: '' },
		},
		setup(_, { slots }) {
			return () => h('div', slots.default?.());
		},
	});

	return {
		AppBreadcrumbs: defineComponent({
			name: 'AppBreadcrumbs',
			props: {
				items: { type: Array, required: true },
			},
			template: '<div />',
		}),
		StateView: defineComponent({
			name: 'StateView',
			props: { kind: { type: String, required: true }, title: { type: String, required: true }, headingLevel: { type: Number, default: 2 } },
			template: '<div />',
		}),
		AppBarScope: StubComponent,
		ViewHeader: defineComponent({
			name: 'ViewHeader',
			props: { title: { type: String, required: true }, subtitle: { type: String, default: '' }, icon: { type: String, default: '' } },
			template: '<div />',
		}),
		useBreakpoints: () => ({
			isMDDevice: vueRef(false),
			isLGDevice: vueRef(false),
		}),
		useFlashMessage: () => ({
			error: vi.fn(),
			warning: vi.fn(),
		}),
	};
});

vi.mock('../composables', () => ({
	useSpace: () => ({
		space: ref(mocks.space),
		fetching: ref(mocks.fetching),
		fetchSpace: mocks.fetchSpace,
	}),
	useSpacesPlugins: () => ({
		options: ref([
			{ value: 'room', label: 'Room' },
			{ value: 'zone', label: 'Zone' },
		]),
	}),
}));

vi.mock('../spaces.constants', () => ({
	RouteNames: {
		SPACES: 'spaces',
		SPACE_PLUGIN: 'space-plugin',
	},
	getSpaceIcon: () => 'mdi:shape-outline',
}));

describe('ViewSpacePlugin', () => {
	beforeEach(() => {
		vi.clearAllMocks();

		mocks.space = null;
		mocks.fetching = false;
		mocks.fetchSpace.mockResolvedValue(undefined);
		mocks.route = {
			path: '/space/7a1bafdc-8c7d-4d5a-9e2a-4dfdc3c8253d/plugin/spaces-home-control/configure',
			name: 'plugin-configure',
			params: { id: '7a1bafdc-8c7d-4d5a-9e2a-4dfdc3c8253d' },
			matched: [{ name: 'space-plugin' }, { name: 'plugin-configure' }],
		};
	});

	it('renders not-found fallback when plugin space lookup fails', async () => {
		mocks.fetchSpace.mockRejectedValue(new Error('Not found'));

		const wrapper = shallowMount(ViewSpacePlugin, {
			props: {
				id: '7a1bafdc-8c7d-4d5a-9e2a-4dfdc3c8253d',
			},
			global: {
				stubs: {
					RouterView: true,
					teleport: true,
				},
			},
		});

		await flushPromises();

		// The view header is hidden and the route has no parent view, so the state heads the page
		expect(wrapper.findComponent({ name: 'StateView' }).props()).toMatchObject({
			kind: 'not-found',
			title: 'spacesModule.messages.notFound',
			headingLevel: 1,
		});
		expect(wrapper.find('[data-test-id="space-plugin-route"]').exists()).toBe(false);
	});

	it('resolves detail breadcrumb to parent plugin route from nested child routes', () => {
		mocks.space = {
			id: '7a1bafdc-8c7d-4d5a-9e2a-4dfdc3c8253d',
			name: 'Kitchen',
			description: null,
			icon: null,
			category: null,
			type: 'room',
			parentId: null,
			suggestionsEnabled: false,
		};
		mocks.route = {
			path: '/space/7a1bafdc-8c7d-4d5a-9e2a-4dfdc3c8253d/plugin/spaces-home-control/configure/edit',
			name: 'plugin-edit',
			params: { id: '7a1bafdc-8c7d-4d5a-9e2a-4dfdc3c8253d' },
			matched: [{ name: 'space-plugin' }, { name: 'plugin-configure' }, { name: 'plugin-edit' }],
		};

		const wrapper = shallowMount(ViewSpacePlugin, {
			props: {
				id: '7a1bafdc-8c7d-4d5a-9e2a-4dfdc3c8253d',
			},
			global: {
				stubs: {
					RouterView: true,
					teleport: true,
				},
			},
		});

		const breadcrumbs = wrapper.findComponent({ name: 'AppBreadcrumbs' }).props('items');

		expect(breadcrumbs).toEqual([
			{
				label: 'spacesModule.breadcrumbs.spaces.list',
				route: { name: 'spaces' },
			},
			{
				label: 'spacesModule.breadcrumbs.spaces.detail',
				route: {
					name: 'plugin-configure',
					params: { id: '7a1bafdc-8c7d-4d5a-9e2a-4dfdc3c8253d' },
				},
			},
		]);
	});

	it('resolves detail breadcrumb to current plugin child route from configure routes', () => {
		mocks.space = {
			id: '7a1bafdc-8c7d-4d5a-9e2a-4dfdc3c8253d',
			name: 'Kitchen',
			description: null,
			icon: null,
			category: null,
			type: 'room',
			parentId: null,
			suggestionsEnabled: false,
		};

		const wrapper = shallowMount(ViewSpacePlugin, {
			props: {
				id: '7a1bafdc-8c7d-4d5a-9e2a-4dfdc3c8253d',
			},
			global: {
				stubs: {
					RouterView: true,
					teleport: true,
				},
			},
		});

		const breadcrumbs = wrapper.findComponent({ name: 'AppBreadcrumbs' }).props('items');

		expect(breadcrumbs).toEqual([
			{
				label: 'spacesModule.breadcrumbs.spaces.list',
				route: { name: 'spaces' },
			},
			{
				label: 'spacesModule.breadcrumbs.spaces.detail',
				route: {
					name: 'plugin-configure',
					params: { id: '7a1bafdc-8c7d-4d5a-9e2a-4dfdc3c8253d' },
				},
			},
		]);
	});

	it('says what the page is for and which kind of space it configures', () => {
		mocks.space = {
			id: '7a1bafdc-8c7d-4d5a-9e2a-4dfdc3c8253d',
			name: 'Kitchen',
			description: null,
			icon: null,
			category: null,
			type: 'room',
			parentId: null,
			suggestionsEnabled: false,
		};

		const wrapper = shallowMount(ViewSpacePlugin, {
			props: { id: '7a1bafdc-8c7d-4d5a-9e2a-4dfdc3c8253d' },
			global: { stubs: { RouterView: true, teleport: true } },
		});

		expect(wrapper.findComponent({ name: 'ViewHeader' }).props()).toMatchObject({
			title: 'spacesModule.headings.configure',
			subtitle: 'Room · spacesModule.subHeadings.configure',
		});
	});
});
