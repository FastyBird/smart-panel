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
			:title="t('remoteAccessCloudflareTunnelPlugin.headings.cloudflareTunnel')"
			:description="t('remoteAccessCloudflareTunnelPlugin.texts.aboutTunnelSettings')"
		>
			<el-form-item
				:label="t('remoteAccessCloudflareTunnelPlugin.fields.config.publicHostname.title')"
				prop="publicHostname"
			>
				<el-input
					:model-value="model.publicHostname ?? ''"
					:placeholder="t('remoteAccessCloudflareTunnelPlugin.fields.config.publicHostname.placeholder')"
					name="publicHostname"
					@update:model-value="onPublicHostnameInput"
				/>
				<div class="text-help mt-1">
					{{ t('remoteAccessCloudflareTunnelPlugin.fields.config.publicHostname.description') }}
				</div>
			</el-form-item>

			<el-form-item
				:label="t('remoteAccessCloudflareTunnelPlugin.fields.config.protocol.title')"
				prop="protocol"
			>
				<el-select
					v-model="model.protocol"
					class="w-full"
				>
					<el-option
						v-for="option in protocolOptions"
						:key="option.value"
						:label="option.label"
						:value="option.value"
					/>
				</el-select>
			</el-form-item>

			<el-form-item
				:label="t('remoteAccessCloudflareTunnelPlugin.fields.config.tunnelToken.title')"
				prop="tunnelToken"
			>
				<secret-input
					ref="tunnelTokenInput"
					v-model="model.tunnelToken"
					:saved-hint="model.tunnelTokenConfigured ? '' : null"
					:placeholder="t('remoteAccessCloudflareTunnelPlugin.fields.config.tunnelToken.placeholder')"
					name="tunnelToken"
					:disabled="formResult === FormResult.WORKING"
				/>
				<div class="text-help mt-1">
					{{ t('remoteAccessCloudflareTunnelPlugin.fields.config.tunnelToken.description') }}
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
import { RemoteAccessCloudflareTunnelPluginProtocol } from '../../../openapi.constants';
import type { ICloudflareTunnelConfigEditForm } from '../schemas/config.types';
import { isValidCloudflareTunnelHostname } from '../schemas/hostname.schemas';

import type { ICloudflareTunnelConfigFormProps } from './cloudflare-tunnel-config-form.types';

defineOptions({
	name: 'CloudflareTunnelConfigForm',
});

const props = withDefaults(defineProps<ICloudflareTunnelConfigFormProps>(), {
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

const { formEl, model, formChanged, submit, formResult } = useConfigPluginEditForm<ICloudflareTunnelConfigEditForm>({
	config: props.config,
	messages: {
		success: t('remoteAccessCloudflareTunnelPlugin.messages.config.edited'),
		error: t('remoteAccessCloudflareTunnelPlugin.messages.config.notEdited'),
	},
});

const onPublicHostnameInput = (value: string): void => {
	model.publicHostname = value.trim() === '' ? null : value;
};

const protocolOptions: { value: RemoteAccessCloudflareTunnelPluginProtocol; label: string }[] = [
	{ value: RemoteAccessCloudflareTunnelPluginProtocol.auto, label: t('remoteAccessCloudflareTunnelPlugin.fields.config.protocol.options.auto') },
	{ value: RemoteAccessCloudflareTunnelPluginProtocol.http2, label: t('remoteAccessCloudflareTunnelPlugin.fields.config.protocol.options.http2') },
	{ value: RemoteAccessCloudflareTunnelPluginProtocol.quic, label: t('remoteAccessCloudflareTunnelPlugin.fields.config.protocol.options.quic') },
];

// Required: a tunnel cannot run without a token, so it can be replaced but not removed
const tunnelTokenInput = ref<SecretInputExpose | null>(null);

const rules = reactive<FormRules<ICloudflareTunnelConfigEditForm>>({
	publicHostname: [
		{
			validator: (_rule, value, callback) => {
				if (typeof value === 'string' && value.trim() !== '' && !isValidCloudflareTunnelHostname(value.trim())) {
					callback(new Error(t('remoteAccessCloudflareTunnelPlugin.fields.config.publicHostname.invalid')));
				} else {
					callback();
				}
			},
			trigger: ['change', 'blur'],
		},
	],
	tunnelToken: [
		{
			validator: (_rule, value, callback) => {
				const retained = typeof value === 'undefined' && model.tunnelTokenConfigured === true;
				const provided = (typeof value === 'string' && value.trim() !== '') || retained;

				if (!provided) {
					callback(new Error(t('remoteAccessCloudflareTunnelPlugin.fields.config.tunnelToken.validation.required')));
				} else {
					callback();
				}
			},
			trigger: ['change', 'blur'],
		},
	],
});

watch(
	(): FormResultType => formResult.value,
	async (val: FormResultType): Promise<void> => {
		if (val === FormResult.OK) {
			tunnelTokenInput.value?.reset();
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
			tunnelTokenInput.value?.reset();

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
