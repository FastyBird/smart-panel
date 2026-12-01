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
			:title="t('buddyClaudeSetupTokenPlugin.headings.aboutApiSettings')"
			:description="t('buddyClaudeSetupTokenPlugin.texts.aboutApiSettings')"
		>
			<el-form-item
				:label="t('buddyClaudeSetupTokenPlugin.fields.config.accessToken.title')"
				prop="accessToken"
			>
				<secret-input
					ref="accessTokenInput"
					v-model="model.accessToken"
					:saved-hint="model.accessTokenConfigured ? '' : null"
					:placeholder="t('buddyClaudeSetupTokenPlugin.fields.config.accessToken.placeholder')"
					name="accessToken"
					:disabled="formResult === FormResult.WORKING"
					removable
				/>
				<div class="text-help mt-1">
					{{ t('buddyClaudeSetupTokenPlugin.fields.config.accessToken.howTo') }}
					<code class="font-bold">claude setup-token</code>
					{{ t('buddyClaudeSetupTokenPlugin.fields.config.accessToken.howToSuffix') }}
					<br />
					{{ t('buddyClaudeSetupTokenPlugin.fields.config.accessToken.machineNote') }}
				</div>
			</el-form-item>

			<el-form-item
				:label="t('buddyClaudeSetupTokenPlugin.fields.config.model.title')"
				prop="model"
			>
				<el-select
					v-model="model.model"
					:placeholder="t('buddyClaudeSetupTokenPlugin.fields.config.model.placeholder')"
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
					{{ t('buddyClaudeSetupTokenPlugin.fields.config.model.description') }}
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
import { BUDDY_CLAUDE_SETUP_TOKEN_MODELS } from '../buddy-claude-setup-token.models';
import type { IClaudeSetupTokenConfigEditForm } from '../schemas/config.types';

import type { IClaudeSetupTokenConfigFormProps } from './claude-setup-token-config-form.types';

defineOptions({
	name: 'ClaudeSetupTokenConfigForm',
});

const props = withDefaults(defineProps<IClaudeSetupTokenConfigFormProps>(), {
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

const { formEl, model, formChanged, submit, formResult } = useConfigPluginEditForm<IClaudeSetupTokenConfigEditForm>({
	config: props.config,
	messages: {
		success: t('buddyClaudeSetupTokenPlugin.messages.config.edited'),
		error: t('buddyClaudeSetupTokenPlugin.messages.config.notEdited'),
	},
});

const modelOptions = BUDDY_CLAUDE_SETUP_TOKEN_MODELS;

const accessTokenInput = ref<SecretInputExpose | null>(null);

const rules = reactive<FormRules<IClaudeSetupTokenConfigEditForm>>({});

watch(
	(): FormResultType => formResult.value,
	async (val: FormResultType): Promise<void> => {
		if (val === FormResult.OK) {
			accessTokenInput.value?.reset();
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
			accessTokenInput.value?.reset();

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
