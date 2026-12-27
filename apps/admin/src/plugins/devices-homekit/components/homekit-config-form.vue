<template>
	<!-- Spec section 7: the host draws the identity row and saves; the plugin draws only its form sections -->
	<el-form
		ref="formEl"
		:model="model"
		:rules="rules"
		label-position="top"
		status-icon
	>
		<plugin-form-section :title="t('devicesHomeKitPlugin.headings.bridgeStatus')">
			<el-alert
				v-if="isOutOfSync"
				type="error"
				:title="t('devicesHomeKitPlugin.texts.outOfSyncTitle')"
				:closable="false"
				show-icon
			>
				<template #default>
					<p class="m-0 mt-1 text-help">
						{{ t('devicesHomeKitPlugin.texts.outOfSyncDescription') }}
					</p>
					<div class="mt-2">
						<el-button
							size="small"
							type="danger"
							plain
							:loading="isRetryingRefresh"
							@click="handleRetryRefresh"
						>
							{{ t('devicesHomeKitPlugin.buttons.retryRefresh') }}
						</el-button>
					</div>
				</template>
			</el-alert>

			<fieldset
				:disabled="isOutOfSync"
				class="flex flex-col gap-3.5 border-0 p-0 m-0 min-w-0"
			>
				<div class="flex items-center justify-between gap-2 flex-wrap">
					<span class="font-500 text-default">
						{{ store.status?.bridgeName || model.bridgeName }}
					</span>

					<div class="flex items-center gap-1.5 flex-wrap">
						<status-tag
							:status="store.status?.running ? 'ok' : 'info'"
							:label="store.status?.running ? t('devicesHomeKitPlugin.status.running') : t('devicesHomeKitPlugin.status.stopped')"
						/>

						<status-tag
							v-if="store.status?.paired"
							status="ok"
							:label="t('devicesHomeKitPlugin.status.pairedWithCount', { count: store.status.pairedClientsCount })"
						/>
						<status-tag
							v-else-if="store.status?.running"
							status="warn"
							:label="t('devicesHomeKitPlugin.status.notPaired')"
						/>
					</div>
				</div>

				<span class="text-help">
					{{ t('devicesHomeKitPlugin.status.exposedCount', { count: store.status?.exposedDevicesCount || 0 }) }}
				</span>

				<!-- QR code preview while the bridge runs -->
				<div
					v-if="store.status?.running && store.status?.qrCodeDataUri"
					class="flex items-center gap-4"
				>
					<img
						:src="store.status.qrCodeDataUri"
						alt="HomeKit QR Code"
						width="80"
						height="80"
						class="p-1 bg-white rounded border border-solid border-light shrink-0"
					/>
					<div class="flex flex-col gap-1 min-w-0">
						<span class="text-help">{{ t('devicesHomeKitPlugin.wizard.setupCode') }}</span>
						<div class="flex items-center gap-2">
							<span class="text-lg font-mono font-bold">{{ store.status.pincode }}</span>
							<el-button
								:aria-label="t('application.aria.copy', { name: t('devicesHomeKitPlugin.fields.config.pinCode.title') })"
								size="small"
								circle
								@click="copyPinCode"
							>
								<el-icon><icon icon="mdi:content-copy" /></el-icon>
							</el-button>
						</div>
					</div>
				</div>

				<div
					class="flex items-center gap-2 flex-nowrap"
					data-test-id="homekit-bridge-actions"
				>
					<el-button
						type="primary"
						:disabled="isOutOfSync"
						@click="openWizard('devices')"
					>
						<el-icon class="mr-1"><icon icon="mdi:cog-outline" /></el-icon>
						{{ t('devicesHomeKitPlugin.buttons.configureDevices') }}
					</el-button>

					<el-tooltip :content="t('devicesHomeKitPlugin.buttons.showPairing')">
						<el-button
							v-if="store.status?.running"
							:disabled="isOutOfSync"
							:aria-label="t('devicesHomeKitPlugin.buttons.showPairing')"
							class="px-2!"
							@click="openWizard('pairing')"
						>
							<el-icon><icon icon="mdi:qrcode" /></el-icon>
						</el-button>
					</el-tooltip>

					<el-tooltip :content="t('devicesHomeKitPlugin.buttons.resetPairing')">
						<el-button
							v-if="store.status?.paired"
							type="danger"
							plain
							:disabled="isOutOfSync || store.resettingPairing"
							:loading="store.resettingPairing"
							:aria-label="t('devicesHomeKitPlugin.buttons.resetPairing')"
							class="px-2!"
							@click="onResetPairing"
						>
							<el-icon><icon icon="mdi:link-variant-off" /></el-icon>
						</el-button>
					</el-tooltip>
				</div>
			</fieldset>
		</plugin-form-section>

		<plugin-form-section
			:title="t('devicesHomeKitPlugin.headings.aboutSettings')"
			:description="t('devicesHomeKitPlugin.texts.aboutSettings')"
		>
			<fieldset
				:disabled="isOutOfSync"
				class="border-0 p-0 m-0 min-w-0"
			>
				<el-form-item
					:label="t('devicesHomeKitPlugin.fields.config.name.title')"
					prop="bridgeName"
				>
					<el-input
						v-model="model.bridgeName"
						:placeholder="t('devicesHomeKitPlugin.fields.config.name.placeholder')"
						name="bridgeName"
					/>
					<div class="text-help">
						{{ t('devicesHomeKitPlugin.fields.config.name.description') }}
					</div>
				</el-form-item>

				<el-form-item
					:label="t('devicesHomeKitPlugin.fields.config.port.title')"
					prop="port"
				>
					<el-input-number
						v-model="model.port"
						:min="1024"
						:max="65535"
						:step="1"
						:precision="0"
						:controls="false"
						name="port"
						class="w-full! port-input [&_input]:text-left!"
						@keydown="filterPortKeydown"
					/>
					<div class="text-help">
						{{ t('devicesHomeKitPlugin.fields.config.port.description') }}
					</div>
				</el-form-item>

				<el-form-item
					:label="t('devicesHomeKitPlugin.fields.config.pinCode.title')"
					prop="pincode"
				>
					<el-input
						v-model="model.pincode"
						:placeholder="store.status?.pincode || t('devicesHomeKitPlugin.fields.config.pinCode.placeholder')"
						name="pincode"
						maxlength="10"
						@input="onPinInput"
						@keydown="filterPinKeydown"
					>
						<template #suffix>
							<el-tooltip :content="t('devicesHomeKitPlugin.buttons.generatePin')">
								<el-button
									:aria-label="t('devicesHomeKitPlugin.buttons.generatePin')"
									link
									:disabled="isOutOfSync"
									class="px-1!"
									@click="generateNewPin"
								>
									<el-icon :size="16"><icon icon="mdi:dice-multiple-outline" /></el-icon>
								</el-button>
							</el-tooltip>
						</template>
					</el-input>
					<div class="text-help">
						{{ t('devicesHomeKitPlugin.fields.config.pinCode.description') }}
					</div>
				</el-form-item>
			</fieldset>
		</plugin-form-section>

		<!-- Wizard Dialog -->
		<HomeKitSetupWizard
			v-model:visible="wizardVisible"
			:initial-step="wizardInitialStep"
			@completed="onWizardCompleted"
		/>
	</el-form>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElAlert, ElButton, ElForm, ElFormItem, ElIcon, ElInput, ElInputNumber, ElMessageBox, ElTooltip, type FormRules } from 'element-plus';

import { Icon } from '@iconify/vue';

import { PluginFormSection, StatusTag, injectStoresManager, useClipboard, useFlashMessage } from '../../../common';
import { FormResult, type FormResultType, Layout, useConfigPluginEditForm } from '../../../modules/config';
import type { IConfigPlugin } from '../../../modules/config/store/config-plugins.store.types';
import { configPluginsStoreKey } from '../../../modules/config/store/keys';
import { DEVICES_HOMEKIT_PLUGIN_NAME, HOMEKIT_FORBIDDEN_PINS } from '../devices-homekit.constants';
import type { IHomeKitConfigEditForm } from '../schemas/config.types';
import { useHomeKitBridge } from '../store/homekit-bridge.store';

import type { IHomeKitConfigFormProps } from './homekit-config-form.types';
import type { HomeKitWizardStep } from './homekit-setup-wizard.types';
import HomeKitSetupWizard from './homekit-setup-wizard.vue';

defineOptions({
	name: 'HomeKitConfigForm',
});

const props = withDefaults(defineProps<IHomeKitConfigFormProps>(), {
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
const store = useHomeKitBridge();
const storesManager = injectStoresManager();
const configPluginsStore = storesManager.getStore(configPluginsStoreKey);

const { formEl, model, formChanged, submit, formResult, markSaved, reconcile } = useConfigPluginEditForm<IHomeKitConfigEditForm>({
	config: props.config,
	messages: {
		success: t('devicesHomeKitPlugin.messages.config.edited'),
		error: t('devicesHomeKitPlugin.messages.config.notEdited'),
	},
});

const rules = reactive<FormRules<IHomeKitConfigEditForm>>({
	bridgeName: [
		{
			required: true,
			validator: (_rule, value: string | undefined, callback) => {
				if (!value || value.trim().length === 0) {
					callback(new Error(t('devicesHomeKitPlugin.fields.config.name.validation.required')));
					return;
				}
				callback();
			},
			trigger: 'blur',
		},
	],
	port: [{ required: true, message: t('devicesHomeKitPlugin.fields.config.port.validation.required'), trigger: 'blur' }],
	pincode: [
		{
			validator: (_rule, value: string | undefined, callback) => {
				const pin = value?.trim();
				if (!pin) {
					if (model.pincodeConfigured) {
						callback();
						return;
					}
					callback(new Error(t('devicesHomeKitPlugin.fields.config.pinCode.validation.required')));
					return;
				}
				if (!/^\d{3}-\d{2}-\d{3}$/.test(pin)) {
					callback(new Error(t('devicesHomeKitPlugin.fields.config.pinCode.validation.format')));
					return;
				}
				if (HOMEKIT_FORBIDDEN_PINS.has(pin)) {
					callback(new Error(t('devicesHomeKitPlugin.fields.config.pinCode.validation.forbidden')));
					return;
				}
				callback();
			},
			trigger: 'blur',
		},
	],
});

const wizardVisible = ref(false);
const wizardInitialStep = ref<HomeKitWizardStep>('devices');
const isOutOfSync = ref(false);
const isRetryingRefresh = ref(false);

const filterPortKeydown = (e: Event | KeyboardEvent): void => {
	if (!(e instanceof KeyboardEvent)) {
		return;
	}
	if (['Backspace', 'Delete', 'ArrowLeft', 'ArrowRight', 'Tab', 'Enter'].includes(e.key) || e.ctrlKey || e.metaKey) {
		return;
	}
	if (!/^[0-9]$/.test(e.key)) {
		e.preventDefault();
	}
};

const filterPinKeydown = (e: Event | KeyboardEvent): void => {
	if (!(e instanceof KeyboardEvent)) {
		return;
	}
	if (['Backspace', 'Delete', 'ArrowLeft', 'ArrowRight', 'Tab', 'Enter'].includes(e.key) || e.ctrlKey || e.metaKey) {
		return;
	}
	if (!/^[0-9]$/.test(e.key)) {
		e.preventDefault();
	}
};

const onPinInput = (val: string): void => {
	const digits = val.replace(/\D/g, '').slice(0, 8);
	let formatted = '';
	if (digits.length <= 3) {
		formatted = digits;
	} else if (digits.length <= 5) {
		formatted = `${digits.slice(0, 3)}-${digits.slice(3)}`;
	} else {
		formatted = `${digits.slice(0, 3)}-${digits.slice(3, 5)}-${digits.slice(5, 8)}`;
	}
	model.pincode = formatted;
};

const MAX_VALID_RANDOM = Math.floor(0x100000000 / 100_000_000) * 100_000_000;

const generateSecurePin = (): string => {
	const buffer = new Uint32Array(1);
	let pin: string;

	do {
		let randomValue: number;
		do {
			crypto.getRandomValues(buffer);
			randomValue = buffer[0];
		} while (randomValue >= MAX_VALID_RANDOM);

		const digits = (randomValue % 100_000_000).toString().padStart(8, '0');
		pin = `${digits.slice(0, 3)}-${digits.slice(3, 5)}-${digits.slice(5, 8)}`;
	} while (HOMEKIT_FORBIDDEN_PINS.has(pin));

	return pin;
};

const generateNewPin = (): void => {
	model.pincode = generateSecurePin();
};

const refreshPluginConfig = async (): Promise<void> => {
	try {
		const freshConfig = (await configPluginsStore.get({
			type: DEVICES_HOMEKIT_PLUGIN_NAME,
			force: true,
		})) as IConfigPlugin | undefined;

		if (freshConfig) {
			reconcile(freshConfig);
			markSaved();
			isOutOfSync.value = false;
		}
	} catch (error) {
		isOutOfSync.value = true;
		throw error;
	}
};

const handleRetryRefresh = async (): Promise<void> => {
	isRetryingRefresh.value = true;
	try {
		await refreshPluginConfig();
		await store.fetchStatus();
		flashMessage.success(t('devicesHomeKitPlugin.messages.refreshSuccess'));
	} catch {
		flashMessage.error(t('devicesHomeKitPlugin.messages.refreshFailed'));
	} finally {
		isRetryingRefresh.value = false;
	}
};

const openWizard = (step: HomeKitWizardStep): void => {
	if (isOutOfSync.value) {
		flashMessage.error(t('devicesHomeKitPlugin.messages.outOfSyncBlock'));
		return;
	}

	if (formChanged.value) {
		flashMessage.warning(t('devicesHomeKitPlugin.messages.saveBeforeAction'));
		return;
	}

	wizardInitialStep.value = step;
	wizardVisible.value = true;
};

const onWizardCompleted = async (): Promise<void> => {
	try {
		await refreshPluginConfig();
		await store.fetchStatus();
	} catch {
		// Handled in store
	}
};

const copyPinCode = async (): Promise<void> => {
	if (!store.status?.pincode) return;

	if (await copy(store.status.pincode)) {
		flashMessage.success(t('devicesHomeKitPlugin.messages.pinCopied'));
	} else {
		flashMessage.error(t('devicesHomeKitPlugin.messages.copyFailed'));
	}
};

const onResetPairing = async (): Promise<void> => {
	if (isOutOfSync.value) {
		flashMessage.error(t('devicesHomeKitPlugin.messages.outOfSyncBlock'));
		return;
	}

	if (formChanged.value) {
		flashMessage.warning(t('devicesHomeKitPlugin.messages.saveBeforeAction'));
		return;
	}

	try {
		await ElMessageBox.confirm(t('devicesHomeKitPlugin.messages.confirmResetPairing'), t('devicesHomeKitPlugin.headings.resetPairing'), {
			type: 'warning',
			confirmButtonText: t('devicesHomeKitPlugin.buttons.resetPairing'),
			cancelButtonText: t('devicesHomeKitPlugin.wizard.buttons.cancel'),
		});

		await store.resetPairing();
		await refreshPluginConfig();
		flashMessage.success(t('devicesHomeKitPlugin.messages.pairingResetSuccess'));
	} catch (error) {
		if (error !== 'cancel') {
			flashMessage.error(t('devicesHomeKitPlugin.messages.pairingResetFailed'));
		}
	}
};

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

			if (isOutOfSync.value) {
				flashMessage.error(t('devicesHomeKitPlugin.messages.outOfSyncBlock'));
				return;
			}

			submit().catch(() => {
				// Form invalid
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

onMounted(async () => {
	try {
		await store.fetchStatus();
	} catch {
		// Handled in store
	}
});
</script>

<style scoped>
:deep(.port-input .el-input__inner) {
	text-align: left;
}
</style>
