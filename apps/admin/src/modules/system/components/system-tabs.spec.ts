import { type Router, createMemoryHistory, createRouter } from 'vue-router';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';

import { RouteNames } from '../system.constants';

import type { SystemTabsProps } from './system-tabs.types';
import SystemTabs from './system-tabs.vue';

enableAutoUnmount(afterEach);

const mocks = vi.hoisted(() => ({
	get: vi.fn(),
}));

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({
		t: (key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key),
	}),
}));

vi.mock('../../../common', async () => {
	const actual = await vi.importActual<typeof import('../../../common')>('../../../common');

	return {
		...actual,
		useBackend: () => ({ client: { GET: mocks.get } }),
		injectStoresManager: () => ({
			getStore: () => ({ accessToken: () => null, isExpired: () => false, refresh: () => Promise.resolve(false) }),
		}),
	};
});

const makeRouter = (): Router =>
	createRouter({
		history: createMemoryHistory(),
		routes: [
			{ path: '/system/info', name: RouteNames.SYSTEM_INFO, component: { template: '<div />' } },
			{ path: '/system/backups', name: RouteNames.SYSTEM_BACKUPS, component: { template: '<div />' } },
			{ path: '/system/logs', name: RouteNames.SYSTEM_LOGS, component: { template: '<div />' } },
		],
	});

const mountTabs = (props: SystemTabsProps) => mount(SystemTabs, { props, global: { plugins: [makeRouter()] } });

const tabLabels = (wrapper: ReturnType<typeof mount>): string[] =>
	['info', 'backups', 'logs'].map((name) => wrapper.find(`[data-test-id="system-tab-${name}"]`).text());

describe('SystemTabs', () => {
	beforeEach(() => {
		vi.clearAllMocks();

		mocks.get.mockResolvedValue({ data: { data: [{ id: '1' }, { id: '2' }, { id: '3' }] }, error: undefined });
	});

	it('shows Info, Backups with their count, and Logs, with the screen tab active', async () => {
		const wrapper = mountTabs({ active: 'info' });
		await flushPromises();

		expect(mocks.get).toHaveBeenCalledWith('/modules/system/backups', {});
		expect(tabLabels(wrapper)).toEqual(['systemModule.tabs.info', 'systemModule.tabs.backupsCount:{"count":3}', 'systemModule.tabs.logs']);
		expect(wrapper.find('[data-test-id="system-tab-info"]').attributes('aria-current')).toBe('page');
		expect(wrapper.find('[data-test-id="system-tab-backups"]').attributes('aria-current')).toBeUndefined();
		expect(wrapper.find('[data-test-id="system-tab-logs"]').attributes('aria-current')).toBeUndefined();
	});

	it('leaves the count out when the backups cannot be read', async () => {
		mocks.get.mockResolvedValue({ data: undefined, error: { message: 'offline' } });

		const wrapper = mountTabs({ active: 'logs' });
		await flushPromises();

		expect(wrapper.find('[data-test-id="system-tab-backups"]').text()).toBe('systemModule.tabs.backups');
	});

	it('takes the count from the Backups screen without reading the list again', async () => {
		const wrapper = mountTabs({ active: 'backups', backupsCount: 14 });
		await flushPromises();

		expect(mocks.get).not.toHaveBeenCalled();
		expect(wrapper.find('[data-test-id="system-tab-backups"]').text()).toBe('systemModule.tabs.backupsCount:{"count":14}');

		await wrapper.setProps({ backupsCount: null });

		expect(wrapper.find('[data-test-id="system-tab-backups"]').text()).toBe('systemModule.tabs.backups');
	});

	it('is a labelled nav of links to each section route, not ARIA tabs', async () => {
		const wrapper = mountTabs({ active: 'backups' });
		await flushPromises();

		const nav = wrapper.find('nav[data-test-id="system-tabs"]');

		expect(nav.exists()).toBe(true);
		expect(nav.attributes('aria-label')).toBe('systemModule.tabs.label');
		expect(wrapper.find('[role="tab"]').exists()).toBe(false);
		expect(wrapper.find('[role="tabpanel"]').exists()).toBe(false);

		expect(wrapper.find('a[data-test-id="system-tab-info"]').attributes('href')).toBe('/system/info');
		expect(wrapper.find('a[data-test-id="system-tab-backups"]').attributes('href')).toBe('/system/backups');
		expect(wrapper.find('a[data-test-id="system-tab-logs"]').attributes('href')).toBe('/system/logs');
		expect(wrapper.find('[data-test-id="system-tab-backups"]').attributes('aria-current')).toBe('page');
	});
});
