import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { type VueWrapper, flushPromises, mount } from '@vue/test-utils';

import ViewStats from './view-stats.vue';

const mocks = vi.hoisted(() => ({
	fetchStats: vi.fn(),
	fetchSystemInfo: vi.fn(),
	fetchLogs: vi.fn(),
	fetchDisplays: vi.fn(),
	fetchBackups: vi.fn(),
	fetchStatus: vi.fn(),
	fetchPages: vi.fn(),
	fetchSpaces: vi.fn(),
	refreshCameras: vi.fn(),
	backupsFailed: undefined as unknown as { value: boolean },
	updateReadFailed: undefined as unknown as { value: boolean },
	logs: [] as { id: string; ts: string }[],
	admin: true,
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

	return {
		AppBreadcrumbs: Stub,
		ViewHeader: HeaderStub,
		injectStoresManager: () => ({ getStore: () => ({ findAll: () => mocks.logs, fetch: mocks.fetchLogs }) }),
		useFlashMessage: () => ({ error: mocks.flashError }),
		useLogger: () => ({ error: vi.fn() }),
	};
});

vi.mock('../../system', async () => {
	const { ref } = await import('vue');

	mocks.backupsFailed = ref(false);
	mocks.updateReadFailed = ref(false);

	return {
		RouteNames: { SYSTEM_INFO: 'system-info' },
		useSystemInfo: () => ({ systemInfo: ref(null), fetchSystemInfo: mocks.fetchSystemInfo, isLoading: ref(false) }),
		useBackups: () => ({ backups: ref([]), failed: mocks.backupsFailed, fetchBackups: mocks.fetchBackups }),
		useUpdateStatus: () => ({
			currentVersion: ref('1.0.0'),
			latestVersion: ref('1.0.0'),
			updateAvailable: ref(false),
			lastChecked: ref(null),
			changelogUrl: ref(null),
			isUpdating: ref(false),
			readFailed: mocks.updateReadFailed,
			fetchStatus: mocks.fetchStatus,
		}),
	};
});

vi.mock('../../system/store/keys', () => ({ logsEntriesStoreKey: Symbol('logs') }));

vi.mock('../../displays', async () => {
	const { ref } = await import('vue');

	return { useDisplays: () => ({ displays: ref([{ id: 'hall', online: true }]), isLoaded: ref(true), fetchDisplays: mocks.fetchDisplays }) };
});

vi.mock('../../dashboard', () => ({ usePages: () => ({ fetchPages: mocks.fetchPages }) }));

vi.mock('../../spaces', () => ({ useSpaces: () => ({ fetchSpaces: mocks.fetchSpaces }) }));

vi.mock('../../cameras/components/components', async () => {
	const { defineComponent: defineVueComponent } = await import('vue');

	return {
		CamerasOverview: defineVueComponent({
			setup(_, { expose }) {
				expose({ refresh: mocks.refreshCameras });

				return () => null;
			},
		}),
	};
});

vi.mock('../composables/useIsAdmin', async () => {
	const { ref } = await import('vue');

	return { useIsAdmin: () => ({ isAdmin: ref(mocks.admin) }) };
});

vi.mock('../components/components', () => {
	const Stub = { render: () => null };

	return {
		ApplicationLogs: { name: 'ApplicationLogs', props: ['systemLogs', 'loading', 'failed'], render: () => null },
		ApplicationOverview: Stub,
		QuickLinks: Stub,
		StatsCpu: Stub,
		StatsDashboard: { name: 'StatsDashboard', props: ['failed'], render: () => null },
		StatsDevices: Stub,
		StatsDevicesCommunication: Stub,
		StatsMemory: Stub,
		StatsSpaces: { name: 'StatsSpaces', props: ['loading', 'failed'], render: () => null },
		StatsUptime: Stub,
		SystemInformation: { name: 'SystemInformation', props: ['displaysTotal'], render: () => null },
	};
});

vi.mock('../composables/useStats', async () => {
	const { ref } = await import('vue');

	return { useStats: () => ({ stats: ref(null), fetchStats: mocks.fetchStats, isLoading: ref(false) }) };
});

describe('ViewStats', () => {
	let wrapper: VueWrapper;

	beforeEach(() => {
		for (const mock of [
			mocks.fetchStats,
			mocks.fetchSystemInfo,
			mocks.fetchLogs,
			mocks.fetchDisplays,
			mocks.fetchBackups,
			mocks.fetchStatus,
			mocks.fetchPages,
			mocks.fetchSpaces,
			mocks.refreshCameras,
		]) {
			mock.mockReset().mockResolvedValue(undefined);
		}

		mocks.flashError.mockReset();
		mocks.backupsFailed.value = false;
		mocks.updateReadFailed.value = false;
		mocks.logs = [];
		mocks.admin = true;
	});

	afterEach(() => {
		wrapper?.unmount();
	});

	it('reloads everything the page shows from the header Refresh button', async () => {
		wrapper = mount(ViewStats);
		await flushPromises();

		mocks.fetchStats.mockClear();
		mocks.fetchSystemInfo.mockClear();
		mocks.fetchLogs.mockClear();
		mocks.fetchPages.mockClear();
		mocks.fetchSpaces.mockClear();

		// The cameras panel reads its cameras itself when it is mounted
		expect(mocks.refreshCameras).not.toHaveBeenCalled();

		await wrapper.find('[data-test-id="overview-refresh"]').trigger('click');
		await flushPromises();

		expect(mocks.fetchStats).toHaveBeenCalledTimes(1);
		expect(mocks.fetchSystemInfo).toHaveBeenCalledTimes(1);
		expect(mocks.fetchLogs).toHaveBeenCalledTimes(1);
		expect(mocks.fetchPages).toHaveBeenCalledTimes(1);
		expect(mocks.fetchSpaces).toHaveBeenCalledTimes(1);
		expect(mocks.refreshCameras).toHaveBeenCalledTimes(1);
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

	it.each([
		['the cameras', (): unknown => mocks.refreshCameras.mockRejectedValueOnce(new Error('offline'))],
		['the update status', (): unknown => mocks.fetchStatus.mockImplementationOnce(() => Promise.resolve((mocks.updateReadFailed.value = true)))],
		['the backups', (): unknown => mocks.fetchBackups.mockImplementationOnce(() => Promise.resolve((mocks.backupsFailed.value = true)))],
	])('says so when %s could not be read again', async (_, fail) => {
		wrapper = mount(ViewStats);
		await flushPromises();

		fail();

		await wrapper.find('[data-test-id="overview-refresh"]').trigger('click');
		await flushPromises();

		expect(mocks.flashError).toHaveBeenCalledWith('statsModule.texts.refreshFailed');
	});

	it('tells the spaces tile that the spaces could not be read, until they are', async () => {
		mocks.fetchSpaces.mockRejectedValueOnce(new Error('offline'));

		wrapper = mount(ViewStats);
		await flushPromises();

		expect(wrapper.findComponent({ name: 'StatsSpaces' }).props('failed')).toBe(true);

		await wrapper.find('[data-test-id="overview-refresh"]').trigger('click');
		await flushPromises();

		expect(wrapper.findComponent({ name: 'StatsSpaces' }).props('failed')).toBe(false);
	});

	it('counts no displays while their last read failed', async () => {
		wrapper = mount(ViewStats);
		await flushPromises();

		const total = (): unknown => wrapper.findComponent({ name: 'SystemInformation' }).props('displaysTotal');
		const failed = (): unknown => wrapper.findComponent({ name: 'StatsDashboard' }).props('failed');

		const refresh = async (): Promise<void> => {
			await wrapper.find('[data-test-id="overview-refresh"]').trigger('click');
			await flushPromises();
		};

		expect([total(), failed()]).toEqual([1, false]);

		mocks.fetchDisplays.mockRejectedValueOnce(new Error('offline'));
		await refresh();

		expect([total(), failed()]).toEqual([null, true]);

		mocks.fetchPages.mockRejectedValueOnce(new Error('offline'));
		await refresh();

		expect([total(), failed()]).toEqual([1, true]);

		await refresh();

		expect([total(), failed()]).toEqual([1, false]);
	});

	it('shows the five newest log lines, newest first', async () => {
		mocks.logs = [3, 1, 6, 2, 5, 4].map((minute) => ({ id: String(minute), ts: `2026-12-28T10:0${minute}:00Z` }));

		wrapper = mount(ViewStats);
		await flushPromises();

		const lines = wrapper.findComponent({ name: 'ApplicationLogs' }).props('systemLogs') as { id: string }[];

		expect(lines.map((line) => line.id)).toEqual(['6', '5', '4', '3', '2']);
	});

	it('keeps the rest of the page when the logs cannot be read', async () => {
		mocks.fetchLogs.mockRejectedValue(new Error('offline'));

		wrapper = mount(ViewStats);
		await flushPromises();

		expect(wrapper.findComponent({ name: 'ApplicationLogs' }).props()).toMatchObject({ loading: false, failed: true });
		expect(mocks.flashError).not.toHaveBeenCalled();
	});

	it('reads the backups only for those who may', async () => {
		wrapper = mount(ViewStats);
		await flushPromises();

		expect(mocks.fetchBackups).toHaveBeenCalledTimes(1);

		mocks.admin = false;
		mocks.fetchBackups.mockClear();

		wrapper.unmount();
		wrapper = mount(ViewStats);
		await flushPromises();

		expect(mocks.fetchBackups).not.toHaveBeenCalled();
	});
});
