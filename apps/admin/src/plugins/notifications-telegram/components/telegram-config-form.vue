<template>
	<!-- Spec section 7: the host draws the identity row and saves; the plugin draws only its form sections -->
	<el-form
		ref="formEl"
		:model="model"
		:rules="rules"
		label-position="top"
		status-icon
	>
		<plugin-form-section
			:title="t('notificationsTelegramPlugin.headings.aboutTelegramSettings')"
			:description="t('notificationsTelegramPlugin.texts.aboutTelegramSettings')"
		>
			<el-form-item
				:label="t('notificationsTelegramPlugin.fields.config.botToken.title')"
				prop="botToken"
			>
				<secret-input
					ref="botTokenInput"
					v-model="model.botToken"
					:saved-hint="model.botTokenConfigured ? '' : null"
					:placeholder="t('notificationsTelegramPlugin.fields.config.botToken.placeholder')"
					name="botToken"
					:disabled="formResult === FormResult.WORKING"
					removable
				/>
				<div class="text-help mt-1">
					{{ t('notificationsTelegramPlugin.fields.config.botToken.description') }}
				</div>
			</el-form-item>

			<el-form-item
				:label="t('notificationsTelegramPlugin.fields.config.chatId.title')"
				prop="chatId"
			>
				<el-input
					v-model="model.chatId"
					:placeholder="t('notificationsTelegramPlugin.fields.config.chatId.placeholder')"
					name="chatId"
				/>
				<div class="text-help mt-1">
					{{ t('notificationsTelegramPlugin.fields.config.chatId.description') }}
				</div>
			</el-form-item>

			<el-form-item
				:label="t('notificationsTelegramPlugin.fields.config.minSeverity.title')"
				prop="minSeverity"
			>
				<el-select
					v-model="model.minSeverity"
					class="w-full"
				>
					<el-option
						v-for="option in severityOptions"
						:key="option.value"
						:label="option.label"
						:value="option.value"
					/>
				</el-select>
				<div class="text-help mt-1">
					{{ t('notificationsTelegramPlugin.fields.config.minSeverity.description') }}
				</div>
			</el-form-item>
		</plugin-form-section>
	</el-form>
</template>

<script setup lang="ts">
import { reactive, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElForm, ElFormItem, ElInput, ElOption, ElSelect, type FormRules } from 'element-plus';

import { PluginFormSection, SecretInput, type SecretInputExpose } from '../../../common';
import { FormResult, type FormResultType, Layout, useConfigPluginEditForm } from '../../../modules/config';
import type { INotificationsTelegramConfigEditForm } from '../schemas/config.types';

import type { INotificationsTelegramConfigFormProps } from './telegram-config-form.types';

defineOptions({
	name: 'NotificationsTelegramConfigForm',
});

const props = withDefaults(defineProps<INotificationsTelegramConfigFormProps>(), {
	remoteFormSubmit: false,
	remoteFormResult: FormResult.NONE,
	remoteFormReset: false,
	remoteFormChanged: false,
	layout: Layout.DEFAULT,
});

const emit = defineEmits<{
	(e: 'update:remote-form-submit', remoteFormSubmit: boolean): void;
	(e: 'update:remote-form-result', remoteFormResult: FormResultType): void;
	(e: 'update:remote-form-reset', remoteFormReset: boolean): void;
	(e: 'update:remote-form-changed', formChanged: boolean): void;
}>();

const { t } = useI18n();

const { formEl, model, formChanged, submit, formResult } = useConfigPluginEditForm<INotificationsTelegramConfigEditForm>({
	config: props.config,
	messages: {
		success: t('notificationsTelegramPlugin.messages.config.edited'),
		error: t('notificationsTelegramPlugin.messages.config.notEdited'),
	},
});

const severityOptions: { value: 'info' | 'warning' | 'error' | 'critical'; label: string }[] = [
	{ value: 'info', label: t('notificationsTelegramPlugin.fields.config.minSeverity.options.info') },
	{ value: 'warning', label: t('notificationsTelegramPlugin.fields.config.minSeverity.options.warning') },
	{ value: 'error', label: t('notificationsTelegramPlugin.fields.config.minSeverity.options.error') },
	{ value: 'critical', label: t('notificationsTelegramPlugin.fields.config.minSeverity.options.critical') },
];

const botTokenInput = ref<SecretInputExpose | null>(null);

const rules = reactive<FormRules<INotificationsTelegramConfigEditForm>>({});

watch(
	(): FormResultType => formResult.value,
	async (val: FormResultType): Promise<void> => {
		if (val === FormResult.OK) {
			botTokenInput.value?.reset();
		}

		emit('update:remote-form-result', val);
	}
);

watch(
	(): boolean => props.remoteFormSubmit,
	async (val: boolean): Promise<void> => {
		if (val) {
			emit('update:remote-form-submit', false);

			submit().catch(() => {
				// The form is not valid
			});
		}
	}
);

watch(
	(): boolean => props.remoteFormReset,
	(val: boolean): void => {
		emit('update:remote-form-reset', false);

		if (val) {
			botTokenInput.value?.reset();

			if (!formEl.value) return;

			formEl.value.resetFields();
		}
	}
);

watch(
	(): boolean => formChanged.value,
	(val: boolean): void => {
		emit('update:remote-form-changed', val);
	}
);
</script>
