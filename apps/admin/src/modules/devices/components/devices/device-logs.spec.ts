import { computed, ref } from 'vue';

import { ElDrawer } from 'element-plus';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';

import { ListFilterBar } from '../../../../common';
import { SystemModuleLogEntrySource, SystemModuleLogEntryType } from '../../../../openapi.constants';
import type { ILogEntry } from '../../../system/store/logs-entries.store.types';

import DeviceLogs from './device-logs.vue';

enableAutoUnmount(afterEach);

const mocks = vi.hoisted(() => ({ download: vi.fn() }));

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({ t: (key: string) => key, locale: { value: 'en-US' } }),
}));

vi.mock('../../../../modules/system', () => ({
	SystemLogDetail: { name: 'SystemLogDetail', props: ['systemLog', 'narrow'], render: () => null },
	SystemLogsList: {
		name: 'SystemLogsList',
		props: ['items', 'loading', 'hasMore', 'filtersActive', 'failed'],
		emits: ['open', 'load-more', 'reset-filters', 'retry'],
		render: () => null,
	},
}));

vi.mock('../../../../modules/system/utils/system.utils', () => ({ downloadLogs: mocks.download }));

const entry = (id: string, type: SystemModuleLogEntryType, message: string): ILogEntry =>
	({ id, ts: '2026-12-29T10:00:00.000Z', source: SystemModuleLogEntrySource.backend, level: 3, type, message, user: {}, context: {} }) as ILogEntry;

const LOGS = [entry('a', SystemModuleLogEntryType.error, 'Request timed out'), entry('b', SystemModuleLogEntryType.info, 'Relay turned on')];

const render = () => {
	const refreshLogs = vi.fn().mockResolvedValue(undefined);

	const wrapper = mount(DeviceLogs, {
		props: {
			deviceId: 'lamp',
			logs: computed(() => LOGS),
			hasMore: ref(false),
			isLoading: ref(false),
			failed: ref(true),
			liveRef: ref(false),
			fetchLogs: vi.fn(),
			loadMoreLogs: vi.fn(),
			refreshLogs,
		},
	});

	const list = () => wrapper.findComponent({ name: 'SystemLogsList' });

	return { wrapper, list, refreshLogs, shown: (): string[] => (list().props('items') as ILogEntry[]).map((item) => item.id) };
};

describe('DeviceLogs', () => {
	it('narrows the lines by text and by level, and shows them all again on reset', async () => {
		const { wrapper, list, shown } = render();
		const bar = wrapper.findComponent(ListFilterBar);

		expect(shown()).toEqual(['a', 'b']);
		expect(list().props('filtersActive')).toBe(false);

		bar.vm.$emit('update:search', 'relay');
		await flushPromises();

		expect(shown()).toEqual(['b']);

		bar.vm.$emit('quick-filter', 'level', SystemModuleLogEntryType.error);
		await flushPromises();

		expect(shown()).toEqual([]);
		expect(list().props('filtersActive')).toBe(true);

		list().vm.$emit('reset-filters');
		await flushPromises();

		expect(shown()).toEqual(['a', 'b']);
	});

	it('opens a line in a drawer', async () => {
		const { wrapper, list } = render();
		const drawer = () => wrapper.findAllComponents(ElDrawer).find((item) => item.props('title') === 'systemModule.headings.systemLogs.detail');

		expect(drawer()?.props('modelValue')).toBe(false);

		list().vm.$emit('open', 'b');
		await flushPromises();

		expect(drawer()?.props('modelValue')).toBe(true);
	});

	it('tells the list about a failed read, which Try again repeats', () => {
		const { list, refreshLogs } = render();

		expect(list().props('failed')).toBe(true);

		list().vm.$emit('retry');

		expect(refreshLogs).toHaveBeenCalledTimes(1);
	});

	it('downloads the lines it shows', async () => {
		const { wrapper } = render();

		wrapper.findComponent(ListFilterBar).vm.$emit('quick-filter', 'level', SystemModuleLogEntryType.info);
		await flushPromises();

		await wrapper.get('[data-test-id="device-logs-download"]').trigger('click');

		expect(mocks.download).toHaveBeenCalledWith([LOGS[1]], 'device-lamp');
	});
});
