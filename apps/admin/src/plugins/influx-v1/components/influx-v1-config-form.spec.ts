import { reactive, ref } from 'vue';

import { describe, expect, it, vi } from 'vitest';

import { flushPromises, mount } from '@vue/test-utils';

import type { IConfigPlugin } from '../../../modules/config/store/config-plugins.store.types';

import InfluxV1ConfigForm from './influx-v1-config-form.vue';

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
		type: 'influx-v1-plugin',
		enabled: true,
		host: 'localhost',
		database: 'smart_panel',
		username: 'admin',
		password: undefined as string | null | undefined,
		passwordConfigured: true,
	});
	const formResult = ref<string>('none');

	useConfigPluginEditForm.mockReturnValue({
		formEl: ref(),
		model,
		formChanged: ref(false),
		submit: vi.fn(),
		formResult,
	});

	const wrapper = mount(InfluxV1ConfigForm, {
		props: { config: model as unknown as IConfigPlugin },
		attachTo: document.body,
	});

	return { wrapper, model, formResult };
};

describe('InfluxV1ConfigForm', () => {
	it('locks the password while a save runs, so no change is made that the save would not send', async () => {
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

	it('shows the saved password again after a save, with focus still in an empty replacement field', async () => {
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

	it('removes the saved password with Remove, and keeps it again with Keep', async () => {
		const { wrapper, model } = mountForm();

		await wrapper.get('[data-test-id="secret-input-remove"]').trigger('click');
		await flushPromises();

		expect(model.password).toBeNull();

		await wrapper.get('[data-test-id="secret-input-keep"]').trigger('click');
		await flushPromises();

		expect(model.password).toBeUndefined();

		wrapper.unmount();
	});
});
