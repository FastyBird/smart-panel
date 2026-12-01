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
			:title="t('notificationsWebhookPlugin.headings.aboutWebhookSettings')"
			:description="t('notificationsWebhookPlugin.texts.aboutWebhookSettings')"
		>
			<el-form-item
				:label="t('notificationsWebhookPlugin.fields.config.url.title')"
				prop="url"
			>
				<secret-input
					ref="urlInput"
					v-model="model.url"
					:saved-hint="model.urlConfigured ? '' : null"
					:placeholder="t('notificationsWebhookPlugin.fields.config.url.placeholder')"
					name="url"
					:disabled="formResult === FormResult.WORKING"
					removable
				/>
				<div class="text-help mt-1">
					{{ t('notificationsWebhookPlugin.fields.config.url.description') }}
				</div>
				<el-alert
					v-if="showHttpWarning"
					type="warning"
					:title="t('notificationsWebhookPlugin.fields.config.url.httpWarning')"
					:closable="false"
					class="mt-2"
				/>
			</el-form-item>

			<el-form-item
				:label="t('notificationsWebhookPlugin.fields.config.headers.title')"
				prop="headers"
			>
				<secret-input
					ref="headersInput"
					v-model="model.headers"
					:saved-hint="model.headersConfigured ? '' : null"
					:placeholder="t('notificationsWebhookPlugin.fields.config.headers.placeholder')"
					type="textarea"
					:rows="4"
					name="headers"
					:disabled="formResult === FormResult.WORKING"
					removable
				/>
				<div class="text-help mt-1">
					{{ t('notificationsWebhookPlugin.fields.config.headers.description') }}
				</div>
			</el-form-item>

			<el-form-item
				:label="t('notificationsWebhookPlugin.fields.config.minSeverity.title')"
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
					{{ t('notificationsWebhookPlugin.fields.config.minSeverity.description') }}
				</div>
			</el-form-item>
		</plugin-form-section>
	</el-form>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElAlert, ElForm, ElFormItem, ElOption, ElSelect, type FormRules } from 'element-plus';

import { PluginFormSection, SecretInput, type SecretInputExpose } from '../../../common';
import { FormResult, type FormResultType, Layout, useConfigPluginEditForm } from '../../../modules/config';
import type { IWebhookConfigEditForm } from '../schemas/config.types';
import { isValidHeadersJson } from '../schemas/webhook-headers.schemas';
import { isValidWebhookUrl } from '../schemas/webhook-url.schemas';

import type { IWebhookConfigFormProps } from './webhook-config-form.types';

defineOptions({
	name: 'WebhookConfigForm',
});

const props = withDefaults(defineProps<IWebhookConfigFormProps>(), {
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

const { formEl, model, formChanged, submit, formResult } = useConfigPluginEditForm<IWebhookConfigEditForm>({
	config: props.config,
	messages: {
		success: t('notificationsWebhookPlugin.messages.config.edited'),
		error: t('notificationsWebhookPlugin.messages.config.notEdited'),
	},
});

const severityOptions: { value: 'info' | 'warning' | 'error' | 'critical'; label: string }[] = [
	{ value: 'info', label: t('notificationsWebhookPlugin.fields.config.minSeverity.options.info') },
	{ value: 'warning', label: t('notificationsWebhookPlugin.fields.config.minSeverity.options.warning') },
	{ value: 'error', label: t('notificationsWebhookPlugin.fields.config.minSeverity.options.error') },
	{ value: 'critical', label: t('notificationsWebhookPlugin.fields.config.minSeverity.options.critical') },
];

const showHttpWarning = computed<boolean>(() => typeof model.url === 'string' && model.url.trim().toLowerCase().startsWith('http://'));

const urlInput = ref<SecretInputExpose | null>(null);
const headersInput = ref<SecretInputExpose | null>(null);

const rules = reactive<FormRules<IWebhookConfigEditForm>>({
	url: [
		{
			validator: (_rule, value, callback) => {
				if (typeof value === 'string' && value.trim() !== '' && !isValidWebhookUrl(value)) {
					callback(new Error(t('notificationsWebhookPlugin.fields.config.url.invalid')));
				} else {
					callback();
				}
			},
			trigger: ['change', 'blur'],
		},
	],
	headers: [
		{
			validator: (_rule, value, callback) => {
				if (typeof value === 'string' && value.trim() !== '' && !isValidHeadersJson(value)) {
					callback(new Error(t('notificationsWebhookPlugin.fields.config.headers.invalidJson')));

					return;
				}

				// Absent means untouched, not empty: with headers already configured, the backend
				// keeps the stored ones and merges them into whatever URL is being saved. Only an
				// explicit `null` - the secret input's removal gesture - actually clears them.
				const headersRetained = value === undefined && model.headersConfigured === true;
				const headersProvided = (typeof value === 'string' && value.trim() !== '') || headersRetained;

				if (showHttpWarning.value && headersProvided) {
					callback(new Error(t('notificationsWebhookPlugin.fields.config.headers.requiresHttps')));

					return;
				}

				callback();
			},
			trigger: ['change', 'blur'],
		},
	],
});

watch(
	(): FormResultType => formResult.value,
	async (val: FormResultType): Promise<void> => {
		if (val === FormResult.OK) {
			urlInput.value?.reset();
			headersInput.value?.reset();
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
			urlInput.value?.reset();
			headersInput.value?.reset();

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
