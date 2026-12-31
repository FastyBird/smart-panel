<template>
	<!-- Saved by its own button: the page has nothing else to save -->
	<el-form
		ref="passwordFormEl"
		:model="passwordForm"
		:rules="rules"
		label-position="top"
		class="plugin-form-section__body flex flex-col gap-4 max-w-[420px]"
		data-test-id="password-form"
		@submit.prevent="onSubmit"
	>
		<el-form-item
			:label="t('authModule.fields.currentPassword.title')"
			prop="currentPassword"
		>
			<el-input
				v-model="passwordForm.currentPassword"
				name="currentPassword"
				type="password"
				autocomplete="current-password"
				show-password
			/>
		</el-form-item>

		<el-form-item
			:label="t('authModule.fields.newPassword.title')"
			prop="newPassword"
		>
			<el-input
				v-model="passwordForm.newPassword"
				name="newPassword"
				type="password"
				autocomplete="new-password"
				show-password
			/>
		</el-form-item>

		<div
			v-if="strength > 0"
			class="flex flex-col gap-1.5"
			data-test-id="password-strength"
		>
			<div
				:aria-label="t('authModule.strength.title')"
				:aria-valuenow="strength"
				:aria-valuetext="t(`authModule.strength.levels.${strength}`)"
				role="meter"
				aria-valuemin="0"
				aria-valuemax="4"
				class="grid grid-cols-4 gap-1"
			>
				<span
					v-for="step in 4"
					:key="step"
					:class="['h-1 rounded-sm', step <= strength ? STRENGTH_BARS[strength] : 'bg-fill']"
				/>
			</div>
			<span
				:class="['text-[12.5px]', STRENGTH_TEXTS[strength]]"
				aria-hidden="true"
			>
				{{ t(`authModule.strength.levels.${strength}`) }}
			</span>
		</div>

		<el-form-item
			:label="t('authModule.fields.repeatPassword.title')"
			prop="repeatPassword"
			required
		>
			<el-input
				v-model="passwordForm.repeatPassword"
				name="repeatPassword"
				type="password"
				autocomplete="new-password"
				show-password
			/>
		</el-form-item>

		<div>
			<el-button
				:loading="submitting || sessionStore.semaphore.updating"
				type="primary"
				native-type="submit"
				data-test-id="password-form-submit"
			>
				{{ t('authModule.buttons.updatePassword.title') }}
			</el-button>
		</div>
	</el-form>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import { useI18n } from 'vue-i18n';

import type { InternalRuleItem } from 'async-validator';
import { ElButton, ElForm, ElFormItem, ElInput, type FormInstance, type FormRules } from 'element-plus';

import { injectStoresManager, useFlashMessage } from '../../../../common';
import { sessionStoreKey } from '../../store/keys';
import { type PasswordStrength, passwordStrength } from '../../utils/password-strength';

import type { SettingsPasswordFormFields, SettingsPasswordFormProps } from './settings-password-form.types';

defineOptions({
	name: 'SettingsPasswordForm',
});

const props = defineProps<SettingsPasswordFormProps>();

const STRENGTH_BARS: Record<PasswordStrength, string> = { 0: '', 1: 'bg-danger', 2: 'bg-warning', 3: 'bg-success', 4: 'bg-success' };
const STRENGTH_TEXTS: Record<PasswordStrength, string> = { 0: '', 1: 'text-danger', 2: 'text-warning', 3: 'text-success', 4: 'text-success' };

const { t } = useI18n();
const flashMessage = useFlashMessage();

const sessionStore = injectStoresManager().getStore(sessionStoreKey);

const passwordFormEl = ref<FormInstance | undefined>(undefined);

const passwordForm = reactive<SettingsPasswordFormFields>({
	currentPassword: '',
	newPassword: '',
	repeatPassword: '',
});

const strength = computed<PasswordStrength>((): PasswordStrength => passwordStrength(passwordForm.newPassword));

const rules = reactive<FormRules<SettingsPasswordFormFields>>({
	currentPassword: [{ required: true, message: t('authModule.fields.currentPassword.validation.required'), trigger: 'change' }],
	newPassword: [{ required: true, message: t('authModule.fields.newPassword.validation.required'), trigger: 'change' }],
	repeatPassword: [
		{
			validator: (_rule: InternalRuleItem, value: string, callback: (message?: Error) => void): void => {
				if (value === '') {
					callback(new Error(t('authModule.fields.repeatPassword.validation.required')));
				} else if (value !== passwordForm.newPassword) {
					callback(new Error(t('authModule.fields.repeatPassword.validation.different')));
				} else {
					callback();
				}
			},
			trigger: 'change',
		},
	],
});

// From the validation on: it takes a moment, and a second submit must not start in it
const submitting = ref<boolean>(false);

const onSubmit = async (): Promise<void> => {
	if (submitting.value || sessionStore.semaphore.updating) {
		return;
	}

	submitting.value = true;

	try {
		await changePassword();
	} finally {
		submitting.value = false;
	}
};

const changePassword = async (): Promise<void> => {
	if (!(await passwordFormEl.value?.validate().catch((): boolean => false))) {
		return;
	}

	// What goes to the server; the fields stay editable while the request runs
	const submitted: SettingsPasswordFormFields = { ...passwordForm };

	try {
		await sessionStore.edit({
			id: props.profile.id,
			data: {
				password: {
					current: submitted.currentPassword,
					new: submitted.newPassword,
				},
			},
		});
	} catch {
		flashMessage.error(t('authModule.messages.passwordNotEdited'));

		return;
	}

	// The typed passwords do not stay on screen. A field typed into while the request ran holds newer, unsaved input
	// and is kept; the current password is among the cleared ones, as the change has just made it stale
	for (const field of Object.keys(submitted) as (keyof SettingsPasswordFormFields)[]) {
		if (passwordForm[field] === submitted[field]) {
			passwordFormEl.value?.resetFields(field);
		}
	}

	flashMessage.success(t('authModule.messages.passwordEdited'));
};
</script>
