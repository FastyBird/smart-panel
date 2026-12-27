<template>
	<el-dialog
		:model-value="visible"
		:title="t('remoteAccessCloudflareTunnelPlugin.wizard.title')"
		:fullscreen="isPhone"
		:class="isPhone ? 'flex! flex-col' : undefined"
		:body-class="isPhone ? 'flex-1 min-h-0 overflow-y-auto' : undefined"
		width="min(760px, calc(100vw - 32px))"
		:close-on-click-modal="false"
		@update:model-value="onDialogUpdate"
	>
		<!-- Spec section 7: provider setup runs in wizard-shell. The flow moves forward on its own (an install job
			completing, a saved config), so it never goes back to a completed step -->
		<!-- On phone the dialog fills the screen: its body scrolls a tall step, and the shell's min-h-full keeps the
			footer at the bottom of a short one -->
		<wizard-shell
			:steps="shellSteps"
			:current="currentStep"
			:next-label="nextLabel"
			:next-visible="nextVisible"
			:can-continue="canContinue"
			:busy="isBusy"
			:cancellable="currentStep !== 'done'"
			:backable="false"
			:navigable="false"
			@next="onNext"
			@cancel="close"
		>
			<div class="flex flex-col gap-4 p-4 tp:p-5">
				<!-- Install -->
				<template v-if="currentStep === 'install'">
					<el-alert
						type="info"
						:title="t('remoteAccessCloudflareTunnelPlugin.wizard.installDescription')"
						:closable="false"
						show-icon
					/>

					<ul
						v-if="requirements.length > 0"
						class="flex flex-col gap-1 m-0 p-0 list-none"
					>
						<li
							v-for="requirement in requirements"
							:key="requirement.code"
							class="flex items-center gap-2 text-body"
						>
							<el-icon>
								<icon
									:icon="requirement.satisfied ? 'mdi:check-circle-outline' : 'mdi:circle-outline'"
									:class="requirement.satisfied ? 'text-success' : 'text-muted'"
								/>
							</el-icon>
							<span>{{ requirement.message }}</span>
						</li>
					</ul>

					<div
						v-if="effectiveProgress && effectiveProgress.state === 'running'"
						class="flex items-center gap-2 text-body"
					>
						<el-icon class="is-loading">
							<icon icon="mdi:loading" />
						</el-icon>
						<span>{{ effectiveProgress.message || effectiveProgress.step || t('remoteAccessCloudflareTunnelPlugin.wizard.settingUp') }}</span>
					</div>

					<el-alert
						v-if="effectiveProgress && (effectiveProgress.state === 'failed' || effectiveProgress.state === 'timeout')"
						type="error"
						:title="effectiveProgress.message || t('remoteAccessCloudflareTunnelPlugin.wizard.setupFailed')"
						:closable="false"
					/>

					<el-alert
						v-if="installErrorHintKey"
						type="warning"
						:title="t(installErrorHintKey)"
						:closable="false"
						show-icon
					/>

					<!-- D12: privileged setup is available - Next starts it; the manual fallback stays one click away -->
					<el-collapse v-if="!privilegedSetupUnavailable && (remedyPlan.commands.length > 0 || remedyPlan.notes.length > 0)">
						<el-collapse-item
							:title="t('remoteAccessCloudflareTunnelPlugin.wizard.buttons.runItYourself')"
							name="manual"
						>
							<div class="flex flex-col gap-3">
								<div
									v-if="remedyPlan.commands.length > 0"
									class="flex items-start gap-2"
								>
									<pre class="flex-1 m-0 px-2 py-1 rounded bg-fill text-mono whitespace-pre-wrap break-all">{{ remedyCommandText }}</pre>
									<el-button
										size="small"
										@click="onCopyRemedyCommands"
									>
										{{ t('remoteAccessCloudflareTunnelPlugin.wizard.buttons.copy') }}
									</el-button>
								</div>
								<p
									v-for="(note, index) in remedyPlan.notes"
									:key="index"
									class="m-0 text-body"
								>
									{{ note }}
								</p>
								<div>
									<el-button
										:loading="isRechecking"
										:disabled="isInstallRunning"
										@click="onRecheck"
									>
										{{ t('remoteAccessCloudflareTunnelPlugin.wizard.buttons.recheck') }}
									</el-button>
								</div>
							</div>
						</el-collapse-item>
					</el-collapse>

					<!-- D12: privileged setup is unavailable - show why, plus the manual remedy for every unsatisfied requirement -->
					<template v-else-if="privilegedSetupUnavailable">
						<el-alert
							type="warning"
							:title="privilegedSetupReason || t('remoteAccessCloudflareTunnelPlugin.wizard.setupUnavailable')"
							:closable="false"
							show-icon
						/>

						<div
							v-if="remedyPlan.commands.length > 0"
							class="flex items-start gap-2"
						>
							<pre class="flex-1 m-0 px-2 py-1 rounded bg-fill text-mono whitespace-pre-wrap break-all">{{ remedyCommandText }}</pre>
							<el-button
								size="small"
								@click="onCopyRemedyCommands"
							>
								{{ t('remoteAccessCloudflareTunnelPlugin.wizard.buttons.copy') }}
							</el-button>
						</div>
						<p
							v-for="(note, index) in remedyPlan.notes"
							:key="index"
							class="m-0 text-body"
						>
							{{ note }}
						</p>

						<div>
							<el-button
								:loading="isRechecking"
								:disabled="isInstallRunning"
								@click="onRecheck"
							>
								{{ t('remoteAccessCloudflareTunnelPlugin.wizard.buttons.recheck') }}
							</el-button>
						</div>
					</template>
				</template>

				<!-- Token and hostname -->
				<template v-else-if="currentStep === 'config'">
					<el-alert
						type="info"
						:title="t('remoteAccessCloudflareTunnelPlugin.wizard.configDescription')"
						:closable="false"
						show-icon
					/>

					<!-- A failed read is not the defaults: the form waits for settings it can trust -->
					<el-alert
						v-if="configRead === 'failed'"
						type="error"
						:title="t('remoteAccessCloudflareTunnelPlugin.wizard.configReadFailed')"
						:closable="false"
						show-icon
						data-test-id="wizard-config-read-failed"
					>
						<el-button
							size="small"
							class="mt-2"
							@click="loadConfig"
						>
							{{ t('remoteAccessCloudflareTunnelPlugin.wizard.buttons.retry') }}
						</el-button>
					</el-alert>

					<cloudflare-tunnel-config-form
						v-else-if="configRead === 'ready' && configPlugin"
						v-model:remote-form-submit="configFormSubmit"
						v-model:remote-form-result="configFormResult"
						:config="configPlugin"
					/>
				</template>

				<!-- Done -->
				<template v-else-if="currentStep === 'done'">
					<el-alert
						type="success"
						:title="t('remoteAccessCloudflareTunnelPlugin.wizard.doneDescription')"
						:closable="false"
						show-icon
					/>

					<div
						v-if="publicUrl"
						class="flex flex-col items-center gap-3"
					>
						<img
							v-if="qr"
							:src="qr"
							:alt="t('remoteAccessCloudflareTunnelPlugin.wizard.qrAlt')"
							width="180"
							height="180"
						/>

						<copy-field
							:value="publicUrl"
							class="w-full"
							data-test-id="cloudflare-tunnel-wizard-url"
						/>
					</div>

					<el-alert
						type="warning"
						:title="t('remoteAccessCloudflareTunnelPlugin.wizard.accessRecommendation')"
						:closable="false"
						show-icon
					/>
				</template>
			</div>
		</wizard-shell>
	</el-dialog>
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElAlert, ElButton, ElCollapse, ElCollapseItem, ElDialog, ElIcon } from 'element-plus';
import QRCode from 'qrcode';

import { Icon } from '@iconify/vue';

import { CopyField, WizardShell, type WizardShellStep, useClipboard, useFlashMessage, useSizeClass } from '../../../common';
import { FormResult, type FormResultType, useConfigPlugin } from '../../../modules/config';
import { useCloudflareTunnelSetup, useCloudflareTunnelStatus } from '../composables';
import { REMOTE_ACCESS_CLOUDFLARE_TUNNEL_PLUGIN_NAME } from '../remote-access-cloudflare-tunnel.constants';
import { RemoteAccessCloudflareTunnelApiException } from '../remote-access-cloudflare-tunnel.exceptions';
import { buildCloudflareTunnelRemedyPlan, flashCloudflareTunnelApiError, resolveCloudflareTunnelErrorHintKey } from '../utils/provider-actions';

import CloudflareTunnelConfigForm from './cloudflare-tunnel-config-form.vue';
import type { CloudflareTunnelWizardStep, ICloudflareTunnelSetupWizardProps } from './cloudflare-tunnel-setup-wizard.types';

defineOptions({
	name: 'CloudflareTunnelSetupWizard',
});

const props = withDefaults(defineProps<ICloudflareTunnelSetupWizardProps>(), {
	initialStep: 'install',
});

const emit = defineEmits<{
	(e: 'update:visible', visible: boolean): void;
}>();

const { t } = useI18n();
const flashMessage = useFlashMessage();
const { copy } = useClipboard();
const { isPhone } = useSizeClass();

const steps: CloudflareTunnelWizardStep[] = ['install', 'config', 'done'];

const currentStep = ref<CloudflareTunnelWizardStep>(props.initialStep);

const shellSteps = computed<WizardShellStep[]>(() =>
	steps.map((step) => ({ id: step, label: t(`remoteAccessCloudflareTunnelPlugin.wizard.steps.${step}`) }))
);

const goToStep = (step: CloudflareTunnelWizardStep): void => {
	currentStep.value = step;
};

const { status, requirements, privilegedSetup, fetchStatus, refreshStatus } = useCloudflareTunnelStatus();
const {
	progress: effectiveProgress,
	isInstalling,
	install,
	startPolling: startSetupPolling,
	stopPolling: stopSetupPolling,
} = useCloudflareTunnelSetup();
const { configPlugin, fetchConfigPlugin } = useConfigPlugin({ type: REMOTE_ACCESS_CLOUDFLARE_TUNNEL_PLUGIN_NAME });

const configFormSubmit = ref<boolean>(false);
const configFormResult = ref<FormResultType>(FormResult.NONE);

// Whether this step's settings have been read. Until a read succeeds the form and Save stay off, also while a
// cached copy is there: it may be stale, and saving it could overwrite the real settings
const configRead = ref<'loading' | 'failed' | 'ready'>('loading');

// The settings this step edits. A read that fails (other than a configuration the backend does not have yet, which
// gets defaults) blocks the step with a Retry, so a stale or default copy is never saved over the real settings
const loadConfig = async (): Promise<void> => {
	configRead.value = 'loading';

	try {
		await fetchConfigPlugin();
	} catch {
		configRead.value = 'failed';

		return;
	}

	if (configPlugin.value) {
		configPlugin.value.enabled = true;
	}

	configRead.value = 'ready';
};

const isRechecking = ref<boolean>(false);
const isInstallRunning = computed<boolean>(() => isInstalling.value || effectiveProgress.value?.state === 'running');
const installErrorCode = ref<string | null>(null);
let sessionGeneration = 0;

const qr = ref<string | undefined>(undefined);

const publicUrl = computed<string | undefined>(() => status.value?.endpoints.find((endpoint) => endpoint.https)?.url);

const privilegedSetupUnavailable = computed<boolean>(() => privilegedSetup.value !== null && !privilegedSetup.value.available);

const privilegedSetupReason = computed<string | null>(() => privilegedSetup.value?.reason ?? null);

// D12: every unsatisfied requirement's manual remedy, concatenated into one copyable block (used
// both by the "Run it yourself" disclosure when setup is available, and as the primary fallback
// when it is not).
const remedyPlan = computed(() => buildCloudflareTunnelRemedyPlan(requirements.value));

const remedyCommandText = computed<string>(() => remedyPlan.value.commands.join('\n'));

const installErrorHintKey = computed<string | null>(() => resolveCloudflareTunnelErrorHintKey(installErrorCode.value));

// `POST /install`'s 422 gives a specific, actionable reason (a permanently unsupported platform or
// a currently-unavailable privileged worker) - anything else (a busy-job 409, a plain 500, a
// network failure) has no such structured reason, so it falls back to a translated generic message
// instead of surfacing raw, unlocalized backend text.
const flashApiError = (error: unknown, meaningfulCodes: number[], fallback: string): void =>
	flashCloudflareTunnelApiError(error, meaningfulCodes, fallback, flashMessage.error);

const onInstall = async (): Promise<void> => {
	if (isInstalling.value || effectiveProgress.value?.state === 'running' || isRechecking.value) {
		return;
	}
	const generation = sessionGeneration;
	installErrorCode.value = null;

	try {
		await install();
	} catch (error) {
		if (!props.visible || generation !== sessionGeneration) return;

		installErrorCode.value = error instanceof RemoteAccessCloudflareTunnelApiException ? error.errorCode : null;

		flashApiError(error, [422], t('remoteAccessCloudflareTunnelPlugin.messages.setupFailed'));
	}
};

// The install step prepares the host; the token is collected on the following config step.
const installationReady = computed(() =>
	['platform-supported', 'binary-installed', 'version-supported'].every((code) =>
		requirements.value.some((requirement) => requirement.code === code && requirement.satisfied)
	)
);

const onRecheck = async (): Promise<void> => {
	if (isRechecking.value || isInstallRunning.value) {
		return;
	}
	const generation = sessionGeneration;
	isRechecking.value = true;

	try {
		await refreshStatus();
		if (props.visible && generation === sessionGeneration && currentStep.value === 'install' && !isInstallRunning.value && installationReady.value) {
			goToStep('config');
		}
	} catch (error) {
		if (!props.visible || generation !== sessionGeneration) return;
		flashApiError(error, [422], t('remoteAccessCloudflareTunnelPlugin.messages.requestError'));
	} finally {
		if (generation === sessionGeneration) {
			isRechecking.value = false;
		}
	}
};

const onCopyRemedyCommands = async (): Promise<void> => {
	const copied = await copy(remedyCommandText.value);

	if (copied) {
		flashMessage.success(t('remoteAccessCloudflareTunnelPlugin.messages.commandCopied'));
	} else {
		flashMessage.error(t('remoteAccessCloudflareTunnelPlugin.messages.commandCopyFailed'));
	}
};

const onSaveConfig = (): void => {
	configFormSubmit.value = true;
};

const close = (): void => {
	emit('update:visible', false);
};

// The footer's Next is each step's own action: start the install job, save the config, close
const nextLabel = computed<string>(() => {
	switch (currentStep.value) {
		case 'install':
			return t('remoteAccessCloudflareTunnelPlugin.wizard.buttons.startSetup');
		case 'config':
			return t('remoteAccessCloudflareTunnelPlugin.wizard.buttons.saveAndContinue');
		default:
			return t('remoteAccessCloudflareTunnelPlugin.wizard.buttons.close');
	}
});

// Without privileged setup there is nothing to start: the step offers the manual commands and Re-check instead
const nextVisible = computed<boolean>(() => currentStep.value !== 'install' || !privilegedSetupUnavailable.value);

const canContinue = computed<boolean>(() => {
	switch (currentStep.value) {
		case 'install':
			return !isRechecking.value;
		case 'config':
			return configRead.value === 'ready' && configPlugin.value !== null;
		default:
			return true;
	}
});

const isBusy = computed<boolean>(() => {
	switch (currentStep.value) {
		case 'install':
			return isInstallRunning.value;
		case 'config':
			return configFormResult.value === FormResult.WORKING;
		default:
			return false;
	}
});

const onNext = (): void => {
	if (isBusy.value || !canContinue.value || !nextVisible.value) return;

	switch (currentStep.value) {
		case 'install':
			void onInstall();
			break;
		case 'config':
			onSaveConfig();
			break;
		default:
			close();
	}
};

const onDialogUpdate = (value: boolean): void => {
	if (!value) {
		close();
	}
};

let completingGeneration: number | null = null;

// Revisit completion when requirements are refreshed after a transient read failure.
watch(
	[effectiveProgress, requirements, isInstalling],
	async ([completed]): Promise<void> => {
		if (
			completingGeneration === sessionGeneration ||
			!props.visible ||
			isInstalling.value ||
			completed?.state !== 'complete' ||
			currentStep.value !== 'install'
		) {
			return;
		}

		const generation = sessionGeneration;
		completingGeneration = generation;

		try {
			await fetchStatus();

			// A second installation may have been accepted while this read was pending.
			if (
				props.visible &&
				generation === sessionGeneration &&
				currentStep.value === 'install' &&
				effectiveProgress.value?.job === completed.job &&
				effectiveProgress.value?.state === 'complete' &&
				!isInstalling.value &&
				installationReady.value
			) {
				goToStep('config');
			}
		} catch (error) {
			if (!props.visible || generation !== sessionGeneration) return;

			flashApiError(error, [422], t('remoteAccessCloudflareTunnelPlugin.messages.requestError'));
		} finally {
			if (completingGeneration === generation) {
				completingGeneration = null;
			}
		}
	},
	{ immediate: true }
);

// `immediate: true` because `currentStep` starts life already set to `props.initialStep` (see its
// `ref()` initializer below) - if the card opens the wizard directly on `config` (the "Configure"
// action), assigning `currentStep.value = props.initialStep` in the `visible` watcher below is a
// same-value no-op Vue never reports as a change, so a non-immediate watcher here would never
// fire and the config would never be fetched. Once loaded, force `enabled: true` on the config the
// form binds to - submitting from this step is what "sets up" the tunnel end to end, matching the
// contract in the epic body ("submitting writes both through the plugin config store and enables
// the plugin"): the admin never has to notice a separate enabled switch to make the tunnel useful.
watch(
	(): CloudflareTunnelWizardStep => currentStep.value,
	(step): void => {
		if (step === 'config') {
			void loadConfig();
		}
	},
	{ immediate: true }
);

watch(
	(): FormResultType => configFormResult.value,
	(result): void => {
		if (result === FormResult.OK) {
			goToStep('done');
		}
	}
);

// The done step's QR code is generated client-side (no backend equivalent for an arbitrary public
// URL, unlike the Tailscale wizard's sign-in QR which the backend itself renders) - mirrors
// `access-urls-list.vue`'s own `QRCode.toDataURL()` usage.
watch(
	(): string | undefined => publicUrl.value,
	async (url): Promise<void> => {
		if (!url) {
			qr.value = undefined;

			return;
		}

		try {
			qr.value = await QRCode.toDataURL(url, { width: 180, margin: 2 });
		} catch {
			qr.value = undefined;
		}
	},
	{ immediate: true }
);

watch(
	(): boolean => props.visible,
	(visible, previous): void => {
		if (previous !== undefined) sessionGeneration++;
		isRechecking.value = false;
		if (visible) {
			currentStep.value = props.initialStep;
			installErrorCode.value = null;

			startSetupPolling();
			void fetchStatus().catch((error: unknown) => flashApiError(error, [422], t('remoteAccessCloudflareTunnelPlugin.messages.requestError')));
		} else {
			stopSetupPolling();
		}
	},
	{ immediate: true }
);

// The `visible` watcher stops the poll when the dialog closes; leaving the page with the dialog
// still open would otherwise keep polling forever (an unmount is the only other thing that stops
// it once the job is genuinely still running).
onUnmounted(() => {
	sessionGeneration++;
	stopSetupPolling();
});
</script>
