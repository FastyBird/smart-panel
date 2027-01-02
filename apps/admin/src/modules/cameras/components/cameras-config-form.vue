<template>
	<el-form
		ref="formEl"
		:model="model"
		:rules="rules"
		label-position="top"
		status-icon
	>
		<plugin-form-section
			:title="t('camerasModule.config.sections.relay.title')"
			:description="t('camerasModule.config.sections.relay.description')"
		>
			<el-form-item
				prop="go2rtc.mode"
				class="relay-modes"
			>
				<el-radio-group
					v-model="model.go2rtc.mode"
					:aria-label="t('camerasModule.config.fields.mode.title')"
					name="mode"
					class="grid! grid-cols-1 tp:grid-cols-3 gap-2.5 w-full"
				>
					<el-radio
						v-for="mode in modes"
						:key="mode"
						:value="mode"
						border
					>
						<span class="flex flex-col gap-1">
							<span class="text-card-title">{{ t(`camerasModule.config.modes.${mode}`) }}</span>
							<span class="text-help font-400">{{ t(`camerasModule.config.modeHints.${mode}`) }}</span>
						</span>
					</el-radio>
				</el-radio-group>
			</el-form-item>

			<el-form-item
				v-if="model.go2rtc.mode === CamerasModuleDataGo2rtcConfigMode.managed"
				:label="t('camerasModule.config.fields.binaryPath.title')"
				prop="go2rtc.binaryPath"
			>
				<el-input
					v-model="model.go2rtc.binaryPath"
					name="binaryPath"
					placeholder="/usr/local/lib/smart-panel/go2rtc/go2rtc"
					autocomplete="off"
					autocapitalize="off"
					spellcheck="false"
					class="font-mono"
				/>
				<span class="mt-1 text-help">{{ t('camerasModule.config.fields.binaryPath.hint') }}</span>
			</el-form-item>

			<el-form-item
				v-if="model.go2rtc.mode === CamerasModuleDataGo2rtcConfigMode.external"
				:label="t('camerasModule.config.fields.externalUrl.title')"
				prop="go2rtc.externalUrl"
			>
				<el-input
					v-model="externalUrl"
					name="externalUrl"
					placeholder="http://192.168.1.5:1984"
					inputmode="url"
					autocomplete="off"
					autocapitalize="off"
					autocorrect="off"
					spellcheck="false"
					class="font-mono"
				/>
				<span class="mt-1 text-help">{{ t('camerasModule.config.fields.externalUrl.hint') }}</span>
			</el-form-item>
		</plugin-form-section>

		<plugin-form-section
			:title="t('camerasModule.config.sections.sessions.title')"
			:description="t('camerasModule.config.sections.sessions.description')"
		>
			<div class="grid grid-cols-1 tp:grid-cols-2 gap-5 tp:gap-x-4">
				<el-form-item
					:label="t('camerasModule.config.fields.maxSessions.title')"
					prop="maxSessions"
				>
					<el-input-number
						v-model="model.maxSessions"
						:min="1"
						:max="32"
						name="maxSessions"
					/>
					<span class="mt-1 w-full text-help">{{ t('camerasModule.config.fields.range', { min: 1, max: 32 }) }}</span>
				</el-form-item>

				<el-form-item
					:label="t('camerasModule.config.fields.maxSessionsPerCamera.title')"
					prop="maxSessionsPerCamera"
				>
					<el-input-number
						v-model="model.maxSessionsPerCamera"
						:min="1"
						:max="16"
						name="maxSessionsPerCamera"
					/>
					<span class="mt-1 w-full text-help">{{ t('camerasModule.config.fields.range', { min: 1, max: 16 }) }}</span>
				</el-form-item>
			</div>
		</plugin-form-section>
	</el-form>
</template>

<script setup lang="ts">
import { computed, nextTick, reactive, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElForm, ElFormItem, ElInput, ElInputNumber, ElRadio, ElRadioGroup, type FormRules } from 'element-plus';

import { PluginFormSection, deepClone, useFlashMessage } from '../../../common';
import { CamerasModuleDataGo2rtcConfigMode } from '../../../openapi.constants';
import { FormResult, type FormResultType, Layout, type LayoutType, useConfigModuleEditForm } from '../../config';
import type { IConfigModule } from '../../config/store/config-modules.store.types';
import { type ICamerasConfigEditForm, isValidGo2rtcBinaryPath, isValidGo2rtcExternalUrl } from '../schemas/config.schemas';

defineOptions({
	name: 'CamerasConfigForm',
});

const props = withDefaults(
	defineProps<{
		config: IConfigModule;
		remoteFormSubmit?: boolean;
		remoteFormResult?: FormResultType;
		remoteFormReset?: boolean;
		remoteFormChanged?: boolean;
		layout?: LayoutType;
	}>(),
	{
		remoteFormResult: FormResult.NONE,
		remoteFormReset: false,
		remoteFormChanged: false,
		layout: Layout.DEFAULT,
	}
);

const emit = defineEmits<{
	(e: 'update:remote-form-submit', remoteFormSubmit: boolean): void;
	(e: 'update:remote-form-result', remoteFormResult: FormResultType): void;
	(e: 'update:remote-form-reset', remoteFormReset: boolean): void;
	(e: 'update:remote-form-changed', formChanged: boolean): void;
}>();

const { t } = useI18n();
const flashMessage = useFlashMessage();

const modes = [CamerasModuleDataGo2rtcConfigMode.managed, CamerasModuleDataGo2rtcConfigMode.external, CamerasModuleDataGo2rtcConfigMode.disabled];

const { formEl, model, formChanged, submit, formResult } = useConfigModuleEditForm<ICamerasConfigEditForm>({
	config: props.config,
	messages: {
		success: t('camerasModule.config.messages.edited'),
		error: t('camerasModule.config.messages.notEdited'),
	},
});

// Reset restores this whole model: `resetFields()` only resets the mounted form items, so an edit of a field the mode
// hides would survive it.
const initialModel: ICamerasConfigEditForm = deepClone(model);

// `el-input` wants a string; the model keeps `null` for "no URL".
const externalUrl = computed<string>({
	get: (): string => model.go2rtc.externalUrl ?? '',
	set: (value: string): void => {
		model.go2rtc.externalUrl = value;
	},
});

const rules = reactive<FormRules<ICamerasConfigEditForm>>({
	'go2rtc.binaryPath': [
		{
			validator: (_rule, value: unknown, callback): void => {
				callback(isValidGo2rtcBinaryPath(value) ? undefined : new Error(t('camerasModule.config.fields.binaryPath.validation.invalid')));
			},
			trigger: 'change',
		},
	],
	'go2rtc.externalUrl': [
		{
			validator: (_rule, value: unknown, callback): void => {
				if (typeof value !== 'string' || value.trim() === '') {
					callback(new Error(t('camerasModule.config.fields.externalUrl.validation.required')));
				} else {
					callback(isValidGo2rtcExternalUrl(value.trim()) ? undefined : new Error(t('camerasModule.config.fields.externalUrl.validation.invalid')));
				}
			},
			trigger: 'change',
		},
	],
	maxSessions: [
		{ required: true, message: t('camerasModule.config.fields.maxSessions.validation.range'), trigger: 'change' },
		{ type: 'number', min: 1, max: 32, message: t('camerasModule.config.fields.maxSessions.validation.range'), trigger: 'change' },
	],
	maxSessionsPerCamera: [
		{ required: true, message: t('camerasModule.config.fields.maxSessionsPerCamera.validation.range'), trigger: 'change' },
		{ type: 'number', min: 1, max: 16, message: t('camerasModule.config.fields.maxSessionsPerCamera.validation.range'), trigger: 'change' },
	],
});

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

			submit().catch((): void => {
				// A failed save is already reported by the edit form, which marks the result as an error first; anything
				// else is a model that did not validate, which would otherwise fail without a word.
				if (formResult.value !== FormResult.ERROR) {
					flashMessage.error(t('camerasModule.config.messages.invalid'));
				}
			});
		}
	}
);

watch(
	(): boolean => props.remoteFormReset,
	(val: boolean): void => {
		emit('update:remote-form-reset', false);

		if (val) {
			Object.assign(model, deepClone(initialModel));

			void nextTick((): void => {
				formEl.value?.clearValidate();
			});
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

<style scoped>
/* A mode is a card that tells what it does; the chosen one is told by its border and fill, so the dot is left out */
.relay-modes :deep(.el-radio) {
	align-items: flex-start;
	height: auto;
	margin: 0;
	padding: 12px;
	border-radius: 8px;
	white-space: normal;
}

.relay-modes :deep(.el-radio__input) {
	position: absolute;
	opacity: 0;
}

.relay-modes :deep(.el-radio__label) {
	padding: 0;
}

.relay-modes :deep(.el-radio.is-checked) {
	border-color: var(--el-color-primary);
	box-shadow: inset 0 0 0 1px var(--el-color-primary);
	background: var(--fb-status-primary-soft);
}

.relay-modes :deep(.el-radio:has(:focus-visible)) {
	outline: 2px solid var(--el-color-primary);
	outline-offset: 2px;
}
</style>
