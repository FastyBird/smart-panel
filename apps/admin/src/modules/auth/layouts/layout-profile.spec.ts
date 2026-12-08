import { type ComponentPublicInstance, computed } from 'vue';
import { type Router, createMemoryHistory, createRouter } from 'vue-router';

import { ElTabPane, ElTabs } from 'element-plus';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { VueWrapper, flushPromises, mount } from '@vue/test-utils';

import { RouteNames as AppRouteNames } from '../../../app.constants';
import { FormResult, RouteNames } from '../auth.constants';

import LayoutProfile from './layout-profile.vue';

type LayoutProfileInstance = ComponentPublicInstance<{
	activeTab: string;
	remoteFormSubmit: boolean;
	remoteFormReset: boolean;
	remoteFormChanged: boolean;
	remoteFormResult: FormResult;
}>;

const accountManager = vi.hoisted(() => ({
	signOut: vi.fn(async (): Promise<boolean> => true),
	lock: vi.fn(async (): Promise<boolean> => true),
	routes: { signIn: 'auth_module-sign_in', signUp: 'auth_module-sign_up', lock: 'auth_module-lock' } as Record<string, string | undefined>,
}));

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({
		t: (key: string) => key,
	}),
}));

vi.mock('../../../common', async () => {
	const actual = await vi.importActual('../../../common');

	return {
		...actual,
		AppBreadcrumbs: { template: '<div data-test-id="app-breadcrumbs"></div>' },
		ViewHeader: { template: '<div data-test-id="view-header"><slot name="actions" /></div>' },
		UserAvatar: { template: '<div data-test-id="user-avatar"></div>' },
		injectAccountManager: vi.fn(() => accountManager),
		injectStoresManager: vi.fn(() => ({
			getStore: vi.fn(() => ({
				profile: { email: 'test@example.com', username: 'testuser' },
			})),
		})),
		useBreakpoints: vi.fn(() => ({
			isMDDevice: computed<boolean>(() => true),
		})),
	};
});

describe('LayoutProfile.vue', (): void => {
	let wrapper: VueWrapper<LayoutProfileInstance>;
	let router: Router;

	beforeEach(async (): Promise<void> => {
		vi.clearAllMocks();

		router = createRouter({
			history: createMemoryHistory(),
			routes: [
				{ path: '/', name: AppRouteNames.ROOT, component: { template: '<div>Home</div>' } },
				{ path: '/sign-in', name: 'auth_module-sign_in', component: { template: '<div>Sign in</div>' } },
				{ path: '/lock', name: 'auth_module-lock', component: { template: '<div>Lock</div>' } },
				{
					path: '/profile',
					name: RouteNames.PROFILE,
					component: { template: '<div><div id="breadcrumbs-target"></div> <router-view /></div>' },
					children: [
						{ path: 'general', name: RouteNames.PROFILE_GENERAL, component: { template: '<div>General</div>' } },
						{ path: 'security', name: RouteNames.PROFILE_SECURITY, component: { template: '<div>Security</div>' } },
					],
				},
			],
		});

		router.push({ name: RouteNames.PROFILE_GENERAL });

		wrapper = mount(LayoutProfile, {
			global: {
				plugins: [router],
			},
		}) as VueWrapper<LayoutProfileInstance>;

		await router.isReady();
	});

	it('renders correctly', async (): Promise<void> => {
		expect(wrapper.findComponent(ElTabs).exists()).toBe(true);

		expect(wrapper.find('[data-test-id="form-footer"]').exists()).toBe(true);
	});

	it('displays correct tab and updates on route change', async (): Promise<void> => {
		expect(wrapper.findComponent(ElTabs).exists()).toBe(true);
		expect(wrapper.findComponent(ElTabPane).exists()).toBe(true);

		await router.push({ name: RouteNames.PROFILE_SECURITY });

		expect(wrapper.vm.activeTab).toBe('security');
	});

	it('saves from the footer, not from the header', async (): Promise<void> => {
		const header = wrapper.find('[data-test-id="view-header"]');

		expect(header.text()).not.toContain('authModule.buttons.save.title');

		await wrapper.find('[data-test-id="form-footer-save"]').trigger('click');

		expect(wrapper.vm.remoteFormSubmit).toBe(true);
	});

	it('lets the footer say whether everything is saved, with one status only', async (): Promise<void> => {
		expect(wrapper.findAll('[data-test-id="form-footer-status"]')).toHaveLength(1);
		expect(wrapper.find('[data-test-id="form-footer-status"]').text()).toBe('application.formFooter.saved');
		expect(wrapper.find('[data-test-id="profile-save-status"]').exists()).toBe(false);
		expect(wrapper.find('[data-test-id="form-footer-close"]').exists()).toBe(true);

		wrapper.vm.remoteFormChanged = true;
		await flushPromises();

		expect(wrapper.findAll('[data-test-id="form-footer-status"]')).toHaveLength(1);
		expect(wrapper.find('[data-test-id="form-footer-status"]').text()).toBe('application.formFooter.unsaved');

		await wrapper.find('[data-test-id="form-footer-discard"]').trigger('click');

		expect(wrapper.vm.remoteFormReset).toBe(true);
	});

	it('does not stay saving after switching tabs while a save is in flight', async (): Promise<void> => {
		wrapper.vm.remoteFormResult = FormResult.WORKING;
		wrapper.vm.remoteFormChanged = true;
		await flushPromises();

		expect(wrapper.find('[data-test-id="form-footer-save"]').classes()).toContain('is-loading');

		await router.push({ name: RouteNames.PROFILE_SECURITY });
		await flushPromises();

		expect(wrapper.vm.remoteFormResult).toBe(FormResult.NONE);
		expect(wrapper.vm.remoteFormChanged).toBe(false);
		expect(wrapper.find('[data-test-id="form-footer-save"]').classes()).not.toContain('is-loading');
		expect(wrapper.find('[data-test-id="form-footer-close"]').attributes('disabled')).toBeUndefined();
	});

	it('switches tabs without adding history entries, so Close leaves the profile', async (): Promise<void> => {
		const replaceSpy = vi.spyOn(router, 'replace');
		const pushSpy = vi.spyOn(router, 'push');

		const tabs = wrapper.findComponent(ElTabs);

		tabs.vm.$emit('tab-click', { paneName: 'security' });
		await flushPromises();

		expect(replaceSpy).toHaveBeenCalledWith({ name: RouteNames.PROFILE_SECURITY });
		expect(pushSpy).not.toHaveBeenCalled();
		expect(router.currentRoute.value.name).toBe(RouteNames.PROFILE_SECURITY);
	});

	it('locks the screen from the header', async (): Promise<void> => {
		await wrapper.find('[data-test-id="profile-lock"]').trigger('click');
		await flushPromises();

		expect(accountManager.lock).toHaveBeenCalledTimes(1);
		expect(router.currentRoute.value.name).toBe('auth_module-lock');
	});

	it('signs out from the header', async (): Promise<void> => {
		await wrapper.find('[data-test-id="profile-sign-out"]').trigger('click');
		await flushPromises();

		expect(accountManager.signOut).toHaveBeenCalledTimes(1);
		expect(router.currentRoute.value.name).toBe('auth_module-sign_in');
	});
});
