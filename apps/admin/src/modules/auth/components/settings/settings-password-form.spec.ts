import { type ComponentPublicInstance } from 'vue';

import { ElForm, ElFormItem } from 'element-plus';
import { v4 as uuid } from 'uuid';
import { type Mock, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { VueWrapper, flushPromises, mount } from '@vue/test-utils';

import { injectStoresManager, useFlashMessage } from '../../../../common';
import { UsersModuleUserRole } from '../../../../openapi.constants';
import { FormResult, Layout } from '../../auth.constants';
import type { SessionStore } from '../../store/session.store.types';

import type { SettingsPasswordFormFields, SettingsPasswordFormProps } from './settings-password-form.types';
import SettingsPasswordForm from './settings-password-form.vue';

type SettingsPasswordFormInstance = ComponentPublicInstance<SettingsPasswordFormProps> & { passwordForm: SettingsPasswordFormFields };

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({
		t: (key: string) => key,
	}),
}));

const mockFlash = {
	success: vi.fn(),
	error: vi.fn(),
	exception: vi.fn(),
};

vi.mock('../../../../common', () => ({
	injectStoresManager: vi.fn(),
	useFlashMessage: vi.fn(() => mockFlash),
}));

describe('SettingsPasswordForm', (): void => {
	let wrapper: VueWrapper<SettingsPasswordFormInstance>;
	let consoleWarnSpy: ReturnType<typeof vi.spyOn>;

	const mockSessionStore: SessionStore = {
		edit: vi.fn(),
	} as SessionStore;

	beforeEach((): void => {
		vi.clearAllMocks();
		consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

		(injectStoresManager as Mock).mockReturnValue({
			getStore: vi.fn(() => mockSessionStore),
		});

		wrapper = mount(SettingsPasswordForm, {
			props: {
				remoteFormSubmit: false,
				remoteFormResult: FormResult.NONE,
				remoteFormReset: false,
				layout: Layout.DEFAULT,
				profile: {
					id: uuid(),
					username: 'user',
					email: null,
					firstName: null,
					lastName: null,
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
		consoleWarnSpy.mockRestore();
	});

	it('renders the form correctly', (): void => {
		expect(wrapper.exists()).toBe(true);

		expect(wrapper.findComponent(ElForm).exists()).toBe(true);
		expect(wrapper.findAllComponents(ElFormItem)).toHaveLength(3);
	});

	it('submits successfully and updates password', async (): Promise<void> => {
		await wrapper.find('input[name="currentPassword"]').setValue('oldpassword');
		await wrapper.find('input[name="newPassword"]').setValue('newpassword123');
		await wrapper.find('input[name="repeatPassword"]').setValue('newpassword123');

		(mockSessionStore.edit as Mock).mockResolvedValueOnce({});

		await wrapper.setProps({ remoteFormSubmit: true });

		await flushPromises();

		expect(wrapper.emitted('update:remoteFormResult')?.[0]).toEqual([FormResult.WORKING]);
		expect(wrapper.emitted('update:remoteFormResult')?.[1]).toEqual([FormResult.OK]);

		const mockFlashMessage = useFlashMessage();

		expect(mockFlashMessage.success).toHaveBeenCalledWith('authModule.messages.passwordEdited');
	});

	it('keeps passwords typed while the save request is pending', async (): Promise<void> => {
		await wrapper.find('input[name="currentPassword"]').setValue('oldpassword');
		await wrapper.find('input[name="newPassword"]').setValue('newpassword123');
		await wrapper.find('input[name="repeatPassword"]').setValue('newpassword123');

		let resolveEdit: (value: unknown) => void = () => {};

		(mockSessionStore.edit as Mock).mockReturnValueOnce(new Promise((resolve) => (resolveEdit = resolve)));

		await wrapper.setProps({ remoteFormSubmit: true });
		await flushPromises();

		expect(mockSessionStore.edit).toHaveBeenCalledWith(
			expect.objectContaining({ data: { password: { current: 'oldpassword', new: 'newpassword123' } } })
		);

		await wrapper.find('input[name="newPassword"]').setValue('another-password');

		resolveEdit({});
		await flushPromises();

		expect(wrapper.emitted('update:remoteFormResult')?.[1]).toEqual([FormResult.OK]);
		expect((wrapper.find('input[name="newPassword"]').element as HTMLInputElement).value).toBe('another-password');
		expect(wrapper.emitted('update:remoteFormChanged')?.at(-1)).toEqual([true]);
	});

	it('clears the now stale current password while keeping passwords typed during the save', async (): Promise<void> => {
		await wrapper.find('input[name="currentPassword"]').setValue('oldpassword');
		await wrapper.find('input[name="newPassword"]').setValue('newpassword123');
		await wrapper.find('input[name="repeatPassword"]').setValue('newpassword123');

		let resolveEdit: (value: unknown) => void = () => {};

		(mockSessionStore.edit as Mock).mockReturnValueOnce(new Promise((resolve) => (resolveEdit = resolve)));

		await wrapper.setProps({ remoteFormSubmit: true });
		await flushPromises();

		await wrapper.find('input[name="newPassword"]').setValue('another-password');
		await wrapper.find('input[name="repeatPassword"]').setValue('another-password');

		resolveEdit({});
		await flushPromises();

		expect((wrapper.find('input[name="currentPassword"]').element as HTMLInputElement).value).toBe('');
		expect((wrapper.find('input[name="newPassword"]').element as HTMLInputElement).value).toBe('another-password');
		expect((wrapper.find('input[name="repeatPassword"]').element as HTMLInputElement).value).toBe('another-password');
	});

	it('clears the passwords after a successful save', async (): Promise<void> => {
		await wrapper.find('input[name="currentPassword"]').setValue('oldpassword');
		await wrapper.find('input[name="newPassword"]').setValue('newpassword123');
		await wrapper.find('input[name="repeatPassword"]').setValue('newpassword123');

		(mockSessionStore.edit as Mock).mockResolvedValueOnce({});

		await wrapper.setProps({ remoteFormSubmit: true });
		await flushPromises();

		expect((wrapper.find('input[name="newPassword"]').element as HTMLInputElement).value).toBe('');
		expect(wrapper.emitted('update:remoteFormChanged')?.at(-1)).toEqual([false]);
	});

	it('handles submission failure', async (): Promise<void> => {
		await wrapper.find('input[name="currentPassword"]').setValue('oldpassword');
		await wrapper.find('input[name="newPassword"]').setValue('newpassword123');
		await wrapper.find('input[name="repeatPassword"]').setValue('newpassword123');

		(mockSessionStore.edit as Mock).mockRejectedValueOnce(new Error());

		await wrapper.setProps({ remoteFormSubmit: true });

		await flushPromises();

		expect(wrapper.emitted('update:remoteFormResult')?.[0]).toEqual([FormResult.WORKING]);
		expect(wrapper.emitted('update:remoteFormResult')?.[1]).toEqual([FormResult.ERROR]);

		const mockFlashMessage = useFlashMessage();

		expect(mockFlashMessage.error).toHaveBeenCalledWith('authModule.messages.passwordNotEdited');
	});

	it('resets form when remoteFormReset is triggered', async (): Promise<void> => {
		await wrapper.find('input[name="currentPassword"]').setValue('oldpassword');
		await wrapper.find('input[name="newPassword"]').setValue('newpassword123');
		await wrapper.find('input[name="repeatPassword"]').setValue('newpassword123');

		await wrapper.setProps({ remoteFormReset: true });

		await flushPromises();

		expect(wrapper.vm.passwordForm.currentPassword).toBe('');
		expect(wrapper.vm.passwordForm.newPassword).toBe('');
		expect(wrapper.vm.passwordForm.repeatPassword).toBe('');
	});
});
