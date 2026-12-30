<template>
	<!-- Template 3, the Overview tab: what the display is, and the settings that apply as soon as they change -->
	<div
		class="grid grid-cols-[repeat(auto-fill,minmax(min(340px,100%),1fr))] gap-4 items-start"
		data-test-id="display-overview"
	>
		<el-card
			shadow="never"
			data-test-id="display-overview-info"
		>
			<template #header>
				<h2 class="text-card-title m-0">{{ t('displaysModule.detail.info.title') }}</h2>
			</template>

			<kv-grid
				:items="info"
				:cols="2"
			/>
		</el-card>

		<el-card
			v-for="section in sections"
			:key="section.id"
			shadow="never"
			body-class="flex flex-col gap-4"
			:data-test-id="`display-overview-${section.id}`"
		>
			<template #header>
				<div class="flex items-center justify-between gap-3">
					<h2 class="text-card-title m-0">{{ section.title }}</h2>
					<span class="text-help truncate">
						{{ props.disabled ? t('displaysModule.detail.settings.locked') : t('displaysModule.hardware.preferences') }}
					</span>
				</div>
			</template>

			<template
				v-for="control in section.controls"
				:key="control.key"
			>
				<percent-slider
					v-if="control.kind === 'level'"
					:model-value="moving[control.key] ?? settings[control.key]"
					:label="control.label"
					:disabled="props.disabled || control.disabled || !allowed(control.key)"
					:data-test-id="`display-setting-${control.key}`"
					@update:model-value="(value: number) => (moving[control.key] = value)"
					@change="(value: number) => onLevel(control.key, value)"
				/>

				<div
					v-else
					class="flex items-start gap-3"
				>
					<div class="flex flex-col flex-1 min-w-0">
						<span class="text-row-title">{{ control.label }}</span>
						<span class="text-help">{{ control.hint }}</span>
					</div>
					<el-switch
						:model-value="settings[control.key]"
						:aria-label="control.label"
						:disabled="props.disabled || !allowed(control.key)"
						class="h-[22px]!"
						:data-test-id="`display-setting-${control.key}`"
						@change="(value: string | number | boolean) => save({ [control.key]: Boolean(value) })"
					/>
				</div>
				<span
					v-if="pending.includes(control.key)"
					role="status"
					class="text-help"
				>
					{{ t('displaysModule.hardware.saving') }}
				</span>
				<span
					v-else-if="failures.includes(control.key)"
					role="alert"
					class="text-warning text-help"
				>
					{{ t('displaysModule.hardware.saveFailed') }}
				</span>
				<el-button
					v-if="canRetry(control.key) && allowed(control.key)"
					:disabled="props.disabled || pending.includes(control.key)"
					@click="save({ [control.key]: settings[control.key] })"
				>
					{{ t('devicesModule.buttons.retry.title') }} · {{ control.label }}
				</el-button>
			</template>

			<div
				v-if="section.id === 'settings'"
				class="flex items-center gap-3"
			>
				<span class="text-row-title flex-1 min-w-0">{{ t('displaysModule.detail.settings.screenLockDuration') }}</span>
				<el-select
					:model-value="settings.screenLockDuration"
					:aria-label="t('displaysModule.detail.settings.screenLockDuration')"
					:disabled="props.disabled"
					class="w-[140px]!"
					data-test-id="display-setting-screenLockDuration"
					@change="(value: number) => save({ screenLockDuration: value })"
				>
					<el-option
						v-for="option in SCREEN_LOCK_DURATION_OPTIONS"
						:key="option.value"
						:value="option.value"
						:label="t(`displaysModule.fields.displays.screenLockDuration.options.${option.labelKey}`)"
					/>
				</el-select>
			</div>
		</el-card>

		<display-hardware
			class="col-span-full"
			:snapshot="snapshot"
			:loading="loading"
			:failed="failed"
			:now="now"
			@refresh="refresh"
		/>
	</div>
</template>

<script setup lang="ts">
import { computed, reactive, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElButton, ElCard, ElOption, ElSelect, ElSwitch } from 'element-plus';

import { KvGrid, type KvGridItem } from '../../../common';
import { useDisplayLiveSettings } from '../composables/composables';
import { useDisplayHardware } from '../composables/useDisplayHardware';
import { type HardwareSetting, canSaveSetting, settingFor, targets } from '../display-hardware';
import { SCREEN_LOCK_DURATION_OPTIONS } from '../displays.constants';
import type { IDisplay } from '../store/displays.store.types';

import DisplayHardware from './display-hardware.vue';
import { isLocalAddress } from './displays-status';
import PercentSlider from './percent-slider.vue';

defineOptions({
	name: 'DisplayOverview',
});

// Disabled while the edit form is open: it holds the same settings and would save its own values over these
const props = withDefaults(defineProps<{ display: IDisplay; disabled?: boolean; active?: boolean }>(), { active: true });

type LevelKey = 'brightness' | 'speakerVolume' | 'microphoneVolume';
type SwitchKey = 'darkMode' | 'screenSaver' | 'screenPowerOff' | 'doorbellOverlay' | 'speaker' | 'microphone';

type Control = { kind: 'level'; key: LevelKey; label: string; disabled?: boolean } | { kind: 'switch'; key: SwitchKey; label: string; hint: string };

type Section = { id: 'peripherals' | 'settings'; title: string; controls: Control[] };

const { t, locale } = useI18n();

const { snapshot, now, failed, loading, refresh } = useDisplayHardware(
	() => props.display.id,
	() => props.active
);
const allowed = (key: string): boolean => !(key in targets) || canSaveSetting(snapshot.value, props.display, key as HardwareSetting);
const { settings, save: submit, settled, pending, failed: failures } = useDisplayLiveSettings((): IDisplay => props.display, allowed);

const save = (change: Parameters<typeof submit>[0]): void => {
	if (props.disabled || !Object.keys(change).every(allowed)) return;
	const saved = submit(change);
	if (Object.keys(change).some((key) => key in targets)) void saved.then(refresh);
};

const canRetry = (key: string): boolean =>
	snapshot.value?.functions.some((item) => settingFor(item) === key && ['rejected', 'timed_out', 'unconfirmed'].includes(item.result)) ?? false;

// The edit form copies the display when it opens, so the page waits for the changes made here first
defineExpose({ settled });

// Where a handle is while it moves; the setting is saved once it is let go
const moving = reactive<Partial<Record<LevelKey, number>>>({});

watch(snapshot, () => {
	for (const key of Object.keys(moving) as LevelKey[]) if (!allowed(key)) delete moving[key];
});

const onLevel = (key: LevelKey, value: number): void => {
	delete moving[key];

	if (value !== settings.value[key]) {
		save({ [key]: value });
	}
};

const info = computed<KvGridItem[]>((): KvGridItem[] => {
	const { macAddress, registeredFromIp, cols, rows, unitSize, createdAt } = props.display;
	const isLocal = registeredFromIp !== null && isLocalAddress(registeredFromIp);

	return [
		{ label: t('displaysModule.detail.info.macAddress'), value: macAddress, mono: true },
		{
			label: t('displaysModule.detail.info.registeredFromIp'),
			value: isLocal ? t('displaysModule.table.columns.local') : registeredFromIp,
			mono: registeredFromIp !== null && !isLocal,
		},
		{ label: t('displaysModule.detail.info.layout'), value: t('displaysModule.detail.info.layoutValue', { cols, rows, unit: unitSize }) },
		{ label: t('displaysModule.detail.info.registered'), value: new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium' }).format(createdAt) },
	];
});

const sections = computed<Section[]>((): Section[] => {
	const has = (channel: string) => snapshot.value?.functions.some((item) => item.channel === channel);
	const audioOutputSupported = has('speaker') || props.display.audioOutputSupported;
	const audioInputSupported = has('microphone') || props.display.audioInputSupported;

	const peripherals: Control[] = [];

	// Only the peripherals the display has
	if (audioOutputSupported) {
		peripherals.push(
			{
				kind: 'switch',
				key: 'speaker',
				label: t('displaysModule.detail.peripherals.speaker'),
				hint: t('displaysModule.detail.peripherals.speakerHint'),
			},
			{
				kind: 'level',
				key: 'speakerVolume',
				label: t('displaysModule.detail.peripherals.speakerVolume'),
				disabled: snapshot.value?.state === 'legacy' && !settings.value.speaker,
			}
		);
	}

	if (audioInputSupported) {
		peripherals.push(
			{
				kind: 'switch',
				key: 'microphone',
				label: t('displaysModule.detail.peripherals.microphone'),
				hint: t('displaysModule.detail.peripherals.microphoneHint'),
			},
			{
				kind: 'level',
				key: 'microphoneVolume',
				label: t('displaysModule.detail.peripherals.microphoneVolume'),
				disabled: snapshot.value?.state === 'legacy' && !settings.value.microphone,
			}
		);
	}

	return [
		...(peripherals.length > 0 ? [{ id: 'peripherals' as const, title: t('displaysModule.detail.peripherals.title'), controls: peripherals }] : []),
		{
			id: 'settings',
			title: t('displaysModule.detail.settings.title'),
			controls: [
				{ kind: 'level', key: 'brightness', label: t('displaysModule.detail.settings.brightness') },
				{
					kind: 'switch',
					key: 'darkMode',
					label: t('displaysModule.detail.settings.darkMode'),
					hint: t('displaysModule.detail.settings.darkModeHint'),
				},
				{
					kind: 'switch',
					key: 'screenSaver',
					label: t('displaysModule.detail.settings.screenSaver'),
					hint: t('displaysModule.detail.settings.screenSaverHint'),
				},
				{
					kind: 'switch',
					key: 'screenPowerOff',
					label: t('displaysModule.detail.settings.screenPowerOff'),
					hint: t('displaysModule.detail.settings.screenPowerOffHint'),
				},
				{
					kind: 'switch',
					key: 'doorbellOverlay',
					label: t('displaysModule.detail.settings.doorbellOverlay'),
					hint: t('displaysModule.fields.displays.doorbellOverlay.description'),
				},
			],
		},
	];
});
</script>
