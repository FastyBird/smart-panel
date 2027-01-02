import { ref } from 'vue';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';

import { FormResult } from '../../config';

import BuddyConfigForm from './buddy-config-form.vue';

enableAutoUnmount(afterEach);

const mocks = vi.hoisted(() => ({ submit: vi.fn(), savePersonality: vi.fn() }));

const formResult = ref<string>('none');
const personalityContent = ref<string>('Friendly');

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({ t: (key: string) => key }),
}));

vi.mock('../../../common', async (importOriginal) => ({
	...(await importOriginal<typeof import('../../../common')>()),
	useFlashMessage: () => ({ error: vi.fn(), success: vi.fn() }),
}));

vi.mock('../../config', async (importOriginal) => ({
	...(await importOriginal<typeof import('../../config')>()),
	useConfigModuleEditForm: ({ config }: { config: object }) => ({
		formEl: ref(undefined),
		model: config,
		formChanged: ref(false),
		submit: mocks.submit,
		formResult,
	}),
}));

vi.mock('../composables/useBuddyPersonality', () => ({
	useBuddyPersonality: () => ({
		personalityContent,
		personalityError: ref(null),
		fetchPersonality: vi.fn(),
		savePersonality: mocks.savePersonality,
	}),
}));

vi.mock('../composables/useBuddyProviders', () => ({
	useBuddyProviders: () => ({ providerStatuses: ref([]), providerFetchFailed: ref(false), fetchProviderStatuses: vi.fn() }),
}));

vi.mock('../composables/useBuddySttProviders', () => ({
	useBuddySttProviders: () => ({ sttProviderStatuses: ref([]), sttProviderFetchFailed: ref(false), fetchSttProviderStatuses: vi.fn() }),
}));

vi.mock('../composables/useBuddyTtsProviders', () => ({
	useBuddyTtsProviders: () => ({ ttsProviderStatuses: ref([]), ttsProviderFetchFailed: ref(false), fetchTtsProviderStatuses: vi.fn() }),
}));

const render = async (personality?: string) => {
	const wrapper = mount(BuddyConfigForm, { props: { config: { type: 'buddy-module', enabled: true } as never, remoteFormSubmit: false } });

	await flushPromises();

	if (personality) {
		await wrapper.find('textarea[name="personality"]').setValue(personality);
	}

	return {
		wrapper,
		results: () => (wrapper.emitted('update:remote-form-result') ?? []).map(([result]) => result),
		changed: () => wrapper.emitted('update:remote-form-changed')?.at(-1)?.[0],
	};
};

describe('BuddyConfigForm', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		formResult.value = FormResult.NONE;
		personalityContent.value = 'Friendly';
		mocks.submit.mockImplementation(async () => {
			formResult.value = FormResult.WORKING;
			await flushPromises();
			formResult.value = FormResult.OK;
		});
	});

	it('is saved only once the personality is saved too', async () => {
		let finish: (saved: boolean) => void = () => {};

		mocks.savePersonality.mockReturnValue(new Promise<boolean>((resolve) => (finish = resolve)));

		const { wrapper, results, changed } = await render('Formal');

		await wrapper.setProps({ remoteFormSubmit: true });
		await flushPromises();
		await vi.waitFor(() => expect(mocks.savePersonality).toHaveBeenCalledWith('Formal'));

		// The result of the settings alone passes meanwhile, and is not the end of the save
		formResult.value = FormResult.NONE;
		await flushPromises();
		expect(results()).toEqual([FormResult.WORKING]);

		personalityContent.value = 'Formal';
		finish(true);
		await flushPromises();

		expect(results()).toEqual([FormResult.WORKING, FormResult.OK]);
		expect(changed()).toBe(false);
	});

	it('is never said to be saved when the personality is not, and can be saved again', async () => {
		mocks.savePersonality.mockResolvedValue(false);

		const { wrapper, results, changed } = await render('Formal');

		await wrapper.setProps({ remoteFormSubmit: true });
		await vi.waitFor(() => expect(results()).toEqual([FormResult.WORKING, FormResult.ERROR]));

		expect(changed()).toBe(true);

		await wrapper.setProps({ remoteFormSubmit: false });
		await wrapper.setProps({ remoteFormSubmit: true });
		await vi.waitFor(() => expect(mocks.savePersonality).toHaveBeenCalledTimes(2));
	});

	it('follows the settings when they can not be saved or the personality did not change', async () => {
		const { wrapper, results } = await render();

		await wrapper.setProps({ remoteFormSubmit: true });
		await vi.waitFor(() => expect(results()).toEqual([FormResult.WORKING, FormResult.OK]));
		expect(mocks.savePersonality).not.toHaveBeenCalled();

		mocks.submit.mockImplementation(async () => {
			formResult.value = FormResult.NONE;

			throw new Error('not valid');
		});

		await wrapper.find('textarea[name="personality"]').setValue('Formal');
		await wrapper.setProps({ remoteFormSubmit: false });
		await wrapper.setProps({ remoteFormSubmit: true });
		await vi.waitFor(() => expect(results().at(-1)).toBe(FormResult.NONE));
		expect(mocks.savePersonality).not.toHaveBeenCalled();
	});
});
