<template>
	<el-form
		ref="formEl"
		:model="model"
		:rules="rules"
		label-position="top"
		status-icon
	>
		<plugin-form-section :title="t('devicesModule.sections.general')">
			<el-form-item
				:label="t('devicesHomeAssistantPlugin.fields.channelsProperties.name.title')"
				prop="name"
			>
				<el-input
					v-model="model.name"
					:placeholder="t('devicesHomeAssistantPlugin.fields.channelsProperties.name.placeholder')"
					name="name"
				/>
			</el-form-item>

			<div class="grid grid-cols-1 tp:grid-cols-2 gap-5 tp:gap-x-4 items-start">
				<div
					v-loading="loadingChannels"
					:element-loading-text="t('devicesModule.texts.channels.loadingChannels')"
				>
					<el-form-item
						:label="t('devicesHomeAssistantPlugin.fields.channelsProperties.channel.title')"
						prop="channel"
					>
						<el-select
							v-model="model.channel"
							:placeholder="t('devicesHomeAssistantPlugin.fields.channelsProperties.channel.placeholder')"
							name="channel"
							filterable
							readonly
							disabled
						>
							<el-option
								v-for="item in channelsOptions"
								:key="item.value"
								:label="item.label"
								:value="item.value"
							/>
						</el-select>
					</el-form-item>
				</div>

				<el-form-item
					:label="t('devicesHomeAssistantPlugin.fields.channelsProperties.category.title')"
					prop="category"
				>
					<el-select
						v-model="model.category"
						:placeholder="t('devicesHomeAssistantPlugin.fields.channelsProperties.category.placeholder')"
						name="category"
						filterable
					>
						<el-option
							v-for="item in categoriesOptions"
							:key="item.value"
							:label="item.label"
							:value="item.value"
						/>
					</el-select>
				</el-form-item>
			</div>
		</plugin-form-section>

		<plugin-form-section :title="t('devicesModule.sections.format')">
			<div class="grid grid-cols-1 tp:grid-cols-2 gap-5 tp:gap-x-4 items-start">
				<channel-property-form-permissions
					:key="`${channel?.category || DevicesModuleChannelCategory.generic}-${model.category}-permissions`"
					v-model="model.permissions"
					:permissions-options="permissionsOptions"
					:channel-category="channel?.category || DevicesModuleChannelCategory.generic"
					:property-category="model.category"
				/>

				<channel-property-form-data-type
					:key="`${channel?.category || DevicesModuleChannelCategory.generic}-${model.category}-dataType`"
					v-model="model.dataType"
					:data-types-options="dataTypesOptions"
					:channel-category="channel?.category || DevicesModuleChannelCategory.generic"
					:property-category="model.category"
				/>
			</div>

			<channel-property-form-min-max
				v-if="
					[
						DevicesModuleChannelPropertyDataType.char,
						DevicesModuleChannelPropertyDataType.uchar,
						DevicesModuleChannelPropertyDataType.short,
						DevicesModuleChannelPropertyDataType.ushort,
						DevicesModuleChannelPropertyDataType.int,
						DevicesModuleChannelPropertyDataType.uint,
						DevicesModuleChannelPropertyDataType.float,
					].includes(model.dataType)
				"
				:key="`${channel?.category || DevicesModuleChannelCategory.generic}-${model.category}-min-max`"
				v-model:min-value="model.minValue"
				v-model:max-value="model.maxValue"
				:channel-category="channel?.category || DevicesModuleChannelCategory.generic"
				:property-category="model.category"
			/>

			<channel-property-form-enum
				v-if="[DevicesModuleChannelPropertyDataType.enum].includes(model.dataType)"
				:key="`${channel?.category || DevicesModuleChannelCategory.generic}-${model.category}-enum`"
				v-model="model.enumValues"
				:channel-category="channel?.category || DevicesModuleChannelCategory.generic"
				:property-category="model.category"
			/>

			<div class="grid grid-cols-1 tp:grid-cols-2 gap-5 tp:gap-x-4 items-start">
				<channel-property-form-invalid
					:key="`${channel?.category || DevicesModuleChannelCategory.generic}-${model.category}-invalid`"
					v-model="model.invalid"
					:channel-category="channel?.category || DevicesModuleChannelCategory.generic"
					:property-category="model.category"
				/>

				<channel-property-form-step
					v-if="
						[
							DevicesModuleChannelPropertyDataType.char,
							DevicesModuleChannelPropertyDataType.uchar,
							DevicesModuleChannelPropertyDataType.short,
							DevicesModuleChannelPropertyDataType.ushort,
							DevicesModuleChannelPropertyDataType.int,
							DevicesModuleChannelPropertyDataType.uint,
							DevicesModuleChannelPropertyDataType.float,
						].includes(model.dataType)
					"
					:key="`${channel?.category || DevicesModuleChannelCategory.generic}-${model.category}-step`"
					v-model="model.step"
					:channel-category="channel?.category || DevicesModuleChannelCategory.generic"
					:property-category="model.category"
				/>
			</div>
		</plugin-form-section>

		<!-- The Home Assistant entity and attribute this property reads (spec section 7: one connection section) -->
		<plugin-form-section
			v-if="haDeviceId || (model.haEntityId && model.haEntityId !== DEVICE_NO_ENTITY)"
			:title="t('devicesHomeAssistantPlugin.sections.connection')"
		>
			<el-form-item
				v-if="haDeviceId"
				:label="t('devicesHomeAssistantPlugin.fields.channelsProperties.haEntityId.title')"
				prop="haEntityId"
			>
				<select-discovered-device-entity
					v-model="model.haEntityId"
					:device-id="haDeviceId"
				/>
			</el-form-item>

			<template v-if="model.haEntityId && model.haEntityId !== DEVICE_NO_ENTITY">
				<el-form-item
					:key="`${channel?.category || DevicesModuleChannelCategory.generic}-${model.haEntityId}-haAttribute`"
					:label="t('devicesHomeAssistantPlugin.fields.channelsProperties.haAttribute.title')"
					prop="haAttribute"
				>
					<select-entity-attribute
						v-model="model.haAttribute"
						:entity-id="model.haEntityId"
					/>
				</el-form-item>
			</template>
		</plugin-form-section>

		<plugin-form-section :title="t('devicesModule.sections.currentValue')">
			<el-form-item
				:label="t('devicesModule.fields.channelsProperties.enterValue.title')"
				label-position="left"
			>
				<el-switch v-model="model.enterValue" />
			</el-form-item>

			<el-alert
				v-if="model.enterValue"
				type="warning"
				:description="t('devicesModule.texts.channelsProperties.editValue')"
				:closable="false"
				show-icon
			/>

			<el-form-item
				v-if="model.enterValue"
				:label="t('devicesModule.fields.channelsProperties.value.title')"
				prop="value"
			>
				<el-input
					v-model="model.value as string"
					:placeholder="t('devicesModule.fields.channelsProperties.value.placeholder')"
					name="value"
				/>
			</el-form-item>
		</plugin-form-section>
	</el-form>
</template>

<script setup lang="ts">
import { computed, reactive, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElAlert, ElForm, ElFormItem, ElInput, ElOption, ElSelect, ElSwitch, type FormRules, vLoading } from 'element-plus';

import { PluginFormSection } from '../../../common';
import {
	ChannelPropertyFormDataType,
	ChannelPropertyFormEnum,
	ChannelPropertyFormInvalid,
	ChannelPropertyFormMinMax,
	ChannelPropertyFormPermissions,
	ChannelPropertyFormStep,
	FormResult,
	type FormResultType,
	useChannelPropertyAddForm,
	useDevices,
} from '../../../modules/devices';
import { DevicesModuleChannelCategory, DevicesModuleChannelPropertyDataType } from '../../../openapi.constants';
import { DEVICE_NO_ENTITY, ENTITY_MAIN_STATE_ATTRIBUTE, ENTITY_NO_ATTRIBUTE } from '../devices-home-assistant.constants';
import type { IHomeAssistantChannelPropertyAddForm } from '../schemas/channels.properties.types';
import type { IHomeAssistantDevice } from '../store/devices.store.types';

import type { IHomeAssistantChannelPropertyAddFormProps } from './home-assistant-channel-property-add-form.types';
import SelectDiscoveredDeviceEntity from './select-discovered-device-entity.vue';
import SelectEntityAttribute from './select-entity-attribute.vue';

defineOptions({
	name: 'HomeAssistantChannelPropertyAddForm',
});

const props = withDefaults(defineProps<IHomeAssistantChannelPropertyAddFormProps>(), {
	remoteFormResult: FormResult.NONE,
	remoteFormReset: false,
	remoteFormChanged: false,
});

const emit = defineEmits<{
	(e: 'update:remote-form-submit', remoteFormSubmit: boolean): void;
	(e: 'update:remote-form-result', remoteFormResult: FormResultType): void;
	(e: 'update:remote-form-reset', remoteFormReset: boolean): void;
	(e: 'update:remote-form-changed', formChanged: boolean): void;
}>();

const { t } = useI18n();

const { devices } = useDevices();
const { categoriesOptions, channelsOptions, permissionsOptions, dataTypesOptions, formEl, model, formChanged, submit, formResult, loadingChannels } =
	useChannelPropertyAddForm<IHomeAssistantChannelPropertyAddForm>({ id: props.id, type: props.type, channelId: props.channel?.id });

const haDeviceId = computed<IHomeAssistantDevice['haDeviceId'] | undefined>((): IHomeAssistantDevice['haDeviceId'] | undefined => {
	const device = devices.value.find((device) => device.id === props.channel?.device);

	return device && 'haDeviceId' in device && typeof device.haDeviceId === 'string' ? device.haDeviceId : undefined;
});

const rules = reactive<FormRules<IHomeAssistantChannelPropertyAddForm>>({
	channel: [{ required: true, message: t('devicesHomeAssistantPlugin.fields.channelsProperties.channel.validation.required'), trigger: 'change' }],
	category: [{ required: true, message: t('devicesHomeAssistantPlugin.fields.channelsProperties.category.validation.required'), trigger: 'change' }],
	permissions: [
		{ required: true, message: t('devicesHomeAssistantPlugin.fields.channelsProperties.permissions.validation.required'), trigger: 'change' },
	],
	dataType: [{ required: true, message: t('devicesHomeAssistantPlugin.fields.channelsProperties.dataType.validation.required'), trigger: 'change' }],
	haEntityId: [
		{ required: true, message: t('devicesHomeAssistantPlugin.fields.channelsProperties.haEntityId.validation.required'), trigger: 'change' },
	],
	haAttribute: [
		{ required: true, message: t('devicesHomeAssistantPlugin.fields.channelsProperties.haAttribute.validation.required'), trigger: 'change' },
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

watch(
	(): string | undefined => model.haEntityId,
	(val: string | undefined): void => {
		if (val === DEVICE_NO_ENTITY) {
			model.haAttribute = ENTITY_NO_ATTRIBUTE;
		} else if (model.haAttribute === ENTITY_NO_ATTRIBUTE) {
			model.haAttribute = ENTITY_MAIN_STATE_ATTRIBUTE;
		}
	}
);
</script>
