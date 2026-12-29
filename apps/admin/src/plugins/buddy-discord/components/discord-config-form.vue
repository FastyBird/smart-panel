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
			:title="t('buddyDiscordPlugin.headings.aboutDiscordSettings')"
			:description="t('buddyDiscordPlugin.texts.aboutDiscordSettings')"
		>
			<el-form-item
				:label="t('buddyDiscordPlugin.fields.config.botToken.title')"
				prop="botToken"
			>
				<secret-input
					ref="botTokenInput"
					v-model="model.botToken"
					:saved-hint="model.botTokenConfigured ? '' : null"
					:placeholder="t('buddyDiscordPlugin.fields.config.botToken.placeholder')"
					name="botToken"
					:disabled="formResult === FormResult.WORKING"
					removable
				/>
				<div class="text-help mt-1">
					{{ t('buddyDiscordPlugin.fields.config.botToken.description') }}
				</div>
			</el-form-item>

			<el-form-item
				:label="t('buddyDiscordPlugin.fields.config.guildId.title')"
				prop="guildId"
			>
				<el-input
					v-model="model.guildId"
					:placeholder="t('buddyDiscordPlugin.fields.config.guildId.placeholder')"
					name="guildId"
				/>
				<div class="text-help mt-1">
					{{ t('buddyDiscordPlugin.fields.config.guildId.description') }}
				</div>
			</el-form-item>

			<el-form-item
				:label="t('buddyDiscordPlugin.fields.config.generalChannelId.title')"
				prop="generalChannelId"
			>
				<el-input
					v-model="model.generalChannelId"
					:placeholder="t('buddyDiscordPlugin.fields.config.generalChannelId.placeholder')"
					name="generalChannelId"
				/>
				<div class="text-help mt-1">
					{{ t('buddyDiscordPlugin.fields.config.generalChannelId.description') }}
				</div>
			</el-form-item>

			<el-form-item
				:label="t('buddyDiscordPlugin.fields.config.spaceChannelMappings.title')"
				prop="spaceChannelMappings"
			>
				<div class="w-full">
					<div
						v-for="(mapping, index) in mappings"
						:key="index"
						class="flex items-center gap-2 mb-2"
					>
						<el-select
							v-model="mapping.spaceId"
							:placeholder="t('buddyDiscordPlugin.fields.config.spaceChannelMappings.selectSpace')"
							filterable
							class="flex-1"
						>
							<el-option
								v-for="space in getAvailableSpaces(index)"
								:key="space.id"
								:label="space.name"
								:value="space.id"
							/>
						</el-select>
						<el-input
							v-model="mapping.channelId"
							:placeholder="t('buddyDiscordPlugin.fields.config.spaceChannelMappings.channelPlaceholder')"
							class="flex-1"
						/>
						<el-button
							:aria-label="t('application.aria.remove', { name: `${t('buddyDiscordPlugin.fields.config.spaceChannelMappings.title')} ${index + 1}` })"
							type="danger"
							plain
							@click="removeMapping(index)"
						>
							<template #icon>
								<icon icon="mdi:delete-outline" />
							</template>
						</el-button>
					</div>
					<el-button
						type="primary"
						plain
						size="small"
						@click="addMapping"
					>
						{{ t('buddyDiscordPlugin.fields.config.spaceChannelMappings.add') }}
					</el-button>
					<div class="text-help mt-1">
						{{ t('buddyDiscordPlugin.fields.config.spaceChannelMappings.description') }}
					</div>
				</div>
			</el-form-item>

			<el-form-item
				:label="t('buddyDiscordPlugin.fields.config.allowedRoleId.title')"
				prop="allowedRoleId"
			>
				<el-input
					v-model="model.allowedRoleId"
					:placeholder="t('buddyDiscordPlugin.fields.config.allowedRoleId.placeholder')"
					name="allowedRoleId"
				/>
				<div class="text-help mt-1">
					{{ t('buddyDiscordPlugin.fields.config.allowedRoleId.description') }}
				</div>
			</el-form-item>
		</plugin-form-section>
	</el-form>
</template>

<script setup lang="ts">
import { reactive, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElButton, ElForm, ElFormItem, ElInput, ElOption, ElSelect, type FormRules } from 'element-plus';

import { Icon } from '@iconify/vue';

import { PluginFormSection, SecretInput, type SecretInputExpose } from '../../../common';
import { FormResult, type FormResultType, Layout, useConfigPluginEditForm } from '../../../modules/config';
import { useSpaces } from '../../../modules/spaces';
import type { IDiscordConfigEditForm } from '../schemas/config.types';

import type { IDiscordConfigFormProps } from './discord-config-form.types';

defineOptions({
	name: 'DiscordConfigForm',
});

const props = withDefaults(defineProps<IDiscordConfigFormProps>(), {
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

const { formEl, model, formChanged, submit, formResult } = useConfigPluginEditForm<IDiscordConfigEditForm>({
	config: props.config,
	messages: {
		success: t('buddyDiscordPlugin.messages.config.edited'),
		error: t('buddyDiscordPlugin.messages.config.notEdited'),
	},
});

const { spaces, fetchSpaces } = useSpaces();

interface ISpaceChannelMapping {
	spaceId: string;
	channelId: string;
}

const mappings = reactive<ISpaceChannelMapping[]>([]);

const parseMappings = (): void => {
	const entries: ISpaceChannelMapping[] = [];

	try {
		const parsed = JSON.parse(model.spaceChannelMappings || '{}') as Record<string, string>;

		for (const [spaceId, channelId] of Object.entries(parsed)) {
			entries.push({ spaceId, channelId });
		}
	} catch {
		// Invalid JSON, start with empty mappings
	}

	mappings.splice(0, mappings.length, ...entries);
};

const syncToModel = (): void => {
	const obj: Record<string, string> = {};

	for (const m of mappings) {
		if (m.spaceId && m.channelId) {
			obj[m.spaceId] = m.channelId;
		}
	}

	model.spaceChannelMappings = Object.keys(obj).length > 0 ? JSON.stringify(obj) : null;
};

const getAvailableSpaces = (currentIndex: number) => {
	const usedSpaceIds = mappings
		.filter((_, i) => i !== currentIndex)
		.map((m) => m.spaceId)
		.filter(Boolean);

	return spaces.value.filter((space) => !usedSpaceIds.includes(space.id));
};

const addMapping = (): void => {
	mappings.push({ spaceId: '', channelId: '' });
};

const removeMapping = (index: number): void => {
	mappings.splice(index, 1);
	syncToModel();
};

parseMappings();
fetchSpaces().catch((): void => undefined);

watch(mappings, syncToModel, { deep: true });

const botTokenInput = ref<SecretInputExpose | null>(null);

const rules = reactive<FormRules<IDiscordConfigEditForm>>({});

watch(
	(): FormResultType => formResult.value,
	async (val: FormResultType): Promise<void> => {
		if (val === FormResult.OK) {
			botTokenInput.value?.reset();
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
			botTokenInput.value?.reset();

			if (!formEl.value) return;

			formEl.value.resetFields();
			parseMappings();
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
