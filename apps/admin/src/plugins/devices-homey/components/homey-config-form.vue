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
			:title="t('devicesHomeyPlugin.config.local.title')"
			:description="t('devicesHomeyPlugin.config.local.description')"
		>
			<el-form-item
				:label="t('devicesHomeyPlugin.config.url.label')"
				prop="url"
				:error="fieldErrors['url']"
			>
				<el-input
					v-model="url"
					name="url"
					:placeholder="t('devicesHomeyPlugin.config.url.placeholder')"
				/>
			</el-form-item>

			<el-form-item
				:label="t('devicesHomeyPlugin.config.apiKey.label')"
				prop="apiKey"
				:error="fieldErrors['apiKey']"
			>
				<secret-input
					ref="apiKeyInput"
					v-model="model.apiKey"
					:saved-hint="model.apiKeyConfigured ? '' : null"
					name="apiKey"
					:placeholder="t('devicesHomeyPlugin.config.apiKey.placeholder')"
					:disabled="formResult === FormResult.WORKING"
					removable
				/>
				<div
					class="w-full mt-2 text-help"
					data-test-id="homey-api-key-permissions"
				>
					<p class="font-semibold text-regular">
						{{ t('devicesHomeyPlugin.config.apiKey.permissionsTitle') }}
					</p>
					<p>{{ t('devicesHomeyPlugin.config.apiKey.permissionsIntro') }}</p>
					<ul class="list-disc pl-5 mt-1 space-y-1">
						<li>
							<code>homey.system.readonly</code>
							—
							{{ t('devicesHomeyPlugin.config.apiKey.permissionSystemReadonly') }}
						</li>
						<li>
							<code>homey.zone.readonly</code>
							—
							{{ t('devicesHomeyPlugin.config.apiKey.permissionZoneReadonly') }}
						</li>
						<li>
							<code>homey.device.readonly</code>
							—
							{{ t('devicesHomeyPlugin.config.apiKey.permissionDeviceReadonly') }}
						</li>
						<li>
							<code>homey.device.control</code>
							—
							{{ t('devicesHomeyPlugin.config.apiKey.permissionDeviceControl') }}
						</li>
					</ul>
					<p class="mt-1">{{ t('devicesHomeyPlugin.config.apiKey.permissionsNote') }}</p>
				</div>
			</el-form-item>

			<div class="grid grid-cols-1 tp:grid-cols-2 gap-4">
				<el-form-item
					:label="t('devicesHomeyPlugin.config.connectionTimeout')"
					prop="connectionTimeout"
					:error="fieldErrors['connectionTimeout']"
				>
					<el-input-number
						v-model="model.connectionTimeout"
						:min="MIN_HOMEY_CONNECTION_TIMEOUT_MS"
						:max="MAX_HOMEY_CONNECTION_TIMEOUT_MS"
						:step="1000"
						class="w-full"
					/>
				</el-form-item>

				<el-form-item
					:label="t('devicesHomeyPlugin.config.reconciliationInterval')"
					prop="reconciliationInterval"
					:error="fieldErrors['reconciliationInterval']"
				>
					<el-input-number
						v-model="model.reconciliationInterval"
						:min="MIN_HOMEY_RECONCILIATION_INTERVAL_MS"
						:max="MAX_HOMEY_RECONCILIATION_INTERVAL_MS"
						:step="30000"
						class="w-full"
					/>
				</el-form-item>
			</div>
		</plugin-form-section>

		<plugin-form-section
			:title="t('devicesHomeyPlugin.status.title')"
			:description="t('devicesHomeyPlugin.status.description')"
		>
			<homey-connection-panel
				:candidate-url="model.url"
				:candidate-api-key="model.apiKey"
			/>
		</plugin-form-section>
	</el-form>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElForm, ElFormItem, ElInput, ElInputNumber, type FormRules } from 'element-plus';

import { PluginFormSection, SecretInput, type SecretInputExpose } from '../../../common';
import { FormResult, type FormResultType, Layout, useConfigPluginEditForm } from '../../../modules/config';
import {
	MAX_HOMEY_CONNECTION_TIMEOUT_MS,
	MAX_HOMEY_RECONCILIATION_INTERVAL_MS,
	MIN_HOMEY_CONNECTION_TIMEOUT_MS,
	MIN_HOMEY_RECONCILIATION_INTERVAL_MS,
} from '../devices-homey.constants';
import { isBlankHomeyApiKeyReplacement } from '../schemas/config.schemas';
import type { IHomeyConfigEditForm } from '../schemas/config.types';
import { isSafeHomeyUrl } from '../schemas/homey-url.schemas';

import HomeyConnectionPanel from './HomeyConnectionPanel.vue';
import type { IHomeyConfigFormProps } from './homey-config-form.types';
import { normalizeHomeyUrlInput } from './homey-config-form.utils';

defineOptions({ name: 'HomeyConfigForm' });

const props = withDefaults(defineProps<IHomeyConfigFormProps>(), {
	remoteFormResult: FormResult.NONE,
	remoteFormReset: false,
	remoteFormChanged: false,
	remoteFormErrors: () => [],
	layout: Layout.DEFAULT,
});

const emit = defineEmits<{
	(e: 'update:remote-form-submit', value: boolean): void;
	(e: 'update:remote-form-result', value: FormResultType): void;
	(e: 'update:remote-form-reset', value: boolean): void;
	(e: 'update:remote-form-changed', value: boolean): void;
}>();

const { t } = useI18n();
const { formEl, model, formChanged, submit, formResult } = useConfigPluginEditForm<IHomeyConfigEditForm>({
	config: props.config,
	messages: {
		success: t('devicesHomeyPlugin.messages.config.updated'),
		error: t('devicesHomeyPlugin.messages.config.updateFailed'),
	},
});

const fieldErrors = computed<Record<string, string | undefined>>(() =>
	Object.fromEntries(props.remoteFormErrors.map((error) => [error.field, error.message]))
);

const url = computed<string>({
	get: () => model.url ?? '',
	set: (value) => {
		model.url = normalizeHomeyUrlInput(value);
	},
});

const rules = computed<FormRules<IHomeyConfigEditForm>>(() => ({
	url: [
		{
			validator: (_rule, value, callback) => {
				if (typeof value === 'string' && value !== '' && !isSafeHomeyUrl(value)) {
					callback(new Error(t('devicesHomeyPlugin.config.url.invalid')));
				} else {
					callback();
				}
			},
			trigger: ['change', 'blur'],
		},
	],
	apiKey: [
		{
			validator: (_rule, value, callback) => {
				if (isBlankHomeyApiKeyReplacement(value)) {
					callback(new Error(t('devicesHomeyPlugin.config.apiKey.invalid')));
				} else {
					callback();
				}
			},
			trigger: ['change', 'blur'],
		},
	],
	connectionTimeout: [
		{
			required: true,
			message: t('devicesHomeyPlugin.config.validation.connectionTimeoutRequired'),
			trigger: ['change', 'blur'],
		},
		{
			type: 'number',
			min: MIN_HOMEY_CONNECTION_TIMEOUT_MS,
			max: MAX_HOMEY_CONNECTION_TIMEOUT_MS,
			message: t('devicesHomeyPlugin.config.validation.connectionTimeoutRange', {
				min: MIN_HOMEY_CONNECTION_TIMEOUT_MS,
				max: MAX_HOMEY_CONNECTION_TIMEOUT_MS,
			}),
			trigger: ['change', 'blur'],
		},
	],
	reconciliationInterval: [
		{
			required: true,
			message: t('devicesHomeyPlugin.config.validation.reconciliationIntervalRequired'),
			trigger: ['change', 'blur'],
		},
		{
			type: 'number',
			min: MIN_HOMEY_RECONCILIATION_INTERVAL_MS,
			max: MAX_HOMEY_RECONCILIATION_INTERVAL_MS,
			message: t('devicesHomeyPlugin.config.validation.reconciliationIntervalRange', {
				min: MIN_HOMEY_RECONCILIATION_INTERVAL_MS,
				max: MAX_HOMEY_RECONCILIATION_INTERVAL_MS,
			}),
			trigger: ['change', 'blur'],
		},
	],
}));

const apiKeyInput = ref<SecretInputExpose | null>(null);

watch(formResult, (value) => {
	if (value === FormResult.OK) {
		apiKeyInput.value?.reset();
	}

	emit('update:remote-form-result', value);
});
watch(formChanged, (value) => emit('update:remote-form-changed', value));
watch(
	() => props.remoteFormSubmit,
	(value) => {
		if (!value) return;
		emit('update:remote-form-submit', false);
		void submit().catch(() => undefined);
	}
);
watch(
	() => props.remoteFormReset,
	(value) => {
		emit('update:remote-form-reset', false);
		if (!value) return;
		apiKeyInput.value?.reset();
		formEl.value?.resetFields();
	}
);
</script>
