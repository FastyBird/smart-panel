import { ref } from 'vue';
import { createI18n } from 'vue-i18n';
import { createRouter, createWebHistory } from 'vue-router';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { flushPromises, mount } from '@vue/test-utils';

import { injectAccountManager } from '../services/account-manager';

import enUS from './../../locales/en-US.json';
import type { AppNavigationProps } from './app-navigation.types';
import AppNavigation from './app-navigation.vue';

vi.mock('../composables/useMenu', async () => {
	const actual = await vi.importActual('../composables/useMenu');

	return {
		...actual,
		useMenu: vi.fn(() => ({
			mainMenuItems: {
				overview: { name: 'overview', meta: { title: 'Overview', icon: 'mdi:monitor-dashboard' }, children: {} },
				devices: { name: 'devices', meta: { title: 'Devices', icon: 'mdi:devices', menuGroup: 'home' }, children: {} },
				notifications: {
					name: 'notifications_module-notifications',
					meta: { title: 'Notifications', icon: 'mdi:bell-outline', menuGroup: 'system' },
					children: {},
				},
				flagged: {
					name: 'flagged',
					meta: { title: 'Flagged', icon: 'mdi:flag', menuGroup: 'integrations', module: 'mcp-module', moduleFlag: 'oauthEnabled' },
					children: {},
				},
				settings: {
					name: 'settings',
					meta: { title: () => 'Configuration', icon: 'mdi:cog-outline', menuGroup: 'system' },
					children: {
						modules: { name: 'modules', meta: { title: 'Modules', icon: 'mdi:package-variant' }, children: {} },
						plugins: { name: 'plugins', meta: { title: 'Plugins', icon: 'mdi:toy-brick-outline' }, children: {} },
					},
				},
			},
		})),
	};
});

vi.mock('../../modules/config/composables/useConfigModules', () => ({
	useConfigModules: vi.fn(() => ({
		configModules: { value: [{ type: 'mcp-module', enabled: true, oauthEnabled: false }] },
		areLoading: { value: false },
		loaded: { value: true },
		enabled: () => true,
		fetchConfigModules: vi.fn().mockResolvedValue(undefined),
	})),
}));

const unreadCount = ref(0);

vi.mock('../../modules/notifications/composables/useNotifications', () => ({
	useNotifications: vi.fn(() => ({ unreadCount })),
}));

vi.mock('../services/account-manager', () => ({
	injectAccountManager: vi.fn().mockReturnValue({
		signOut: vi.fn(),
		routes: { signIn: 'sign-in', signUp: 'sign-up' },
	}),
}));

const render = async (props: AppNavigationProps = {}, path = '/devices') => {
	const router = createRouter({
		history: createWebHistory(),
		routes: [
			{ path: '/', name: 'overview', component: {} },
			{ path: '/devices', name: 'devices', component: {} },
			{ path: '/device/:id', name: 'device', component: {}, meta: { menuItem: 'devices' } },
			{ path: '/notifications', name: 'notifications_module-notifications', component: {} },
			{ path: '/sign-in', name: 'sign-in', component: {} },
			{
				path: '/settings',
				name: 'settings',
				component: { template: '<router-view />' },
				children: [
					{ path: 'modules', name: 'modules', component: {} },
					{ path: 'plugins', name: 'plugins', component: {} },
				],
			},
		],
	});

	router.push(path);
	await router.isReady();

	const i18n = createI18n({ legacy: false, locale: 'en', messages: { en: enUS } });

	const wrapper = mount(AppNavigation, { props, global: { plugins: [router, i18n] } });

	await flushPromises();

	return { wrapper, router };
};

const item = (wrapper: Awaited<ReturnType<typeof render>>['wrapper'], name: string) => wrapper.find(`[data-test-id="navigation-item-${name}"]`);

describe('AppNavigation', () => {
	beforeEach(() => {
		unreadCount.value = 0;
	});

	it('renders the sidebar sections in order, with ungrouped items first', async () => {
		const { wrapper } = await render();

		expect(wrapper.findAll('[data-test-id="navigation-section"]').map((node) => node.text())).toEqual(['Home', 'System']);

		const order = wrapper.findAll('a').map((node) => node.text());

		expect(order).toEqual(['Overview', 'Devices', 'Notifications', 'Configuration', 'Modules', 'Plugins']);
	});

	it('hides a menu item whose module flag is off, and its empty section', async () => {
		const { wrapper } = await render();

		expect(wrapper.text()).not.toContain('Flagged');
		expect(wrapper.text()).not.toContain('Integrations');
	});

	it('lists menu children indented below their parent', async () => {
		const { wrapper } = await render();

		expect(item(wrapper, 'modules').classes()).toContain('is-nested');
		expect(item(wrapper, 'settings').classes()).not.toContain('is-nested');
	});

	it('marks the list a detail page belongs to', async () => {
		const { wrapper } = await render({}, '/device/1');

		expect(item(wrapper, 'devices').attributes('aria-current')).toBe('page');
	});

	it('marks the current page', async () => {
		const { wrapper } = await render({}, '/devices');

		expect(item(wrapper, 'devices').attributes('aria-current')).toBe('page');
		expect(item(wrapper, 'devices').classes()).toContain('is-active');
		expect(item(wrapper, 'overview').attributes('aria-current')).toBeUndefined();
	});

	it('marks the matching child rather than its parent', async () => {
		const { wrapper } = await render({}, '/settings/plugins');

		expect(item(wrapper, 'plugins').attributes('aria-current')).toBe('page');
		expect(item(wrapper, 'settings').attributes('aria-current')).toBeUndefined();
	});

	it('shows icons only, named for assistive technology, in the rail', async () => {
		const { wrapper } = await render({ collapsed: true });

		expect(wrapper.find('[data-test-id="navigation-section"]').exists()).toBe(false);
		expect(wrapper.findAll('[aria-hidden="true"]').length).toBeGreaterThan(0);
		expect(item(wrapper, 'devices').text()).toBe('');
		expect(item(wrapper, 'devices').attributes('aria-label')).toBe('Devices');
	});

	it('emits click when an item is chosen', async () => {
		const { wrapper } = await render();

		await item(wrapper, 'devices').trigger('click');

		expect(wrapper.emitted('click')).toBeTruthy();
	});

	it('shows the account actions only when asked, and signs out', async () => {
		const { wrapper } = await render();

		expect(wrapper.find('[data-test-id="navigation-sign-out"]').exists()).toBe(false);

		const phone = (await render({ accountActions: true })).wrapper;

		await phone.find('[data-test-id="navigation-sign-out"]').trigger('click');

		expect(injectAccountManager()?.signOut).toHaveBeenCalled();
	});

	it('shows no unread badge while every notification is read', async () => {
		const { wrapper } = await render();

		expect(wrapper.find('[data-test-id="navigation-badge"]').exists()).toBe(false);
		expect(item(wrapper, 'notifications_module-notifications').attributes('aria-label')).toBeUndefined();
	});

	it('shows the unread count on the Notifications item', async () => {
		unreadCount.value = 3;

		const { wrapper } = await render();

		const badge = item(wrapper, 'notifications_module-notifications').find('[data-test-id="navigation-badge"]');

		expect(badge.text()).toBe('3');
		expect(item(wrapper, 'notifications_module-notifications').attributes('aria-label')).toBe('Notifications, 3 unread');
		expect(item(wrapper, 'devices').find('[data-test-id="navigation-badge"]').exists()).toBe(false);
	});

	it('caps the unread count at 99+', async () => {
		unreadCount.value = 120;

		const { wrapper } = await render();

		expect(wrapper.find('[data-test-id="navigation-badge"]').text()).toBe('99+');
	});

	it('shows an unread dot instead of the count in the rail', async () => {
		unreadCount.value = 3;

		const { wrapper } = await render({ collapsed: true });

		expect(wrapper.find('[data-test-id="navigation-badge"]').exists()).toBe(false);
		expect(item(wrapper, 'notifications_module-notifications').find('[data-test-id="navigation-badge-dot"]').exists()).toBe(true);
		expect(item(wrapper, 'notifications_module-notifications').attributes('aria-label')).toBe('Notifications, 3 unread');
	});
});
