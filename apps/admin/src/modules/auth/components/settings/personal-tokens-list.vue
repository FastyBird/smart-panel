<template>
	<el-card
		shadow="never"
		body-class="p-0!"
		data-test-id="personal-tokens"
	>
		<template #header>
			<div class="flex items-center gap-2">
				<h2 class="flex-1 m-0 text-card-title">
					{{ t('authModule.tokens.title') }}
				</h2>

				<el-button
					plain
					data-test-id="personal-tokens-create"
					@click="showCreateDialog = true"
				>
					<template #icon>
						<icon icon="mdi:plus" />
					</template>
					{{ t('authModule.tokens.create') }}
				</el-button>
			</div>
		</template>

		<!-- The rows are from an earlier read: a token created since would be missing without a word -->
		<div
			v-if="failed && tokens.length > 0"
			class="flex flex-wrap items-center gap-3 px-4 py-2 bg-danger-soft"
			role="alert"
			data-test-id="personal-tokens-stale"
		>
			<span class="flex-1 text-[13px] text-danger">{{ t('authModule.tokens.messages.loadError') }}</span>
			<el-button
				:loading="loading"
				plain
				size="small"
				data-test-id="personal-tokens-retry"
				@click="fetchTokens"
			>
				{{ t('authModule.buttons.retry.title') }}
			</el-button>
		</div>

		<ul
			v-if="tokens.length > 0"
			class="m-0 p-0 list-none"
		>
			<li
				v-for="token in tokens"
				:key="token.id"
				class="flex flex-wrap items-center gap-3 px-4 py-3 border-b border-b-solid border-light"
				data-test-id="personal-token"
			>
				<icon
					icon="mdi:key-outline"
					width="18"
					height="18"
					class="shrink-0 text-secondary"
				/>

				<div class="flex flex-col flex-1 min-w-[200px]">
					<span class="text-row-title break-words">{{ token.name }}</span>
					<span
						v-if="token.description"
						class="text-help break-words"
					>
						{{ token.description }}
					</span>
					<span class="text-help">
						{{ t('authModule.tokens.created', { date: formatDate(token.created_at) }) }} ·
						<span :title="token.last_used_at ? formatDateTime(token.last_used_at) : undefined">
							{{ token.last_used_at ? t('authModule.tokens.lastUsed', { when: formatDay(token.last_used_at) }) : t('authModule.tokens.neverUsed') }}
						</span>
					</span>
				</div>

				<span
					:class="['text-[13px]', isExpired(token) ? 'text-danger' : 'text-regular']"
					:title="token.expires_at ? formatDateTime(token.expires_at) : undefined"
					data-test-id="personal-token-expiry"
				>
					{{ expiry(token) }}
				</span>

				<el-button
					:loading="revokingTokenId === token.id"
					:disabled="revokingTokenId !== null"
					:aria-label="t('authModule.tokens.revokeOne', { name: token.name })"
					size="small"
					type="danger"
					plain
					data-test-id="personal-token-revoke"
					@click="onRevokeToken(token)"
				>
					{{ t('authModule.tokens.revoke') }}
				</el-button>
			</li>
		</ul>

		<state-view
			v-else-if="loading"
			kind="loading"
		/>

		<state-view
			v-else-if="failed"
			kind="error"
			icon="mdi:key-outline"
			:title="t('authModule.tokens.messages.loadError')"
		>
			<template #action>
				<el-button
					plain
					data-test-id="personal-tokens-retry"
					@click="fetchTokens"
				>
					{{ t('authModule.buttons.retry.title') }}
				</el-button>
			</template>
		</state-view>

		<state-view
			v-else
			kind="empty"
			icon="mdi:key-outline"
			:title="t('authModule.tokens.noTokens')"
		/>

		<p class="m-0 px-4 py-3 text-help">
			{{ t('authModule.tokens.description') }}
		</p>

		<!-- Create Token Dialog -->
		<el-dialog
			v-model="showCreateDialog"
			:title="t('authModule.tokens.createDialog.title')"
			class="max-w-[500px]"
			@close="onCreateDialogClose"
		>
			<el-form
				ref="createFormEl"
				:model="createForm"
				:rules="createRules"
				label-position="top"
			>
				<el-form-item
					:label="t('authModule.tokens.createDialog.name')"
					prop="name"
				>
					<el-input
						v-model="createForm.name"
						:placeholder="t('authModule.tokens.createDialog.namePlaceholder')"
					/>
				</el-form-item>

				<el-form-item
					:label="t('authModule.tokens.createDialog.description')"
					prop="description"
				>
					<el-input
						v-model="createForm.description"
						type="textarea"
						:rows="2"
						:placeholder="t('authModule.tokens.createDialog.descriptionPlaceholder')"
					/>
				</el-form-item>

				<el-form-item
					:label="t('authModule.tokens.createDialog.expiry')"
					prop="expiresInDays"
				>
					<el-select
						v-model="createForm.expiresInDays"
						class="w-full"
					>
						<el-option
							:label="t('authModule.tokens.createDialog.expiry30')"
							:value="30"
						/>
						<el-option
							:label="t('authModule.tokens.createDialog.expiry90')"
							:value="90"
						/>
						<el-option
							:label="t('authModule.tokens.createDialog.expiry365')"
							:value="365"
						/>
						<el-option
							:label="t('authModule.tokens.createDialog.expiryNever')"
							:value="0"
						/>
					</el-select>
				</el-form-item>
			</el-form>

			<template #footer>
				<el-button @click="showCreateDialog = false">
					{{ t('authModule.tokens.createDialog.cancel') }}
				</el-button>
				<el-button
					type="primary"
					:loading="isCreating"
					@click="onCreateToken"
				>
					{{ t('authModule.tokens.createDialog.submit') }}
				</el-button>
			</template>
		</el-dialog>

		<!-- Token Created Dialog -->
		<el-dialog
			v-model="showTokenValueDialog"
			:title="t('authModule.tokens.createdDialog.title')"
			class="max-w-[600px]"
			:close-on-click-modal="false"
			:close-on-press-escape="false"
		>
			<el-alert
				:title="t('authModule.tokens.createdDialog.warning')"
				type="warning"
				:closable="false"
				show-icon
			/>

			<el-input
				:model-value="createdTokenValue"
				readonly
				class="font-mono mt-4"
			/>

			<template #footer>
				<el-button
					:type="tokenCopied ? 'success' : 'primary'"
					@click="onCopyToken"
				>
					<template #icon>
						<icon :icon="tokenCopied ? 'mdi:check' : 'mdi:content-copy'" />
					</template>
					{{ tokenCopied ? t('authModule.tokens.createdDialog.copied') : t('authModule.tokens.createdDialog.copy') }}
				</el-button>
				<el-button @click="onTokenValueDialogClose">
					{{ t('authModule.tokens.createdDialog.done') }}
				</el-button>
			</template>
		</el-dialog>
	</el-card>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { useI18n } from 'vue-i18n';

import {
	ElAlert,
	ElButton,
	ElCard,
	ElDialog,
	ElForm,
	ElFormItem,
	ElInput,
	ElMessageBox,
	ElOption,
	ElSelect,
	type FormInstance,
	type FormRules,
} from 'element-plus';

import { Icon } from '@iconify/vue';
import { useNow } from '@vueuse/core';

import { StateView, useClipboard, useFlashMessage } from '../../../../common';
import type { IPersonalToken } from '../../composables/usePersonalTokens';
import { usePersonalTokens } from '../../composables/usePersonalTokens';

interface ICreateTokenForm {
	name: string;
	description: string;
	expiresInDays: number;
}

defineOptions({
	name: 'PersonalTokensList',
});

const { t, locale } = useI18n();
const flashMessage = useFlashMessage();
const { copy } = useClipboard();

const { tokens, loading, failed, fetchTokens, createToken, revokeToken } = usePersonalTokens();

const showCreateDialog = ref(false);
const showTokenValueDialog = ref(false);
const isCreating = ref(false);
const revokingTokenId = ref<string | null>(null);
const createdTokenValue = ref('');
const tokenCopied = ref(false);

const createFormEl = ref<FormInstance | undefined>(undefined);

const createForm = reactive<ICreateTokenForm>({
	name: '',
	description: '',
	expiresInDays: 90,
});

const createRules = reactive<FormRules<ICreateTokenForm>>({
	name: [
		{
			required: true,
			message: t('authModule.tokens.createDialog.nameRequired'),
			trigger: 'change',
		},
	],
});

const formatDate = (date: string): string => new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium' }).format(new Date(date));

const formatDateTime = (date: string): string =>
	new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(date));

// So a token expires on a page that stays open
const now = useNow({ interval: 60_000 });

// "today", "yesterday" or "in 60 days"; the exact time is in the tooltip
const formatDay = (date: string): string => {
	const days = Math.round((new Date(date).setHours(0, 0, 0, 0) - new Date(now.value).setHours(0, 0, 0, 0)) / 86_400_000);

	return new Intl.RelativeTimeFormat(locale.value, { numeric: 'auto' }).format(days, 'day');
};

const isExpired = (token: IPersonalToken): boolean => token.expires_at !== null && new Date(token.expires_at) <= now.value;

const expiry = (token: IPersonalToken): string => {
	if (token.expires_at === null) {
		return t('authModule.tokens.neverExpires');
	}

	return t(isExpired(token) ? 'authModule.tokens.expired' : 'authModule.tokens.expires', { when: formatDay(token.expires_at) });
};

const resetCreateForm = (): void => {
	createForm.name = '';
	createForm.description = '';
	createForm.expiresInDays = 90;
	createFormEl.value?.resetFields();
};

const onCreateDialogClose = (): void => {
	resetCreateForm();
};

const onCreateToken = async (): Promise<void> => {
	if (!createFormEl.value) {
		return;
	}

	createFormEl.value.validate(async (valid: boolean): Promise<void> => {
		if (!valid) {
			return;
		}

		isCreating.value = true;

		try {
			const result = await createToken({
				name: createForm.name,
				description: createForm.description || null,
				expires_in_days: createForm.expiresInDays || null,
			});

			if (result) {
				createdTokenValue.value = result.token;
				tokenCopied.value = false;
				showCreateDialog.value = false;
				showTokenValueDialog.value = true;
				resetCreateForm();

				flashMessage.success(t('authModule.tokens.messages.created'));
			} else {
				flashMessage.error(t('authModule.tokens.messages.createError'));
			}
		} catch {
			flashMessage.error(t('authModule.tokens.messages.createError'));
		} finally {
			isCreating.value = false;
		}
	});
};

const onCopyToken = async (): Promise<void> => {
	if (await copy(createdTokenValue.value)) {
		tokenCopied.value = true;
	} else {
		flashMessage.error(t('authModule.tokens.messages.copyError'));
	}
};

const onTokenValueDialogClose = (): void => {
	showTokenValueDialog.value = false;
	createdTokenValue.value = '';
	tokenCopied.value = false;
};

const onRevokeToken = (token: IPersonalToken): void => {
	ElMessageBox.confirm(t('authModule.tokens.revokeDialog.message'), t('authModule.tokens.revokeDialog.title'), {
		confirmButtonText: t('authModule.tokens.revokeDialog.confirm'),
		cancelButtonText: t('authModule.tokens.revokeDialog.cancel'),
		type: 'warning',
		confirmButtonClass: 'el-button--danger',
	})
		.then(async () => {
			revokingTokenId.value = token.id;

			try {
				const result = await revokeToken(token.id);

				if (result) {
					flashMessage.success(t('authModule.tokens.messages.revoked'));
				} else {
					flashMessage.error(t('authModule.tokens.messages.revokeError'));
				}
			} catch {
				flashMessage.error(t('authModule.tokens.messages.revokeError'));
			} finally {
				revokingTokenId.value = null;
			}
		})
		.catch(() => {
			// Cancelled
		});
};

onMounted(async () => {
	await fetchTokens();
});
</script>
