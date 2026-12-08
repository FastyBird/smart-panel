import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { type VueWrapper, flushPromises, mount } from '@vue/test-utils';

import ViewStats from './view-stats.vue';

const mocks = vi.hoisted(() => ({
	fetchStats: vi.fn(),
	fetchSystemInfo: vi.fn(),
	fetchConfigApp: vi.fn(),
	fetchSystemLogs: vi.fn(),
	refreshSystemLogs: vi.fn(),
	flashError: vi.fn(),
}));

vi.mock('vue-i18n', () => ({
	useI18n: () => ({ t: (key: string) => key }),
}));

vi.mock('vue-meta', () => ({
	useMeta: () => ({ meta: {} }),
}));

vi.mock('vue-router', () => ({
	useRouter: () => ({ push: vi.fn(), resolve: (to: unknown) => to }),
}));

vi.mock('../../../common', async () => {
	const { defineComponent: defineVueComponent, h: hyper } = await import('vue');

	const Stub = defineVueComponent({
		setup(_, { slots }) {
			return () => hyper('div', [slots.default?.(), slots.actions?.()]);
		},
	});

	const HeaderStub = defineVueComponent({
		name: 'ViewHeaderStub',
		props: { actions: { type: Array, default: () => [] } },
		setup(_, { slots }) {
			return () => hyper('div', [slots.default?.(), slots.actions?.()]);
		},
	});

	return { AppBreadcrumbs: Stub, ViewHeader: HeaderStub, useFlashMessage: () => ({ error: mocks.flashError }) };
});

vi.mock('../../config', async () => {
	const { ref } = await import('vue');

	return { useConfigApp: () => ({ configApp: ref(null), fetchConfigApp: mocks.fetchConfigApp, isLoading: ref(false) }) };
});

vi.mock('../../system', async () => {
	const { ref } = await import('vue');

	return {
		RouteNames: { SYSTEM_LOGS: 'system-logs' },
		useSystemInfo: () => ({ systemInfo: ref(null), fetchSystemInfo: mocks.fetchSystemInfo, isLoading: ref(false) }),
		useSystemLogsDataSource: () => ({
			systemLogs: ref([]),
			fetchSystemLogs: mocks.fetchSystemLogs,
			areLoading: ref(false),
			refreshSystemLogs: mocks.refreshSystemLogs,
			resetFilter: vi.fn(),
			filters: ref({}),
			filtersActive: ref(false),
		}),
	};
});

vi.mock('../../weather', () => ({
	WeatherDay: { render: () => null },
}));

vi.mock('../components/components', () => {
	const Stub = { render: () => null };

	return {
		ApplicationLogs: Stub,
		ApplicationOverview: Stub,
		QuickLinks: Stub,
		StatsCpu: Stub,
		StatsDashboard: Stub,
		StatsDevices: Stub,
		StatsDevicesCommunication: Stub,
		StatsMemory: Stub,
		StatsSpaces: Stub,
		StatsUptime: Stub,
		SystemInformation: Stub,
	};
});

vi.mock('../composables/useStats', async () => {
	const { ref } = await import('vue');

	return { useStats: () => ({ stats: ref(null), fetchStats: mocks.fetchStats, isLoading: ref(false) }) };
});

describe('ViewStats', () => {
	let wrapper: VueWrapper;

	beforeEach(() => {
		for (const mock of [mocks.fetchStats, mocks.fetchSystemInfo, mocks.fetchConfigApp, mocks.fetchSystemLogs, mocks.refreshSystemLogs]) {
			mock.mockReset().mockResolvedValue(undefined);
		}

		mocks.flashError.mockReset();
	});

	afterEach(() => {
		wrapper?.unmount();
	});

	it('reloads the statistics, the system information and the logs from the header Refresh button', async () => {
		wrapper = mount(ViewStats);
		await flushPromises();

		mocks.fetchStats.mockClear();
		mocks.fetchSystemInfo.mockClear();

		await wrapper.find('[data-test-id="overview-refresh"]').trigger('click');
		await flushPromises();

		expect(mocks.fetchStats).toHaveBeenCalledTimes(1);
		expect(mocks.fetchSystemInfo).toHaveBeenCalledTimes(1);
		expect(mocks.refreshSystemLogs).toHaveBeenCalledTimes(1);
		expect(mocks.flashError).not.toHaveBeenCalled();
	});

	it('does not start a second refresh while one is on its way', async () => {
		wrapper = mount(ViewStats);
		await flushPromises();

		let finish!: () => void;

		mocks.fetchStats.mockClear().mockReturnValueOnce(new Promise<void>((resolve) => (finish = resolve)));

		const button = wrapper.find('[data-test-id="overview-refresh"]');

		await button.trigger('click');
		await button.trigger('click');

		expect(mocks.fetchStats).toHaveBeenCalledTimes(1);

		finish();
		await flushPromises();
	});

	it('shows the phone app bar Refresh action as loading while a refresh is on its way', async () => {
		wrapper = mount(ViewStats);
		await flushPromises();

		const phoneAction = (): { loading?: boolean } =>
			(wrapper.findComponent({ name: 'ViewHeaderStub' }).props('actions') as { loading?: boolean }[])[0];

		expect(phoneAction().loading).toBe(false);

		let finish!: () => void;

		mocks.fetchStats.mockClear().mockReturnValueOnce(new Promise<void>((resolve) => (finish = resolve)));

		await wrapper.find('[data-test-id="overview-refresh"]').trigger('click');

		expect(phoneAction().loading).toBe(true);

		finish();
		await flushPromises();

		expect(phoneAction().loading).toBe(false);
	});

	it('says so when the refresh fails', async () => {
		wrapper = mount(ViewStats);
		await flushPromises();

		mocks.fetchSystemInfo.mockRejectedValueOnce(new Error('offline'));

		await wrapper.find('[data-test-id="overview-refresh"]').trigger('click');
		await flushPromises();

		expect(mocks.flashError).toHaveBeenCalledWith('statsModule.texts.refreshFailed');
	});
});
