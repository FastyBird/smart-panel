<template>
	<div class="flex flex-col flex-1 min-h-0">
		<div
			ref="bodyEl"
			class="flex-1 min-h-0 overflow-y-auto px-5 pt-1 pb-2"
		>
			<el-alert
				v-if="conflict"
				:title="text('conflict')"
				type="warning"
				:closable="false"
				show-icon
				class="mt-3"
				data-testid="mode-conflict"
			>
				<p class="m-0">{{ text('conflictReview') }}</p>
				<el-button
					size="small"
					class="mt-2"
					data-testid="discard"
					@click="onDiscard"
				>
					{{ text('discard') }}
				</el-button>
			</el-alert>
			<el-alert
				v-else-if="props.error === 'saveFailed'"
				:title="text('saveFailed')"
				type="error"
				:closable="false"
				show-icon
				class="mt-3"
			/>

			<p class="mt-3 mb-0.5 text-help">{{ text('hint') }}</p>

			<el-form
				label-position="top"
				:disabled="!props.editable || props.saving"
				@submit.prevent
			>
				<section
					v-for="domain in ACTIVITY_DOMAINS"
					:key="domain"
					:aria-label="text(domain)"
					:data-testid="`domain-${domain}`"
					class="flex flex-col gap-2.5 py-3.5 border-b border-b-solid border-light last:border-b-0"
				>
					<div class="flex flex-wrap items-center gap-x-3 gap-y-2">
						<div class="flex items-center gap-2.5 flex-1 min-w-0">
							<domain-icon
								:domain="ICON_DOMAINS[domain]"
								:size="28"
								:class="{ 'opacity-50': isOff(domain) }"
							/>
							<h2 :class="['m-0 text-card-title', { 'text-muted!': isOff(domain) }]">{{ text(domain) }}</h2>
						</div>

						<el-segmented
							:model-value="form[domain].action"
							:options="options(domain)"
							:block="isPhone"
							:disabled="!props.editable || props.saving || isOff(domain)"
							:aria-label="text(domain)"
							:class="['space-activity-mode-form__actions', isPhone ? 'w-[calc(100%-38px)] ml-[38px]' : 'shrink-0']"
							:data-testid="`action-${domain}`"
							@update:model-value="(action) => setAction(domain, action as ActivityAction)"
						/>
					</div>

					<div
						v-if="form[domain].action === 'set' && domain !== 'security'"
						class="space-activity-mode-form__fields grid grid-cols-1 tp:grid-cols-2 gap-3 pl-[38px]"
					>
						<template v-if="domain === 'lighting'">
							<el-form-item
								:label="text('lightingMode')"
								:error="message('lightingMode')"
							>
								<el-select
									v-model="form.lighting.mode"
									:placeholder="text('choose.lighting')"
									data-testid="lighting-mode"
								>
									<el-option
										v-for="value in [LightingMode.work, LightingMode.relax, LightingMode.night]"
										:key="value"
										:value="value"
										:label="text(`lightingModes.${value}`)"
									/>
								</el-select>
							</el-form-item>
							<el-form-item :label="text('brightness')">
								<el-input-number
									v-model="form.lighting.brightness"
									:min="0"
									:max="100"
									:precision="0"
									:placeholder="text('choose.brightness')"
									class="w-[150px]!"
									data-testid="lighting-brightness"
								>
									<template
										v-if="!isNil(form.lighting.brightness)"
										#suffix
									>
										%
									</template>
								</el-input-number>
								<p class="w-full m-0 mt-1 text-help">{{ text('brightnessHelp') }}</p>
							</el-form-item>
						</template>

						<template v-else-if="domain === 'climate'">
							<el-form-item
								:label="text('climateKind')"
								:error="message('climateKind')"
							>
								<el-select
									v-model="form.climate.kind"
									:placeholder="text('choose.climate')"
									data-testid="climate-kind"
								>
									<el-option
										v-for="value in CLIMATE_KINDS"
										:key="value"
										:value="value"
										:label="text(`climateKinds.${value}`)"
									/>
								</el-select>
							</el-form-item>
							<el-form-item
								v-if="form.climate.kind === 'preset'"
								:label="text('preset')"
								:error="message('climatePreset')"
							>
								<el-select
									v-model="form.climate.preset"
									:placeholder="text('choose.preset')"
									data-testid="climate-preset"
								>
									<el-option
										v-for="value in Preset"
										:key="value"
										:value="value"
										:label="text(`presets.${value}`)"
									/>
								</el-select>
							</el-form-item>
							<template v-else-if="form.climate.kind">
								<el-form-item
									:label="text('climateMode')"
									:error="message('climateMode')"
								>
									<el-select
										v-model="form.climate.mode"
										:placeholder="text('choose.climateMode')"
										data-testid="climate-mode"
									>
										<el-option
											v-for="value in [ClimateMode.heat, ClimateMode.cool]"
											:key="value"
											:value="value"
											:label="text(`climateModes.${value}`)"
										/>
									</el-select>
								</el-form-item>
								<el-form-item
									:label="text(form.climate.kind)"
									:error="message('climateTemperature')"
								>
									<el-input-number
										v-model="form.climate[form.climate.kind]"
										:precision="1"
										:step="0.5"
										:placeholder="text('none')"
										class="w-[150px]!"
										data-testid="climate-temperature"
									>
										<template #suffix>°C</template>
									</el-input-number>
								</el-form-item>
							</template>
							<p class="m-0 text-help tp:col-span-2">{{ text('climateHelp') }}</p>
						</template>

						<el-form-item
							v-else-if="domain === 'covers'"
							:label="text('position')"
							:error="message('coversPosition')"
						>
							<el-input-number
								v-model="form.covers.position"
								:min="0"
								:max="100"
								:precision="0"
								:placeholder="text('none')"
								class="w-[150px]!"
								data-testid="covers-position"
							>
								<template #suffix>%</template>
							</el-input-number>
							<p class="w-full m-0 mt-1 text-help">{{ text('positionHelp') }}</p>
						</el-form-item>

						<el-form-item
							v-else
							:label="text('mediaActivity')"
							:error="message('mediaActivity')"
							class="tp:col-span-2"
						>
							<el-select
								v-model="form.media.activity"
								:placeholder="text('choose.media')"
								data-testid="media-activity"
							>
								<el-option
									v-for="value in MEDIA_ACTIVITIES"
									:key="value"
									:value="value"
									:label="text(`mediaActivities.${value}`)"
								/>
							</el-select>
						</el-form-item>
					</div>

					<p
						v-if="notes[domain]"
						:class="['flex gap-1.5 m-0 pl-[38px] text-help', NOTE_TONES[notes[domain].tone].text]"
						:data-tone="notes[domain].tone"
						:data-testid="`note-${domain}`"
					>
						<icon
							:icon="NOTE_TONES[notes[domain].tone].icon"
							width="14"
							height="14"
							class="shrink-0 mt-[2px]"
							aria-hidden="true"
						/>
						<span>{{ notes[domain].text }}</span>
					</p>
				</section>
			</el-form>
		</div>

		<!-- On a phone the status and Reset take a row of their own over the two buttons -->
		<div
			:style="keyboardOffset > 0 ? { transform: `translateY(-${keyboardOffset}px)` } : undefined"
			class="grid grid-cols-2 tp:flex items-center gap-2 px-5 py-2.5 min-h-14 shrink-0 border-t border-t-solid border-light shadow-top bg-surface"
			data-testid="mode-footer"
		>
			<el-button
				type="primary"
				text
				class="px-1.5! order-1 tp:order-none justify-self-end"
				:disabled="!props.editable || props.saving || conflict"
				data-testid="reset"
				@click="reset"
			>
				{{ text('reset') }}
			</el-button>
			<span
				:class="['flex-1 min-w-0 tp:text-right text-[13px]', dirty ? 'text-warning' : 'text-muted']"
				role="status"
				data-testid="mode-status"
			>
				{{ dirty ? t('application.formFooter.unsaved') : saved ? t('application.formFooter.saved') : text('noChangesMade') }}
			</span>
			<el-button
				class="order-2 tp:order-none"
				:disabled="props.saving"
				data-testid="cancel"
				@click="emit('close')"
			>
				{{ text(dirty ? 'cancel' : 'close') }}
			</el-button>
			<el-button
				type="primary"
				class="order-3 tp:order-none ml-0!"
				:disabled="!props.editable || !dirty || conflict"
				:loading="props.saving"
				data-testid="save"
				@click="onSave"
			>
				{{ text('save') }}
			</el-button>
		</div>
	</div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElAlert, ElButton, ElForm, ElFormItem, ElInputNumber, ElOption, ElSegmented, ElSelect } from 'element-plus';
import { isNil } from 'lodash';

import { Icon } from '@iconify/vue';

import { type Domain, DomainIcon, useAppBarHost, useKeyboardOffset, useSizeClass } from '../../../common';
import {
	ACTIVITY_DOMAINS,
	type ActivityAction,
	type ActivityDomain,
	type ActivityForm,
	type ActivityFormErrors,
	type ClimateKind,
	ClimateMode,
	LightingMode,
	MediaActivity,
	Preset,
	activityConfiguration,
	activityErrors,
	activityForm,
	blockedDomains,
	changedDomains,
	defaultActivityConfiguration,
} from '../composables/activityModes.form';
import type { ActivityConfig, ActivityConfiguration } from '../composables/useSpaceActivityModes';

import type { ISpaceActivityModeFormProps } from './space-activity-mode-form.types';

interface INote {
	tone: 'ok' | 'warn' | 'info';
	text: string;
}

defineOptions({
	name: 'SpaceActivityModeForm',
});

const props = withDefaults(defineProps<ISpaceActivityModeFormProps>(), {
	readiness: undefined,
	saving: false,
	error: null,
	hasPrevious: false,
	hasNext: false,
});

const emit = defineEmits<{
	(e: 'close'): void;
	/** To the mode before (-1) or after (1) this one */
	(e: 'step', by: -1 | 1): void;
	/** The draft made way for what is saved now, so the conflict is over */
	(e: 'discard'): void;
}>();

const { t } = useI18n();
const { isPhone } = useSizeClass();
const { offset: keyboardOffset } = useKeyboardOffset();

const text = (key: string, params: Record<string, unknown> = {}): string => t(`spacesHomeControlPlugin.activityModes.${key}`, params);

const ICON_DOMAINS: Record<ActivityDomain, Domain> = {
	lighting: 'lights',
	climate: 'climate',
	covers: 'covers',
	media: 'media',
	security: 'security',
};

const ACTIONS: Record<ActivityDomain, ActivityAction[]> = {
	lighting: ['unchanged', 'set', 'off'],
	climate: ['unchanged', 'set'],
	covers: ['unchanged', 'set'],
	media: ['unchanged', 'set', 'stop'],
	security: ['unchanged', 'set'],
};

const CLIMATE_KINDS: ClimateKind[] = ['setpoint', 'delta', 'preset'];

const MEDIA_ACTIVITIES = Object.values(MediaActivity).filter((activity) => activity !== MediaActivity.off);

const NOTE_TONES = {
	ok: { icon: 'mdi:check', text: 'text-success!' },
	warn: { icon: 'mdi:alert-outline', text: 'text-warning!' },
	info: { icon: 'mdi:information-outline', text: '' },
};

const bodyEl = ref<HTMLElement | null>(null);

// The saved mode the form started from. It stays while the mode is changed elsewhere, so a save cannot write over that
const base = ref<ActivityConfig>(props.mode);
const form = ref<ActivityForm>(activityForm(props.mode.activity_configuration));

// Where domains left unchanged take their values from: what is saved, or the defaults after a reset
const kept = ref<ActivityConfiguration>(props.mode.activity_configuration);

// A field without a value is told about once Save was tried, not while it is still being filled in
const tried = ref<boolean>(false);
const saved = ref<boolean>(false);
const submitting = ref<boolean>(false);

const changed = computed<ActivityDomain[]>((): ActivityDomain[] => changedDomains(form.value, base.value.activity_configuration, kept.value));
const dirty = computed<boolean>((): boolean => changed.value.length > 0);

// The mode was changed elsewhere since the form started, which a save or a check found out
const outdated = computed<boolean>((): boolean => props.mode.activity_revision !== base.value.activity_revision);
const conflict = computed<boolean>((): boolean => props.error === 'conflict' || (outdated.value && !submitting.value));

const errors = computed<ActivityFormErrors>((): ActivityFormErrors => activityErrors(form.value));

const message = (field: keyof ActivityFormErrors): string => (tried.value && errors.value[field] ? text(`errors.${errors.value[field]}`) : '');

const hasNoDevices = (domain: ActivityDomain): boolean => domain !== 'security' && props.devices[domain] === 0;

/** Modes cannot set security yet */
const isUnavailable = (domain: ActivityDomain): boolean => domain === 'security' || hasNoDevices(domain);

const isOff = (domain: ActivityDomain): boolean => isUnavailable(domain) && form.value[domain].action === 'unchanged';

const options = (domain: ActivityDomain): { value: ActivityAction; label: string; disabled: boolean }[] =>
	ACTIONS[domain].map((action) => ({
		value: action,
		label: text(`actions.${action}`),
		// What was saved before can still be put back to unchanged
		disabled: action !== 'unchanged' && isUnavailable(domain),
	}));

const count = (domain: ActivityDomain): string | null => {
	const keys: Partial<Record<ActivityDomain, string>> = { lighting: 'lights', climate: 'climate', covers: 'covers' };
	const devices = domain === 'security' ? null : props.devices[domain];

	return keys[domain] && devices ? t(`spacesHomeControlPlugin.configure.counts.${keys[domain]}`, { count: devices }, devices) : null;
};

const ready = (domain: ActivityDomain): INote => ({ tone: 'ok', text: [text('readiness.ready'), count(domain)].filter(Boolean).join(' · ') });

const reasonText = (domain: ActivityDomain, status: string, reason: string): string => {
	if (domain === 'climate' && status === 'unsupported') return text('climateUnsupported');
	if (reason.startsWith('covers_require_')) return text('reasons.coversUnsupported');
	if (reason === 'operator_media_binding_missing_or_invalid') return text('reasons.mediaBindingMissing');
	if (reason === 'media_plan_empty_or_incompatible' || reason === 'media_deactivation_targets_unavailable') return text('reasons.mediaUnavailable');
	if (reason.startsWith('no_compatible_') || reason === 'no_media_endpoints') return text('reasons.noTargets');

	return text('reasons.other');
};

/** Whether the domain can run here, or why not. Only what is saved was checked, so a change waits for the save */
const note = (domain: ActivityDomain): INote | null => {
	const { action } = form.value[domain];

	if (domain === 'security') {
		return { tone: action === 'set' ? 'warn' : 'info', text: text('securityUnsupported') };
	}

	if (hasNoDevices(domain)) {
		return { tone: action === 'unchanged' || action === 'stop' ? 'info' : 'warn', text: text(`noDevices.${domain}`) };
	}

	if (action === 'unchanged') {
		return null;
	}

	const isChanged = changed.value.includes(domain);

	// Every light that is not hidden can do what a mode asks of it, so there is nothing to wait for
	if (domain === 'lighting' && props.devices.lighting !== null) {
		return errors.value.lightingMode ? null : ready(domain);
	}

	if (isChanged && action !== 'stop') {
		return { tone: 'info', text: text('readiness.later') };
	}

	// The check is about what is saved now, which is no longer what the form shows
	if (outdated.value) {
		return null;
	}

	const result = isChanged ? undefined : props.readiness?.find((entry) => (entry.domain as string) === domain);

	if (result && blockedDomains([result], base.value.activity_configuration).length > 0) {
		return { tone: 'warn', text: reasonText(domain, result.status, result.reason) };
	}

	if (action === 'stop') {
		return { tone: 'ok', text: text('readiness.stop') };
	}

	if (result) {
		return ready(domain);
	}

	if (!props.mode.activity_enabled) {
		return { tone: 'info', text: text('readiness.enable') };
	}

	return props.readiness === null ? { tone: 'info', text: text('readiness.failed') } : null;
};

const notes = computed<Record<ActivityDomain, INote | null>>(
	(): Record<ActivityDomain, INote | null> =>
		Object.fromEntries(ACTIVITY_DOMAINS.map((domain) => [domain, note(domain)])) as Record<ActivityDomain, INote | null>
);

const setAction = (domain: ActivityDomain, action: ActivityAction): void => {
	form.value[domain].action = action;
};

const start = (mode: ActivityConfig): void => {
	base.value = mode;
	kept.value = mode.activity_configuration;
	form.value = activityForm(mode.activity_configuration);
	tried.value = false;
	saved.value = false;
};

// Without a draft there is nothing to lose, so the form follows what is saved
watch(
	(): number => props.mode.activity_revision,
	(): void => {
		if (!dirty.value) start(props.mode);
	}
);

const onDiscard = (): void => {
	start(props.mode);
	emit('discard');
};

// Only the form: nothing is saved until Save
const reset = (): void => {
	kept.value = defaultActivityConfiguration(base.value.activity_mode);
	form.value = activityForm(kept.value);
	tried.value = false;
};

const onSave = async (): Promise<void> => {
	tried.value = true;

	if (Object.keys(errors.value).length > 0) {
		await nextTick();

		bodyEl.value?.querySelector<HTMLElement>('.el-form-item.is-error input')?.focus();

		return;
	}

	submitting.value = true;

	const mode = await props.save(base.value, activityConfiguration(form.value, kept.value));

	submitting.value = false;

	if (mode) {
		start(mode);
		saved.value = true;
	}
};

// The drawer's bar takes the title of the mode, with the arrows to the modes beside it. A phone has no room for them
const host = useAppBarHost();
let unregister: (() => void) | undefined;

onMounted((): void => {
	unregister = host?.register(() => ({
		title: text('editMode', { mode: text(`modes.${props.mode.activity_mode}`) }),
		subtitle: isPhone.value ? props.spaceName : text('appliedWhen', { space: props.spaceName }),
		icon: props.icon,
		left: null,
		actions: isPhone.value
			? []
			: [
					{
						icon: 'mdi:chevron-left',
						label: text('previous'),
						disabled: !props.hasPrevious || props.saving,
						handler: (): void => emit('step', -1),
					},
					{ icon: 'mdi:chevron-right', label: text('next'), disabled: !props.hasNext || props.saving, handler: (): void => emit('step', 1) },
				],
	}));
});

onBeforeUnmount((): void => unregister?.());

defineExpose({
	dirty,
});
</script>

<style scoped>
/* Three choices share the width of a phone, where a touch field's larger text would be cut */
.space-activity-mode-form__actions :deep(.el-segmented__item) {
	padding: 0 8px;
	font-size: 13px;
}

/* The cells are spaced by the grid, and a message takes a line of its own under its field */
.space-activity-mode-form__fields :deep(.el-form-item) {
	margin-bottom: 0;
}

.space-activity-mode-form__fields :deep(.el-form-item__error) {
	position: static;
	width: 100%;
	padding-top: 4px;
	font-size: 12.5px;
	line-height: 18px;
}
</style>
