/* eslint-disable vue/one-component-per-file */
import { defineComponent, h, onMounted, ref } from 'vue';
import { type Router, RouterView, createMemoryHistory, createRouter } from 'vue-router';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';

import { RouteNames } from '../scenes.constants';

import ViewScenes from './view-scenes.vue';

const run = vi.fn();

vi.mock('vue-i18n', () => ({
	useI18n: () => ({ t: (key: string) => key }),
}));

vi.mock('vue-meta', () => ({
	useMeta: vi.fn(),
}));

vi.mock('element-plus', () => ({
	ElButton: { name: 'ElButton', template: '<button><slot /></button>' },
	ElMessageBox: { confirm: vi.fn() },
}));

vi.mock('@iconify/vue', () => ({
	Icon: { name: 'Icon', template: '<i />' },
}));

vi.mock('../../../common', () => ({
	AppBreadcrumbs: { name: 'AppBreadcrumbs', template: '<div />' },
	ViewHeader: { name: 'ViewHeader', template: '<div />' },
	useFlashMessage: () => ({ success: vi.fn(), error: vi.fn() }),
}));

vi.mock('../../spaces/composables', () => ({
	useSpaces: () => ({ spaces: ref([]), fetchSpaces: vi.fn().mockResolvedValue(undefined) }),
}));

vi.mock('../composables/composables', () => ({
	useScenes: () => ({ removeScene: vi.fn() }),
	useSceneRun: () => ({ running: ref([]), run }),
	useScenesActions: () => ({ bulkRemove: vi.fn(), bulkEnable: vi.fn(), bulkDisable: vi.fn() }),
	useScenesDataSource: () => ({
		fetchScenes: vi.fn().mockResolvedValue(undefined),
		scenes: ref([{ id: 'scene-a', name: 'Scene A' }]),
		scenesPaginated: ref([]),
		totalRows: ref(0),
		filters: ref({}),
		filtersActive: ref(false),
		sortBy: ref(undefined),
		sortDir: ref(null),
		paginateSize: ref(10),
		paginatePage: ref(1),
		areLoading: ref(false),
		resetFilter: vi.fn(),
	}),
}));

vi.mock('../components/components', () => ({
	ListScenes: { name: 'ListScenes', emits: ['edit', 'trigger'], template: '<div />' },
}));

// The routed editor: counts its mounts, so a test can tell a fresh one from a reused one
const mounted = vi.fn();

const RoutedForm = defineComponent({
	name: 'RoutedForm',
	setup() {
		onMounted(() => mounted());

		return (): ReturnType<typeof h> => h('form');
	},
});

const makeRouter = (): Router =>
	createRouter({
		history: createMemoryHistory(),
		routes: [
			{
				path: '/scenes',
				name: RouteNames.SCENES,
				component: ViewScenes,
				children: [
					{ path: 'add', name: RouteNames.SCENES_ADD, component: RoutedForm },
					{ path: ':id', name: RouteNames.SCENES_EDIT, component: RoutedForm },
				],
			},
		],
	});

const mountAt = async (path: string) => {
	const router = makeRouter();

	await router.push(path);

	const wrapper = mount(defineComponent({ render: () => h(RouterView) }), { global: { plugins: [router] } });

	await flushPromises();

	return { wrapper, router };
};

enableAutoUnmount(afterEach);

describe('ViewScenes', () => {
	beforeEach(() => {
		mounted.mockReset();
		run.mockReset();
	});

	it('runs the scene of the row', async () => {
		const { wrapper } = await mountAt('/scenes');

		wrapper.findComponent({ name: 'ListScenes' }).vm.$emit('trigger', 'scene-a');

		expect(run).toHaveBeenCalledWith({ id: 'scene-a', name: 'Scene A' });
	});

	it('opens a scene on a page of its own in place of the list', async () => {
		const { wrapper, router } = await mountAt('/scenes');

		wrapper.findComponent({ name: 'ListScenes' }).vm.$emit('edit', 'scene-a');
		await flushPromises();

		expect(router.currentRoute.value.name).toBe(RouteNames.SCENES_EDIT);
		expect(wrapper.findComponent(RoutedForm).exists()).toBe(true);
		expect(wrapper.findComponent({ name: 'ListScenes' }).exists()).toBe(false);
	});

	it('mounts a new editor for another scene', async () => {
		const { router } = await mountAt('/scenes/scene-a');

		await router.push('/scenes/scene-b');
		await flushPromises();

		expect(mounted).toHaveBeenCalledTimes(2);
	});
});
