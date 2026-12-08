import { ElTabs } from 'element-plus';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';

import { RouteNames } from '../system.constants';

import SystemTabs from './system-tabs.vue';

enableAutoUnmount(afterEach);

const mocks = vi.hoisted(() => ({
	get: vi.fn(),
	push: vi.fn(),
}));

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({
		t: (key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key),
	}),
}));

vi.mock('vue-router', async () => {
	const actual = await vi.importActual<typeof import('vue-router')>('vue-router');

	return { ...actual, useRouter: () => ({ push: mocks.push }) };
});

vi.mock('vue3-cookies', () => ({
	useCookies: () => ({ cookies: { get: vi.fn() } }),
}));

vi.mock('../../../common', async () => {
	const actual = await vi.importActual<typeof import('../../../common')>('../../../common');

	return {
		...actual,
		useBackend: () => ({ client: { GET: mocks.get } }),
	};
});

const tabLabels = (wrapper: ReturnType<typeof mount>): string[] =>
	['info', 'backups', 'logs'].map((name) => wrapper.find(`[data-test-id="system-tab-${name}"]`).text());

describe('SystemTabs', () => {
	beforeEach(() => {
		vi.clearAllMocks();

		mocks.get.mockResolvedValue({ data: { data: [{ id: '1' }, { id: '2' }, { id: '3' }] }, error: undefined });
	});

	it('shows Info, Backups with their count, and Logs, with the screen tab active', async () => {
		const wrapper = mount(SystemTabs, { props: { active: 'info' } });
		await flushPromises();

		expect(mocks.get).toHaveBeenCalledWith('/modules/system/backups', {});
		expect(tabLabels(wrapper)).toEqual(['systemModule.tabs.info', 'systemModule.tabs.backupsCount:{"count":3}', 'systemModule.tabs.logs']);
		expect(wrapper.findComponent(ElTabs).props('modelValue')).toBe('info');
	});

	it('leaves the count out when the backups cannot be read', async () => {
		mocks.get.mockResolvedValue({ data: undefined, error: { message: 'offline' } });

		const wrapper = mount(SystemTabs, { props: { active: 'logs' } });
		await flushPromises();

		expect(wrapper.find('[data-test-id="system-tab-backups"]').text()).toBe('systemModule.tabs.backups');
	});

	it('takes the count from the Backups screen without reading the list again', async () => {
		const wrapper = mount(SystemTabs, { props: { active: 'backups', backupsCount: 14 } });
		await flushPromises();

		expect(mocks.get).not.toHaveBeenCalled();
		expect(wrapper.find('[data-test-id="system-tab-backups"]').text()).toBe('systemModule.tabs.backupsCount:{"count":14}');

		await wrapper.setProps({ backupsCount: null });

		expect(wrapper.find('[data-test-id="system-tab-backups"]').text()).toBe('systemModule.tabs.backups');
	});

	it('opens the route of the tab picked', async () => {
		const wrapper = mount(SystemTabs, { props: { active: 'info' } });
		await flushPromises();

		wrapper.findComponent(ElTabs).vm.$emit('tab-change', 'logs');
		wrapper.findComponent(ElTabs).vm.$emit('tab-change', 'backups');
		wrapper.findComponent(ElTabs).vm.$emit('tab-change', 'info');

		expect(mocks.push.mock.calls).toEqual([[{ name: RouteNames.SYSTEM_LOGS }], [{ name: RouteNames.SYSTEM_BACKUPS }]]);
	});
});
