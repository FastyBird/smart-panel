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
			:title="t('buddyOpenaiPlugin.headings.aboutApiSettings')"
			:description="t('buddyOpenaiPlugin.texts.aboutApiSettings')"
		>
			<el-form-item
				:label="t('buddyOpenaiPlugin.fields.config.apiKey.title')"
				prop="apiKey"
			>
				<secret-input
					ref="apiKeyInput"
					v-model="model.apiKey"
					:saved-hint="model.apiKeyConfigured ? '' : null"
					:placeholder="t('buddyOpenaiPlugin.fields.config.apiKey.placeholder')"
					name="apiKey"
					:disabled="formResult === FormResult.WORKING"
					removable
				/>
				<div class="text-help mt-1">
					{{ t('buddyOpenaiPlugin.fields.config.apiKey.description') }}
				</div>
			</el-form-item>

			<el-form-item
				:label="t('buddyOpenaiPlugin.fields.config.model.title')"
				prop="model"
			>
				<el-select
					v-model="model.model"
					:placeholder="t('buddyOpenaiPlugin.fields.config.model.placeholder')"
					filterable
					allow-create
					default-first-option
					class="w-full"
				>
					<el-option
						v-for="option in modelOptions"
						:key="option"
						:label="option"
						:value="option"
					/>
				</el-select>
				<div class="text-help mt-1">
					{{ t('buddyOpenaiPlugin.fields.config.model.description') }}
				</div>
			</el-form-item>
		</plugin-form-section>
	</el-form>
</template>

<script setup lang="ts">
import { reactive, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElForm, ElFormItem, ElOption, ElSelect, type FormRules } from 'element-plus';

import { PluginFormSection, SecretInput, type SecretInputExpose } from '../../../common';
import { FormResult, type FormResultType, Layout, useConfigPluginEditForm } from '../../../modules/config';
import { BUDDY_OPENAI_MODELS } from '../buddy-openai.models';
import type { IOpenAiConfigEditForm } from '../schemas/config.types';

import type { IOpenAiConfigFormProps } from './openai-config-form.types';

defineOptions({
	name: 'OpenAiConfigForm',
});

const props = withDefaults(defineProps<IOpenAiConfigFormProps>(), {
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

const { formEl, model, formChanged, submit, formResult } = useConfigPluginEditForm<IOpenAiConfigEditForm>({
	config: props.config,
	messages: {
		success: t('buddyOpenaiPlugin.messages.config.edited'),
		error: t('buddyOpenaiPlugin.messages.config.notEdited'),
	},
});

const modelOptions = BUDDY_OPENAI_MODELS;

const apiKeyInput = ref<SecretInputExpose | null>(null);

const rules = reactive<FormRules<IOpenAiConfigEditForm>>({});

watch(
	(): FormResultType => formResult.value,
	async (val: FormResultType): Promise<void> => {
		if (val === FormResult.OK) {
			apiKeyInput.value?.reset();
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
			apiKeyInput.value?.reset();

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
