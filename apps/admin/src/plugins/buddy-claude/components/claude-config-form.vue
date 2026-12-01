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
			:title="t('buddyClaudePlugin.headings.aboutApiSettings')"
			:description="t('buddyClaudePlugin.texts.aboutApiSettings')"
		>
			<el-form-item
				:label="t('buddyClaudePlugin.fields.config.apiKey.title')"
				prop="apiKey"
			>
				<secret-input
					ref="apiKeyInput"
					v-model="model.apiKey"
					:saved-hint="model.apiKeyConfigured ? '' : null"
					:placeholder="t('buddyClaudePlugin.fields.config.apiKey.placeholder')"
					name="apiKey"
					:disabled="formResult === FormResult.WORKING"
					removable
				/>
				<div class="text-help mt-1">
					{{ t('buddyClaudePlugin.fields.config.apiKey.description') }}
				</div>
			</el-form-item>

			<el-form-item
				:label="t('buddyClaudePlugin.fields.config.model.title')"
				prop="model"
			>
				<el-select
					v-model="model.model"
					:placeholder="t('buddyClaudePlugin.fields.config.model.placeholder')"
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
					{{ t('buddyClaudePlugin.fields.config.model.description') }}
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
import { BUDDY_CLAUDE_MODELS } from '../buddy-claude.models';
import type { IClaudeConfigEditForm } from '../schemas/config.types';

import type { IClaudeConfigFormProps } from './claude-config-form.types';

defineOptions({
	name: 'ClaudeConfigForm',
});

const props = withDefaults(defineProps<IClaudeConfigFormProps>(), {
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

const { formEl, model, formChanged, submit, formResult } = useConfigPluginEditForm<IClaudeConfigEditForm>({
	config: props.config,
	messages: {
		success: t('buddyClaudePlugin.messages.config.edited'),
		error: t('buddyClaudePlugin.messages.config.notEdited'),
	},
});

const modelOptions = BUDDY_CLAUDE_MODELS;

const apiKeyInput = ref<SecretInputExpose | null>(null);

const rules = reactive<FormRules<IClaudeConfigEditForm>>({});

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
