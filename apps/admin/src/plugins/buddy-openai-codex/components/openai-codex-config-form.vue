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
			:title="t('buddyOpenaiCodexPlugin.headings.aboutApiSettings')"
			:description="t('buddyOpenaiCodexPlugin.texts.aboutApiSettings')"
		>
			<div class="flex flex-col gap-3">
				<div class="flex items-center gap-3">
					<template v-if="!isConnected">
						<el-button
							type="primary"
							:loading="isLoadingUrl"
							@click="handleGetUrl"
						>
							{{ t('buddyOpenaiCodexPlugin.buttons.getUrl') }}
						</el-button>
						<el-tag
							type="info"
							effect="light"
						>
							{{ t('buddyOpenaiCodexPlugin.statuses.notConnected') }}
						</el-tag>
					</template>
					<template v-else>
						<el-button
							type="danger"
							@click="handleDisconnect"
						>
							{{ t('buddyOpenaiCodexPlugin.buttons.disconnect') }}
						</el-button>
						<el-tag
							type="success"
							effect="light"
						>
							{{ t('buddyOpenaiCodexPlugin.statuses.connected') }}
						</el-tag>
					</template>
				</div>

				<template v-if="!isConnected && authorizeUrl">
					<el-alert
						type="info"
						:closable="false"
						show-icon
					>
						<ol class="list-decimal list-inside m-0 p-0 text-xs leading-relaxed">
							<li>{{ t('buddyOpenaiCodexPlugin.texts.oauthStep1') }}</li>
							<li>{{ t('buddyOpenaiCodexPlugin.texts.oauthStep2') }}</li>
							<li>{{ t('buddyOpenaiCodexPlugin.texts.oauthStep3') }}</li>
							<li>{{ t('buddyOpenaiCodexPlugin.texts.oauthStep4') }}</li>
						</ol>
					</el-alert>

					<div>
						<el-input
							:model-value="authorizeUrl"
							readonly
						>
							<template #append>
								<el-button @click="handleCopyUrl">
									{{ t('buddyOpenaiCodexPlugin.buttons.copyUrl') }}
								</el-button>
								<el-button @click="handleOpenUrl">
									{{ t('buddyOpenaiCodexPlugin.buttons.openUrl') }}
								</el-button>
							</template>
						</el-input>
					</div>

					<div>
						<el-input
							v-model="callbackUrl"
							:placeholder="t('buddyOpenaiCodexPlugin.fields.config.callbackUrl.placeholder')"
						/>
					</div>

					<div>
						<el-button
							type="success"
							:loading="isExchanging"
							:disabled="!callbackUrl"
							@click="handleExchange"
						>
							{{ isExchanging ? t('buddyOpenaiCodexPlugin.buttons.exchanging') : t('buddyOpenaiCodexPlugin.buttons.exchange') }}
						</el-button>
					</div>
				</template>
			</div>

			<el-form-item
				:label="t('buddyOpenaiCodexPlugin.fields.config.clientId.title')"
				prop="clientId"
			>
				<el-input
					v-model="model.clientId"
					:placeholder="t('buddyOpenaiCodexPlugin.fields.config.clientId.placeholder')"
					name="clientId"
				/>
				<div class="text-help mt-1">
					{{ t('buddyOpenaiCodexPlugin.fields.config.clientId.description') }}
				</div>
			</el-form-item>

			<el-form-item
				:label="t('buddyOpenaiCodexPlugin.fields.config.model.title')"
				prop="model"
			>
				<el-select
					v-model="model.model"
					:placeholder="t('buddyOpenaiCodexPlugin.fields.config.model.placeholder')"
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
					{{ t('buddyOpenaiCodexPlugin.fields.config.model.description') }}
				</div>
			</el-form-item>
		</plugin-form-section>

		<plugin-form-section
			:title="t('buddyOpenaiCodexPlugin.headings.advancedSettings')"
			advanced
		>
			<el-form-item
				:label="t('buddyOpenaiCodexPlugin.fields.config.clientSecret.title')"
				prop="clientSecret"
			>
				<secret-input
					ref="clientSecretInput"
					v-model="model.clientSecret"
					:saved-hint="model.clientSecretConfigured ? '' : null"
					:placeholder="t('buddyOpenaiCodexPlugin.fields.config.clientSecret.placeholder')"
					name="clientSecret"
					:disabled="formResult === FormResult.WORKING"
					removable
				/>
			</el-form-item>

			<el-form-item
				:label="t('buddyOpenaiCodexPlugin.fields.config.accessToken.title')"
				prop="accessToken"
			>
				<secret-input
					ref="accessTokenInput"
					v-model="model.accessToken"
					:saved-hint="model.accessTokenConfigured ? '' : null"
					:placeholder="t('buddyOpenaiCodexPlugin.fields.config.accessToken.placeholder')"
					name="accessToken"
					:disabled="formResult === FormResult.WORKING"
					removable
				/>
			</el-form-item>

			<el-form-item
				:label="t('buddyOpenaiCodexPlugin.fields.config.refreshToken.title')"
				prop="refreshToken"
			>
				<secret-input
					ref="refreshTokenInput"
					v-model="model.refreshToken"
					:saved-hint="model.refreshTokenConfigured ? '' : null"
					:placeholder="t('buddyOpenaiCodexPlugin.fields.config.refreshToken.placeholder')"
					name="refreshToken"
					:disabled="formResult === FormResult.WORKING"
					removable
				/>
			</el-form-item>
		</plugin-form-section>
	</el-form>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import {
	ElAlert,
	ElButton,
	ElForm,
	ElFormItem,
	ElInput,
	ElOption,
	ElSelect,
	ElTag,
	type FormRules,
} from 'element-plus';

import { PluginFormSection, SecretInput, type SecretInputExpose, getRequestErrorMessage, useBackend, useClipboard } from '../../../common';
import { useFlashMessage } from '../../../common/composables/useFlashMessage';
import { injectStoresManager } from '../../../common/services/store';
import { PLUGINS_PREFIX } from '../../../app.constants';
import { FormResult, type FormResultType, Layout, useConfigPluginEditForm } from '../../../modules/config';
import { configPluginsStoreKey } from '../../../modules/config/store/keys';
import { BUDDY_OPENAI_CODEX_MODELS } from '../buddy-openai-codex.models';
import { BUDDY_OPENAI_CODEX_PLUGIN_NAME, BUDDY_OPENAI_CODEX_PLUGIN_PREFIX } from '../buddy-openai-codex.constants';
import type { IOpenAiCodexConfigEditForm } from '../schemas/config.types';

import type { IOpenAiCodexConfigFormProps } from './openai-codex-config-form.types';

defineOptions({
	name: 'OpenAiCodexConfigForm',
});

const props = withDefaults(defineProps<IOpenAiCodexConfigFormProps>(), {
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

const flashMessage = useFlashMessage();
const { copy } = useClipboard();
const backend = useBackend();

const storesManager = injectStoresManager();
const configPluginsStore = storesManager.getStore(configPluginsStoreKey);

const { formEl, model, formChanged, submit, formResult, markSaved } = useConfigPluginEditForm<IOpenAiCodexConfigEditForm>({
	config: props.config,
	messages: {
		success: t('buddyOpenaiCodexPlugin.messages.config.edited'),
		error: t('buddyOpenaiCodexPlugin.messages.config.notEdited'),
	},
});

const modelOptions = BUDDY_OPENAI_CODEX_MODELS;

const clientSecretInput = ref<SecretInputExpose | null>(null);
const accessTokenInput = ref<SecretInputExpose | null>(null);
const refreshTokenInput = ref<SecretInputExpose | null>(null);

const resetSecretInputs = (): void => {
	clientSecretInput.value?.reset();
	accessTokenInput.value?.reset();
	refreshTokenInput.value?.reset();
};

const rules = reactive<FormRules<IOpenAiCodexConfigEditForm>>({});

const authorizeUrl = ref<string | null>(null);
const callbackUrl = ref<string>('');
const isLoadingUrl = ref<boolean>(false);
const isExchanging = ref<boolean>(false);

const isConnected = computed<boolean>((): boolean => {
	return !!(model.accessTokenConfigured || model.refreshTokenConfigured || model.accessToken || model.refreshToken);
});

const handleDisconnect = async (): Promise<void> => {
	const prevAccessToken = model.accessToken;
	const prevRefreshToken = model.refreshToken;
	const prevAccessTokenConfigured = model.accessTokenConfigured;
	const prevRefreshTokenConfigured = model.refreshTokenConfigured;

	model.accessToken = null;
	model.refreshToken = null;
	model.accessTokenConfigured = false;
	model.refreshTokenConfigured = false;
	authorizeUrl.value = null;
	callbackUrl.value = '';

	try {
		await submit();

		markSaved();
	} catch {
		// Restore tokens so the UI stays consistent with the server
		model.accessToken = prevAccessToken;
		model.refreshToken = prevRefreshToken;
		model.accessTokenConfigured = prevAccessTokenConfigured;
		model.refreshTokenConfigured = prevRefreshTokenConfigured;

		// submit() already shows its own error flash — don't duplicate it
	}
};

const handleGetUrl = async (): Promise<void> => {
	isLoadingUrl.value = true;
	authorizeUrl.value = null;
	callbackUrl.value = '';

	try {
		if (!model.clientId) {
			flashMessage.error(t('buddyOpenaiCodexPlugin.messages.oauth.missingClientId'));
			return;
		}

		const clientId = model.clientId;

		const response = await backend.client.GET(
			`/${PLUGINS_PREFIX}/${BUDDY_OPENAI_CODEX_PLUGIN_PREFIX}/oauth/authorize`,
			{ params: { query: { client_id: clientId } } }
		);

		const responseData = (response as { data?: { data: { authorize_url: string } } }).data;

		if (!responseData) {
			throw new Error('Failed to get authorization URL');
		}

		authorizeUrl.value = responseData.data.authorize_url;
	} catch (error) {
		flashMessage.error(getRequestErrorMessage(error, t('buddyOpenaiCodexPlugin.messages.oauth.authorizeError'), t));
	} finally {
		isLoadingUrl.value = false;
	}
};

const handleCopyUrl = async (): Promise<void> => {
	if (!authorizeUrl.value) return;

	// Works over plain HTTP too: the helper falls back to the legacy copy outside a secure context
	await copy(authorizeUrl.value);
};

const handleOpenUrl = (): void => {
	if (!authorizeUrl.value) return;

	window.open(authorizeUrl.value, '_blank');
};

const handleExchange = async (): Promise<void> => {
	if (!callbackUrl.value) return;

	isExchanging.value = true;

	try {
		const response = await backend.client.POST(
			`/${PLUGINS_PREFIX}/${BUDDY_OPENAI_CODEX_PLUGIN_PREFIX}/oauth/exchange`,
			{ body: { callback_url: callbackUrl.value } }
		);

		const responseData = (response as { data?: { data: { success: boolean; error?: string } } }).data;

		if (!responseData || !responseData.data.success) {
			throw new Error(responseData?.data?.error || t('buddyOpenaiCodexPlugin.messages.oauth.exchangeError'));
		}

		const updatedConfig = (await configPluginsStore.get({ type: BUDDY_OPENAI_CODEX_PLUGIN_NAME })) as Record<string, unknown> | undefined;

		if (updatedConfig) {
			if (updatedConfig.clientId) {
				model.clientId = updatedConfig.clientId as string;
			}

			if (updatedConfig.accessToken) {
				model.accessToken = updatedConfig.accessToken as string;
			}

			if (updatedConfig.refreshToken) {
				model.refreshToken = updatedConfig.refreshToken as string;
			}

			// The backend redacts the actual secrets on read - the *Configured flags on the
			// refetched config are where the truth about connection state now lives, so they
			// take precedence over the (likely absent) token values above.
			if (typeof updatedConfig.accessTokenConfigured === 'boolean') {
				model.accessTokenConfigured = updatedConfig.accessTokenConfigured;
			}

			if (typeof updatedConfig.refreshTokenConfigured === 'boolean') {
				model.refreshTokenConfigured = updatedConfig.refreshTokenConfigured;
			}
		}

		// Persist all current form fields (including any unsaved changes) before
		// snapshotting, so markSaved() doesn't silently discard pending edits.
		await submit();

		markSaved();

		authorizeUrl.value = null;
		callbackUrl.value = '';
	} catch (error) {
		flashMessage.error(getRequestErrorMessage(error, t('buddyOpenaiCodexPlugin.messages.oauth.exchangeError'), t));
	} finally {
		isExchanging.value = false;
	}
};

watch(
	(): FormResultType => formResult.value,
	async (val: FormResultType): Promise<void> => {
		if (val === FormResult.OK) {
			resetSecretInputs();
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
			resetSecretInputs();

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
