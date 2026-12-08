import { type ComponentPublicInstance, computed } from 'vue';
import { type Router, createMemoryHistory, createRouter } from 'vue-router';

import { ElTabPane, ElTabs } from 'element-plus';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { VueWrapper, flushPromises, mount } from '@vue/test-utils';

import { RouteNames as AppRouteNames } from '../../../app.constants';
import { RouteNames } from '../auth.constants';

import LayoutProfile from './layout-profile.vue';

type LayoutProfileInstance = ComponentPublicInstance<{
	activeTab: string;
	remoteFormSubmit: boolean;
	remoteFormReset: boolean;
	remoteFormChanged: boolean;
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

	it('says everything is saved until the form changes, then offers Discard', async (): Promise<void> => {
		expect(wrapper.find('[data-test-id="profile-save-status"]').text()).toBe('authModule.texts.allChangesSaved');
		expect(wrapper.find('[data-test-id="form-footer-close"]').exists()).toBe(true);

		wrapper.vm.remoteFormChanged = true;
		await flushPromises();

		expect(wrapper.find('[data-test-id="profile-save-status"]').text()).toBe('authModule.texts.unsavedChanges');

		await wrapper.find('[data-test-id="form-footer-discard"]').trigger('click');

		expect(wrapper.vm.remoteFormReset).toBe(true);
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
