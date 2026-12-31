import { type ComponentPublicInstance, computed, reactive } from 'vue';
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

const sessionStore = vi.hoisted(() => ({
	profile: { email: 'test@example.com', username: 'testuser', firstName: 'John', lastName: null, role: 'owner' },
	semaphore: { fetching: false, creating: false, updating: false, registering: false },
}));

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
		ViewHeader: {
			props: ['title', 'subtitle'],
			template: '<div data-test-id="view-header">{{ title }} | {{ subtitle }}<slot name="actions" /></div>',
		},
		injectAccountManager: vi.fn(() => accountManager),
		injectStoresManager: vi.fn(() => ({
			getStore: vi.fn(() => reactiveSessionStore),
		})),
		useBreakpoints: vi.fn(() => ({
			isMDDevice: computed<boolean>(() => breakpoints.isMDDevice),
		})),
	};
});

const reactiveSessionStore = reactive(sessionStore);

const breakpoints = reactive({ isMDDevice: true });

describe('LayoutProfile.vue', (): void => {
	let wrapper: VueWrapper<LayoutProfileInstance>;
	let router: Router;

	beforeEach(async (): Promise<void> => {
		vi.clearAllMocks();

		reactiveSessionStore.semaphore.updating = false;
		breakpoints.isMDDevice = true;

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

		wrapper = mount(LayoutProfile, {
			global: {
				plugins: [router],
			},
		}) as VueWrapper<LayoutProfileInstance>;

		// Installing the router starts at the root
		await router.isReady();
		await router.push({ name: RouteNames.PROFILE_GENERAL });
		await flushPromises();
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

		expect(wrapper.find('[data-test-id="form-footer-save"]').attributes('disabled')).toBeDefined();

		wrapper.vm.remoteFormChanged = true;
		await flushPromises();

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

	it('names the account and its role in the header', (): void => {
		expect(wrapper.find('[data-test-id="view-header"]').text()).toContain('John | testuser · usersModule.role.owner');
	});

	it('leaves saving to the cards of the security tab', async (): Promise<void> => {
		await router.push({ name: RouteNames.PROFILE_SECURITY });
		await flushPromises();

		expect(wrapper.find('[data-test-id="form-footer"]').exists()).toBe(false);
		expect(wrapper.findComponent(ElTabs).text()).toContain('Security');
	});

	it('starts clean after a tab switch, and keeps Save waiting until the previous save settles', async (): Promise<void> => {
		wrapper.vm.remoteFormResult = FormResult.WORKING;
		wrapper.vm.remoteFormChanged = true;
		reactiveSessionStore.semaphore.updating = true;
		await flushPromises();

		await router.push({ name: RouteNames.PROFILE_SECURITY });
		await router.push({ name: RouteNames.PROFILE_GENERAL });
		await flushPromises();

		expect(wrapper.vm.remoteFormResult).toBe(FormResult.NONE);
		expect(wrapper.vm.remoteFormChanged).toBe(false);
		// The store still refuses a second update
		expect(wrapper.find('[data-test-id="form-footer-save"]').classes()).toContain('is-loading');

		reactiveSessionStore.semaphore.updating = false;
		await flushPromises();

		expect(wrapper.find('[data-test-id="form-footer-save"]').classes()).not.toContain('is-loading');
	});

	it('scrolls the profile content above the footer', (): void => {
		const content = wrapper.find('[data-test-id="profile-content"]');

		expect(content.exists()).toBe(true);
		expect(content.findComponent(ElTabs).exists()).toBe(true);
		expect(content.find('[data-test-id="form-footer"]').exists()).toBe(false);
		expect(wrapper.find('[data-test-id="form-footer"]').exists()).toBe(true);
	});

	it('leaves the phone page scroll to the main area, so the sticky footer stays attached to it', async (): Promise<void> => {
		expect(wrapper.find('[data-test-id="profile-column"]').classes()).toContain('overflow-hidden');

		breakpoints.isMDDevice = false;
		await flushPromises();

		expect(wrapper.find('[data-test-id="profile-column"]').classes()).not.toContain('overflow-hidden');
		expect(wrapper.find('[data-test-id="form-footer"]').exists()).toBe(true);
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
