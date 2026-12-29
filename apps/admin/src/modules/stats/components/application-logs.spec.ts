import { beforeEach, describe, expect, it, vi } from 'vitest';

import { mount } from '@vue/test-utils';

import { SystemModuleLogEntryType } from '../../../openapi.constants';

import ApplicationLogs from './application-logs.vue';

const mocks = vi.hoisted(() => ({ admin: true }));

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({ t: (key: string) => key }),
}));

vi.mock('../composables/useIsAdmin', async () => {
	const { ref } = await import('vue');

	return { useIsAdmin: () => ({ isAdmin: ref(mocks.admin) }) };
});

vi.mock('../../../common', () => ({
	useDayTime: () => ({ formatDayTime: () => 'Today 10:00', formatTime: () => '10:00' }),
	StateView: { name: 'StateView', props: ['kind', 'title'], template: '<div :data-kind="kind">{{ title }}</div>' },
	StatusTag: { name: 'StatusTag', props: ['status', 'label'], template: '<span :data-status="status">{{ label }}</span>' },
}));

vi.mock('../../system', () => ({ RouteNames: { SYSTEM_LOGS: 'system-logs' } }));

const line = (id: string, type: SystemModuleLogEntryType, message: string) => ({
	id,
	ts: '2026-11-25T10:00:00Z',
	type,
	source: 'backend',
	tag: 'api',
	message,
});

const render = (props: Record<string, unknown> = {}) =>
	mount(ApplicationLogs, {
		props: { systemLogs: [], ...props } as never,
		global: { stubs: { RouterLink: { props: ['to'], template: '<a :data-to="JSON.stringify(to)"><slot /></a>' } } },
	});

describe('ApplicationLogs', () => {
	beforeEach(() => {
		mocks.admin = true;
	});

	it('shows each line with its time, source and level: failures as danger, warnings as warn, the rest neutral', () => {
		const wrapper = render({
			systemLogs: [
				line('1', SystemModuleLogEntryType.error, 'Broken'),
				line('2', SystemModuleLogEntryType.warn, 'Careful'),
				line('3', SystemModuleLogEntryType.success, 'Done'),
				line('4', SystemModuleLogEntryType.info, 'Note'),
			],
		});

		expect(wrapper.findAll('[data-status]').map((tag) => tag.attributes('data-status'))).toEqual(['danger', 'warn', 'ok', 'info']);
		expect(wrapper.get('[data-test-id="application-logs-row"]').text()).toMatch(/10:00.*statsModule\.sources\.backend · api.*Broken/s);
	});

	it('names the source of a line without a tag', () => {
		const wrapper = render({ systemLogs: [{ ...line('1', SystemModuleLogEntryType.info, 'Note'), tag: undefined }] });

		expect(wrapper.get('[data-test-id="application-logs-source"]').text()).toBe('statsModule.sources.backend');
	});

	it('says that the lines may be old when the last read failed', async () => {
		const wrapper = render({ systemLogs: [line('1', SystemModuleLogEntryType.info, 'Note')] });

		expect(wrapper.find('[data-test-id="application-logs-stale"]').exists()).toBe(false);

		await wrapper.setProps({ failed: true });

		expect(wrapper.get('[data-test-id="application-logs-stale"]').text()).toBe('systemModule.texts.systemLogs.stale');
		expect(wrapper.findAll('[data-test-id="application-logs-row"]')).toHaveLength(1);
	});

	it.each([
		[{}, 'empty', 'statsModule.texts.noLogs'],
		[{ loading: true }, 'loading', 'statsModule.texts.loadingLogs'],
		[{ failed: true }, 'error', 'statsModule.texts.logsFailed'],
	])('says why there are no lines: %o', (props, kind, title) => {
		expect(render(props).get(`[data-kind="${kind}"]`).text()).toBe(title);
	});

	it('links the whole log for those who may open it', () => {
		expect(render().get('[data-test-id="application-logs-open"]').attributes('data-to')).toBe('{"name":"system-logs"}');

		mocks.admin = false;

		expect(render().find('[data-test-id="application-logs-open"]').exists()).toBe(false);
	});
});
