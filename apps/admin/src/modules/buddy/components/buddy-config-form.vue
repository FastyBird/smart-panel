<template>
	<el-form
		ref="formEl"
		:model="model"
		:rules="rules"
		label-position="top"
		status-icon
	>
		<plugin-form-section :title="t('buddyModule.headings.assistant')">
			<el-form-item
				:label="t('buddyModule.fields.config.enabled.title')"
				prop="enabled"
				label-position="left"
			>
				<el-switch
					v-model="model.enabled"
					name="enabled"
				/>
			</el-form-item>

			<el-form-item
				:label="t('buddyModule.fields.config.name.title')"
				prop="name"
			>
				<el-input
					v-model="model.name"
					:placeholder="t('buddyModule.fields.config.name.placeholder')"
					name="name"
				/>
			</el-form-item>

			<el-alert
				v-if="providerFetchFailed"
				type="warning"
				show-icon
				:closable="false"
			>
				{{ t('buddyModule.texts.providersFetchFailed') }}
			</el-alert>

			<el-form-item
				:label="t('buddyModule.fields.config.provider.title')"
				prop="provider"
			>
				<el-select
					v-model="model.provider"
					:placeholder="t('buddyModule.fields.config.provider.placeholder')"
					name="provider"
				>
					<el-option
						v-for="option in providerOptions"
						:key="option.value"
						:label="option.label"
						:value="option.value"
						:disabled="option.disabled"
					>
						<span>{{ option.label }}</span>
						<el-tag
							v-if="option.tag"
							size="small"
							:type="option.tagType"
							effect="light"
							style="margin-left: 8px"
						>
							{{ option.tag }}
						</el-tag>
					</el-option>
				</el-select>
			</el-form-item>
		</plugin-form-section>

		<plugin-form-section
			:title="t('buddyModule.fields.config.personality.title')"
			:description="t('buddyModule.fields.config.personality.description')"
		>
			<el-form-item :error="personalityOverLimit ? t('buddyModule.fields.config.personality.validation.maxLength') : (personalityError ?? undefined)">
				<el-input
					v-model="personalityText"
					type="textarea"
					:rows="5"
					:maxlength="2000"
					show-word-limit
					:placeholder="t('buddyModule.fields.config.personality.placeholder')"
					:aria-label="t('buddyModule.fields.config.personality.title')"
					name="personality"
				/>
			</el-form-item>
		</plugin-form-section>

		<plugin-form-section :title="t('buddyModule.headings.voice')">
			<el-form-item
				:label="t('buddyModule.fields.config.voiceEnabled.title')"
				prop="voiceEnabled"
				label-position="left"
			>
				<el-switch
					v-model="model.voiceEnabled"
					name="voiceEnabled"
				/>
				<div class="text-help">{{ t('buddyModule.fields.config.voiceEnabled.description') }}</div>
			</el-form-item>

			<el-alert
				v-if="sttProviderFetchFailed"
				type="warning"
				show-icon
				:closable="false"
			>
				{{ t('buddyModule.texts.sttProvidersFetchFailed') }}
			</el-alert>

			<el-form-item
				:label="t('buddyModule.fields.config.sttPlugin.title')"
				prop="sttPlugin"
			>
				<el-select
					v-model="model.sttPlugin"
					:placeholder="t('buddyModule.fields.config.sttPlugin.placeholder')"
					name="sttPlugin"
				>
					<el-option
						v-for="option in sttOptions"
						:key="option.value"
						:label="option.label"
						:value="option.value"
						:disabled="option.disabled"
					>
						<span>{{ option.label }}</span>
						<el-tag
							v-if="option.tag"
							size="small"
							:type="option.tagType"
							effect="light"
							style="margin-left: 8px"
						>
							{{ option.tag }}
						</el-tag>
					</el-option>
				</el-select>
			</el-form-item>

			<el-alert
				v-if="ttsProviderFetchFailed"
				type="warning"
				show-icon
				:closable="false"
			>
				{{ t('buddyModule.texts.ttsProvidersFetchFailed') }}
			</el-alert>

			<el-form-item
				:label="t('buddyModule.fields.config.ttsPlugin.title')"
				prop="ttsPlugin"
			>
				<el-select
					v-model="model.ttsPlugin"
					:placeholder="t('buddyModule.fields.config.ttsPlugin.placeholder')"
					name="ttsPlugin"
				>
					<el-option
						v-for="option in ttsOptions"
						:key="option.value"
						:label="option.label"
						:value="option.value"
						:disabled="option.disabled"
					>
						<span>{{ option.label }}</span>
						<el-tag
							v-if="option.tag"
							size="small"
							:type="option.tagType"
							effect="light"
							style="margin-left: 8px"
						>
							{{ option.tag }}
						</el-tag>
					</el-option>
				</el-select>
			</el-form-item>
		</plugin-form-section>
	</el-form>
</template>

<script setup lang="ts">
import { computed, onBeforeMount, reactive, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElAlert, ElForm, ElFormItem, ElInput, ElOption, ElSelect, ElSwitch, ElTag, type FormRules } from 'element-plus';

import { PluginFormSection, useFlashMessage } from '../../../common';
import { FormResult, type FormResultType, Layout, useConfigModuleEditForm } from '../../config';
import { LLM_PROVIDER_NONE, STT_PLUGIN_NONE, TTS_PLUGIN_NONE } from '../buddy.constants';
import { useBuddyPersonality } from '../composables/useBuddyPersonality';
import { useBuddyProviders } from '../composables/useBuddyProviders';
import { useBuddySttProviders } from '../composables/useBuddySttProviders';
import { useBuddyTtsProviders } from '../composables/useBuddyTtsProviders';
import type { IBuddyConfigEditForm } from '../schemas/config.types';

import type { IBuddyConfigFormProps } from './buddy-config-form.types';

defineOptions({
	name: 'BuddyConfigForm',
});

const props = withDefaults(defineProps<IBuddyConfigFormProps>(), {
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

const { providerStatuses, providerFetchFailed, fetchProviderStatuses } = useBuddyProviders();
const { sttProviderStatuses, sttProviderFetchFailed, fetchSttProviderStatuses } = useBuddySttProviders();
const { ttsProviderStatuses, ttsProviderFetchFailed, fetchTtsProviderStatuses } = useBuddyTtsProviders();
const { personalityContent, personalityError, fetchPersonality, savePersonality } = useBuddyPersonality();

onBeforeMount(async (): Promise<void> => {
	await Promise.all([fetchProviderStatuses(), fetchSttProviderStatuses(), fetchTtsProviderStatuses(), fetchPersonality()]);
});

const { formEl, model, formChanged, submit, formResult } = useConfigModuleEditForm<IBuddyConfigEditForm>({
	config: props.config,
	messages: {
		success: t('buddyModule.messages.config.edited'),
		error: t('buddyModule.messages.config.notEdited'),
	},
});

const personalityText = ref<string>('');
const personalityOriginal = ref<string>('');

const personalityDirty = computed<boolean>(() => personalityText.value !== personalityOriginal.value);

watch(
	personalityContent,
	(val: string): void => {
		if (!personalityDirty.value) {
			personalityText.value = val;
			personalityOriginal.value = val;
		}
	},
	{ immediate: true }
);

type TagType = 'primary' | 'success' | 'warning' | 'info' | 'danger';

const providerOptions = computed(() => {
	const options: { value: string; label: string; disabled: boolean; tag?: string; tagType?: TagType }[] = [
		{
			value: LLM_PROVIDER_NONE,
			label: t('buddyModule.fields.config.provider.options.none'),
			disabled: false,
			tag: t('buddyModule.fields.config.provider.tags.ruleBasedOnly'),
			tagType: 'info',
		},
	];

	for (const provider of providerStatuses.value) {
		let tag: string | undefined;
		let tagType: TagType | undefined;

		if (provider.enabled && !provider.configured) {
			tag = t('buddyModule.fields.config.provider.notConfigured');
			tagType = 'warning';
		}

		options.push({
			value: provider.type,
			label: provider.name,
			disabled: !provider.enabled,
			tag,
			tagType,
		});
	}

	// If the fetch failed and the current provider isn't in the list, add a fallback entry
	if (providerFetchFailed.value && model.provider && model.provider !== LLM_PROVIDER_NONE) {
		const exists = options.some((o) => o.value === model.provider);

		if (!exists) {
			options.push({
				value: model.provider,
				label: model.provider,
				disabled: false,
			});
		}
	}

	return options;
});

const sttOptions = computed(() => {
	const options: { value: string; label: string; disabled: boolean; tag?: string; tagType?: TagType }[] = [
		{
			value: STT_PLUGIN_NONE,
			label: t('buddyModule.fields.config.sttPlugin.options.none'),
			disabled: false,
			tag: t('buddyModule.fields.config.sttPlugin.tags.disabled'),
			tagType: 'info',
		},
	];

	for (const provider of sttProviderStatuses.value) {
		let tag: string | undefined;
		let tagType: TagType | undefined;

		if (provider.enabled && !provider.configured) {
			tag = t('buddyModule.fields.config.sttPlugin.notConfigured');
			tagType = 'warning';
		}

		options.push({
			value: provider.type,
			label: provider.name,
			disabled: !provider.enabled,
			tag,
			tagType,
		});
	}

	// If the fetch failed and the current plugin isn't in the list, add a fallback entry
	if (sttProviderFetchFailed.value && model.sttPlugin && model.sttPlugin !== STT_PLUGIN_NONE) {
		const exists = options.some((o) => o.value === model.sttPlugin);

		if (!exists) {
			options.push({
				value: model.sttPlugin,
				label: model.sttPlugin,
				disabled: false,
			});
		}
	}

	return options;
});

const ttsOptions = computed(() => {
	const options: { value: string; label: string; disabled: boolean; tag?: string; tagType?: TagType }[] = [
		{
			value: TTS_PLUGIN_NONE,
			label: t('buddyModule.fields.config.ttsPlugin.options.none'),
			disabled: false,
			tag: t('buddyModule.fields.config.ttsPlugin.tags.disabled'),
			tagType: 'info',
		},
	];

	for (const provider of ttsProviderStatuses.value) {
		let tag: string | undefined;
		let tagType: TagType | undefined;

		if (provider.enabled && !provider.configured) {
			tag = t('buddyModule.fields.config.ttsPlugin.notConfigured');
			tagType = 'warning';
		}

		options.push({
			value: provider.type,
			label: provider.name,
			disabled: !provider.enabled,
			tag,
			tagType,
		});
	}

	// If the fetch failed and the current plugin isn't in the list, add a fallback entry
	if (ttsProviderFetchFailed.value && model.ttsPlugin && model.ttsPlugin !== TTS_PLUGIN_NONE) {
		const exists = options.some((o) => o.value === model.ttsPlugin);

		if (!exists) {
			options.push({
				value: model.ttsPlugin,
				label: model.ttsPlugin,
				disabled: false,
			});
		}
	}

	return options;
});

const rules = reactive<FormRules<IBuddyConfigEditForm>>({});

const personalityOverLimit = computed<boolean>(() => personalityText.value.length > 2000);

// The personality is saved by a request of its own after the settings. While there is one, the save ends as it does: said to
// be done earlier, the host would take the unsaved text for saved
const personalityResult = ref<FormResultType | null>(null);

watch(
	(): FormResultType => personalityResult.value ?? formResult.value,
	async (val: FormResultType): Promise<void> => {
		emit('update:remote-form-result', val);
	}
);

watch(
	(): boolean => props.remoteFormSubmit,
	async (val: boolean): Promise<void> => {
		if (val) {
			emit('update:remote-form-submit', false);

			const withPersonality = personalityDirty.value && !personalityOverLimit.value;

			personalityResult.value = withPersonality ? FormResult.WORKING : null;

			try {
				await submit();
			} catch {
				// The form is not valid — do not save personality
				personalityResult.value = null;

				return;
			}

			// Save personality only after config was saved successfully
			if (withPersonality) {
				const success = await savePersonality(personalityText.value);

				if (success) {
					// savePersonality updates personalityContent synchronously before returning
					personalityOriginal.value = personalityContent.value;
					personalityText.value = personalityContent.value;
					personalityResult.value = FormResult.OK;
				} else {
					flashMessage.error(t('buddyModule.messages.errors.savePersonality'));
					personalityResult.value = FormResult.ERROR;
				}
			}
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
			personalityText.value = personalityOriginal.value;
		}
	}
);

watch(
	(): boolean => formChanged.value || personalityDirty.value,
	(val: boolean): void => {
		emit('update:remote-form-changed', val);
	}
);
</script>
