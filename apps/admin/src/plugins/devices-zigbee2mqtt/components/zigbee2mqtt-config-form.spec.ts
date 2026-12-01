import { reactive, ref } from 'vue';

import { describe, expect, it, vi } from 'vitest';

import { flushPromises, mount } from '@vue/test-utils';

import type { IConfigPlugin } from '../../../modules/config/store/config-plugins.store.types';

import Zigbee2mqttConfigForm from './zigbee2mqtt-config-form.vue';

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

const mountForm = (connectionType: 'mqtt' | 'ws' = 'mqtt') => {
	const model = reactive({
		type: 'devices-zigbee2mqtt-plugin',
		enabled: true,
		connectionType,
		mqtt: {
			host: 'localhost',
			port: 1883,
			username: 'z2m',
			password: undefined as string | null | undefined,
			passwordConfigured: true,
			baseTopic: 'zigbee2mqtt',
			clientId: null,
			cleanSession: true,
			keepalive: 60,
			connectTimeout: 30000,
			reconnectInterval: 5000,
		},
		tls: {
			enabled: false,
			rejectUnauthorized: true,
			ca: null,
			cert: null,
			key: undefined as string | null | undefined,
			keyConfigured: false,
		},
		ws: { host: 'localhost', port: 8080, baseTopic: 'zigbee2mqtt', secure: false, connectTimeout: 30000, reconnectInterval: 5000 },
		discovery: { autoAdd: false, syncOnStartup: true },
	});
	const formResult = ref<string>('none');

	useConfigPluginEditForm.mockReturnValue({
		formEl: ref(),
		model,
		formChanged: ref(false),
		submit: vi.fn(),
		formResult,
	});

	const wrapper = mount(Zigbee2mqttConfigForm, {
		props: { config: model as unknown as IConfigPlugin },
		attachTo: document.body,
		global: { stubs: { Zigbee2mqttBridgeSettings: { template: '<div data-test-id="z2m-bridge-settings-stub" />' } } },
	});

	return { wrapper, formResult };
};

const headings = (wrapper: ReturnType<typeof mountForm>['wrapper']): string[] =>
	wrapper.findAll('section.plugin-form-section h3').map((heading) => heading.text());

describe('Zigbee2mqttConfigForm', () => {
	it('draws the MQTT broker, advanced and TLS sections for an MQTT connection, and no plugin status alert', () => {
		const { wrapper } = mountForm('mqtt');

		expect(headings(wrapper)).toEqual([
			'devicesZigbee2mqttPlugin.headings.aboutConnection',
			'devicesZigbee2mqttPlugin.headings.aboutMqtt',
			'devicesZigbee2mqttPlugin.headings.advancedMqttSettings',
			'devicesZigbee2mqttPlugin.headings.aboutTls',
			'devicesZigbee2mqttPlugin.bridgeSettings.title',
			'devicesZigbee2mqttPlugin.headings.aboutDiscovery',
		]);
		expect(wrapper.find('.el-alert').exists()).toBe(false);
		expect(wrapper.find('hr').exists()).toBe(false);

		wrapper.unmount();
	});

	it('draws the WebSocket sections for a WebSocket connection', () => {
		const { wrapper } = mountForm('ws');

		expect(headings(wrapper)).toEqual([
			'devicesZigbee2mqttPlugin.headings.aboutConnection',
			'devicesZigbee2mqttPlugin.headings.aboutWs',
			'devicesZigbee2mqttPlugin.headings.advancedWsSettings',
			'devicesZigbee2mqttPlugin.bridgeSettings.title',
			'devicesZigbee2mqttPlugin.headings.aboutDiscovery',
		]);

		wrapper.unmount();
	});

	it('locks the broker password while a save runs, and shows it saved again after the save', async () => {
		const { wrapper, formResult } = mountForm('mqtt');

		await wrapper.get('[data-test-id="secret-input-replace"]').trigger('click');
		await flushPromises();

		formResult.value = 'working';
		await flushPromises();

		expect(wrapper.get('input[name="mqttPassword"]').attributes('disabled')).toBeDefined();

		formResult.value = 'ok';
		await flushPromises();

		expect(wrapper.find('[data-test-id="secret-input-saved"]').exists()).toBe(true);
		expect(wrapper.get('[data-test-id="secret-input-replace"]').attributes('disabled')).toBeUndefined();

		wrapper.unmount();
	});
});
