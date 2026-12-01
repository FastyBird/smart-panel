import { reactive, ref } from 'vue';

import { describe, expect, it, vi } from 'vitest';

import { flushPromises, mount } from '@vue/test-utils';

import type { IConfigPlugin } from '../../../modules/config/store/config-plugins.store.types';

import SlackConfigForm from './slack-config-form.vue';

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
		type: 'notifications-slack-plugin',
		enabled: true,
		minSeverity: 'warning',
		webhookUrl: undefined as string | null | undefined,
		webhookUrlConfigured: true,
	});
	const formResult = ref<string>('none');

	useConfigPluginEditForm.mockReturnValue({
		formEl: ref(),
		model,
		formChanged: ref(false),
		submit: vi.fn(),
		formResult,
	});

	const wrapper = mount(SlackConfigForm, {
		props: { config: model as unknown as IConfigPlugin },
		attachTo: document.body,
	});

	return { wrapper, model, formResult };
};

describe('SlackConfigForm', () => {
	it('locks the webhook URL while a save runs, so no change is made that the save would not send', async () => {
		const { wrapper, formResult } = mountForm();

		expect(wrapper.get('[data-test-id="secret-input-replace"]').attributes('disabled')).toBeUndefined();

		formResult.value = 'working';
		await flushPromises();

		expect(wrapper.get('[data-test-id="secret-input-replace"]').attributes('disabled')).toBeDefined();
		expect(wrapper.get('[data-test-id="secret-input-remove"]').attributes('disabled')).toBeDefined();

		formResult.value = 'ok';
		await flushPromises();

		expect(wrapper.get('[data-test-id="secret-input-replace"]').attributes('disabled')).toBeUndefined();

		wrapper.unmount();
	});

	it('shows the saved webhook URL again after a save, with focus still in an empty replacement field', async () => {
		const { wrapper, formResult } = mountForm();

		await wrapper.get('[data-test-id="secret-input-replace"]').trigger('click');
		await flushPromises();

		expect(wrapper.find('input[data-test-id="secret-input-field"]').exists()).toBe(true);

		formResult.value = 'working';
		await flushPromises();
		formResult.value = 'ok';
		await flushPromises();

		expect(wrapper.find('[data-test-id="secret-input-saved"]').exists()).toBe(true);

		wrapper.unmount();
	});

	it('removes the saved webhook URL with Remove, and keeps it again with Keep', async () => {
		const { wrapper, model } = mountForm();

		await wrapper.get('[data-test-id="secret-input-remove"]').trigger('click');
		await flushPromises();

		expect(model.webhookUrl).toBeNull();

		await wrapper.get('[data-test-id="secret-input-keep"]').trigger('click');
		await flushPromises();

		expect(model.webhookUrl).toBeUndefined();

		wrapper.unmount();
	});
});
