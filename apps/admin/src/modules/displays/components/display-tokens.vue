<template>
	<!-- Template 3, the Access tokens tab: the tokens the display signs in with, and Revoke -->
	<div
		class="flex flex-col gap-4"
		data-test-id="display-tokens"
	>
		<el-alert
			:title="t('displaysModule.detail.tokens.info')"
			:description="t('displaysModule.detail.tokens.infoDescription')"
			type="info"
			:closable="false"
			show-icon
		/>

		<el-card
			shadow="never"
			body-class="p-0!"
		>
			<template #header>
				<div class="flex items-center justify-between gap-3">
					<h2 class="text-card-title m-0">{{ t('displaysModule.detail.tokens.title') }}</h2>

					<!-- One request revokes every token of the display, so the button is not on a row -->
					<el-button
						v-if="tokens.length > 0"
						type="danger"
						plain
						:loading="revoking"
						data-test-id="revoke-display-tokens"
						@click="onRevoke"
					>
						<template #icon>
							<icon icon="mdi:trash-can-outline" />
						</template>

						{{ t('displaysModule.actions.revokeToken') }}
					</el-button>
				</div>
			</template>

			<state-view
				v-if="loading"
				kind="loading"
				icon="mdi:key-outline"
				:title="t('displaysModule.detail.tokens.loading')"
			/>

			<state-view
				v-else-if="!tokensLoaded"
				kind="error"
				icon="mdi:key-outline"
				:title="t('displaysModule.detail.tokens.loadFailed')"
			>
				<template #action>
					<el-button
						plain
						@click="load"
					>
						{{ t('displaysModule.detail.tokens.retry') }}
					</el-button>
				</template>
			</state-view>

			<state-view
				v-else-if="tokens.length === 0"
				kind="empty"
				icon="mdi:key-outline"
				:title="t('displaysModule.detail.tokens.noTokens')"
				:description="t('displaysModule.detail.tokens.noTokensHint')"
			/>

			<!-- Phone: a table does not fit, so each token lists its fields under its name -->
			<ul
				v-else-if="isPhone"
				class="m-0 p-0 list-none"
				data-test-id="display-tokens-list"
			>
				<li
					v-for="token in tokens"
					:key="token.id"
					class="flex flex-col gap-3 p-4 border-0 border-b border-solid border-light last:border-b-0"
				>
					<div class="flex items-center justify-between gap-2">
						<span class="text-row-title">{{ token.name }}</span>
						<status-tag v-bind="state(token)" />
					</div>

					<kv-grid
						:items="[
							{ label: t('displaysModule.detail.tokens.fields.created'), value: created(token) },
							{ label: t('displaysModule.detail.tokens.fields.lastUsed'), value: lastUsed(token) },
							{ label: t('displaysModule.detail.tokens.fields.expires'), value: expires(token) },
						]"
						:cols="2"
					/>
				</li>
			</ul>

			<el-table
				v-else
				:data="tokens"
				row-key="id"
				data-test-id="display-tokens-table"
			>
				<el-table-column
					:label="t('displaysModule.detail.tokens.fields.name')"
					:min-width="200"
				>
					<template #default="{ row }: { row: IDisplayToken }">
						<span class="text-row-title">{{ row.name }}</span>
					</template>
				</el-table-column>
				<el-table-column
					:label="t('displaysModule.detail.tokens.fields.created')"
					:width="180"
				>
					<template #default="{ row }: { row: IDisplayToken }">
						<span class="text-secondary">{{ created(row) }}</span>
					</template>
				</el-table-column>
				<el-table-column
					:label="t('displaysModule.detail.tokens.fields.lastUsed')"
					:width="180"
				>
					<template #default="{ row }: { row: IDisplayToken }">
						<span class="text-secondary">{{ lastUsed(row) }}</span>
					</template>
				</el-table-column>
				<el-table-column
					v-if="!isTabletPortrait"
					:label="t('displaysModule.detail.tokens.fields.expires')"
					:width="180"
				>
					<template #default="{ row }: { row: IDisplayToken }">
						<span class="text-secondary">{{ expires(row) }}</span>
					</template>
				</el-table-column>
				<el-table-column
					:label="t('displaysModule.table.columns.state.title')"
					:width="130"
				>
					<template #default="{ row }: { row: IDisplayToken }">
						<status-tag v-bind="state(row)" />
					</template>
				</el-table-column>
			</el-table>
		</el-card>
	</div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElAlert, ElButton, ElCard, ElMessageBox, ElTable, ElTableColumn } from 'element-plus';

import { Icon } from '@iconify/vue';

import { KvGrid, StateView, StatusTag, type StatusTagStatus, useFlashMessage, useSizeClass } from '../../../common';
import { useDisplay } from '../composables/composables';
import type { IDisplay, IDisplayToken } from '../store/displays.store.types';

defineOptions({
	name: 'DisplayTokens',
});

const props = defineProps<{ display: IDisplay }>();

const emit = defineEmits<{
	// For the tab's label; null until the tokens are read
	(e: 'count', count: number | null): void;
}>();

const { t, locale } = useI18n();
const flashMessage = useFlashMessage();
const { isPhone, isTabletPortrait } = useSizeClass();

const { tokens, tokensLoaded, fetchTokens, revokeToken } = useDisplay(computed<IDisplay['id']>((): IDisplay['id'] => props.display.id));

const loading = ref<boolean>(false);
const revoking = ref<boolean>(false);

const formatDate = (date: string): string =>
	new Intl.DateTimeFormat(locale.value, {
		dateStyle: 'medium',
		timeStyle: 'short',
	}).format(new Date(date));

const created = (token: IDisplayToken): string => formatDate(token.created_at);

const lastUsed = (token: IDisplayToken): string =>
	token.last_used_at ? formatDate(token.last_used_at) : t('displaysModule.detail.tokens.neverUsed');

const expires = (token: IDisplayToken): string => (token.expires_at ? formatDate(token.expires_at) : t('displaysModule.detail.tokens.never'));

const state = (token: IDisplayToken): { status: StatusTagStatus; label: string } => {
	if (token.revoked) {
		return { status: 'danger', label: t('displaysModule.detail.tokens.status.revoked') };
	}

	// The list keeps expired tokens, and not every screen size has room for the date
	if (token.expires_at && new Date(token.expires_at).getTime() <= Date.now()) {
		return { status: 'warn', label: t('displaysModule.detail.tokens.status.expired') };
	}

	return { status: 'ok', label: t('displaysModule.detail.tokens.status.active') };
};

// Revoke is destructive: the dialog repeats the action, and the display has to register again afterwards
const onRevoke = async (): Promise<void> => {
	try {
		await ElMessageBox.confirm(t('displaysModule.detail.tokens.revokeConfirm'), t('displaysModule.actions.revokeToken'), {
			confirmButtonText: t('displaysModule.actions.revokeToken'),
			cancelButtonText: t('displaysModule.buttons.cancel.title'),
			type: 'warning',
		});
	} catch {
		return;
	}

	revoking.value = true;

	try {
		if (await revokeToken()) {
			flashMessage.success(t('displaysModule.detail.tokens.revoked'));
		}
	} catch {
		flashMessage.error(t('displaysModule.detail.tokens.revokeError'));
	} finally {
		revoking.value = false;
	}
};

watch(
	(): number | null => (tokensLoaded.value ? tokens.value.length : null),
	(count: number | null): void => emit('count', count),
	{ immediate: true }
);

const load = async (): Promise<void> => {
	loading.value = true;

	try {
		await fetchTokens();
	} finally {
		loading.value = false;
	}
};

onMounted((): void => void load());
</script>
