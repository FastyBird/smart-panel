import { reactive, ref } from 'vue';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { flushPromises, mount } from '@vue/test-utils';

import { ApiRequestTimeoutError } from '../../../common/services/request-timeout';
import type { IConfigPlugin } from '../../../modules/config/store/config-plugins.store.types';

import OpenAiCodexConfigForm from './openai-codex-config-form.vue';

const useConfigPluginEditForm = vi.hoisted(() => vi.fn());

const mocks = vi.hoisted(() => ({
	GET: vi.fn(),
	POST: vi.fn(),
	flashError: vi.fn(),
}));

vi.mock('vue-i18n', async () => {
	const actual = await vi.importActual('vue-i18n');

	return { ...actual, useI18n: () => ({ t: (key: string) => key }) };
});

vi.mock('../../../common', async () => {
	const actual = await vi.importActual('../../../common');

	return { ...actual, useBackend: () => ({ client: { GET: mocks.GET, POST: mocks.POST } }) };
});

vi.mock('../../../common/composables/useFlashMessage', () => ({
	useFlashMessage: () => ({ success: vi.fn(), error: mocks.flashError }),
}));

vi.mock('../../../common/services/store', () => ({
	injectStoresManager: () => ({ getStore: () => ({ get: vi.fn() }) }),
}));

vi.mock('../../../modules/config', () => ({
	FormResult: { NONE: 'none', WORKING: 'working', OK: 'ok', ERROR: 'error' },
	Layout: { DEFAULT: 'default' },
	useConfigPluginEditForm,
}));

const mountForm = (connected: boolean = true) => {
	const model = reactive({
		type: 'buddy-openai-codex-plugin',
		enabled: true,
		clientId: 'client',
		model: 'gpt-codex',
		clientSecret: undefined as string | null | undefined,
		clientSecretConfigured: true,
		accessToken: undefined as string | null | undefined,
		accessTokenConfigured: connected,
		refreshToken: undefined as string | null | undefined,
		refreshTokenConfigured: connected,
	});
	const formResult = ref<string>('none');

	useConfigPluginEditForm.mockReturnValue({
		formEl: ref(),
		model,
		formChanged: ref(false),
		submit: vi.fn(),
		formResult,
		markSaved: vi.fn(),
	});

	const wrapper = mount(OpenAiCodexConfigForm, {
		props: { config: model as unknown as IConfigPlugin },
		attachTo: document.body,
	});

	return { wrapper, model, formResult };
};

describe('OpenAiCodexConfigForm', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it('keeps the client secret and the tokens in an advanced section that starts closed', async () => {
		const { wrapper } = mountForm();

		const sections = wrapper.findAll('[data-test-id="plugin-form-section"]');

		expect(sections).toHaveLength(2);

		const advancedBody = sections[1].get('[data-test-id="plugin-form-section-body"]');

		expect(advancedBody.isVisible()).toBe(false);
		expect(advancedBody.findAll('[data-test-id="secret-input-saved"]')).toHaveLength(3);

		await sections[1].get('[data-test-id="plugin-form-section-toggle"]').trigger('click');

		expect(advancedBody.isVisible()).toBe(true);

		wrapper.unmount();
	});

	it('locks every secret while a save runs, and shows them saved again after it', async () => {
		const { wrapper, formResult } = mountForm();

		await wrapper.findAll('[data-test-id="secret-input-replace"]')[1].trigger('click');
		await flushPromises();

		expect(wrapper.find('input[data-test-id="secret-input-field"]').exists()).toBe(true);

		formResult.value = 'working';
		await flushPromises();

		for (const button of wrapper.findAll('[data-test-id="secret-input-remove"]')) {
			expect(button.attributes('disabled')).toBeDefined();
		}

		formResult.value = 'ok';
		await flushPromises();

		expect(wrapper.findAll('[data-test-id="secret-input-saved"]')).toHaveLength(3);

		wrapper.unmount();
	});

	it('shows the translated timeout message when the authorize request times out', async () => {
		mocks.GET.mockRejectedValueOnce(new ApiRequestTimeoutError(30_000));

		const { wrapper } = mountForm(false);

		await wrapper.get('button.el-button--primary').trigger('click');
		await flushPromises();

		expect(mocks.flashError).toHaveBeenCalledWith('application.messages.requestTimedOut');

		wrapper.unmount();
	});

	it('shows the translated timeout message when the code exchange times out', async () => {
		mocks.GET.mockResolvedValueOnce({ data: { data: { authorize_url: 'https://auth.example/authorize' } } });
		mocks.POST.mockRejectedValueOnce(new ApiRequestTimeoutError(30_000));

		const { wrapper } = mountForm(false);

		await wrapper.get('button.el-button--primary').trigger('click');
		await flushPromises();

		await wrapper
			.get('input[placeholder="buddyOpenaiCodexPlugin.fields.config.callbackUrl.placeholder"]')
			.setValue('https://callback.example/?code=1');
		await wrapper.get('button.el-button--success').trigger('click');
		await flushPromises();

		expect(mocks.flashError).toHaveBeenCalledWith('application.messages.requestTimedOut');

		wrapper.unmount();
	});
});
