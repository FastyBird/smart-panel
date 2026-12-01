import { reactive, ref } from 'vue';

import { describe, expect, it, vi } from 'vitest';

import { flushPromises, mount } from '@vue/test-utils';

import type { IHomeyConfig } from '../store/config.store.types';

import HomeyConfigForm from './homey-config-form.vue';

const useConfigPluginEditForm = vi.hoisted(() => vi.fn());
const model = reactive({
	type: 'devices-homey-plugin',
	enabled: true,
	url: 'http://homey.local:4859',
	apiKey: undefined as string | null | undefined,
	apiKeyConfigured: true,
	connectionTimeout: 10_000,
	reconciliationInterval: 300_000,
});

vi.mock('vue-i18n', async () => {
	const actual = await vi.importActual('vue-i18n');

	return { ...actual, useI18n: () => ({ t: (key: string) => key }) };
});

vi.mock('../../../modules/config', async () => {
	const { ConfigPluginEditFormSchema } = await vi.importActual<typeof import('../../../modules/config/schemas/plugins.schemas')>(
		'../../../modules/config/schemas/plugins.schemas'
	);

	return {
		ConfigPluginEditFormSchema,
		FormResult: { NONE: 'none', WORKING: 'working', OK: 'ok', ERROR: 'error' },
		Layout: { DEFAULT: 'default' },
		useConfigPluginEditForm,
	};
});

const formResult = ref<string>('none');

const mountForm = () => {
	model.apiKey = undefined;
	formResult.value = 'none';

	useConfigPluginEditForm.mockReturnValue({
		formEl: ref(),
		model,
		formChanged: ref(false),
		submit: vi.fn(),
		formResult,
	});

	return mount(HomeyConfigForm, {
		props: { config: model as IHomeyConfig },
		global: {
			stubs: {
				HomeyConnectionPanel: {
					name: 'HomeyConnectionPanel',
					props: ['candidateUrl', 'candidateApiKey'],
					template: '<div data-test-id="homey-connection-panel-stub" />',
				},
			},
		},
	});
};

describe('HomeyConfigForm', () => {
	it('shows only the supported local connection settings', () => {
		const wrapper = mountForm();

		expect(wrapper.find('[name="url"]').exists()).toBe(true);
		expect(wrapper.find('[name="mode"]').exists()).toBe(false);
		expect(wrapper.text()).toContain('devicesHomeyPlugin.config.local.title');
		const permissions = wrapper.get('[data-test-id="homey-api-key-permissions"]');
		expect(permissions.text()).toContain('homey.system.readonly');
		expect(permissions.text()).toContain('homey.zone.readonly');
		expect(permissions.text()).toContain('homey.device.readonly');
		expect(permissions.text()).toContain('homey.device.control');
		const sections = wrapper.findAll('[data-test-id="plugin-form-section"]');
		expect(sections.map((section) => section.get('h3').text())).toEqual(['devicesHomeyPlugin.config.local.title', 'devicesHomeyPlugin.status.title']);
		expect(sections[1].find('[data-test-id="homey-connection-panel-stub"]').exists()).toBe(true);
		expect(wrapper.find('.el-alert').exists()).toBe(false);
	});

	it('passes only newly entered candidate credentials into the connection panel', async () => {
		const wrapper = mountForm();
		const panel = wrapper.getComponent({ name: 'HomeyConnectionPanel' });

		expect(panel.props()).toEqual(expect.objectContaining({ candidateUrl: 'http://homey.local:4859', candidateApiKey: undefined }));

		model.apiKey = 'new-candidate-key';
		await wrapper.vm.$nextTick();

		expect(panel.props('candidateApiKey')).toBe('new-candidate-key');
	});

	it('locks the API key while a save runs, and shows it saved again after the save', async () => {
		const wrapper = mountForm();

		await wrapper.get('[data-test-id="secret-input-replace"]').trigger('click');
		await flushPromises();

		formResult.value = 'working';
		await flushPromises();

		expect(wrapper.get('input[data-test-id="secret-input-field"]').attributes('disabled')).toBeDefined();

		formResult.value = 'ok';
		await flushPromises();

		expect(wrapper.find('[data-test-id="secret-input-saved"]').exists()).toBe(true);
		expect(wrapper.get('[data-test-id="secret-input-remove"]').attributes('disabled')).toBeUndefined();
	});
});
