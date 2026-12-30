<template>
	<el-form
		ref="formEl"
		:model="model"
		:rules="rules"
		label-position="top"
		status-icon
	>
		<plugin-form-section
			:title="t('displaysModule.edit.sections.general.title')"
			data-test-id="display-form-general"
		>
			<el-form-item
				:label="t('displaysModule.fields.displays.name.title')"
				:prop="['name']"
			>
				<el-input
					v-model="model.name"
					:placeholder="t('displaysModule.fields.displays.name.placeholder')"
					name="name"
				/>
			</el-form-item>

			<el-form-item
				:label="t('displaysModule.fields.displays.spaceId.title')"
				:prop="['spaceId']"
			>
				<space-select
					v-model="model.spaceId"
					:placeholder="t('displaysModule.fields.displays.spaceId.placeholder')"
					filter="all"
				/>
				<div class="text-help mt-1">
					{{ t('displaysModule.fields.displays.spaceId.description') }}
				</div>
			</el-form-item>
		</plugin-form-section>

		<plugin-form-section
			:title="t('displaysModule.edit.sections.homePage.title')"
			data-test-id="display-form-homePage"
		>
			<div class="grid grid-cols-1 tp:grid-cols-2 gap-5 tp:gap-x-4 items-start">
				<el-form-item
					:label="t('displaysModule.fields.displays.homeMode.title')"
					:prop="['homeMode']"
				>
					<el-select
						v-model="model.homeMode"
						name="homeMode"
						@change="onHomeModeChange"
					>
						<el-option
							value="auto_space"
							:label="t('displaysModule.fields.displays.homeMode.options.autoSpace')"
						/>
						<el-option
							value="explicit"
							:label="t('displaysModule.fields.displays.homeMode.options.explicit')"
						/>
					</el-select>
					<div class="text-help mt-1">
						{{ t('displaysModule.fields.displays.homeMode.description') }}
					</div>
				</el-form-item>

				<el-form-item
					v-if="model.homeMode === 'explicit'"
					:label="t('displaysModule.fields.displays.homePageId.title')"
					:prop="['homePageId']"
				>
					<el-select
						v-model="model.homePageId"
						:placeholder="t('displaysModule.fields.displays.homePageId.placeholder')"
						name="homePageId"
						clearable
					>
						<el-option
							v-for="page in availablePages"
							:key="page.id"
							:value="page.id"
							:label="page.title"
						/>
					</el-select>
					<div class="text-help mt-1">
						{{ t('displaysModule.fields.displays.homePageId.description') }}
					</div>
				</el-form-item>
			</div>
		</plugin-form-section>

		<plugin-form-section
			:title="t('displaysModule.edit.sections.screen.title')"
			data-test-id="display-form-screen"
		>
			<el-form-item :prop="['brightness']">
				<percent-slider
					v-model="model.brightness"
					:disabled="!canEditHardware('brightness')"
					:label="t('displaysModule.fields.displays.brightness.title')"
				/>
			</el-form-item>

			<el-form-item
				:label="t('displaysModule.fields.displays.darkMode.title')"
				:prop="['darkMode']"
				label-position="left"
			>
				<el-switch
					v-model="model.darkMode"
					name="darkMode"
				/>
				<div class="text-help">
					{{ t('displaysModule.detail.settings.darkModeHint') }}
				</div>
			</el-form-item>

			<el-form-item
				:label="t('displaysModule.fields.displays.screenLockDuration.title')"
				:prop="['screenLockDuration']"
			>
				<el-select
					v-model="model.screenLockDuration"
					name="screenLockDuration"
				>
					<el-option
						v-for="opt in screenLockDurationOptions"
						:key="opt.value"
						:label="opt.label"
						:value="opt.value"
					/>
				</el-select>
			</el-form-item>

			<el-form-item
				:label="t('displaysModule.fields.displays.screenSaver.title')"
				:prop="['screenSaver']"
				label-position="left"
			>
				<el-switch
					v-model="model.screenSaver"
					name="screenSaver"
				/>
				<div class="text-help">
					{{ t('displaysModule.detail.settings.screenSaverHint') }}
				</div>
			</el-form-item>

			<el-form-item
				:label="t('displaysModule.fields.displays.screenPowerOff.title')"
				:prop="['screenPowerOff']"
				label-position="left"
			>
				<el-switch
					v-model="model.screenPowerOff"
					name="screenPowerOff"
				/>
				<div class="text-help">
					{{ t('displaysModule.detail.settings.screenPowerOffHint') }}
				</div>
			</el-form-item>

			<el-form-item
				:label="t('displaysModule.fields.displays.doorbellOverlay.title')"
				:prop="['doorbellOverlay']"
				label-position="left"
			>
				<el-switch
					v-model="model.doorbellOverlay"
					name="doorbellOverlay"
				/>
				<div class="text-help">
					{{ t('displaysModule.fields.displays.doorbellOverlay.description') }}
				</div>
			</el-form-item>
		</plugin-form-section>

		<plugin-form-section
			v-if="display.audioOutputSupported || display.audioInputSupported || has('speaker') || has('microphone')"
			:title="t('displaysModule.edit.sections.audio.title')"
			data-test-id="display-form-audio"
		>
			<template v-if="display.audioOutputSupported || has('speaker')">
				<el-form-item
					:label="t('displaysModule.fields.displays.speaker.title')"
					:prop="['speaker']"
					label-position="left"
				>
					<el-switch
						v-model="model.speaker"
						name="speaker"
						:disabled="!canEditHardware('speaker')"
					/>
					<div class="text-help">
						{{ t('displaysModule.detail.peripherals.speakerHint') }}
					</div>
				</el-form-item>

				<el-form-item :prop="['speakerVolume']">
					<percent-slider
						v-model="model.speakerVolume"
						:label="t('displaysModule.fields.displays.speakerVolume.title')"
						:disabled="!canEditHardware('speakerVolume') || (snapshot?.state === 'legacy' && !model.speaker)"
					/>
				</el-form-item>
			</template>

			<template v-if="display.audioInputSupported || has('microphone')">
				<el-form-item
					:label="t('displaysModule.fields.displays.microphone.title')"
					:prop="['microphone']"
					label-position="left"
				>
					<el-switch
						v-model="model.microphone"
						name="microphone"
						:disabled="!canEditHardware('microphone')"
					/>
					<div class="text-help">
						{{ t('displaysModule.detail.peripherals.microphoneHint') }}
					</div>
				</el-form-item>

				<el-form-item :prop="['microphoneVolume']">
					<percent-slider
						v-model="model.microphoneVolume"
						:label="t('displaysModule.fields.displays.microphoneVolume.title')"
						:disabled="!canEditHardware('microphoneVolume') || (snapshot?.state === 'legacy' && !model.microphone)"
					/>
				</el-form-item>
			</template>
		</plugin-form-section>

		<plugin-form-section
			:title="t('displaysModule.edit.sections.weather.title')"
			data-test-id="display-form-weather"
		>
			<el-form-item
				:label="t('displaysModule.fields.displays.weatherLocationId.title')"
				:prop="['weatherLocationId']"
			>
				<el-select
					v-model="model.weatherLocationId"
					:placeholder="t('displaysModule.fields.displays.weatherLocationId.placeholder')"
					name="weatherLocationId"
					clearable
					filterable
				>
					<el-option
						v-for="location in weatherLocations"
						:key="location.id"
						:value="location.id"
						:label="location.name"
					/>
				</el-select>
				<div class="text-help mt-1">
					{{ t('displaysModule.fields.displays.weatherLocationId.description') }}
				</div>
			</el-form-item>
		</plugin-form-section>

		<plugin-form-section
			:title="t('displaysModule.edit.sections.units.title')"
			:description="t('displaysModule.edit.sections.units.description')"
			data-test-id="display-form-units"
		>
			<div class="grid grid-cols-1 tp:grid-cols-2 gap-5 tp:gap-x-4 items-start">
				<el-form-item
					v-for="unit in unitFields"
					:key="unit.key"
					:label="t(`displaysModule.fields.displays.${unit.key}.title`)"
					:prop="[unit.key]"
				>
					<el-select
						v-model="model[unit.key]"
						:placeholder="t(`displaysModule.fields.displays.${unit.key}.placeholder`)"
						:name="unit.key"
						clearable
					>
						<el-option
							:label="t(`displaysModule.fields.displays.${unit.key}.placeholder`)"
							value=""
						/>
						<el-option
							v-for="option in unit.options"
							:key="option.value"
							:label="t(`displaysModule.fields.displays.${unit.key}.values.${option.labelKey}`)"
							:value="option.value"
						/>
					</el-select>
				</el-form-item>
			</div>
		</plugin-form-section>

		<plugin-form-section
			:title="t('displaysModule.edit.sections.layout.title')"
			:description="t('displaysModule.edit.sections.layout.description')"
			advanced
			data-test-id="display-form-layout"
		>
			<div class="grid grid-cols-1 tp:grid-cols-3 gap-5 tp:gap-x-4 items-start">
				<el-form-item
					:label="t('displaysModule.fields.displays.cols.title')"
					:prop="['cols']"
				>
					<el-input-number
						v-model="model.cols"
						:min="1"
						name="cols"
						controls-position="right"
						class="w-full!"
					/>
				</el-form-item>

				<el-form-item
					:label="t('displaysModule.fields.displays.rows.title')"
					:prop="['rows']"
				>
					<el-input-number
						v-model="model.rows"
						:min="1"
						name="rows"
						controls-position="right"
						class="w-full!"
					/>
				</el-form-item>

				<el-form-item
					:label="t('displaysModule.fields.displays.unitSize.title')"
					:prop="['unitSize']"
				>
					<el-input-number
						v-model="model.unitSize"
						:min="1"
						name="unitSize"
						controls-position="right"
						class="w-full!"
					>
						<template #suffix>{{ t('displaysModule.fields.displays.unitSize.unit') }}</template>
					</el-input-number>
				</el-form-item>
			</div>
		</plugin-form-section>

		<plugin-form-section
			:title="t('displaysModule.edit.sections.identifiers.title')"
			data-test-id="display-form-identifiers"
		>
			<copy-field
				:value="props.display.id"
				:label="t('displaysModule.fields.displays.id.title')"
				data-test-id="display-form-id"
			/>
		</plugin-form-section>
	</el-form>
</template>

<script setup lang="ts">
import { computed, onMounted, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElForm, ElFormItem, ElInput, ElInputNumber, ElOption, ElSelect, ElSwitch, type FormRules } from 'element-plus';

import { CopyField, PluginFormSection } from '../../../common';
import { usePages } from '../../dashboard/composables/composables';
import { SpaceSelect } from '../../spaces/components/components';
import { useSpaces } from '../../spaces/composables';
import { useLocations as useWeatherLocations } from '../../weather/composables/composables';
import type { IDisplayEditForm } from '../composables/types';
import { useDisplayEditForm } from '../composables/useDisplayEditForm';
import { useDisplayHardware } from '../composables/useDisplayHardware';
import { type HardwareSetting, canSaveSetting } from '../display-hardware';
import { FormResult, type FormResultType, SCREEN_LOCK_DURATION_OPTIONS } from '../displays.constants';

import type { IDisplayEditFormProps } from './display-edit-form.types';
import PercentSlider from './percent-slider.vue';

defineOptions({
	name: 'DisplayEditForm',
});

const props = withDefaults(defineProps<IDisplayEditFormProps>(), {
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

const { pages, fetchPages } = usePages();
const { fetchSpaces, firstLoadFinished } = useSpaces();
const { locations: weatherLocations, fetchLocations: fetchWeatherLocations } = useWeatherLocations();

const screenLockDurationOptions = computed(() =>
	SCREEN_LOCK_DURATION_OPTIONS.map((opt) => ({
		value: opt.value,
		label: t(`displaysModule.fields.displays.screenLockDuration.options.${opt.labelKey}`),
	}))
);

type UnitKey = 'numberFormat' | 'temperatureUnit' | 'windSpeedUnit' | 'pressureUnit' | 'precipitationUnit' | 'distanceUnit';

const unitFields: { key: UnitKey; options: { value: string; labelKey: string }[] }[] = [
	{
		key: 'numberFormat',
		options: [
			{ value: 'comma_dot', labelKey: 'commaDot' },
			{ value: 'dot_comma', labelKey: 'dotComma' },
			{ value: 'space_comma', labelKey: 'spaceComma' },
			{ value: 'none', labelKey: 'none' },
		],
	},
	...Object.entries({
		temperatureUnit: ['celsius', 'fahrenheit'],
		windSpeedUnit: ['ms', 'kmh', 'mph', 'knots'],
		pressureUnit: ['hpa', 'mbar', 'inhg', 'mmhg'],
		precipitationUnit: ['mm', 'inches'],
		distanceUnit: ['km', 'miles', 'meters', 'feet'],
	}).map(([key, values]) => ({ key: key as UnitKey, options: values.map((value) => ({ value, labelKey: value })) })),
];

// Filter pages to only show those visible to the current display
// Pages with null/undefined/empty displays array are visible to all displays
// Pages with specific display IDs are only visible to those displays
const availablePages = computed(() => {
	return pages.value.filter((page) => {
		// No displays restriction - visible to all
		if (!page.displays || page.displays.length === 0) {
			return true;
		}
		// Check if current display is in the allowed list
		return page.displays.includes(props.display.id);
	});
});

// Fetch spaces and pages when component mounts
// The stores handle deduplication, so it's safe to always call fetch
onMounted(async () => {
	try {
		await Promise.all([
			firstLoadFinished.value ? Promise.resolve() : fetchSpaces(),
			fetchPages().catch(() => {
				// Pages fetch may fail if already fetching, that's OK
			}),
			fetchWeatherLocations().catch(() => {
				// Weather locations fetch may fail, that's OK
			}),
		]);
	} catch {
		// Ignore errors - stores will handle retries
	}
});

const { snapshot } = useDisplayHardware(() => props.display.id);
const canEditHardware = (key: HardwareSetting) => canSaveSetting(snapshot.value, props.display, key);
const has = (channel: string) => snapshot.value?.functions.some((item) => item.channel === channel);
const { model, formEl, formChanged, submit, formResult } = useDisplayEditForm({ display: props.display, canEditHardware });

// Handle homeMode change - clear homePageId if switching away from explicit,
// and re-evaluate the spaceId rule since its `required` flag flips with
// homeMode. Element Plus caches rules at render time and only re-runs
// validators on user interaction with the bound field, so without an
// explicit validate/clear call here the user could (a) set homeMode to
// `auto_space` with an empty spaceId and submit without seeing the
// required-error inline, or (b) switch back to `explicit` and keep a
// stale required-error on spaceId.
const onHomeModeChange = (newMode: string): void => {
	if (newMode !== 'explicit') {
		model.homePageId = null;
	}

	if (!formEl.value) return;

	if (newMode === 'auto_space') {
		// Surface the required-error inline as soon as the mode flips, so
		// the user sees the missing-spaceId warning before hitting Save.
		formEl.value.validateField('spaceId').catch(() => {
			// validate rejects when the field is invalid; the <el-form-item>
			// already renders the message inline, so just swallow.
		});
	} else {
		// No longer required — clear any pending error from a previous
		// `auto_space` selection so it doesn't linger.
		formEl.value.clearValidate(['spaceId']);
	}
};

const rules = computed<FormRules<IDisplayEditForm>>(() => ({
	name: [{ max: 100, message: t('displaysModule.fields.displays.name.validation.maxLength'), trigger: 'blur' }],
	unitSize: [{ type: 'number', min: 1, message: t('displaysModule.fields.displays.unitSize.validation.min'), trigger: 'blur' }],
	rows: [{ type: 'number', min: 1, message: t('displaysModule.fields.displays.rows.validation.min'), trigger: 'blur' }],
	cols: [{ type: 'number', min: 1, message: t('displaysModule.fields.displays.cols.validation.min'), trigger: 'blur' }],
	brightness: [{ type: 'number', min: 0, max: 100, message: t('displaysModule.fields.displays.brightness.validation.range'), trigger: 'blur' }],
	screenLockDuration: [
		{
			type: 'enum',
			enum: SCREEN_LOCK_DURATION_OPTIONS.map((o) => o.value),
			message: t('displaysModule.fields.displays.screenLockDuration.title'),
			trigger: 'change',
		},
	],
	homePageId: [
		{
			required: model.homeMode === 'explicit',
			message: t('displaysModule.fields.displays.homePageId.validation.required'),
			trigger: 'blur',
		},
	],
	// When `homeMode` is `auto_space`, HomeResolutionService looks up the home
	// page via the selected space — without a spaceId the display has nothing
	// to resolve and the panel lands on a fallback. Phase 5 dropped the old
	// role=room conditional; restore an analogous required-when-auto_space rule
	// so the user can't save a broken configuration.
	spaceId: [
		{
			required: model.homeMode === 'auto_space',
			message: t('displaysModule.fields.displays.spaceId.validation.required'),
			trigger: 'change',
		},
	],
	speakerVolume: [{ type: 'number', min: 0, max: 100, message: t('displaysModule.fields.displays.speakerVolume.validation.range'), trigger: 'blur' }],
	microphoneVolume: [
		{ type: 'number', min: 0, max: 100, message: t('displaysModule.fields.displays.microphoneVolume.validation.range'), trigger: 'blur' },
	],
}));

watch(
	(): FormResultType => formResult.value,
	(val: FormResultType): void => {
		emit('update:remote-form-result', val);
	}
);

watch(
	(): boolean => props.remoteFormSubmit ?? false,
	(val: boolean): void => {
		if (val) {
			emit('update:remote-form-submit', false);

			submit().catch(() => {
				// The form is not valid
			});
		}
	}
);

watch(
	(): boolean => props.remoteFormReset ?? false,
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
