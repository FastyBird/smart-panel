<template>
	<el-form
		ref="formEl"
		:model="model"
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
						readonly
						disabled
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
					disabled
				/>

				<channel-property-form-data-type
					:key="`${channel?.category || DevicesModuleChannelCategory.generic}-${model.category}-dataType`"
					v-model="model.dataType"
					:data-types-options="dataTypesOptions"
					:channel-category="channel?.category || DevicesModuleChannelCategory.generic"
					:property-category="model.category"
					disabled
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

		<plugin-form-section :title="t('devicesModule.sections.identifiers')">
			<copy-field
				:value="String(model.id)"
				:label="t('devicesHomeAssistantPlugin.fields.channelsProperties.id.title')"
			/>
		</plugin-form-section>
	</el-form>
</template>

<script setup lang="ts">
import { computed, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElAlert, ElForm, ElFormItem, ElInput, ElOption, ElSelect, ElSwitch, vLoading } from 'element-plus';

import { CopyField, PluginFormSection } from '../../../common';
import { FormResult, type FormResultType, useChannel, useChannelPropertyEditForm, useDevices } from '../../../modules/devices';
import ChannelPropertyFormDataType from '../../../modules/devices/components/channels/channel-property-form-data-type.vue';
import ChannelPropertyFormEnum from '../../../modules/devices/components/channels/channel-property-form-enum.vue';
import ChannelPropertyFormInvalid from '../../../modules/devices/components/channels/channel-property-form-invalid.vue';
import ChannelPropertyFormMinMax from '../../../modules/devices/components/channels/channel-property-form-min-max.vue';
import ChannelPropertyFormPermissions from '../../../modules/devices/components/channels/channel-property-form-permissions.vue';
import ChannelPropertyFormStep from '../../../modules/devices/components/channels/channel-property-form-step.vue';
import { DevicesModuleChannelCategory, DevicesModuleChannelPropertyDataType } from '../../../openapi.constants';
import { DEVICE_NO_ENTITY, ENTITY_NO_ATTRIBUTE } from '../devices-home-assistant.constants';
import type { IHomeAssistantChannelPropertyEditForm } from '../schemas/channels.properties.types';
import type { IHomeAssistantDevice } from '../store/devices.store.types';

import type { IHomeAssistantChannelPropertyEditFormProps } from './home-assistant-channel-property-edit-form.types';
import SelectDiscoveredDeviceEntity from './select-discovered-device-entity.vue';
import SelectEntityAttribute from './select-entity-attribute.vue';

defineOptions({
	name: 'HomeAssistantChannelPropertyEditForm',
});

const props = withDefaults(defineProps<IHomeAssistantChannelPropertyEditFormProps>(), {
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
	useChannelPropertyEditForm<IHomeAssistantChannelPropertyEditForm>({ property: props.property });
const { channel } = useChannel({ id: props.property.channel });

const haDeviceId = computed<IHomeAssistantDevice['haDeviceId'] | undefined>((): IHomeAssistantDevice['haDeviceId'] | undefined => {
	const device = devices.value.find((device) => device.id === channel.value?.device);

	return device && 'haDeviceId' in device && typeof device.haDeviceId === 'string' ? device.haDeviceId : undefined;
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
			model.haAttribute = undefined;
		}
	}
);
</script>
