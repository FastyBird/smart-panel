import { type Component, computed, defineComponent, h, onMounted, ref } from 'vue';
import { createRouter, createWebHistory } from 'vue-router';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { flushPromises, mount } from '@vue/test-utils';

import { RouteNames } from '../../app.constants';
import type { SizeClass } from '../composables/types';
import { useAppBarHost } from '../composables/useAppBarHost';

import LayoutDefault from './layout-default.vue';

const sizeClass = ref<SizeClass>('dt');

vi.mock('../composables/useSizeClass', () => ({
	useSizeClass: () => ({
		sizeClass,
		isPhone: computed(() => sizeClass.value === 'phone'),
		isTabletPortrait: computed(() => sizeClass.value === 'tp'),
		isTabletLandscape: computed(() => sizeClass.value === 'tl'),
		isDesktop: computed(() => sizeClass.value === 'dt' || sizeClass.value === 'wd'),
		isTouch: computed(() => false),
	}),
}));

vi.mock('../../assets/images/fb_row.svg?component', () => ({
	default: { template: '<svg data-test-id="logo"></svg>' },
}));

vi.mock('../components/components', () => ({
	// Renders its slots and the left button for real so the phone bar can be asserted on
	AppBar: {
		props: ['title', 'subtitle', 'left', 'actions', 'primary'],
		emits: ['left'],
		template:
			'<div data-test-id="app-bar" :data-title="title" :data-left="left"><button data-test-id="app-bar-left" @click="$emit(\'left\')" /><slot name="title" /><slot name="end" /></div>',
	},
	AppSidebar: {
		props: ['menuCollapsed', 'accountActions'],
		emits: ['navigate'],
		template:
			'<div data-test-id="app-sidebar" :data-collapsed="String(!!menuCollapsed)" :data-account="String(!!accountActions)" @click="$emit(\'navigate\')"></div>',
	},
	AppTopBar: {
		props: ['menuCollapsed', 'menuButton'],
		emits: ['update:menuCollapsed', 'open-menu'],
		template:
			'<button data-test-id="app-top-bar" :data-menu-button="menuButton" @click="menuButton === \'collapse\' ? $emit(\'update:menuCollapsed\', !menuCollapsed) : $emit(\'open-menu\')"></button>',
	},
}));

// `layout-default.vue` imports the bell from its own file, not the module barrel
vi.mock('../../modules/notifications/components/notification-bell.vue', () => ({
	default: { name: 'NotificationBell', template: '<div data-test-id="notification-bell"></div>' },
}));

vi.mock('vue-i18n', async () => {
	const actual = await vi.importActual('vue-i18n');

	return { ...actual, useI18n: () => ({ t: (key: string) => key }) };
});

const render = (screen: Component = { template: '<div />' }) => {
	const router = createRouter({ history: createWebHistory(), routes: [{ path: '/', name: RouteNames.ROOT, component: screen }] });

	return mount(LayoutDefault, {
		global: {
			plugins: [router],
			stubs: {
				// The drawer body renders only while it is open
				ElDrawer: { props: ['modelValue', 'title'], template: '<div v-if="modelValue" :data-title="title"><slot /></div>' },
			},
		},
	});
};

const find = (wrapper: ReturnType<typeof render>, id: string) => wrapper.find(`[data-test-id="${id}"]`);

describe('LayoutDefault', () => {
	beforeEach(() => {
		sizeClass.value = 'dt';
	});

	it('shows the full sidebar on desktop and collapses it to the rail', async () => {
		const wrapper = render();

		expect(find(wrapper, 'layout-aside').exists()).toBe(true);
		expect(find(wrapper, 'app-sidebar').attributes('data-collapsed')).toBe('false');
		expect(find(wrapper, 'app-top-bar').attributes('data-menu-button')).toBe('collapse');

		await find(wrapper, 'app-top-bar').trigger('click');

		expect(find(wrapper, 'app-sidebar').attributes('data-collapsed')).toBe('true');
		expect(
			find(wrapper, 'layout-aside')
				.classes()
				.some((name) => name.endsWith('__aside--collapsed'))
		).toBe(true);
		expect(find(wrapper, 'layout-menu-drawer').exists()).toBe(false);
	});

	it('keeps the full sidebar on wide screens', () => {
		sizeClass.value = 'wd';

		const wrapper = render();

		expect(find(wrapper, 'app-sidebar').attributes('data-collapsed')).toBe('false');
	});

	it('shows the icon rail on tablet landscape; Expand menu opens the drawer', async () => {
		sizeClass.value = 'tl';

		const wrapper = render();

		expect(find(wrapper, 'layout-aside').exists()).toBe(true);
		expect(find(wrapper, 'app-sidebar').attributes('data-collapsed')).toBe('true');
		expect(find(wrapper, 'app-top-bar').attributes('data-menu-button')).toBe('expand');

		await find(wrapper, 'app-top-bar').trigger('click');

		expect(find(wrapper, 'layout-menu-drawer').exists()).toBe(true);
		expect(find(wrapper, 'layout-menu-drawer').find('[data-test-id="app-sidebar"]').attributes('data-collapsed')).toBe('false');
	});

	it('has no sidebar on tablet portrait; Open menu opens the drawer', async () => {
		sizeClass.value = 'tp';

		const wrapper = render();

		expect(find(wrapper, 'layout-aside').exists()).toBe(false);
		expect(find(wrapper, 'app-top-bar').attributes('data-menu-button')).toBe('open');

		await find(wrapper, 'app-top-bar').trigger('click');

		expect(find(wrapper, 'layout-menu-drawer').exists()).toBe(true);
		// Without a visible header the drawer still needs a name for assistive technology
		expect(find(wrapper, 'layout-menu-drawer').attributes('data-title')).toBe('application.navigation.label');
	});

	it('uses the app bar and the menu drawer with account actions on phones', async () => {
		sizeClass.value = 'phone';

		const wrapper = render();

		expect(find(wrapper, 'app-bar').exists()).toBe(true);
		expect(find(wrapper, 'app-top-bar').exists()).toBe(false);
		// Before a screen registers its header the bar shows the logo, the menu button and the bell
		expect(find(wrapper, 'app-bar').attributes('data-left')).toBe('menu');
		expect(find(wrapper, 'logo').exists()).toBe(true);
		expect(find(wrapper, 'notification-bell').exists()).toBe(true);

		await find(wrapper, 'app-bar-left').trigger('click');

		expect(find(wrapper, 'layout-menu-drawer').find('[data-test-id="app-sidebar"]').attributes('data-account')).toBe('true');
	});

	it('shows the header the screen registers in the phone app bar', async () => {
		sizeClass.value = 'phone';

		const onLeft = vi.fn();

		const Screen = defineComponent({
			setup() {
				const host = useAppBarHost();

				onMounted(() => {
					host?.register(() => ({ title: 'Kitchen lamp', left: 'back', onLeft, actions: [] }));
				});

				return () => h('div');
			},
		});

		const wrapper = render(Screen);

		await flushPromises();

		expect(find(wrapper, 'app-bar').attributes('data-title')).toBe('Kitchen lamp');
		expect(find(wrapper, 'app-bar').attributes('data-left')).toBe('back');
		expect(find(wrapper, 'logo').exists()).toBe(false);
		expect(find(wrapper, 'notification-bell').exists()).toBe(false);

		await find(wrapper, 'app-bar-left').trigger('click');

		expect(onLeft).toHaveBeenCalledTimes(1);
		expect(find(wrapper, 'layout-menu-drawer').exists()).toBe(false);
	});

	it('closes the drawer after navigating', async () => {
		sizeClass.value = 'tp';

		const wrapper = render();

		await find(wrapper, 'app-top-bar').trigger('click');
		await find(wrapper, 'layout-menu-drawer').find('[data-test-id="app-sidebar"]').trigger('click');

		expect(find(wrapper, 'layout-menu-drawer').exists()).toBe(false);
	});

	it('closes the drawer when the window grows to desktop', async () => {
		sizeClass.value = 'tl';

		const wrapper = render();

		await find(wrapper, 'app-top-bar').trigger('click');

		sizeClass.value = 'dt';
		await flushPromises();

		expect(find(wrapper, 'layout-menu-drawer').exists()).toBe(false);
	});
	describe('skip link', () => {
		const mountAttached = () => {
			const router = createRouter({
				history: createWebHistory(),
				routes: [{ path: '/', name: RouteNames.ROOT, component: { template: '<div />' } }],
			});

			return mount(LayoutDefault, { attachTo: document.body, global: { plugins: [router], stubs: { ElDrawer: true } } });
		};

		it('is the first focusable element and points at the main content', () => {
			const wrapper = mountAttached();

			const first = (wrapper.element as HTMLElement).querySelector('a[href], button, input, [tabindex]');

			expect(first?.getAttribute('data-test-id')).toBe('layout-skip-link');
			expect(first?.getAttribute('href')).toBe('#main-content');
			expect(first?.textContent?.trim()).toBe('application.a11y.skipToContent');
			expect(wrapper.find('main#main-content').exists()).toBe(true);

			wrapper.unmount();
		});

		it('moves the focus to the main content, which then gives up its temporary Tab index', async () => {
			const wrapper = mountAttached();
			const main = wrapper.find('main').element as HTMLElement;

			await find(wrapper, 'layout-skip-link').trigger('click');

			expect(document.activeElement).toBe(main);
			expect(main.getAttribute('tabindex')).toBe('-1');

			main.blur();

			expect(main.hasAttribute('tabindex')).toBe(false);

			wrapper.unmount();
		});
	});
});
