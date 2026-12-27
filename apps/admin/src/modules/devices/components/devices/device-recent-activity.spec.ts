import { ref } from 'vue';

import { describe, expect, it, vi } from 'vitest';

import { mount } from '@vue/test-utils';

import type { ILogEntry } from '../../../system/store/logs-entries.store.types';

import DeviceRecentActivity from './device-recent-activity.vue';

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({ t: (key: string) => key, locale: ref('en-US') }),
}));

describe('DeviceRecentActivity', () => {
	it.each([
		[{}, 'loadingActivity'],
		[{ loaded: true }, 'noActivity'],
		[{ failed: true }, 'activityNotLoaded'],
	])('tells an empty log, a running read and a failed one apart: %o', (props, text) => {
		expect(mount(DeviceRecentActivity, { props: { logs: [], ...props } }).text()).toContain(`devicesModule.texts.devices.${text}`);
	});

	it('says that the entries it still has may be out of date after a failed read', () => {
		const logs = [{ id: 'log-1', ts: new Date().toISOString(), type: 'info', message: 'Came online' }] as unknown as ILogEntry[];

		expect(mount(DeviceRecentActivity, { props: { logs, loaded: true } }).text()).not.toContain('activityNotLoaded');

		const text = mount(DeviceRecentActivity, { props: { logs, loaded: true, failed: true } }).text();

		expect(text).toContain('Came online');
		expect(text).toContain('devicesModule.texts.devices.activityNotLoaded');
	});
});
