<template>
	<el-form
		v-if="!isManagedDisplay(props) && !isManagedDisplay(props.channel)"
		ref="formEl"
		:model="model"
		:rules="rules"
		label-position="top"
		status-icon
	>
		<plugin-form-section :title="t('devicesModule.sections.general')">
			<el-form-item
				:label="t('devicesModule.fields.channelsProperties.name.title')"
				:prop="['name']"
			>
				<el-input
					v-model="model.name"
					:placeholder="t('devicesModule.fields.channelsProperties.name.placeholder')"
					name="name"
				/>
			</el-form-item>

			<div class="grid grid-cols-1 tp:grid-cols-2 gap-5 tp:gap-x-4 items-start">
				<div
					v-loading="loadingChannels"
					:element-loading-text="t('devicesModule.texts.channels.loadingChannels')"
				>
					<el-form-item
						:label="t('devicesModule.fields.channelsProperties.channel.title')"
						:prop="['channel']"
					>
						<el-select
							v-model="model.channel"
							:placeholder="t('devicesModule.fields.channelsProperties.channel.placeholder')"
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
					:label="t('devicesModule.fields.channelsProperties.category.title')"
					:prop="['category']"
				>
					<el-select
						v-model="model.category"
						:placeholder="t('devicesModule.fields.channelsProperties.category.placeholder')"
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
				v-if="model.enterValue && model.dataType === DevicesModuleChannelPropertyDataType.bool"
				:label="t('devicesModule.fields.channelsProperties.value.title')"
				:prop="['value']"
			>
				<el-switch v-model="model.value as boolean" />
			</el-form-item>

			<el-form-item
				v-else-if="
					model.enterValue &&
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
				:label="t('devicesModule.fields.channelsProperties.value.title')"
				:prop="['value']"
			>
				<el-input-number
					v-model="model.value as number"
					:placeholder="t('devicesModule.fields.channelsProperties.value.placeholder')"
					:min="model.minValue"
					:max="model.maxValue"
					:step="model.step ?? undefined"
					name="value"
					class="w-full!"
				/>
			</el-form-item>

			<el-form-item
				v-else-if="model.enterValue && model.dataType === DevicesModuleChannelPropertyDataType.enum"
				:label="t('devicesModule.fields.channelsProperties.value.title')"
				:prop="['value']"
			>
				<el-select
					v-model="model.value as string"
					:placeholder="t('devicesModule.fields.channelsProperties.value.placeholder')"
					name="value"
				>
					<el-option
						v-for="item in model.enumValues"
						:key="item"
						:label="item"
						:value="item"
					/>
				</el-select>
			</el-form-item>

			<el-form-item
				v-else-if="model.enterValue"
				:label="t('devicesModule.fields.channelsProperties.value.title')"
				:prop="['value']"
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
import { reactive, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElAlert, ElForm, ElFormItem, ElInput, ElInputNumber, ElOption, ElSelect, ElSwitch, type FormRules, vLoading } from 'element-plus';

import { PluginFormSection } from '../../../../common';
import { DevicesModuleChannelCategory, DevicesModuleChannelPropertyDataType } from '../../../../openapi.constants';
import { useChannelPropertyAddForm } from '../../composables/composables';
import { FormResult, type FormResultType } from '../../devices.constants';
import { isManagedDisplay } from '../../managed-display';
import type { IChannelPropertyAddForm } from '../../schemas/channels.properties.types';

import type { IChannelPropertyAddFormProps } from './channel-property-add-form.types';
import ChannelPropertyFormDataType from './channel-property-form-data-type.vue';
import ChannelPropertyFormEnum from './channel-property-form-enum.vue';
import ChannelPropertyFormInvalid from './channel-property-form-invalid.vue';
import ChannelPropertyFormMinMax from './channel-property-form-min-max.vue';
import ChannelPropertyFormPermissions from './channel-property-form-permissions.vue';
import ChannelPropertyFormStep from './channel-property-form-step.vue';

defineOptions({
	name: 'ChannelPropertyAddForm',
});

const props = withDefaults(defineProps<IChannelPropertyAddFormProps>(), {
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

const { categoriesOptions, channelsOptions, permissionsOptions, dataTypesOptions, formEl, model, formChanged, submit, formResult, loadingChannels } =
	useChannelPropertyAddForm({ id: props.id, type: props.type, channelId: props.channel?.id });

const rules = reactive<FormRules<IChannelPropertyAddForm>>({
	channel: [{ required: true, message: t('devicesModule.fields.channelsProperties.channel.validation.required'), trigger: 'change' }],
	category: [{ required: true, message: t('devicesModule.fields.channelsProperties.category.validation.required'), trigger: 'change' }],
	permissions: [{ required: true, message: t('devicesModule.fields.channelsProperties.permissions.validation.required'), trigger: 'change' }],
	dataType: [{ required: true, message: t('devicesModule.fields.channelsProperties.dataType.validation.required'), trigger: 'change' }],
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
</script>
