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
			:title="t('influxV1Plugin.headings.connection')"
			:description="t('influxV1Plugin.texts.about')"
		>
			<el-form-item
				:label="t('influxV1Plugin.fields.config.host.title')"
				prop="host"
			>
				<el-input
					v-model="model.host"
					:placeholder="t('influxV1Plugin.fields.config.host.placeholder')"
					name="host"
				/>
			</el-form-item>

			<el-form-item
				:label="t('influxV1Plugin.fields.config.database.title')"
				prop="database"
			>
				<el-input
					v-model="model.database"
					:placeholder="t('influxV1Plugin.fields.config.database.placeholder')"
					name="database"
				/>
			</el-form-item>
		</plugin-form-section>

		<plugin-form-section :title="t('influxV1Plugin.headings.authentication')">
			<el-form-item
				:label="t('influxV1Plugin.fields.config.username.title')"
				prop="username"
			>
				<el-input
					v-model="model.username"
					:placeholder="t('influxV1Plugin.fields.config.username.placeholder')"
					name="username"
				/>
			</el-form-item>

			<el-form-item
				:label="t('influxV1Plugin.fields.config.password.title')"
				prop="password"
			>
				<secret-input
					ref="passwordInput"
					v-model="model.password"
					:saved-hint="model.passwordConfigured ? '' : null"
					:placeholder="t('influxV1Plugin.fields.config.password.placeholder')"
					name="password"
					:disabled="formResult === FormResult.WORKING"
					removable
				/>
			</el-form-item>
		</plugin-form-section>
	</el-form>
</template>

<script setup lang="ts">
import { reactive, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElForm, ElFormItem, ElInput, type FormRules } from 'element-plus';

import { PluginFormSection, SecretInput, type SecretInputExpose } from '../../../common';
import { FormResult, type FormResultType, Layout, useConfigPluginEditForm } from '../../../modules/config';
import type { IInfluxV1ConfigEditForm } from '../schemas/config.types';

import type { IInfluxV1ConfigFormProps } from './influx-v1-config-form.types';

defineOptions({
	name: 'InfluxV1ConfigForm',
});

const props = withDefaults(defineProps<IInfluxV1ConfigFormProps>(), {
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

const { formEl, model, formChanged, submit, formResult } = useConfigPluginEditForm<IInfluxV1ConfigEditForm>({
	config: props.config,
	messages: {
		success: t('influxV1Plugin.messages.config.edited'),
		error: t('influxV1Plugin.messages.config.notEdited'),
	},
});

const passwordInput = ref<SecretInputExpose | null>(null);

const rules = reactive<FormRules<IInfluxV1ConfigEditForm>>({
	host: [{ required: true, message: t('influxV1Plugin.fields.config.host.validation.required'), trigger: 'change' }],
	database: [{ required: true, message: t('influxV1Plugin.fields.config.database.validation.required'), trigger: 'change' }],
});

watch(
	(): FormResultType => formResult.value,
	async (val: FormResultType): Promise<void> => {
		if (val === FormResult.OK) {
			passwordInput.value?.reset();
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
			passwordInput.value?.reset();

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
