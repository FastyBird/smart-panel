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
			:title="t('buddyOllamaPlugin.headings.aboutApiSettings')"
			:description="t('buddyOllamaPlugin.texts.aboutApiSettings')"
		>
			<el-form-item
				:label="t('buddyOllamaPlugin.fields.config.model.title')"
				prop="model"
			>
				<el-input
					v-model="model.model"
					:placeholder="t('buddyOllamaPlugin.fields.config.model.placeholder')"
					name="model"
				/>
				<div class="text-help mt-1">
					{{ t('buddyOllamaPlugin.fields.config.model.description') }}
				</div>
			</el-form-item>

			<el-form-item
				:label="t('buddyOllamaPlugin.fields.config.baseUrl.title')"
				prop="baseUrl"
			>
				<el-input
					v-model="model.baseUrl"
					:placeholder="t('buddyOllamaPlugin.fields.config.baseUrl.placeholder')"
					name="baseUrl"
				/>
				<div class="text-help mt-1">
					{{ t('buddyOllamaPlugin.fields.config.baseUrl.description') }}
				</div>
			</el-form-item>
		</plugin-form-section>
	</el-form>
</template>

<script setup lang="ts">
import { reactive, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElForm, ElFormItem, ElInput, type FormRules } from 'element-plus';

import { PluginFormSection } from '../../../common';
import { FormResult, type FormResultType, Layout, useConfigPluginEditForm } from '../../../modules/config';
import type { IOllamaConfigEditForm } from '../schemas/config.types';

import type { IOllamaConfigFormProps } from './ollama-config-form.types';

defineOptions({
	name: 'OllamaConfigForm',
});

const props = withDefaults(defineProps<IOllamaConfigFormProps>(), {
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

const { formEl, model, formChanged, submit, formResult } = useConfigPluginEditForm<IOllamaConfigEditForm>({
	config: props.config,
	messages: {
		success: t('buddyOllamaPlugin.messages.config.edited'),
		error: t('buddyOllamaPlugin.messages.config.notEdited'),
	},
});

const rules = reactive<FormRules<IOllamaConfigEditForm>>({});

watch(
	(): FormResultType => formResult.value,
	async (val: FormResultType): Promise<void> => {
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
