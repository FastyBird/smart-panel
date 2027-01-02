<template>
	<el-form
		ref="formEl"
		:model="model"
		:rules="rules"
		label-position="top"
		status-icon
	>
		<plugin-form-section
			:title="t('mcpModule.config.about.title')"
			:description="t('mcpModule.config.about.description')"
		>
			<el-form-item
				:label="t('mcpModule.config.enabled.title')"
				prop="enabled"
				label-position="left"
			>
				<el-switch
					v-model="model.enabled"
					name="enabled"
				/>
			</el-form-item>

			<!-- Spec section 4: the endpoint URL in copy-field -->
			<div class="flex flex-col gap-1">
				<copy-field
					:value="endpointUrl"
					:label="t('mcpModule.config.endpoint.title')"
					data-test-id="mcp-config-endpoint"
				/>
				<span class="text-help">{{ t('mcpModule.config.endpoint.description') }}</span>
			</div>
		</plugin-form-section>

		<plugin-form-section :title="t('mcpModule.config.oauth.title')">
			<el-alert
				type="warning"
				:title="t('mcpModule.config.oauth.warningTitle')"
				:description="t('mcpModule.config.oauth.warningDescription')"
				:closable="false"
				show-icon
			/>

			<el-form-item
				:label="t('mcpModule.config.oauth.publicBaseUrlTitle')"
				prop="oauthPublicBaseUrl"
			>
				<el-input
					v-model="model.oauthPublicBaseUrl"
					:placeholder="t('mcpModule.config.oauth.publicBaseUrlPlaceholder')"
					name="oauthPublicBaseUrl"
					clearable
				/>
				<el-button
					v-if="remoteAccessHttpsUrl"
					plain
					class="mt-2"
					@click="applyRemoteAccessUrl"
				>
					<icon icon="mdi:cloud-lock-outline" />
					{{ t('mcpModule.config.oauth.useRemoteAccessUrl') }}
				</el-button>
				<div class="text-help mt-1">
					{{ t('mcpModule.config.oauth.publicBaseUrlDescription') }}
				</div>
			</el-form-item>

			<el-form-item
				:label="t('mcpModule.config.oauth.enabledTitle')"
				prop="oauthEnabled"
				label-position="left"
			>
				<el-switch
					v-model="model.oauthEnabled"
					name="oauthEnabled"
					:disabled="!model.enabled"
				/>
				<div class="w-full text-help mt-1">
					{{ t('mcpModule.config.oauth.enabledDescription') }}
				</div>
			</el-form-item>
		</plugin-form-section>

		<plugin-form-section :title="t('mcpModule.config.capabilities.title')">
			<el-form-item prop="capabilities">
				<el-checkbox-group
					v-model="model.capabilities"
					:aria-label="t('mcpModule.config.capabilities.title')"
				>
					<div
						v-for="capability in capabilityOptions"
						:key="capability"
						class="mb-3"
					>
						<el-checkbox
							:value="capability"
							:name="`capability-${capability}`"
						>
							{{ t(`mcpModule.capabilities.${capability}.title`) }}
						</el-checkbox>
						<div class="text-help ml-6">
							{{ t(`mcpModule.capabilities.${capability}.description`) }}
						</div>
					</div>
				</el-checkbox-group>
			</el-form-item>

			<el-alert
				type="warning"
				:title="t('mcpModule.config.capabilities.warningTitle')"
				:description="t('mcpModule.config.capabilities.warningDescription')"
				:closable="false"
				show-icon
			/>
		</plugin-form-section>

		<plugin-form-section
			:title="t('mcpModule.config.allowedOrigins.title')"
			:description="t('mcpModule.config.allowedOrigins.description')"
		>
			<el-form-item prop="allowedOrigins">
				<div class="w-full flex flex-col gap-2">
					<div
						v-for="(_origin, index) in model.allowedOrigins"
						:key="index"
						class="flex gap-2"
					>
						<el-input
							v-model="model.allowedOrigins[index]"
							:placeholder="t('mcpModule.config.allowedOrigins.placeholder')"
							:aria-label="t('mcpModule.config.allowedOrigins.title')"
							:name="`allowedOrigin-${index}`"
						/>
						<el-tooltip
							:content="t('mcpModule.actions.removeOrigin')"
							placement="top"
						>
							<el-button
								:aria-label="t('mcpModule.actions.removeOrigin')"
								text
								circle
								@click="removeOrigin(index)"
							>
								<template #icon>
									<icon icon="mdi:delete-outline" />
								</template>
							</el-button>
						</el-tooltip>
					</div>
					<el-button
						plain
						class="self-start"
						@click="addOrigin"
					>
						<icon icon="mdi:plus" />
						{{ t('mcpModule.actions.addOrigin') }}
					</el-button>
				</div>
			</el-form-item>
		</plugin-form-section>
	</el-form>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElAlert, ElButton, ElCheckbox, ElCheckboxGroup, ElForm, ElFormItem, ElInput, ElSwitch, ElTooltip, type FormRules } from 'element-plus';

import { Icon } from '@iconify/vue';

import { CopyField, PluginFormSection } from '../../../common';
import { FormResult, type FormResultType, Layout, useConfigModuleEditForm } from '../../config';
import { useRemoteAccessUrls } from '../../remote-access';
import { McpCapability } from '../mcp.constants';
import { resolveMcpEndpoint } from '../mcp.utils';
import { McpOAuthPublicBaseUrlSchema, McpOriginSchema } from '../schemas/config.schemas';
import type { IMcpConfigEditForm } from '../schemas/config.types';

import type { IMcpConfigFormProps } from './mcp-config-form.types';

defineOptions({ name: 'McpConfigForm' });

const props = withDefaults(defineProps<IMcpConfigFormProps>(), {
	remoteFormResult: FormResult.NONE,
	remoteFormReset: false,
	remoteFormChanged: false,
	layout: Layout.DEFAULT,
});

const emit = defineEmits<{
	(e: 'update:remote-form-submit', value: boolean): void;
	(e: 'update:remote-form-result', value: FormResultType): void;
	(e: 'update:remote-form-reset', value: boolean): void;
	(e: 'update:remote-form-changed', value: boolean): void;
}>();

const { t } = useI18n();
const endpointUrl = resolveMcpEndpoint(window.location);
const capabilityOptions = Object.values(McpCapability);

const { formEl, model, formChanged, submit, formResult } = useConfigModuleEditForm<IMcpConfigEditForm>({
	config: props.config,
	messages: {
		success: t('mcpModule.messages.configSaved'),
		error: t('mcpModule.messages.configSaveFailed'),
	},
});

const rules = reactive<FormRules<IMcpConfigEditForm>>({
	oauthPublicBaseUrl: [
		{
			validator: (_rule, value: string | null, callback): void => {
				const required = model.enabled && model.oauthEnabled;
				const missing = value === null || value === '';
				const valid = missing ? !required : McpOAuthPublicBaseUrlSchema.safeParse(value).success;
				callback(valid ? undefined : new Error(t('mcpModule.config.oauth.publicBaseUrlInvalid')));
			},
			trigger: 'change',
		},
	],
	allowedOrigins: [
		{
			validator: (_rule, value: string[], callback): void => {
				const valid = Array.isArray(value) && value.every((origin) => McpOriginSchema.safeParse(origin).success);
				callback(valid ? undefined : new Error(t('mcpModule.config.allowedOrigins.invalid')));
			},
			trigger: 'change',
		},
	],
});

const addOrigin = (): void => {
	model.allowedOrigins.push('');
};

const removeOrigin = (index: number): void => {
	model.allowedOrigins.splice(index, 1);
};

// Offers the remote-access module's primary external URL as a one-click suggestion for the OAuth
// public base URL. The button only ever fills the field — it never saves or changes the value on its
// own, because changing the public base URL immediately revokes outstanding OAuth tokens.
const { primary: remoteAccessPrimaryUrl, fetchUrls: fetchRemoteAccessUrls } = useRemoteAccessUrls();

const remoteAccessHttpsUrl = computed<string | null>((): string | null => {
	const url = remoteAccessPrimaryUrl.value;

	if (!url) {
		return null;
	}

	try {
		return new URL(url).protocol === 'https:' ? url : null;
	} catch {
		return null;
	}
});

const applyRemoteAccessUrl = (): void => {
	if (remoteAccessHttpsUrl.value === null) {
		return;
	}

	model.oauthPublicBaseUrl = remoteAccessHttpsUrl.value;
};

onMounted((): void => {
	fetchRemoteAccessUrls().catch(() => undefined);
});

watch(formResult, (value): void => emit('update:remote-form-result', value));
watch(
	(): boolean => props.remoteFormSubmit,
	(value): void => {
		if (!value) return;
		emit('update:remote-form-submit', false);
		submit().catch(() => undefined);
	}
);
watch(
	(): boolean => props.remoteFormReset,
	(value): void => {
		emit('update:remote-form-reset', false);
		if (value) formEl.value?.resetFields();
	}
);
watch(formChanged, (value): void => emit('update:remote-form-changed', value));
</script>
