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
			:title="t('weatherOpenMeteoPlugin.headings.aboutSettings')"
			:description="t('weatherOpenMeteoPlugin.texts.aboutSettings')"
		>
			<el-form-item
				:label="t('weatherOpenMeteoPlugin.fields.config.unit.title')"
				prop="unit"
			>
				<el-select
					v-model="model.unit"
					:placeholder="t('weatherOpenMeteoPlugin.fields.config.unit.placeholder')"
					class="w-full"
				>
					<el-option
						v-for="option in unitOptions"
						:key="option.value"
						:label="option.label"
						:value="option.value"
					/>
				</el-select>
			</el-form-item>
		</plugin-form-section>
	</el-form>
</template>

<script setup lang="ts">
import { computed, reactive, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElForm, ElFormItem, ElOption, ElSelect, type FormRules } from 'element-plus';
import type { z } from 'zod';

import { PluginFormSection } from '../../../common';
import { FormResult, type FormResultType, Layout, useConfigPluginEditForm } from '../../../modules/config';
import { TemperatureUnit } from '../weather-open-meteo.constants';
import type { OpenMeteoConfigEditFormSchema } from '../schemas/config.schemas';

import type { IOpenMeteoConfigFormProps } from './open-meteo-config-form.types';

type IOpenMeteoConfigEditForm = z.infer<typeof OpenMeteoConfigEditFormSchema>;

defineOptions({
	name: 'OpenMeteoConfigForm',
});

const props = withDefaults(defineProps<IOpenMeteoConfigFormProps>(), {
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

const { formEl, model, formChanged, submit, formResult } = useConfigPluginEditForm<IOpenMeteoConfigEditForm>({
	config: props.config,
	messages: {
		success: t('weatherOpenMeteoPlugin.messages.config.edited'),
		error: t('weatherOpenMeteoPlugin.messages.config.notEdited'),
	},
});

const unitOptions = computed(() => [
	{
		value: TemperatureUnit.celsius,
		label: t('weatherOpenMeteoPlugin.fields.config.unit.values.celsius'),
	},
	{
		value: TemperatureUnit.fahrenheit,
		label: t('weatherOpenMeteoPlugin.fields.config.unit.values.fahrenheit'),
	},
]);

const rules = reactive<FormRules<IOpenMeteoConfigEditForm>>({});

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
		if (val) {
			emit('update:remote-form-reset', false);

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
