import { reactive } from 'vue';

import { ElForm, ElFormItem } from 'element-plus';
import { v4 as uuid } from 'uuid';
import { type Mock, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { type VueWrapper, enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';

import { UsersModuleUserRole } from '../../../../openapi.constants';

import SettingsPasswordForm from './settings-password-form.vue';

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({ t: (key: string) => key }),
}));

const mocks = vi.hoisted(() => ({
	flash: { success: vi.fn(), error: vi.fn() },
	store: { edit: vi.fn() as Mock, semaphore: { updating: false } },
}));

const store = reactive(mocks.store);

vi.mock('../../../../common', () => ({
	injectStoresManager: vi.fn(() => ({ getStore: () => store })),
	useFlashMessage: vi.fn(() => mocks.flash),
}));

enableAutoUnmount(afterEach);

describe('SettingsPasswordForm', (): void => {
	let wrapper: VueWrapper;

	const id = uuid();

	const type = async (name: string, value: string): Promise<void> => {
		await wrapper.find(`input[name="${name}"]`).setValue(value);
	};

	const value = (name: string): string => (wrapper.find(`input[name="${name}"]`).element as HTMLInputElement).value;

	const fill = async (): Promise<void> => {
		await type('currentPassword', 'oldpassword');
		await type('newPassword', 'newpassword123');
		await type('repeatPassword', 'newpassword123');
	};

	const submit = async (): Promise<void> => {
		await wrapper.find('form').trigger('submit');
		await flushPromises();
	};

	beforeEach((): void => {
		vi.clearAllMocks();

		// Element Plus tells of every rule that fails
		vi.spyOn(console, 'warn').mockImplementation(() => {});

		store.semaphore.updating = false;

		wrapper = mount(SettingsPasswordForm, {
			props: {
				profile: {
					id,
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
		});
	});

	it('renders the form', (): void => {
		expect(wrapper.findComponent(ElForm).exists()).toBe(true);
		expect(wrapper.findAllComponents(ElFormItem)).toHaveLength(3);
		expect(wrapper.find('[data-test-id="password-strength"]').exists()).toBe(false);
	});

	it('changes the password and clears the fields', async (): Promise<void> => {
		store.edit.mockResolvedValueOnce(true);

		await fill();
		await submit();

		expect(store.edit).toHaveBeenCalledWith({ id, data: { password: { current: 'oldpassword', new: 'newpassword123' } } });
		expect(mocks.flash.success).toHaveBeenCalledWith('authModule.messages.passwordEdited');
		expect([value('currentPassword'), value('newPassword'), value('repeatPassword')]).toEqual(['', '', '']);
		expect(wrapper.findAll('.el-form-item__error')).toHaveLength(0);
	});

	it('wants the new password twice', async (): Promise<void> => {
		await type('newPassword', 'newpassword123');

		// The form's validation does not run under Vitest: its library fails to load there, and every form passes
		const { validator } = (wrapper.findComponent(ElForm).props('rules') as { repeatPassword: { validator: (...args: unknown[]) => void }[] })
			.repeatPassword[0]!;

		const check = (repeated: string): string | undefined => {
			const callback = vi.fn();

			validator({}, repeated, callback);

			return callback.mock.calls[0]?.[0]?.message;
		};

		expect(check('')).toBe('authModule.fields.repeatPassword.validation.required');
		expect(check('something else')).toBe('authModule.fields.repeatPassword.validation.different');
		expect(check('newpassword123')).toBeUndefined();
	});

	it('keeps the fields when the change is refused', async (): Promise<void> => {
		store.edit.mockRejectedValueOnce(new Error());

		await fill();
		await submit();

		expect(mocks.flash.error).toHaveBeenCalledWith('authModule.messages.passwordNotEdited');
		expect(value('currentPassword')).toBe('oldpassword');
	});

	it('keeps passwords typed during the save, but not the current one that has just become stale', async (): Promise<void> => {
		let resolveEdit: (value: unknown) => void = () => {};

		store.edit.mockReturnValueOnce(new Promise((resolve) => (resolveEdit = resolve)));

		await fill();
		await submit();

		await type('newPassword', 'another-password');
		await type('repeatPassword', 'another-password');

		resolveEdit(true);
		await flushPromises();

		expect([value('currentPassword'), value('newPassword'), value('repeatPassword')]).toEqual(['', 'another-password', 'another-password']);
	});

	it('sends one change when submitted twice before the validation is done', async (): Promise<void> => {
		store.edit.mockResolvedValue(true);

		await fill();

		void wrapper.find('form').trigger('submit');
		await submit();

		expect(store.edit).toHaveBeenCalledTimes(1);
		expect(mocks.flash.error).not.toHaveBeenCalled();
	});

	it('waits while the profile is being saved', async (): Promise<void> => {
		store.semaphore.updating = true;

		await fill();
		await submit();

		expect(wrapper.find('[data-test-id="password-form-submit"]').classes()).toContain('is-loading');
		expect(store.edit).not.toHaveBeenCalled();
	});

	it('tells how strong the new password is', async (): Promise<void> => {
		await type('newPassword', 'newsecret');

		expect(wrapper.find('[role="meter"]').attributes('aria-valuenow')).toBe('2');
		expect(wrapper.find('[data-test-id="password-strength"]').text()).toBe('authModule.strength.levels.2');
	});
});
