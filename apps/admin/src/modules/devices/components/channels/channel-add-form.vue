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
				:label="t('devicesModule.fields.channels.name.title')"
				:prop="['name']"
			>
				<el-input
					v-model="model.name"
					:placeholder="t('devicesModule.fields.channels.name.placeholder')"
					name="name"
				/>
			</el-form-item>

			<div class="grid grid-cols-1 tp:grid-cols-2 gap-5 tp:gap-x-4 items-start">
				<div
					v-loading="loadingDevices"
					:element-loading-text="t('devicesModule.texts.devices.loadingDevices')"
				>
					<el-form-item
						:label="t('devicesModule.fields.channels.device.title')"
						:prop="['device']"
					>
						<el-select
							v-model="model.device"
							:placeholder="t('devicesModule.fields.channels.device.placeholder')"
							name="device"
							filterable
							:readonly="typeof props.device !== 'undefined'"
							:disabled="typeof props.device !== 'undefined'"
						>
							<el-option
								v-for="item in devicesOptions"
								:key="item.value"
								:label="item.label"
								:value="item.value"
							/>
						</el-select>
					</el-form-item>
				</div>

				<el-form-item
					:label="t('devicesModule.fields.channels.category.title')"
					:prop="['category']"
				>
					<el-select
						v-model="model.category"
						:placeholder="t('devicesModule.fields.channels.category.placeholder')"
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
					<div
						v-if="model.category"
						class="text-help mt-1"
					>
						{{ t(`devicesModule.texts.channels.description.${model.category}`) }}
					</div>
				</el-form-item>
			</div>

			<el-form-item
				:label="t('devicesModule.fields.channels.description.title')"
				:prop="['description']"
			>
				<el-input
					v-model="model.description"
					:placeholder="t('devicesModule.fields.channels.description.placeholder')"
					:rows="3"
					type="textarea"
					name="description"
				/>
			</el-form-item>
		</plugin-form-section>
	</el-form>
</template>

<script setup lang="ts">
import { reactive, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElForm, ElFormItem, ElInput, ElOption, ElSelect, type FormRules, vLoading } from 'element-plus';

import { PluginFormSection } from '../../../../common';
import { useChannelAddForm } from '../../composables/composables';
import { FormResult, type FormResultType } from '../../devices.constants';
import type { IChannelAddForm } from '../../schemas/channels.types';

import type { IChannelAddFormProps } from './channel-add-form.types';

defineOptions({
	name: 'ChannelAddForm',
});

const props = withDefaults(defineProps<IChannelAddFormProps>(), {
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

const { categoriesOptions, devicesOptions, model, formEl, formChanged, submit, formResult, loadingDevices } = useChannelAddForm({
	id: props.id,
	type: props.type,
	deviceId: props.device?.id,
});

const rules = reactive<FormRules<IChannelAddForm>>({
	device: [{ required: true, message: t('devicesModule.fields.channels.device.validation.required'), trigger: 'change' }],
	category: [{ required: true, message: t('devicesModule.fields.channels.category.validation.required'), trigger: 'change' }],
	name: [{ required: true, message: t('devicesModule.fields.channels.name.validation.required'), trigger: 'change' }],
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
