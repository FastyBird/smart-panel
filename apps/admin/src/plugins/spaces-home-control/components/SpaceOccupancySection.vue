<template>
	<div
		v-loading="loading || supplementalLoading"
		class="flex flex-col gap-4"
	>
		<p class="m-0 text-help">{{ text('description') }}</p>
		<div
			class="flex flex-wrap items-center gap-3"
			data-testid="occupancy-observed"
		>
			<span class="text-label">{{ text('status') }}</span>
			<status-tag
				:status="observedStatus"
				:label="text(observed)"
			/>
		</div>
		<el-alert
			v-if="state?.manual_override"
			:title="text('manual')"
			type="info"
			:closable="false"
			show-icon
		>
			<el-button
				v-if="canEdit"
				size="small"
				class="mt-2"
				:disabled="busy || loading || submitting || dirty || !configuration"
				:loading="submitting"
				data-testid="occupancy-resume"
				@click="resume"
			>
				{{ text('resume') }}
			</el-button>
		</el-alert>
		<el-alert
			v-if="error || supplementalError"
			:title="text(error ?? 'supplementalFailed')"
			type="warning"
			:closable="false"
			show-icon
		/>
		<template v-if="draft">
			<el-alert
				v-if="props.supported === false"
				:title="text('unsupportedSpace')"
				type="warning"
				:closable="false"
				show-icon
			/>
			<el-alert
				v-else-if="!canEdit"
				:title="text('readOnly')"
				type="info"
				:closable="false"
				show-icon
			/>
			<el-form
				label-position="top"
				:disabled="!canEdit || busy || loading || submitting"
				class="grid gap-x-4 tp:grid-cols-2"
			>
				<el-form-item
					:label="text('enabled')"
					class="tp:col-span-2"
				>
					<el-switch
						v-model="draft.enabled"
						data-testid="occupancy-enabled"
					/>
				</el-form-item>
				<el-form-item :label="text('timeout')">
					<el-input-number
						v-model="timeoutMinutes"
						:min="0.5"
						:max="1440"
						:step="0.5"
						data-testid="occupancy-timeout"
					/>
				</el-form-item>
				<el-form-item :label="text('maximumAge')">
					<el-input-number
						v-model="ageMinutes"
						:min="1"
						:max="1440"
						data-testid="occupancy-maximum-age"
					/>
				</el-form-item>
				<el-form-item :label="text('whenOccupied')">
					<el-select
						:model-value="draft.occupied_mode ?? ''"
						data-testid="occupancy-occupied-mode"
						@update:model-value="
							(value: string) => {
								if (draft) draft.occupied_mode = value === '' ? null : (value as ActivityMode);
							}
						"
					>
						<el-option
							value=""
							:label="text('restore')"
						/>
						<el-option
							v-for="mode in modes"
							:key="mode"
							:value="mode"
							:label="modeText(mode)"
						/>
					</el-select>
				</el-form-item>
				<el-form-item :label="text('whenVacant')">
					<el-select
						:model-value="draft.vacant_mode ?? ''"
						data-testid="occupancy-vacant-mode"
						@update:model-value="
							(value: string) => {
								if (draft) draft.vacant_mode = value === '' ? null : (value as ActivityMode);
							}
						"
					>
						<el-option
							value=""
							:label="text('noChange')"
						/>
						<el-option
							v-for="mode in modes"
							:key="mode"
							:value="mode"
							:label="modeText(mode)"
						/>
					</el-select>
				</el-form-item>
			</el-form>
			<div class="flex flex-col gap-2">
				<h3 class="m-0 text-card-title">{{ text('sensors') }}</h3>
				<el-checkbox-group
					v-model="draft.sensor_property_ids"
					:disabled="!canEdit || busy || loading || submitting"
					data-testid="occupancy-sensors"
				>
					<el-table
						:data="options"
						:aria-label="text('sensors')"
						:empty-text="text('noSensors')"
						row-key="property_id"
						class="border border-solid border-light rounded-lg"
					>
						<el-table-column width="52">
							<template #default="{ row }: { row: SensorOption }">
								<el-checkbox
									:value="row.property_id"
									:aria-label="`${text('select')} ${row.label}`"
								/>
							</template>
						</el-table-column>
						<el-table-column
							:label="text('sensor')"
							min-width="200"
						>
							<template #default="{ row }: { row: SensorOption }">
								{{ row.missing ? text('missingSensor') : row.label }}
								<span
									v-if="row.missing"
									class="block text-caption text-muted text-mono"
								>
									{{ row.property_id }}
								</span>
							</template>
						</el-table-column>
						<el-table-column
							:label="text('state')"
							min-width="140"
						>
							<template #default="{ row }: { row: SensorOption }">
								<status-tag
									v-if="row.missing"
									status="warn"
									:label="text('missing')"
								/>
								<status-tag
									v-else-if="draft.sensor_property_ids.includes(row.property_id)"
									status="ok"
									:label="text('selected')"
								/>
								<status-tag
									v-else
									status="info"
									:label="text('notSelected')"
								/>
							</template>
						</el-table-column>
					</el-table>
				</el-checkbox-group>
			</div>
			<el-alert
				v-if="!valid"
				:title="text('invalid')"
				type="warning"
				:closable="false"
				show-icon
			/>
			<el-alert
				v-if="dirty && configuration?.revision !== revision"
				:title="text('conflictHelp')"
				type="warning"
				:closable="false"
				show-icon
			/>
			<el-alert
				v-else-if="dirty"
				:title="text('unsaved')"
				type="info"
				:closable="false"
				show-icon
			/>
		</template>
	</div>
	<teleport
		:to="props.footerTarget ?? 'body'"
		:disabled="!props.footerTarget"
	>
		<div class="flex flex-wrap items-center gap-2">
			<el-button
				:disabled="busy || loading || submitting || supplementalLoading"
				data-testid="occupancy-refresh"
				@click="refresh"
			>
				<template #icon>
					<icon icon="mdi:refresh" />
				</template>
				{{ text('refresh') }}
			</el-button>
			<div class="flex-1" />
			<template v-if="draft">
				<el-button
					:disabled="busy || loading || submitting || !dirty || !configuration"
					data-testid="occupancy-discard"
					@click="discard"
				>
					{{ text('discard') }}
				</el-button>
				<el-button
					type="primary"
					:disabled="!canSave"
					:loading="busy"
					data-testid="occupancy-save"
					@click="submit"
				>
					{{ text('save') }}
				</el-button>
			</template>
		</div>
	</teleport>
</template>

<script setup lang="ts">
import { computed, onScopeDispose, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import {
	ElAlert,
	ElButton,
	ElCheckbox,
	ElCheckboxGroup,
	ElForm,
	ElFormItem,
	ElInputNumber,
	ElOption,
	ElSelect,
	ElSwitch,
	ElTable,
	ElTableColumn,
	vLoading,
} from 'element-plus';
import { cloneDeep, isEqual } from 'lodash';

import { Icon } from '@iconify/vue';

import { StatusTag, type StatusTagStatus, useBackend } from '../../../common';
import { useSession } from '../../../modules/auth/composables/useSession';
import type { components } from '../../../openapi';
import { UsersModuleUserRole } from '../../../openapi.constants';
import { ActivityMode } from '../composables/useSpaceActivityModes';
import { type OccupancyDraft, occupancyDraft, useSpaceOccupancy } from '../composables/useSpaceOccupancy';

// footerTarget: the hosting dialog's footer; the actions render there, or inline when there is none
const props = withDefaults(defineProps<{ spaceId: string; supported?: boolean; footerTarget?: HTMLElement | null }>(), {
	supported: true,
	footerTarget: null,
});
const { t } = useI18n();
const text = (key: string) => t(`spacesHomeControlPlugin.occupancy.${key}`);
const modeText = (mode: string) => t(`spacesHomeControlPlugin.activityModes.modes.${mode}`);
const { profile } = useSession();
const canEdit = computed(
	() => props.supported !== false && [UsersModuleUserRole.owner, UsersModuleUserRole.admin].includes(profile.value?.role as UsersModuleUserRole)
);
const { client } = useBackend();
const { configuration, loading, busy, error, load, save } = useSpaceOccupancy(computed(() => props.spaceId));
const draft = ref<OccupancyDraft | null>(null);
const baseline = ref<OccupancyDraft | null>(null);
const revision = ref(0);
const dirty = computed(() => !isEqual(draft.value, baseline.value));
const state = ref<components['schemas']['SpacesHomeControlPluginDataOccupancyState'] | null>(null);
const sensors = ref<components['schemas']['SpacesHomeControlPluginDataOccupancySensor'][]>([]);
const supplementalLoading = ref(false);
const supplementalError = ref(false);
let controller: AbortController | null = null;
let generation = 0;
let submission: Promise<void> | null = null;
const submitting = ref(false);
let disposed = false;
let resumeController: AbortController | null = null;
const modes = Object.values(ActivityMode);
type SensorOption = { property_id: string; label: string; missing: boolean };
const options = computed<SensorOption[]>(() => [
	...sensors.value.map((sensor) => ({ property_id: sensor.property_id, label: sensor.label, missing: false })),
	...(draft.value?.sensor_property_ids ?? [])
		.filter((id) => !sensors.value.some((sensor) => sensor.property_id === id))
		.map((id) => ({ property_id: id, label: id, missing: true })),
]);
const observed = computed(() => (props.supported !== false && state.value?.running ? (state.value.status ?? 'unknown') : 'unknown'));
const observedStatus = computed<StatusTagStatus>(() => (observed.value === 'occupied' ? 'ok' : observed.value === 'vacant' ? 'info' : 'warn'));
const timeoutMinutes = computed({
	get: () => (draft.value?.vacancy_timeout_seconds ?? 900) / 60,
	set: (value: number | undefined) => {
		if (draft.value && value !== undefined) draft.value.vacancy_timeout_seconds = Math.round(value * 60);
	},
});
const ageMinutes = computed({
	get: () => (draft.value?.maximum_age_seconds ?? 3600) / 60,
	set: (value: number | undefined) => {
		if (draft.value && value !== undefined) draft.value.maximum_age_seconds = Math.round(value * 60);
	},
});
const valid = computed(
	() =>
		!!draft.value &&
		(!draft.value.enabled || draft.value.sensor_property_ids.length > 0) &&
		draft.value.sensor_property_ids.length <= 32 &&
		draft.value.maximum_age_seconds > draft.value.vacancy_timeout_seconds
);
const canSave = computed(
	() =>
		canEdit.value &&
		!submitting.value &&
		dirty.value &&
		valid.value &&
		!busy.value &&
		!loading.value &&
		configuration.value?.revision === revision.value &&
		!['conflict', 'loadFailed', 'saveUnconfirmed'].includes(error.value ?? '')
);
const reset = () => {
	if (configuration.value) {
		draft.value = occupancyDraft(configuration.value);
		baseline.value = cloneDeep(draft.value);
		revision.value = configuration.value.revision;
	}
};
watch(
	configuration,
	() => {
		if (!dirty.value) reset();
	},
	{ immediate: true }
);
const supplemental = async () => {
	if (disposed) return;
	controller?.abort();
	const current = new AbortController();
	controller = current;
	const token = ++generation;
	const id = props.spaceId;
	supplementalLoading.value = true;
	supplementalError.value = false;
	const timeout = setTimeout(() => current.abort(), 10_000);
	try {
		const [available, observed] = await Promise.allSettled([
			client.GET('/modules/spaces/spaces/{id}/occupancy/sensors', { params: { path: { id } }, signal: current.signal }),
			client.GET('/modules/spaces/spaces/{id}/occupancy/state', { params: { path: { id } }, signal: current.signal }),
		]);
		if (token !== generation || id !== props.spaceId) return;
		const sensorData = available.status === 'fulfilled' ? available.value.data?.data : undefined;
		const stateData = observed.status === 'fulfilled' ? observed.value.data?.data : undefined;
		sensors.value = sensorData ?? [];
		state.value = stateData?.space_id === id ? stateData : null;
		supplementalError.value = !sensorData || !state.value;
	} catch {
		if (token === generation) {
			supplementalError.value = true;
			state.value = null;
		}
	} finally {
		clearTimeout(timeout);
		if (token === generation) supplementalLoading.value = false;
	}
};
const refresh = async () => {
	if (disposed) return;
	await Promise.all([load(), supplemental()]);
};
watch(
	() => props.spaceId,
	() => {
		resumeController?.abort();
		draft.value = null;
		baseline.value = null;
		revision.value = 0;
		state.value = null;
		sensors.value = [];
		if (configuration.value?.space_id === props.spaceId) reset();
		void supplemental();
	},
	{ immediate: true }
);
const discard = () => {
	if (configuration.value) {
		reset();
		error.value = null;
	}
};
const submit = () => {
	if (!canSave.value || !draft.value || submission) return;
	submitting.value = true;
	submission = (async () => {
		if (await save(revision.value, draft.value!)) reset();
		await supplemental();
	})().finally(() => {
		submission = null;
		submitting.value = false;
	});
	return submission;
};
const resume = () => {
	if (!canEdit.value || !configuration.value || submission || busy.value || loading.value || dirty.value) return;
	const id = props.spaceId;
	const expected = configuration.value.revision;
	let outcomeError: 'conflict' | 'saveUnconfirmed' | null = null;
	submitting.value = true;
	submission = (async () => {
		const abort = new AbortController();
		resumeController = abort;
		const timeout = setTimeout(() => abort.abort(), 10_000);
		try {
			const result = await client.POST('/modules/spaces/spaces/{id}/occupancy/resume', {
				params: { path: { id } },
				body: { data: { expected_revision: expected } },
				signal: abort.signal,
			});
			if (result.response.status === 409) outcomeError = 'conflict';
			else if (result.error) throw new Error('resumeFailed');
		} catch {
			outcomeError = 'saveUnconfirmed';
			if (!disposed && props.spaceId === id) error.value = 'saveUnconfirmed';
		} finally {
			clearTimeout(timeout);
			if (resumeController === abort) resumeController = null;
		}
		if (!disposed && props.spaceId === id) {
			await refresh();
			// A GET can precede the original POST's late commit; it cannot confirm that response.
			if (outcomeError && !disposed && props.spaceId === id) error.value = outcomeError;
		}
	})().finally(() => {
		submission = null;
		submitting.value = false;
	});
	return submission;
};
defineExpose({ hasUnsavedChanges: dirty, waitForSave: () => submission ?? Promise.resolve(), discard: () => discard() });
onScopeDispose(() => {
	disposed = true;
	generation++;
	controller?.abort();
	resumeController?.abort();
});
</script>
