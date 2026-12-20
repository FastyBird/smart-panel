<template>
	<el-form
		ref="passwordFormEl"
		:model="passwordForm"
		:rules="rules"
		:label-position="props.layout === Layout.PHONE ? 'top' : 'right'"
		:label-width="180"
		status-icon
	>
		<el-form-item
			:label="t('authModule.fields.currentPassword.title')"
			prop="currentPassword"
		>
			<el-input
				v-model="passwordForm.currentPassword"
				name="currentPassword"
				type="password"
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
				show-password
			/>
		</el-form-item>

		<el-form-item
			:label="t('authModule.fields.repeatPassword.title')"
			prop="repeatPassword"
		>
			<el-input
				v-model="passwordForm.repeatPassword"
				name="repeatPassword"
				type="password"
				show-password
			/>
		</el-form-item>
	</el-form>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import type { InternalRuleItem } from 'async-validator';
import { ElForm, ElFormItem, ElInput, type FormInstance, type FormRules } from 'element-plus';

import { injectStoresManager, useFlashMessage } from '../../../../common';
import { FormResult, type FormResultType, Layout } from '../../auth.constants';
import { sessionStoreKey } from '../../store/keys';

import type { SettingsPasswordFormFields, SettingsPasswordFormProps } from './settings-password-form.types';

defineOptions({
	name: 'SettingsPasswordForm',
});

const props = withDefaults(defineProps<SettingsPasswordFormProps>(), {
	remoteFormSubmit: false,
	remoteFormResult: FormResult.NONE,
	remoteFormReset: false,
	layout: Layout.DEFAULT,
});

const emit = defineEmits<{
	(e: 'update:remoteFormSubmit', remoteFormSubmit: boolean): void;
	(e: 'update:remoteFormResult', remoteFormResult: FormResultType): void;
	(e: 'update:remoteFormReset', remoteFormReset: boolean): void;
	(e: 'update:remoteFormChanged', remoteFormChanged: boolean): void;
}>();

const { t } = useI18n();
const flashMessage = useFlashMessage();

const storesManager = injectStoresManager();

const sessionStore = storesManager.getStore(sessionStoreKey);

const passwordFormEl = ref<FormInstance | undefined>(undefined);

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

const passwordForm = reactive<SettingsPasswordFormFields>({
	currentPassword: '',
	newPassword: '',
	repeatPassword: '',
});

// Something is typed in; the page's footer offers Discard and says whether everything is saved
const formChanged = computed<boolean>(
	(): boolean => passwordForm.currentPassword !== '' || passwordForm.newPassword !== '' || passwordForm.repeatPassword !== ''
);

watch(
	formChanged,
	(val: boolean): void => {
		emit('update:remoteFormChanged', val);
	},
	{ immediate: true }
);

let timer: number | undefined;

const clearResult = (): void => {
	window.clearTimeout(timer);

	emit('update:remoteFormResult', FormResult.NONE);
};

let unmounted = false;

// A save can settle after the user has left the form; nothing is left to reset then
const clearResultLater = (): void => {
	window.clearTimeout(timer);

	if (!unmounted) {
		timer = window.setTimeout(clearResult, 2000);
	}
};

onBeforeUnmount((): void => {
	unmounted = true;

	window.clearTimeout(timer);
});

watch(
	(): boolean => props.remoteFormSubmit,
	async (val: boolean): Promise<void> => {
		if (val) {
			emit('update:remoteFormSubmit', false);

			passwordFormEl.value!.clearValidate();

			passwordFormEl.value!.validate(async (valid: boolean): Promise<void> => {
				if (!valid) {
					return;
				}

				// The reset planned by an earlier save would end this one's progress
				window.clearTimeout(timer);

				emit('update:remoteFormResult', FormResult.WORKING);

				const errorMessage = t('authModule.messages.passwordNotEdited');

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

					emit('update:remoteFormResult', FormResult.OK);

					// The new password is saved; the typed passwords do not stay on screen. A field typed into while the request
					// ran holds newer, unsaved input and is kept; the others are cleared, including the current password, which
					// the change has just made stale
					if (passwordForm.currentPassword === submitted.currentPassword) {
						passwordForm.currentPassword = '';
					}

					if (passwordForm.newPassword === submitted.newPassword) {
						passwordForm.newPassword = '';
					}

					if (passwordForm.repeatPassword === submitted.repeatPassword) {
						passwordForm.repeatPassword = '';
					}

					if (!formChanged.value) {
						passwordFormEl.value?.resetFields();
					}

					flashMessage.success(t('authModule.messages.passwordEdited'));

					clearResultLater();
				} catch (error: unknown) {
					if (error instanceof Error && 'exception' in error && error.exception instanceof Error) {
						flashMessage.exception(errorMessage);
					} else {
						flashMessage.error(errorMessage);
					}

					emit('update:remoteFormResult', FormResult.ERROR);

					clearResultLater();
				}
			});
		}
	}
);

watch(
	(): boolean => props.remoteFormReset,
	(val: boolean): void => {
		emit('update:remoteFormReset', false);

		if (val) {
			passwordFormEl.value?.resetFields();

			passwordForm.currentPassword = '';
			passwordForm.newPassword = '';
			passwordForm.repeatPassword = '';
		}
	}
);
</script>
