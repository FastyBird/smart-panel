import { type ComponentPublicInstance, ref } from 'vue';

import { ElForm, ElFormItem, ElSelect } from 'element-plus';
import { v4 as uuid } from 'uuid';
import { type Mock, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { VueWrapper, flushPromises, mount } from '@vue/test-utils';

import { injectStoresManager, useFlashMessage } from '../../../../common';
import { UsersModuleUserRole } from '../../../../openapi.constants';
import { FormResult } from '../../auth.constants';
import type { SessionStore } from '../../store/session.store.types';

import type { SettingsProfileFormProps } from './settings-profile-form.types';
import SettingsProfileForm from './settings-profile-form.vue';

type SettingsPasswordFormInstance = ComponentPublicInstance<SettingsProfileFormProps>;

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({
		t: (key: string) => key,
		locale: { value: 'en-US' },
	}),
}));

const mockFlash = {
	success: vi.fn(),
	error: vi.fn(),
	exception: vi.fn(),
};

const theme = ref('auto');

vi.mock('../../../../common', () => ({
	PluginFormSection: { template: '<div><slot /></div>' },
	UserAvatar: { props: ['email'], template: '<div data-test-id="avatar"><slot /></div>' },
	useDarkMode: vi.fn(() => ({ theme })),
	injectStoresManager: vi.fn(),
	useFlashMessage: vi.fn(() => mockFlash),
}));

describe('SettingsProfileForm', (): void => {
	let wrapper: VueWrapper<SettingsPasswordFormInstance>;

	const mockSessionStore: SessionStore = {
		edit: vi.fn(),
	} as SessionStore;

	const userId = uuid();

	beforeEach((): void => {
		vi.clearAllMocks();

		theme.value = 'auto';

		(injectStoresManager as Mock).mockReturnValue({
			getStore: vi.fn(() => mockSessionStore),
		});

		wrapper = mount(SettingsProfileForm, {
			props: {
				profile: {
					id: userId,
					username: 'user',
					email: 'test@example.com',
					firstName: 'John',
					lastName: 'Doe',
					draft: false,
					isHidden: false,
					role: UsersModuleUserRole.user,
					language: null,
					createdAt: new Date(),
					updatedAt: null,
				},
			},
		}) as VueWrapper<SettingsPasswordFormInstance>;
	});

	afterEach((): void => {
		if (wrapper.exists()) {
			wrapper.unmount();
		}
	});

	it('renders correctly', (): void => {
		expect(wrapper.exists()).toBe(true);

		expect(wrapper.findComponent(ElForm).exists()).toBe(true);
		expect(wrapper.findAllComponents(ElFormItem).length).toBe(6);
		expect(wrapper.find('[data-test-id="avatar"]').text()).toBe('JD');
	});

	it('sets initial values from props', async (): Promise<void> => {
		const emailInput = wrapper.find('input[name="email"]');
		expect((emailInput.element as HTMLInputElement).value).toBe('test@example.com');

		const firstNameInput = wrapper.find('input[name="firstName"]');
		expect((firstNameInput.element as HTMLInputElement).value).toBe('John');

		const lastNameInput = wrapper.find('input[name="lastName"]');
		expect((lastNameInput.element as HTMLInputElement).value).toBe('Doe');
	});

	it('emits event when form is submitted successfully', async (): Promise<void> => {
		await wrapper.setProps({ remoteFormSubmit: true });

		await flushPromises();

		expect(mockSessionStore.edit).toHaveBeenCalledWith({
			id: userId,
			data: {
				firstName: 'John',
				lastName: 'Doe',
				email: 'test@example.com',
				language: null,
			},
		});

		expect(wrapper.emitted('update:remoteFormResult')?.[0]).toEqual([FormResult.WORKING]);
		expect(wrapper.emitted('update:remoteFormResult')?.[1]).toEqual([FormResult.OK]);

		const mockFlashMessage = useFlashMessage();

		expect(mockFlashMessage.success).toHaveBeenCalledWith('authModule.messages.profileEdited');
	});

	it('handles errors when profile update fails', async (): Promise<void> => {
		(mockSessionStore.edit as Mock).mockRejectedValueOnce(new Error());

		await wrapper.setProps({ remoteFormSubmit: true });

		await flushPromises();

		expect(wrapper.emitted('update:remoteFormResult')?.[1]).toEqual([FormResult.ERROR]);

		const mockFlashMessage = useFlashMessage();

		expect(mockFlashMessage.error).toHaveBeenCalledWith('authModule.messages.profileNotEdited');
	});

	it('sends null for what is not filled in, as the server refuses empty texts', async (): Promise<void> => {
		await wrapper.setProps({ profile: { ...wrapper.props().profile, email: null } });

		expect((wrapper.find('input[name="email"]').element as HTMLInputElement).value).toBe('');

		await wrapper.find('input[name="firstName"]').setValue('');
		await wrapper.setProps({ remoteFormSubmit: true });
		await flushPromises();

		expect(mockSessionStore.edit).toHaveBeenCalledWith(
			expect.objectContaining({ data: { firstName: null, lastName: 'Doe', email: null, language: null } })
		);
	});

	it('applies the theme once the form is saved', async (): Promise<void> => {
		wrapper.findAllComponents(ElSelect)[1]!.vm.$emit('update:modelValue', 'dark');
		await flushPromises();

		expect(wrapper.emitted('update:remoteFormChanged')?.at(-1)).toEqual([true]);
		expect(theme.value).toBe('auto');

		await wrapper.setProps({ remoteFormSubmit: true });
		await flushPromises();

		expect(theme.value).toBe('dark');
		expect(wrapper.emitted('update:remoteFormChanged')?.at(-1)).toEqual([false]);
		// Nothing of the account changed, so the server has no say in it
		expect(mockSessionStore.edit).not.toHaveBeenCalled();
		expect(wrapper.emitted('update:remoteFormResult')?.at(-1)).toEqual([FormResult.OK]);
	});

	it('keeps the theme as an unsaved change when the account fields saved with it are refused', async (): Promise<void> => {
		(mockSessionStore.edit as Mock).mockRejectedValueOnce(new Error());

		await wrapper.find('input[name="firstName"]').setValue('Jane');
		wrapper.findAllComponents(ElSelect)[1]!.vm.$emit('update:modelValue', 'dark');
		await wrapper.setProps({ remoteFormSubmit: true });
		await flushPromises();

		expect(theme.value).toBe('auto');
		expect(wrapper.emitted('update:remoteFormChanged')?.at(-1)).toEqual([true]);
	});

	it('saves the theme it was submitted with, not one chosen while the save runs', async (): Promise<void> => {
		let resolveEdit: (value: unknown) => void = () => {};
		const select = wrapper.findAllComponents(ElSelect)[1]!;

		(mockSessionStore.edit as Mock).mockReturnValueOnce(new Promise((resolve) => (resolveEdit = resolve)));

		await wrapper.find('input[name="firstName"]').setValue('Jane');
		select.vm.$emit('update:modelValue', 'dark');
		await wrapper.setProps({ remoteFormSubmit: true });
		await flushPromises();

		// Back to what is still the saved one: newer input all the same
		select.vm.$emit('update:modelValue', 'auto');
		await wrapper.setProps({ profile: { ...wrapper.props().profile, firstName: 'Jane' } });
		await flushPromises();
		resolveEdit({});
		await flushPromises();

		expect(theme.value).toBe('dark');
		expect(select.props('modelValue')).toBe('auto');
		expect(wrapper.emitted('update:remoteFormChanged')?.at(-1)).toEqual([true]);
	});

	it('leaves a theme switched in the top bar while a save of other fields runs', async (): Promise<void> => {
		let resolveEdit: (value: unknown) => void = () => {};

		(mockSessionStore.edit as Mock).mockReturnValueOnce(new Promise((resolve) => (resolveEdit = resolve)));

		await wrapper.setProps({ remoteFormSubmit: true });
		await flushPromises();

		theme.value = 'dark';
		resolveEdit({});
		await flushPromises();

		expect(theme.value).toBe('dark');
		expect(wrapper.findAllComponents(ElSelect)[1]!.props('modelValue')).toBe('dark');
	});

	it('follows the top bar again once the theme is set back', async (): Promise<void> => {
		const select = wrapper.findAllComponents(ElSelect)[1]!;

		select.vm.$emit('update:modelValue', 'dark');
		await flushPromises();
		select.vm.$emit('update:modelValue', 'auto');
		await flushPromises();

		theme.value = 'light';
		await flushPromises();

		expect(select.props('modelValue')).toBe('light');
		expect(wrapper.emitted('update:remoteFormChanged')?.at(-1)).toEqual([false]);
	});

	it('follows a theme switched in the top bar', async (): Promise<void> => {
		theme.value = 'light';
		await flushPromises();

		expect(wrapper.findAllComponents(ElSelect)[1]!.props('modelValue')).toBe('light');
		expect(wrapper.emitted('update:remoteFormChanged')?.at(-1)).toEqual([false]);
	});

	it('treats a cleared name as the saved empty name', async (): Promise<void> => {
		await wrapper.setProps({ profile: { ...wrapper.props().profile, firstName: null, lastName: null } });

		const firstNameInput = wrapper.find('input[name="firstName"]');

		await firstNameInput.setValue('Jane');
		expect(wrapper.emitted('update:remoteFormChanged')?.at(-1)).toEqual([true]);

		await firstNameInput.setValue('');
		await wrapper.find('input[name="lastName"]').setValue('');
		expect(wrapper.emitted('update:remoteFormChanged')?.at(-1)).toEqual([false]);
	});

	it('treats a cleared language as the saved empty language', async (): Promise<void> => {
		const select = wrapper.findComponent(ElSelect);

		select.vm.$emit('update:modelValue', 'cs-CZ');
		await flushPromises();
		expect(wrapper.emitted('update:remoteFormChanged')?.at(-1)).toEqual([true]);

		// Element Plus clears the select to undefined; the saved profile has null
		select.vm.$emit('update:modelValue', undefined);
		await flushPromises();
		expect(wrapper.emitted('update:remoteFormChanged')?.at(-1)).toEqual([false]);
	});
	it('follows a profile saved after the form was built, keeping fields edited since', async (): Promise<void> => {
		await wrapper.find('input[name="lastName"]').setValue('Smith');

		// A save started on the other tab settles and replaces the profile this form was built from
		await wrapper.setProps({ profile: { ...wrapper.props().profile, firstName: 'Jane', email: 'jane@example.com' } });
		await flushPromises();

		expect((wrapper.find('input[name="firstName"]').element as HTMLInputElement).value).toBe('Jane');
		expect((wrapper.find('input[name="email"]').element as HTMLInputElement).value).toBe('jane@example.com');
		expect((wrapper.find('input[name="lastName"]').element as HTMLInputElement).value).toBe('Smith');

		await wrapper.find('input[name="lastName"]').setValue('Doe');

		expect(wrapper.emitted('update:remoteFormChanged')?.at(-1)).toEqual([false]);
	});

	it('keeps a field typed back to the old value while a save of another value runs', async (): Promise<void> => {
		const firstNameInput = wrapper.find('input[name="firstName"]');

		// John is saved; Jane is submitted, then John is typed again while the request runs
		await firstNameInput.setValue('Jane');
		await firstNameInput.setValue('John');

		await wrapper.setProps({ profile: { ...wrapper.props().profile, firstName: 'Jane' } });
		await flushPromises();

		expect((firstNameInput.element as HTMLInputElement).value).toBe('John');
		expect(wrapper.emitted('update:remoteFormChanged')?.at(-1)).toEqual([true]);
	});

	it('keeps such a field when the theme is switched in the top bar before the save is done', async (): Promise<void> => {
		let resolveEdit: (value: unknown) => void = () => {};
		const firstNameInput = wrapper.find('input[name="firstName"]');

		(mockSessionStore.edit as Mock).mockReturnValueOnce(new Promise((resolve) => (resolveEdit = resolve)));

		await firstNameInput.setValue('Jane');
		await wrapper.setProps({ remoteFormSubmit: true });
		await flushPromises();

		await firstNameInput.setValue('John');
		theme.value = 'dark';
		await flushPromises();

		// The store takes the saved profile as the save settles
		await wrapper.setProps({ profile: { ...wrapper.props().profile, firstName: 'Jane' } });
		resolveEdit({});
		await flushPromises();

		expect((firstNameInput.element as HTMLInputElement).value).toBe('John');
		expect(wrapper.emitted('update:remoteFormChanged')?.at(-1)).toEqual([true]);
	});

	it('follows later saves again once an edited field matches the saved profile', async (): Promise<void> => {
		const firstNameInput = wrapper.find('input[name="firstName"]');

		await firstNameInput.setValue('Jane');

		await wrapper.setProps({ profile: { ...wrapper.props().profile, firstName: 'Jane' } });
		await flushPromises();

		await wrapper.setProps({ profile: { ...wrapper.props().profile, firstName: 'Janet' } });
		await flushPromises();

		expect((firstNameInput.element as HTMLInputElement).value).toBe('Janet');
	});

	it('follows later saves again after a discard', async (): Promise<void> => {
		const firstNameInput = wrapper.find('input[name="firstName"]');

		await firstNameInput.setValue('Jane');

		await wrapper.setProps({ remoteFormReset: true });
		await flushPromises();

		expect((firstNameInput.element as HTMLInputElement).value).toBe('John');

		await wrapper.setProps({ profile: { ...wrapper.props().profile, firstName: 'Janet' } });
		await flushPromises();

		expect((firstNameInput.element as HTMLInputElement).value).toBe('Janet');
	});

	describe('reset of the result', (): void => {
		beforeEach((): void => {
			vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		});

		afterEach((): void => {
			vi.restoreAllMocks();
			vi.useRealTimers();
		});

		// Element Plus keeps timers of its own; only the form's reset takes two seconds
		const watchResets = (): (() => number) => {
			const set = vi.spyOn(window, 'setTimeout');
			const clear = vi.spyOn(window, 'clearTimeout');

			return (): number =>
				set.mock.results.filter((result, index) => set.mock.calls[index]?.[1] === 2000 && !clear.mock.calls.some(([timer]) => timer === result.value))
					.length;
		};

		const submit = async (): Promise<void> => {
			await wrapper.setProps({ remoteFormSubmit: true });
			await flushPromises();
		};

		it.each([
			['saved', (): Mock => (mockSessionStore.edit as Mock).mockResolvedValueOnce({})],
			['failed', (): Mock => (mockSessionStore.edit as Mock).mockRejectedValueOnce(new Error())],
		])('runs two seconds after the form %s', async (_result: string, answer: () => Mock): Promise<void> => {
			answer();

			await submit();

			vi.advanceTimersByTime(2000);

			expect(wrapper.emitted('update:remoteFormResult')?.at(-1)).toEqual([FormResult.NONE]);
		});

		it.each([
			['saved', (): Mock => (mockSessionStore.edit as Mock).mockResolvedValueOnce({})],
			['failed', (): Mock => (mockSessionStore.edit as Mock).mockRejectedValueOnce(new Error())],
		])('does not outlive a form that %s', async (_result: string, answer: () => Mock): Promise<void> => {
			const waitingResets = watchResets();

			answer();

			await submit();

			expect(waitingResets()).toBe(1);

			wrapper.unmount();

			expect(waitingResets()).toBe(0);
		});

		it('of an earlier save does not end the progress of the next one', async (): Promise<void> => {
			(mockSessionStore.edit as Mock).mockResolvedValueOnce({}).mockReturnValueOnce(new Promise(() => {}));

			await submit();

			await wrapper.setProps({ remoteFormSubmit: false });
			await submit();

			vi.advanceTimersByTime(2000);

			expect(wrapper.emitted('update:remoteFormResult')?.at(-1)).toEqual([FormResult.WORKING]);
		});

		it('is planned once when two saves overlap', async (): Promise<void> => {
			const waitingResets = watchResets();

			const settle: ((value: unknown) => void)[] = [];

			(mockSessionStore.edit as Mock)
				.mockReturnValueOnce(new Promise((resolve) => settle.push(resolve)))
				.mockReturnValueOnce(new Promise((resolve) => settle.push(resolve)));

			await submit();

			await wrapper.setProps({ remoteFormSubmit: false });
			await submit();

			settle.forEach((resolve): void => resolve({}));
			await flushPromises();

			expect(mockFlash.success).toHaveBeenCalledTimes(2);
			expect(waitingResets()).toBe(1);

			wrapper.unmount();

			expect(waitingResets()).toBe(0);
		});

		it('is not planned when the save settles after the form is gone', async (): Promise<void> => {
			const waitingResets = watchResets();

			let resolveEdit: (value: unknown) => void = () => {};

			(mockSessionStore.edit as Mock).mockReturnValueOnce(new Promise((resolve) => (resolveEdit = resolve)));

			await submit();

			wrapper.unmount();

			resolveEdit({});
			await flushPromises();

			expect(mockFlash.success).toHaveBeenCalled();
			expect(waitingResets()).toBe(0);
		});
	});
});
