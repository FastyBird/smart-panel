import { ref } from 'vue';

import { describe, expect, it, vi } from 'vitest';

import { mount } from '@vue/test-utils';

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
});
