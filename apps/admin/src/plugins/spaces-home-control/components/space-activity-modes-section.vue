<template>
	<div
		v-loading="loading"
		class="flex flex-col gap-3"
		data-testid="activity-modes"
	>
		<el-alert
			v-if="error && !visible"
			:title="text(LIST_ERRORS[error])"
			type="warning"
			:closable="false"
			show-icon
			data-testid="modes-error"
		>
			<el-button
				v-if="error === 'loadFailed'"
				size="small"
				class="mt-2"
				@click="load"
			>
				{{ text('refresh') }}
			</el-button>
		</el-alert>
		<p
			v-if="!canEdit"
			class="m-0 text-help"
		>
			{{ text('readOnly') }}
		</p>
		<ul
			v-if="configs.length"
			class="list-none m-0 p-0 border border-solid border-light rounded-lg overflow-hidden"
		>
			<li
				v-for="(mode, index) in configs"
				:key="mode.activity_mode"
				ref="rows"
				:class="[
					'space-activity-modes__row flex flex-wrap items-center gap-3 pl-2 pr-4 py-3',
					{
						'border-t border-t-solid border-light': index > 0,
						'space-activity-modes__row--open': visible && mode.activity_mode === openedMode,
						'bg-fill-light': mode.activity_mode === dragged,
						'space-activity-modes__row--before': index === target && target < draggedIndex,
						'space-activity-modes__row--after': index === target && target > draggedIndex,
					},
				]"
				:data-testid="`mode-${mode.activity_mode}`"
			>
				<!-- `aria-disabled` keeps the focus on the handle while a move is saved, so the arrow keys can go on -->
				<button
					v-if="canEdit"
					type="button"
					:title="text('reorder.hint')"
					:aria-label="text('reorder.handle', { mode: text(`modes.${mode.activity_mode}`), position: index + 1 })"
					:aria-disabled="busy || loading"
					class="space-activity-modes__handle flex items-center justify-center shrink-0 p-0 border-0 rounded bg-transparent text-muted cursor-grab"
					:data-testid="`move-${mode.activity_mode}`"
					@pointerdown="onDragStart($event, mode)"
					@pointermove="onDragMove"
					@pointerup="onDrop"
					@pointercancel="onDragEnd"
					@keydown.up.prevent="onMoveTo($event, mode, index - 1)"
					@keydown.down.prevent="onMoveTo($event, mode, index + 1)"
				>
					<icon
						icon="mdi:drag-vertical"
						width="18"
						height="18"
						aria-hidden="true"
					/>
				</button>
				<icon
					:icon="icons[mode.activity_mode]"
					width="20"
					height="20"
					:class="['shrink-0 text-secondary', { 'ml-2': !canEdit }]"
				/>
				<!-- On a phone the controls go below the text, which would be left a narrow column beside them -->
				<div class="flex flex-col flex-1 min-w-[70%] tp:min-w-0">
					<span class="flex flex-wrap items-center gap-x-2">
						<span class="text-card-title">{{ text(`modes.${mode.activity_mode}`) }}</span>
						<span
							v-if="blockedCount(mode) > 0"
							class="inline-flex items-center gap-1 text-caption text-warning!"
							:data-testid="`blocked-${mode.activity_mode}`"
						>
							<icon
								icon="mdi:alert-outline"
								width="13"
								height="13"
								aria-hidden="true"
							/>
							{{ t('spacesHomeControlPlugin.activityModes.blocked', { count: blockedCount(mode) }, blockedCount(mode)) }}
						</span>
					</span>
					<span class="text-help">{{ summary(mode) }}</span>
				</div>
				<status-tag
					:status="mode.activity_enabled ? 'ok' : 'info'"
					:label="text(mode.activity_enabled ? 'enabled' : 'disabled')"
					class="ml-auto"
				/>
				<el-switch
					:model-value="mode.activity_enabled"
					:disabled="!canEdit || busy || loading"
					:aria-label="`${text(`modes.${mode.activity_mode}`)}: ${text('enabled')}`"
					:data-testid="`toggle-${mode.activity_mode}`"
					@change="(enabled) => toggle(mode, enabled === true)"
				/>
				<el-button
					:disabled="busy || loading"
					:aria-label="`${text('edit')} ${text(`modes.${mode.activity_mode}`)}`"
					:data-testid="`edit-${mode.activity_mode}`"
					@click="edit(mode)"
				>
					{{ text('edit') }}
				</el-button>
			</li>
		</ul>
		<p
			v-if="!loading && !configs.length"
			class="m-0 text-help"
		>
			{{ text('missing') }}
		</p>
	</div>

	<el-drawer
		v-model="visible"
		:title="text('edit')"
		:show-close="false"
		:with-header="false"
		:size="isPhone ? '100%' : '520px'"
		destroy-on-close
		:before-close="(done) => leave().then((left) => left && done())"
		data-testid="mode-drawer"
	>
		<app-bar-scope @close="close">
			<space-activity-mode-form
				v-if="opened"
				ref="form"
				:key="opened.activity_mode"
				:mode="opened"
				:icon="icons[opened.activity_mode]"
				:space-name="props.spaceName"
				:devices="devices"
				:readiness="readiness(opened)"
				:editable="canEdit"
				:saving="busy"
				:error="error"
				:has-previous="openedIndex > 0"
				:has-next="openedIndex < configs.length - 1"
				:save="save"
				@close="close"
				@step="step"
				@discard="error = null"
			/>
		</app-bar-scope>
	</el-drawer>
</template>

<script setup lang="ts">
import { computed, nextTick, reactive, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElAlert, ElButton, ElDrawer, ElMessageBox, ElSwitch, vLoading } from 'element-plus';

import { Icon } from '@iconify/vue';
import { watchDebounced } from '@vueuse/core';

import { AppBarScope, StatusTag, useSizeClass } from '../../../common';
import { useSession } from '../../../modules/auth/composables/useSession';
import { useSpaceDevices, useSpacesRefreshSignals } from '../../../modules/spaces/composables';
import { SpaceType } from '../../../modules/spaces/spaces.constants';
import { UsersModuleUserRole } from '../../../openapi.constants';
import { blockedDomains } from '../composables/activityModes.form';
import { type ActivityConfig, type ActivityConfiguration, ActivityMode, useSpaceActivityModes } from '../composables/useSpaceActivityModes';
import { useSpaceMedia } from '../composables/useSpaceMedia';
import { useSpaceRoleTargets } from '../composables/useSpaceRoleTargets';

import type { ActivityDomainDevices } from './space-activity-mode-form.types';
import SpaceActivityModeForm from './space-activity-mode-form.vue';

defineOptions({
	name: 'SpaceActivityModesSection',
});

const props = defineProps<{ spaceId: string; spaceName: string; spaceType: SpaceType }>();

const { t } = useI18n();
const { isPhone } = useSizeClass();
const text = (key: string, params: Record<string, unknown> = {}) => t(`spacesHomeControlPlugin.activityModes.${key}`, params);

const { profile } = useSession();
const canEdit = computed(
	() =>
		// Another type of space has no modes; a draft made before the change is only shown until it is let go
		[SpaceType.ROOM, SpaceType.ZONE].includes(props.spaceType) &&
		(profile.value?.role === UsersModuleUserRole.owner || profile.value?.role === UsersModuleUserRole.admin)
);

const spaceId = computed<string>(() => props.spaceId);
const { configs, loading, busy, error, load, write, move, check, checkAll, readiness } = useSpaceActivityModes(spaceId);

const LIST_ERRORS = { loadFailed: 'loadFailed', saveFailed: 'listSaveFailed', conflict: 'listConflict' } as const;

const icons: Record<ActivityMode, string> = {
	work: 'mdi:briefcase-outline',
	relax: 'mdi:sofa-single-outline',
	sleep: 'mdi:bed-king-outline',
	entertainment: 'mdi:television-play',
	away: 'mdi:exit-run',
};

const summary = (mode: ActivityConfig): string => {
	const config = mode.activity_configuration;
	const parts: string[] = [];
	if (config.lighting.enabled)
		parts.push(
			`${text('lighting')}: ${text(`lightingModes.${config.lighting.mode}`)}${config.lighting.brightness === undefined ? '' : ` ${config.lighting.brightness} %`}`
		);
	if (config.climate.enabled) {
		const climate = config.climate;
		const value =
			climate.thermostat_preset !== undefined
				? text(`presets.${climate.thermostat_preset}`)
				: climate.setpoint !== undefined
					? `${text(`climateModes.${climate.mode}`)} ${climate.setpoint} °C`
					: climate.setpoint_delta !== undefined
						? `${text(`climateModes.${climate.mode}`)} ${climate.setpoint_delta > 0 ? '+' : ''}${climate.setpoint_delta} °C`
						: text('none');
		parts.push(`${text('climate')}: ${value}`);
	}
	if (config.covers.enabled) parts.push(`${text('covers')}: ${config.covers.position} %`);
	if (config.media.enabled) parts.push(`${text('media')}: ${text(`mediaActivities.${config.media.activity}`)}`);
	if (config.security.enabled) parts.push(text('security'));
	return parts.join(' · ') || text('noChanges');
};

const blockedCount = (mode: ActivityConfig): number => blockedDomains(readiness(mode) ?? [], mode.activity_configuration).length;

// What the domains of the space have, read when a mode is opened
const { states, load: loadTargets } = useSpaceRoleTargets(spaceId);
const { endpoints, endpointsError, fetchEndpoints } = useSpaceMedia(spaceId);
// The domains read at least once; until then a domain without devices is not told from one that is still being read
const read = reactive<Record<keyof ActivityDomainDevices, boolean>>({ lighting: false, climate: false, covers: false, media: false });

const readDevices = (): void => {
	for (const domain of ['lighting', 'climate', 'covers'] as const) {
		void loadTargets(domain).then(() => (read[domain] = true));
	}

	void fetchEndpoints().then(() => (read.media = true));
};

const devices = computed<ActivityDomainDevices>((): ActivityDomainDevices => {
	const targets = (domain: 'lighting' | 'climate' | 'covers'): string[] | null =>
		!read[domain] || states[domain].failed ? null : states[domain].targets.map((found) => found.deviceId);

	const climate = targets('climate');
	const lights = targets('lighting');
	// Modes leave hidden lights alone. With no other light, the check of the saved mode tells what is wrong
	const shownLights = states.lighting.targets.filter((light) => light.role !== 'hidden').length;

	return {
		lighting: lights?.length ? shownLights || null : (lights?.length ?? null),
		// A climate device is a target per role it can have
		climate: climate && new Set(climate).size,
		covers: targets('covers')?.length ?? null,
		media: !read.media || endpointsError.value !== null ? null : new Set(endpoints.value.map((endpoint) => endpoint.deviceId)).size,
	};
});

// One mode is open at a time
const visible = ref<boolean>(false);
const openedMode = ref<ActivityMode | null>(null);
const form = ref<InstanceType<typeof SpaceActivityModeForm> | null>(null);

const openedIndex = computed<number>(() => configs.value.findIndex((mode) => mode.activity_mode === openedMode.value));
const opened = computed<ActivityConfig | undefined>(() => configs.value[openedIndex.value]);

const hasUnsavedChanges = computed<boolean>(() => visible.value && form.value?.dirty === true);

const open = (mode: ActivityConfig): void => {
	error.value = null;
	openedMode.value = mode.activity_mode;
	visible.value = true;

	// The space may have changed since the list was read
	void check(mode.activity_mode);
};

const edit = (mode: ActivityConfig): void => {
	open(mode);
	readDevices();
};

/** Whether the open mode may be left, which asks first while it has unsaved changes. */
const leave = async (): Promise<boolean> => {
	if (busy.value) return false;
	if (!hasUnsavedChanges.value) return true;

	try {
		await ElMessageBox.confirm(t('spacesModule.texts.confirmDiscard'), t('spacesModule.headings.discard'), {
			confirmButtonText: t('spacesModule.buttons.yes.title'),
			cancelButtonText: t('spacesModule.buttons.no.title'),
			type: 'warning',
		});

		return true;
	} catch {
		return false;
	}
};

const close = async (): Promise<void> => {
	if (await leave()) visible.value = false;
};

const step = async (by: -1 | 1): Promise<void> => {
	const mode = configs.value[openedIndex.value + by];

	if (mode && (await leave())) open(mode);
};

// The last write or move, for the page to wait for before it is left
let submission: Promise<unknown> | null = null;

const save = (from: ActivityConfig, configuration: ActivityConfiguration): Promise<ActivityConfig | null> => {
	const saving = write(from.activity_mode, from.activity_revision, {
		enabled: from.activity_enabled,
		display_order: from.activity_order,
		configuration,
	});

	submission = saving;

	return saving;
};

const toggle = async (mode: ActivityConfig, enabled: boolean): Promise<void> => {
	if (!canEdit.value || busy.value || loading.value) return;

	submission = write(mode.activity_mode, mode.activity_revision, {
		enabled,
		display_order: mode.activity_order,
		configuration: mode.activity_configuration,
	});

	await submission;
};

// Reordering by the handle, with a mouse and by touch alike
const rows = ref<HTMLElement[]>([]);
const dragged = ref<ActivityMode | null>(null);
const target = ref<number>(-1);

const draggedIndex = computed<number>(() => configs.value.findIndex((mode) => mode.activity_mode === dragged.value));

const onDragStart = (event: PointerEvent, mode: ActivityConfig): void => {
	if (event.button !== 0 || busy.value || loading.value) return;

	(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);

	dragged.value = mode.activity_mode;
	target.value = draggedIndex.value;
};

const onDragMove = (event: PointerEvent): void => {
	if (dragged.value === null) return;

	// Not by the order of `rows`, which Vue doesn't promise to follow the list
	const bottoms = rows.value.map((row) => row.getBoundingClientRect().bottom).sort((a, b) => a - b);
	const index = bottoms.findIndex((bottom) => event.clientY < bottom);

	target.value = index === -1 ? bottoms.length - 1 : index;
};

const onDragEnd = (): void => {
	dragged.value = null;
	target.value = -1;
};

/** A move saves one mode after another, so leaving in the middle would keep only a part of the new order */
const moveTo = (mode: ActivityMode, to: number): void => {
	// A second move is refused while one is being saved, and must not take its place here
	if (!busy.value && !loading.value) submission = move(mode, to);
};

const onDrop = (): void => {
	if (dragged.value !== null && target.value !== -1) moveTo(dragged.value, target.value);

	onDragEnd();
};

const onMoveTo = async (event: KeyboardEvent, mode: ActivityConfig, to: number): Promise<void> => {
	const handle = event.currentTarget as HTMLElement;

	moveTo(mode.activity_mode, to);

	// A row that changes its place in the page loses the focus
	await nextTick();
	handle.focus();
};

// A device that joins or leaves the space, or gets another role in it, changes what the modes can do. The first devices to
// arrive are no change
const { devices: spaceDevices, firstLoadFinished: devicesLoaded } = useSpaceDevices(
	spaceId,
	computed(() => props.spaceType)
);

const { lightingSignal, climateSignal, coversSignal } = useSpacesRefreshSignals();

// Late enough to answer a series of changes, as from the wizard, with one round of checks
watchDebounced(
	(): [string | null, ...unknown[]] => [
		devicesLoaded.value ? spaceDevices.value.map((device) => device.id).join() : null,
		lightingSignal?.value,
		climateSignal?.value,
		coversSignal?.value,
	],
	(_, [before]): void => {
		if (before === null) return;

		void checkAll();
		if (visible.value) readDevices();
	},
	{ debounce: 1000 }
);

// What went wrong in the editor was about its draft
watch(visible, (): void => void (error.value = null));

watch(spaceId, (): void => {
	visible.value = false;
	openedMode.value = null;
	Object.assign(read, { lighting: false, climate: false, covers: false, media: false });
});

defineExpose({
	hasUnsavedChanges,
	waitForSave: (): Promise<unknown> => submission ?? Promise.resolve(),
});
</script>

<style scoped>
.space-activity-modes__handle {
	width: 24px;
	height: 32px;
	touch-action: none;
}

.space-activity-modes__handle[aria-disabled='true'] {
	cursor: default;
}

@media (pointer: coarse) {
	.space-activity-modes__handle {
		width: 40px;
		height: 40px;
	}
}

.space-activity-modes__row--open {
	background-color: var(--el-color-primary-light-9);
	box-shadow: inset 3px 0 0 var(--el-color-primary);
}

.space-activity-modes__row--before {
	box-shadow: inset 0 2px 0 var(--el-color-primary);
}

.space-activity-modes__row--after {
	box-shadow: inset 0 -2px 0 var(--el-color-primary);
}
</style>
