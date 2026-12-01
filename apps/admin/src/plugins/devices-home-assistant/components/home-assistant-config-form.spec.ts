import { reactive, ref } from 'vue';

import { describe, expect, it, vi } from 'vitest';

import { flushPromises, mount } from '@vue/test-utils';

import type { IConfigPlugin } from '../../../modules/config/store/config-plugins.store.types';

import HomeAssistantConfigForm from './home-assistant-config-form.vue';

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

vi.mock('../composables/useDiscoveredInstances', () => ({
	useDiscoveredInstances: () => ({
		instances: ref([]),
		isLoading: ref(false),
		fetchInstances: vi.fn(),
		refreshInstances: vi.fn(),
	}),
}));

const mountForm = (supervisorMode = false) => {
	const model = reactive({
		type: 'devices-home-assistant-plugin',
		enabled: true,
		apiKey: undefined as string | null | undefined,
		apiKeyConfigured: true,
		hostname: 'homeassistant.local:8123',
	});
	const formResult = ref<string>('none');

	useConfigPluginEditForm.mockReturnValue({
		formEl: ref(),
		model,
		formChanged: ref(false),
		submit: vi.fn(),
		formResult,
	});

	const wrapper = mount(HomeAssistantConfigForm, {
		props: { config: { ...model, supervisorMode } as unknown as IConfigPlugin },
		attachTo: document.body,
	});

	return { wrapper, formResult };
};

describe('HomeAssistantConfigForm', () => {
	it('locks the access token under the supervisor, which supplies the connection itself', () => {
		const { wrapper } = mountForm(true);

		expect(wrapper.find('.el-alert').exists()).toBe(true);
		expect(wrapper.get('[data-test-id="secret-input-replace"]').attributes('disabled')).toBeDefined();
		expect(wrapper.get('[data-test-id="secret-input-remove"]').attributes('disabled')).toBeDefined();

		wrapper.unmount();
	});

	it('locks the access token while a save runs, and shows it saved again after the save', async () => {
		const { wrapper, formResult } = mountForm();

		expect(wrapper.find('.el-alert').exists()).toBe(false);

		await wrapper.get('[data-test-id="secret-input-replace"]').trigger('click');
		await flushPromises();

		formResult.value = 'working';
		await flushPromises();

		expect(wrapper.get('[data-test-id="secret-input-field"]').attributes('disabled')).toBeDefined();

		formResult.value = 'ok';
		await flushPromises();

		expect(wrapper.find('[data-test-id="secret-input-saved"]').exists()).toBe(true);
		expect(wrapper.get('[data-test-id="secret-input-replace"]').attributes('disabled')).toBeUndefined();

		wrapper.unmount();
	});
});
