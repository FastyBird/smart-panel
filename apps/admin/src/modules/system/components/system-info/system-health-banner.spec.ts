import { ElAlert } from 'element-plus';
import { describe, expect, it, vi } from 'vitest';

import { mount } from '@vue/test-utils';

import SystemHealthBanner from './system-health-banner.vue';

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({ t: (key: string) => key }),
}));

const OK = { undervoltage: false, frequencyCapping: false, throttling: false, softTempLimit: false };

describe('SystemHealthBanner', () => {
	it.each([[OK], [null]])('stays away without a reported problem (%j)', (throttleStatus) => {
		expect(mount(SystemHealthBanner, { props: { throttleStatus } }).findComponent(ElAlert).exists()).toBe(false);
	});

	it('names each power or temperature problem', () => {
		const alert = mount(SystemHealthBanner, {
			props: { throttleStatus: { ...OK, undervoltage: true, softTempLimit: true } },
		}).findComponent(ElAlert);

		expect(alert.props('type')).toBe('error');
		expect(alert.props('title')).toBe('systemModule.health.problemTitle');
		expect(alert.props('description')).toBe('systemModule.systemInfo.undervoltage · systemModule.systemInfo.softTempLimit');
	});
});
