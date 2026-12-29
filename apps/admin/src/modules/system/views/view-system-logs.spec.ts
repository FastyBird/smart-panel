import type { Ref } from 'vue';

import { ElDrawer } from 'element-plus';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';

import { ListFilterBar, ViewHeader } from '../../../common';
import { SystemModuleLogEntrySource, SystemModuleLogEntryType } from '../../../openapi.constants';
import type { ISystemLogsFilter } from '../composables/types';
import type { ILogEntry } from '../store/logs-entries.store.types';
import { RouteNames } from '../system.constants';

import ViewSystemLogs from './view-system-logs.vue';

enableAutoUnmount(afterEach);

const mocks = vi.hoisted(() => ({
	isPhone: null as unknown as Ref<boolean>,
	isDesktop: null as unknown as Ref<boolean>,
	route: null as unknown as { name: string; params: Record<string, string>; query: Record<string, string> },
	push: vi.fn(),
	download: vi.fn(),
	fetchSystemLogs: vi.fn(),
	refreshSystemLogs: vi.fn(),
	loadMoreSystemLogs: vi.fn(),
	filters: null as unknown as Ref<ISystemLogsFilter>,
	systemLogs: null as unknown as Ref<ILogEntry[]>,
	failed: null as unknown as Ref<boolean>,
	error: vi.fn(),
}));

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({ t: (key: string) => key, locale: { value: 'en-US' } }),
}));

vi.mock('vue-meta', () => ({
	useMeta: vi.fn(),
}));

vi.mock('vue-router', async () => {
	const actual = await vi.importActual<typeof import('vue-router')>('vue-router');
	const { reactive } = await import('vue');

	mocks.route = reactive({ name: 'system_module-system_logs', params: {}, query: { page: '1' } });

	return {
		...actual,
		useRoute: () => mocks.route,
		useRouter: () => ({ push: mocks.push, resolve: () => ({ href: '/' }) }),
	};
});

vi.mock('../../../common', async () => {
	const actual = await vi.importActual<typeof import('../../../common')>('../../../common');
	const { defineComponent: defineVueComponent, ref } = await import('vue');

	mocks.isPhone = ref(false);
	mocks.isDesktop = ref(true);

	return {
		...actual,
		downloadTextFile: mocks.download,
		AppBreadcrumbs: defineVueComponent({ name: 'AppBreadcrumbs', props: ['items'], setup: () => () => null }),
		useDayTime: () => ({ formatExactTime: (date: Date) => date.toISOString(), isToday: () => true }),
		useFlashMessage: () => ({ success: vi.fn(), error: mocks.error, info: vi.fn() }),
		useSizeClass: () => ({
			isPhone: mocks.isPhone,
			isTabletPortrait: ref(false),
			isTabletLandscape: ref(false),
			isDesktop: mocks.isDesktop,
			isTouch: ref(false),
			sizeClass: ref('dt'),
		}),
	};
});

vi.mock('../composables/useSystemLogsDataSource', async () => {
	const { computed, ref } = await import('vue');

	mocks.filters = ref({ search: undefined, levels: [], sources: [], tag: undefined });
	mocks.systemLogs = ref([]);
	mocks.failed = ref(false);

	return {
		useSystemLogsDataSource: () => ({
			systemLogs: mocks.systemLogs,
			hasMore: ref(false),
			areLoading: ref(false),
			loaded: computed(() => true),
			failed: mocks.failed,
			fetchSystemLogs: mocks.fetchSystemLogs,
			loadMoreSystemLogs: mocks.loadMoreSystemLogs,
			refreshSystemLogs: mocks.refreshSystemLogs,
			filters: mocks.filters,
			filtersActive: computed(() => mocks.filters.value.levels.length > 0),
			resetFilter: vi.fn(),
			live: ref(false),
		}),
	};
});

const entry = (id: string): ILogEntry =>
	({
		id,
		ts: '2026-11-26T10:00:00.000Z',
		source: SystemModuleLogEntrySource.backend,
		level: 3,
		type: SystemModuleLogEntryType.info,
		message: `Message ${id}`,
		user: {},
		context: {},
	}) as ILogEntry;

const LogDetail = { name: 'LogDetail', props: ['inPane'], emits: ['show-source'], render: () => null };

const RouterView = {
	name: 'RouterView',
	setup:
		(_: unknown, { slots }: { slots: { default?: (scope: { Component: unknown }) => unknown } }) =>
		() =>
			slots.default?.({ Component: LogDetail }),
};

// The tabs read the backups on their own; they have a spec of their own
const SystemTabs = { name: 'SystemTabs', props: ['active', 'backupsCount'], template: '<div />' };

const mountView = () => mount(ViewSystemLogs, { global: { stubs: { RouterView, SystemTabs } } });

describe('ViewSystemLogs', () => {
	beforeEach(() => {
		vi.clearAllMocks();

		mocks.isPhone.value = false;
		mocks.isDesktop.value = true;
		mocks.route.name = RouteNames.SYSTEM_LOGS;
		mocks.route.params = {};
		mocks.filters.value = { search: undefined, levels: [], sources: [], tag: undefined };
		mocks.systemLogs.value = [entry('a'), entry('b')];
		mocks.failed.value = false;
		mocks.fetchSystemLogs.mockResolvedValue(undefined);

		Element.prototype.scrollTo = vi.fn();
	});

	it('reads the entries and shows them alone until one is picked', async () => {
		const wrapper = mountView();
		await flushPromises();

		expect(mocks.fetchSystemLogs).toHaveBeenCalledTimes(1);
		expect(wrapper.find('[data-test-id="system-logs-detail"]').exists()).toBe(false);
		expect(wrapper.findAll('tbody tr')).toHaveLength(2);
	});

	it('shows the open entry beside the table on desktop, and leaves it with the list query', async () => {
		mocks.route.name = RouteNames.SYSTEM_LOG_DETAIL;
		mocks.route.params = { id: 'a' };

		const wrapper = mountView();
		await flushPromises();

		expect(wrapper.findAll('tbody tr')).toHaveLength(2);

		await wrapper.get('[data-test-id="system-logs-detail-close"]').trigger('click');

		expect(mocks.push).toHaveBeenCalledWith({ name: RouteNames.SYSTEM_LOGS, query: { page: '1' } });
	});

	it('shows the open entry in a drawer over the table on tablet', async () => {
		mocks.isDesktop.value = false;

		const wrapper = mountView();
		await flushPromises();

		const drawer = () => wrapper.findAllComponents(ElDrawer).find((item) => item.props('title') === 'systemModule.headings.systemLogs.detail');

		expect(drawer()?.props('modelValue')).toBe(false);

		mocks.route.name = RouteNames.SYSTEM_LOG_DETAIL;
		mocks.route.params = { id: 'a' };
		await flushPromises();

		expect(drawer()?.props('modelValue')).toBe(true);
		expect(wrapper.find('[data-test-id="system-logs-detail"]').exists()).toBe(false);
	});

	it('downloads the entries it shows, the oldest first', async () => {
		const wrapper = mountView();
		await flushPromises();

		await wrapper.get('[data-test-id="system-logs-download"]').trigger('click');

		expect(mocks.download).toHaveBeenCalledWith(
			'2026-11-26T10:00:00.000Z INFO [backend] Message b\n2026-11-26T10:00:00.000Z INFO [backend] Message a\n',
			expect.stringMatching(/^smart-panel-.+\.log$/),
			'text/plain'
		);
	});

	it('shows the System tabs with Logs active', async () => {
		const wrapper = mountView();
		await flushPromises();

		expect(wrapper.findComponent({ name: 'SystemTabs' }).props('active')).toBe('logs');
	});

	it('opens an entry on its route, keeping the list query', async () => {
		const wrapper = mountView();
		await flushPromises();

		await wrapper.findAll('tbody tr')[1].trigger('click');

		expect(mocks.push).toHaveBeenCalledWith({ name: RouteNames.SYSTEM_LOG_DETAIL, params: { id: 'b' }, query: { page: '1' } });
	});

	it('on phone gives an open entry the whole page, without the list or its header', async () => {
		mocks.isPhone.value = true;
		mocks.route.name = RouteNames.SYSTEM_LOG_DETAIL;
		mocks.route.params = { id: 'a' };

		const wrapper = mountView();
		await flushPromises();

		expect(wrapper.findComponent(ViewHeader).exists()).toBe(false);
		expect(wrapper.find('[data-test-id="system-logs-row"]').exists()).toBe(false);
	});

	it.each([[false], [true]])('shows the logs of what wrote the open entry, over it on phone (phone: %s)', async (phone) => {
		mocks.isPhone.value = phone;
		mocks.isDesktop.value = !phone;
		mocks.route.name = RouteNames.SYSTEM_LOG_DETAIL;
		mocks.route.params = { id: 'a' };
		mocks.filters.value = { search: 'socket', levels: [SystemModuleLogEntryType.error], sources: [], tag: undefined };

		const wrapper = mountView();
		await flushPromises();

		wrapper.findComponent(LogDetail).vm.$emit('show-source', { ...entry('a'), tag: 'devices' });
		await flushPromises();

		expect(mocks.filters.value).toEqual({ search: undefined, levels: [], sources: [SystemModuleLogEntrySource.backend], tag: 'devices' });
		expect(mocks.push.mock.calls).toEqual(phone ? [[{ name: RouteNames.SYSTEM_LOGS, query: { page: '1' } }]] : []);
	});

	it('offers the download on phone too', async () => {
		mocks.isPhone.value = true;

		const wrapper = mountView();
		await flushPromises();

		expect(wrapper.find('[data-test-id="system-logs-download"]').exists()).toBe(true);
		expect(wrapper.find('[data-test-id="system-logs-live"]').exists()).toBe(false);
	});

	it('counts the drawer filters on the filter bar, the search left out', async () => {
		mocks.filters.value = {
			search: 'socket',
			levels: [SystemModuleLogEntryType.error],
			sources: [SystemModuleLogEntrySource.admin],
			tag: undefined,
		};

		const wrapper = mountView();
		await flushPromises();

		expect(wrapper.findComponent(ListFilterBar).props('search')).toBe('socket');
		expect(wrapper.findComponent(ListFilterBar).props('activeCount')).toBe(2);
	});

	it('says when the entries cannot be read, and reads them again on retry', async () => {
		mocks.systemLogs.value = [];
		mocks.fetchSystemLogs.mockImplementation(() => {
			mocks.failed.value = true;

			return Promise.reject(new Error('offline'));
		});
		mocks.refreshSystemLogs.mockImplementation(() => {
			mocks.failed.value = false;

			return Promise.resolve();
		});

		const wrapper = mountView();
		await flushPromises();

		expect(mocks.error).toHaveBeenCalledWith('systemModule.messages.misc.requestError');

		await wrapper.get('[data-test-id="system-logs-error"] button').trigger('click');
		await flushPromises();

		expect(mocks.refreshSystemLogs).toHaveBeenCalledTimes(1);
		expect(wrapper.find('[data-test-id="system-logs-error"]').exists()).toBe(false);
	});
});
