import { computed, nextTick, ref } from 'vue';
import { createI18n } from 'vue-i18n';
import { createRouter, createWebHistory } from 'vue-router';

import { ElButton, ElDropdown, ElDropdownItem, ElDropdownMenu, ElHeader, ElSwitch } from 'element-plus';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { Icon } from '@iconify/vue';
import { mount } from '@vue/test-utils';

import { RouteNames } from '../../app.constants';
import { useDarkMode } from '../composables/useDarkMode';
import { injectAccountManager } from '../services/account-manager';

import enUS from './../../locales/en-US.json';
import AppTopBar from './app-top-bar.vue';

const mockIsDark = ref(false);
const toggleDarkMock = vi.fn(() => {
	mockIsDark.value = !mockIsDark.value; // Simulate Vue reactivity
});

vi.mock('../composables/useDarkMode', () => ({
	useDarkMode: vi.fn(() => ({
		isDark: mockIsDark,
		toggleDark: toggleDarkMock,
	})),
}));

vi.mock('../../modules/notifications/components/notification-bell.vue', () => ({
	default: { name: 'NotificationBell', template: '<div />' },
}));

vi.mock('../services/account-manager', () => ({
	injectAccountManager: vi.fn().mockReturnValue({
		details: computed(() => ({
			id: 'user-1',
			name: 'John Doe',
			email: 'john.doe@example.com',
			username: 'johndoe',
		})),
		signOut: vi.fn(),
		lock: vi.fn(),
		routes: {
			signIn: 'sign-in',
			signUp: 'sign-up',
			lock: 'lock-screen',
		},
	}),
}));

describe('AppTopBar.vue', () => {
	let wrapper: ReturnType<typeof mount>;

	beforeEach(() => {
		const router = createRouter({
			history: createWebHistory(),
			routes: [
				{ path: '/', name: RouteNames.ROOT, component: {} },
				{ path: '/sign-in', name: 'sign-in', component: {} },
			],
		});

		const i18n = createI18n({
			locale: 'en',
			messages: {
				en: enUS,
			},
		});

		wrapper = mount(AppTopBar, {
			global: {
				plugins: [router, i18n],
				components: { ElButton, ElDropdown, ElDropdownItem, ElDropdownMenu, ElHeader, ElSwitch, Icon },
			},
			props: {
				menuCollapsed: false,
			},
		});
	});

	it('renders the component properly', () => {
		expect(wrapper.exists()).toBe(true);
	});

	it('toggles menu when clicking menu button', async () => {
		await wrapper.find('button').trigger('click');
		expect(wrapper.emitted('update:menuCollapsed')).toBeTruthy();
	});

	it('displays the correct user name', () => {
		expect(wrapper.text()).toContain('John Doe');
	});

	it('shows the account chip as initials plus the name, without a Gravatar', () => {
		expect(wrapper.find('[data-test-id="top-bar-account-initials"]').text()).toBe('J');
		expect(wrapper.find('[data-test-id="top-bar-account"]').text()).toContain('John Doe');
		expect(wrapper.find('img').exists()).toBe(false);
	});

	it('lets the controls group shrink and truncates the account name instead of pushing the controls off-screen', () => {
		const controls = wrapper.find('[data-test-id="top-bar-controls"]');

		expect(controls.classes()).toContain('min-w-0');
		expect(controls.classes()).not.toContain('shrink-0');
		expect(wrapper.find('[data-test-id="top-bar-menu-button"]').classes()).toContain('shrink-0');

		const name = wrapper.find('[data-test-id="top-bar-account-name"]');

		expect(name.classes()).toContain('el-app-top-bar__account-name');
		expect(name.text()).toBe('John Doe');
		// The name hides below tablet landscape, so the chip keeps it as its accessible name
		expect(wrapper.find('[data-test-id="top-bar-account"]').attributes('aria-label')).toBe('John Doe');
	});

	it('switches theme when clicking switch', async () => {
		await wrapper.findComponent(ElSwitch).trigger('click');
		await nextTick();

		expect(useDarkMode().toggleDark).toHaveBeenCalled();
	});

	it('follows a theme changed elsewhere without switching it back', async () => {
		toggleDarkMock.mockClear();
		mockIsDark.value = !mockIsDark.value;
		await nextTick();

		expect(wrapper.findComponent(ElSwitch).props('modelValue')).toBe(mockIsDark.value);
		expect(toggleDarkMock).not.toHaveBeenCalled();
	});

	it('calls sign out method when clicking sign out', async () => {
		const dropdownItems = wrapper.findAllComponents(ElDropdownItem);
		const signOutItem = dropdownItems[dropdownItems.length - 1];

		await signOutItem?.find('div').trigger('click');
		await nextTick();

		expect(injectAccountManager()?.signOut).toHaveBeenCalled();
	});
});
