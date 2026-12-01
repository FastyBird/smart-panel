import { reactive, ref } from 'vue';

import { describe, expect, it, vi } from 'vitest';

import { mount } from '@vue/test-utils';

import type { IConfigPlugin } from '../../../modules/config/store/config-plugins.store.types';

import WledConfigForm from './wled-config-form.vue';

const useConfigPluginEditForm = vi.hoisted(() => vi.fn());

vi.mock('vue-i18n', async () => {
	const actual = await vi.importActual('vue-i18n');

	return { ...actual, useI18n: () => ({ t: (key: string) => key }) };
});

vi.mock('../../../modules/config', () => ({
	FormResult: { NONE: 'none', WORKING: 'working', OK: 'ok', ERROR: 'error' },
	Layout: { DEFAULT: 'default' },
	useConfigPluginEditForm,
}));

const mountForm = () => {
	const model = reactive({
		type: 'devices-wled-plugin',
		enabled: true,
		mdns: { enabled: true, interface: null, autoAdd: false },
		websocket: { enabled: true, reconnectInterval: 5000 },
		polling: { interval: 30000 },
		timeouts: { connectionTimeout: 10000, commandDebounce: 100 },
	});

	useConfigPluginEditForm.mockReturnValue({
		formEl: ref(),
		model,
		formChanged: ref(false),
		submit: vi.fn(),
		formResult: ref<string>('none'),
	});

	return mount(WledConfigForm, {
		props: { config: model as unknown as IConfigPlugin },
	});
};

describe('WledConfigForm', () => {
	it('draws one form section per group and leaves the plugin status to the host identity row', () => {
		const wrapper = mountForm();

		const sections = wrapper.findAll('[data-test-id="plugin-form-section"]');

		expect(sections.map((section) => section.get('h3').text())).toEqual([
			'devicesWledPlugin.headings.aboutMdns',
			'devicesWledPlugin.headings.aboutWebsocket',
			'devicesWledPlugin.headings.aboutPolling',
			'devicesWledPlugin.headings.aboutTimeouts',
		]);

		expect(wrapper.find('.el-alert').exists()).toBe(false);
		expect(wrapper.find('hr').exists()).toBe(false);
		expect(wrapper.text()).not.toContain('aboutPluginStatus');
	});
});
