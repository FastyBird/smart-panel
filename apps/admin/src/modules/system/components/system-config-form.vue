<template>
	<el-form
		ref="formEl"
		:model="model"
		:rules="rules"
		label-position="top"
		status-icon
	>
		<plugin-form-section :title="t('systemModule.headings.aboutLanguageSettings')">
			<div class="grid grid-cols-1 tp:grid-cols-2 gap-5 tp:gap-x-4">
				<el-form-item
					:label="t('systemModule.fields.config.language.title')"
					prop="language"
				>
					<el-select
						v-model="model.language"
						:placeholder="t('systemModule.fields.config.language.placeholder')"
						name="language"
					>
						<el-option
							:label="t('systemModule.fields.config.language.values.english')"
							value="en_US"
						/>
						<el-option
							:label="t('systemModule.fields.config.language.values.czech')"
							value="cs_CZ"
						/>
						<el-option
							:label="t('systemModule.fields.config.language.values.german')"
							value="de_DE"
						/>
						<el-option
							:label="t('systemModule.fields.config.language.values.spanish')"
							value="es_ES"
						/>
						<el-option
							:label="t('systemModule.fields.config.language.values.polish')"
							value="pl_PL"
						/>
						<el-option
							:label="t('systemModule.fields.config.language.values.slovak')"
							value="sk_SK"
						/>
					</el-select>
				</el-form-item>

				<el-form-item
					:label="t('systemModule.fields.config.timezone.title')"
					prop="timezone"
				>
					<el-select
						v-model="model.timezone"
						:placeholder="t('systemModule.fields.config.timezone.placeholder')"
						name="timezone"
						filterable
					>
						<el-option-group
							v-for="group in timezoneGroups"
							:key="group.label"
							:label="group.label"
						>
							<template #default>
								<el-option
									v-for="tz in group.zones"
									:key="tz"
									:label="tz.replace(/_/g, ' ')"
									:value="tz"
								/>
							</template>
						</el-option-group>
					</el-select>
				</el-form-item>

				<el-form-item
					:label="t('systemModule.fields.config.temperatureUnit.title')"
					prop="temperatureUnit"
				>
					<el-select
						v-model="model.temperatureUnit"
						:placeholder="t('systemModule.fields.config.temperatureUnit.placeholder')"
						name="temperatureUnit"
					>
						<el-option
							:label="t('systemModule.fields.config.temperatureUnit.values.celsius')"
							value="celsius"
						/>
						<el-option
							:label="t('systemModule.fields.config.temperatureUnit.values.fahrenheit')"
							value="fahrenheit"
						/>
					</el-select>
				</el-form-item>

				<el-form-item
					:label="t('systemModule.fields.config.timeFormat.title')"
					prop="timeFormat"
				>
					<el-select
						v-model="model.timeFormat"
						:placeholder="t('systemModule.fields.config.timeFormat.placeholder')"
						name="timeFormat"
					>
						<el-option
							:label="t('systemModule.fields.config.timeFormat.values.hour12')"
							value="12h"
						/>
						<el-option
							:label="t('systemModule.fields.config.timeFormat.values.hour24')"
							value="24h"
						/>
					</el-select>
				</el-form-item>

				<el-form-item
					:label="t('systemModule.fields.config.numberFormat.title')"
					prop="numberFormat"
				>
					<el-select
						v-model="model.numberFormat"
						:placeholder="t('systemModule.fields.config.numberFormat.placeholder')"
						name="numberFormat"
					>
						<el-option
							:label="t('systemModule.fields.config.numberFormat.values.commaDot')"
							value="comma_dot"
						/>
						<el-option
							:label="t('systemModule.fields.config.numberFormat.values.dotComma')"
							value="dot_comma"
						/>
						<el-option
							:label="t('systemModule.fields.config.numberFormat.values.spaceComma')"
							value="space_comma"
						/>
						<el-option
							:label="t('systemModule.fields.config.numberFormat.values.none')"
							value="none"
						/>
					</el-select>
				</el-form-item>

				<el-form-item
					:label="t('systemModule.fields.config.windSpeedUnit.title')"
					prop="windSpeedUnit"
				>
					<el-select
						v-model="model.windSpeedUnit"
						:placeholder="t('systemModule.fields.config.windSpeedUnit.placeholder')"
						name="windSpeedUnit"
					>
						<el-option
							:label="t('systemModule.fields.config.windSpeedUnit.values.ms')"
							value="ms"
						/>
						<el-option
							:label="t('systemModule.fields.config.windSpeedUnit.values.kmh')"
							value="kmh"
						/>
						<el-option
							:label="t('systemModule.fields.config.windSpeedUnit.values.mph')"
							value="mph"
						/>
						<el-option
							:label="t('systemModule.fields.config.windSpeedUnit.values.knots')"
							value="knots"
						/>
					</el-select>
				</el-form-item>

				<el-form-item
					:label="t('systemModule.fields.config.pressureUnit.title')"
					prop="pressureUnit"
				>
					<el-select
						v-model="model.pressureUnit"
						:placeholder="t('systemModule.fields.config.pressureUnit.placeholder')"
						name="pressureUnit"
					>
						<el-option
							:label="t('systemModule.fields.config.pressureUnit.values.hpa')"
							value="hpa"
						/>
						<el-option
							:label="t('systemModule.fields.config.pressureUnit.values.mbar')"
							value="mbar"
						/>
						<el-option
							:label="t('systemModule.fields.config.pressureUnit.values.inhg')"
							value="inhg"
						/>
						<el-option
							:label="t('systemModule.fields.config.pressureUnit.values.mmhg')"
							value="mmhg"
						/>
					</el-select>
				</el-form-item>

				<el-form-item
					:label="t('systemModule.fields.config.precipitationUnit.title')"
					prop="precipitationUnit"
				>
					<el-select
						v-model="model.precipitationUnit"
						:placeholder="t('systemModule.fields.config.precipitationUnit.placeholder')"
						name="precipitationUnit"
					>
						<el-option
							:label="t('systemModule.fields.config.precipitationUnit.values.mm')"
							value="mm"
						/>
						<el-option
							:label="t('systemModule.fields.config.precipitationUnit.values.inches')"
							value="inches"
						/>
					</el-select>
				</el-form-item>

				<el-form-item
					:label="t('systemModule.fields.config.distanceUnit.title')"
					prop="distanceUnit"
				>
					<el-select
						v-model="model.distanceUnit"
						:placeholder="t('systemModule.fields.config.distanceUnit.placeholder')"
						name="distanceUnit"
					>
						<el-option
							:label="t('systemModule.fields.config.distanceUnit.values.km')"
							value="km"
						/>
						<el-option
							:label="t('systemModule.fields.config.distanceUnit.values.miles')"
							value="miles"
						/>
						<el-option
							:label="t('systemModule.fields.config.distanceUnit.values.meters')"
							value="meters"
						/>
						<el-option
							:label="t('systemModule.fields.config.distanceUnit.values.feet')"
							value="feet"
						/>
					</el-select>
				</el-form-item>
			</div>
		</plugin-form-section>

		<plugin-form-section :title="t('systemModule.headings.aboutSystemSettings')">
			<div class="grid grid-cols-1 tp:grid-cols-2 gap-5 tp:gap-x-4">
				<el-form-item
					:label="t('systemModule.labels.update.channel')"
					prop="updateChannel"
				>
					<el-select
						v-model="model.updateChannel"
						name="updateChannel"
					>
						<el-option
							:label="t('systemModule.fields.update.channel.values.auto')"
							value="auto"
						/>
						<el-option
							:label="t('systemModule.fields.update.channel.values.stable')"
							value="stable"
						/>
						<el-option
							:label="t('systemModule.fields.update.channel.values.beta')"
							value="beta"
						/>
						<el-option
							:label="t('systemModule.fields.update.channel.values.alpha')"
							value="alpha"
						/>
					</el-select>
				</el-form-item>

				<el-form-item
					:label="t('systemModule.fields.config.logLevels.title')"
					prop="logLevels"
				>
					<el-select
						v-model="model.logLevels"
						:placeholder="t('systemModule.fields.config.logLevels.placeholder')"
						name="logLevels"
						multiple
						collapse-tags
						collapse-tags-tooltip
						:max-collapse-tags="2"
					>
						<el-option
							v-for="level in logLevels"
							:key="level.value"
							:label="level.label"
							:value="level.value"
						/>
					</el-select>
				</el-form-item>
			</div>
		</plugin-form-section>

		<plugin-form-section
			:title="t('systemModule.headings.aboutHouseModeSettings')"
			:description="t('systemModule.texts.aboutHouseModeSettings')"
		>
			<div class="grid grid-cols-1 tp:grid-cols-2 gap-5 tp:gap-x-4">
				<el-form-item
					:label="t('systemModule.fields.config.houseMode.title')"
					prop="houseMode"
				>
					<el-select
						v-model="model.houseMode"
						:placeholder="t('systemModule.fields.config.houseMode.placeholder')"
						name="houseMode"
					>
						<el-option
							v-for="mode in houseModes"
							:key="mode"
							:label="t(`systemModule.fields.config.houseMode.values.${mode}`)"
							:value="mode"
						/>
					</el-select>
				</el-form-item>
			</div>
		</plugin-form-section>

		<plugin-form-section
			:title="t('systemModule.headings.aboutHouseLocation')"
			:description="t('systemModule.texts.aboutHouseLocation')"
		>
			<div class="grid grid-cols-1 tp:grid-cols-2 gap-5 tp:gap-x-4">
				<el-form-item
					:label="t('systemModule.fields.config.latitude.title')"
					prop="latitude"
				>
					<el-input
						v-model="model.latitude"
						:placeholder="t('systemModule.fields.config.latitude.placeholder')"
						name="latitude"
						type="number"
						step="0.0001"
						clearable
					/>
				</el-form-item>

				<el-form-item
					:label="t('systemModule.fields.config.longitude.title')"
					prop="longitude"
				>
					<el-input
						v-model="model.longitude"
						:placeholder="t('systemModule.fields.config.longitude.placeholder')"
						name="longitude"
						type="number"
						step="0.0001"
						clearable
					/>
				</el-form-item>
			</div>
		</plugin-form-section>
	</el-form>
</template>

<script setup lang="ts">
import { reactive, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElForm, ElFormItem, ElInput, ElOption, ElOptionGroup, ElSelect, type FormRules } from 'element-plus';

import { PluginFormSection } from '../../../common';
import { FormResult, type FormResultType, Layout, useConfigModuleEditForm } from '../../config';
import type { ISystemConfigEditForm } from '../schemas/config.types';
import { houseLocationValidator } from '../utils/house-location.utils';

import type { ISystemConfigFormProps } from './system-config-form.types';

defineOptions({
	name: 'SystemConfigForm',
});

const props = withDefaults(defineProps<ISystemConfigFormProps>(), {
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

const { formEl, model, formChanged, submit, formResult } = useConfigModuleEditForm<ISystemConfigEditForm>({
	config: props.config,
	messages: {
		success: t('systemModule.messages.config.edited'),
		error: t('systemModule.messages.config.notEdited'),
	},
	// Automations and displays change the mode too
	sendOnlyChanged: ['houseMode'],
});

const timezoneGroups = [
	{
		label: 'Africa',
		zones: ['Africa/Cairo', 'Africa/Johannesburg'],
	},
	{
		label: 'Americas',
		zones: [
			'America/Anchorage',
			'America/Chicago',
			'America/Denver',
			'America/Halifax',
			'America/Los_Angeles',
			'America/Mexico_City',
			'America/New_York',
			'America/Phoenix',
			'America/St_Johns',
			'America/Toronto',
			'America/Vancouver',
		],
	},
	{
		label: 'Asia',
		zones: ['Asia/Dubai', 'Asia/Kolkata', 'Asia/Tokyo'],
	},
	{
		label: 'Australia',
		zones: ['Australia/Sydney'],
	},
	{
		label: 'Europe',
		zones: [
			'Europe/Amsterdam',
			'Europe/Athens',
			'Europe/Belgrade',
			'Europe/Berlin',
			'Europe/Bratislava',
			'Europe/Brussels',
			'Europe/Bucharest',
			'Europe/Budapest',
			'Europe/Copenhagen',
			'Europe/Dublin',
			'Europe/Helsinki',
			'Europe/Istanbul',
			'Europe/Kyiv',
			'Europe/Lisbon',
			'Europe/London',
			'Europe/Madrid',
			'Europe/Moscow',
			'Europe/Oslo',
			'Europe/Paris',
			'Europe/Prague',
			'Europe/Rome',
			'Europe/Stockholm',
			'Europe/Vienna',
			'Europe/Vilnius',
			'Europe/Warsaw',
			'Europe/Zurich',
		],
	},
	{
		label: 'Pacific',
		zones: ['Pacific/Honolulu'],
	},
];

const houseModes: ISystemConfigEditForm['houseMode'][] = ['home', 'away', 'night'];

const logLevels = [
	{ value: 'silent', label: t('systemModule.fields.config.logLevels.values.silent') },
	{ value: 'verbose', label: t('systemModule.fields.config.logLevels.values.verbose') },
	{ value: 'debug', label: t('systemModule.fields.config.logLevels.values.debug') },
	{ value: 'trace', label: t('systemModule.fields.config.logLevels.values.trace') },
	{ value: 'log', label: t('systemModule.fields.config.logLevels.values.log') },
	{ value: 'info', label: t('systemModule.fields.config.logLevels.values.info') },
	{ value: 'success', label: t('systemModule.fields.config.logLevels.values.success') },
	{ value: 'warn', label: t('systemModule.fields.config.logLevels.values.warn') },
	{ value: 'error', label: t('systemModule.fields.config.logLevels.values.error') },
	{ value: 'fail', label: t('systemModule.fields.config.logLevels.values.fail') },
	{ value: 'fatal', label: t('systemModule.fields.config.logLevels.values.fatal') },
];

const rules = reactive<FormRules<ISystemConfigEditForm>>({
	language: [{ required: true, message: t('systemModule.fields.config.language.validation.required'), trigger: 'change' }],
	timezone: [{ required: true, message: t('systemModule.fields.config.timezone.validation.required'), trigger: 'change' }],
	timeFormat: [{ required: true, message: t('systemModule.fields.config.timeFormat.validation.required'), trigger: 'change' }],
	numberFormat: [{ required: true, message: t('systemModule.fields.config.numberFormat.validation.required'), trigger: 'change' }],
	temperatureUnit: [{ required: true, message: t('systemModule.fields.config.temperatureUnit.validation.required'), trigger: 'change' }],
	windSpeedUnit: [{ required: true, message: t('systemModule.fields.config.windSpeedUnit.validation.required'), trigger: 'change' }],
	pressureUnit: [{ required: true, message: t('systemModule.fields.config.pressureUnit.validation.required'), trigger: 'change' }],
	precipitationUnit: [{ required: true, message: t('systemModule.fields.config.precipitationUnit.validation.required'), trigger: 'change' }],
	distanceUnit: [{ required: true, message: t('systemModule.fields.config.distanceUnit.validation.required'), trigger: 'change' }],
	houseMode: [{ required: true, message: t('systemModule.fields.config.houseMode.validation.required'), trigger: 'change' }],
	latitude: [
		{
			validator: houseLocationValidator(() => model.longitude, 90, {
				range: t('systemModule.fields.config.latitude.validation.range'),
				pair: t('systemModule.fields.config.latitude.validation.pair'),
			}),
			trigger: ['change', 'blur'],
		},
	],
	longitude: [
		{
			validator: houseLocationValidator(() => model.latitude, 180, {
				range: t('systemModule.fields.config.longitude.validation.range'),
				pair: t('systemModule.fields.config.longitude.validation.pair'),
			}),
			trigger: ['change', 'blur'],
		},
	],
	logLevels: [
		{ required: true, message: t('systemModule.fields.config.logLevels.validation.required'), trigger: 'change' },
		{
			type: 'array',
			min: 1,
			message: t('systemModule.fields.config.logLevels.validation.min'),
			trigger: 'change',
		},
	],
});

// Each coordinate is valid only together with the other one, so a change of either checks both: an error
// left on the coordinate that was not touched would otherwise stay after the pair became valid
watch(
	(): [unknown, unknown] => [model.latitude, model.longitude],
	(): void => {
		formEl.value?.validateField(['latitude', 'longitude']).catch(() => {
			// The errors are shown on the fields
		});
	}
);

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
