<template>
	<div
		v-loading="loading"
		class="flex flex-col gap-4"
	>
		<p class="m-0 text-help">{{ text('description') }}</p>
		<el-alert
			v-if="error"
			:title="text(error)"
			type="warning"
			:closable="false"
			show-icon
		>
			<el-button
				v-if="error === 'loadFailed' || error === 'conflict' || error === 'saveUnconfirmed'"
				size="small"
				class="mt-2"
				:disabled="busy || loading"
				data-testid="schedule-refresh"
				@click="load"
			>
				{{ text('refresh') }}
			</el-button>
		</el-alert>
		<template v-if="draft">
			<el-alert
				v-if="!canEdit"
				:title="text('readOnly')"
				type="info"
				:closable="false"
				show-icon
			/>
			<el-form
				label-position="top"
				:disabled="!canEdit || busy || loading"
				class="grid gap-x-4 tp:grid-cols-2"
			>
				<el-form-item :label="text('enabled')">
					<el-switch
						v-model="draft.enabled"
						data-testid="schedule-enabled"
						:aria-label="text('enabled')"
					/>
				</el-form-item>
				<el-form-item :label="text('timezone')">
					<el-select
						:model-value="draft.timezone ?? ''"
						filterable
						allow-create
						default-first-option
						data-testid="schedule-timezone"
						@update:model-value="
							(value: string) => {
								if (draft) draft.timezone = value || null;
							}
						"
					>
						<el-option
							value=""
							:label="text('houseTimezone')"
						/>
						<el-option
							v-for="zone in timezones"
							:key="zone"
							:value="zone"
							:label="zone"
						/>
					</el-select>
				</el-form-item>
			</el-form>
			<el-table
				:data="rows"
				:aria-label="text('weeklyView')"
				:empty-text="text('empty')"
				row-key="id"
				class="border border-solid border-light rounded-lg"
				data-testid="schedule-table"
			>
				<el-table-column
					:label="text('time')"
					width="100"
				>
					<template #default="{ row }: { row: ScheduleEntry }">
						<span class="text-mono">{{ row.time }}</span>
					</template>
				</el-table-column>
				<el-table-column
					:label="text('mode')"
					min-width="140"
				>
					<template #default="{ row }: { row: ScheduleEntry }">
						{{ modeText(row.mode) }}
					</template>
				</el-table-column>
				<el-table-column
					:label="text('daysLabel')"
					min-width="180"
				>
					<template #default="{ row }: { row: ScheduleEntry }">
						{{ daysText(row.days_of_week) }}
					</template>
				</el-table-column>
				<el-table-column
					:label="text('state')"
					min-width="150"
				>
					<template #default="{ row }: { row: ScheduleEntry }">
						<status-tag
							v-if="overlapping.has(row.id)"
							status="warn"
							:label="text('overlap')"
						/>
						<status-tag
							v-else
							:status="row.enabled ? 'ok' : 'info'"
							:label="text(row.enabled ? 'entryActive' : 'entryDisabled')"
						/>
					</template>
				</el-table-column>
				<el-table-column
					width="64"
					align="right"
				>
					<template #default="{ row }: { row: ScheduleEntry }">
						<el-tooltip :content="text('editEntry')">
							<el-button
								:disabled="!canEdit || busy || loading"
								:aria-label="`${text('editEntry')}: ${row.time} ${modeText(row.mode)}`"
								link
								data-testid="schedule-entry-edit"
								@click="edit(row)"
							>
								<template #icon>
									<icon icon="mdi:pencil-outline" />
								</template>
							</el-button>
						</el-tooltip>
					</template>
				</el-table-column>
			</el-table>
			<el-alert
				v-if="!valid"
				:title="text('invalid')"
				type="warning"
				:closable="false"
				show-icon
			/>
			<el-alert
				v-if="error === 'conflict' || (dirty && configuration?.revision !== revision)"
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
			<p class="m-0 text-help">{{ text('clockPolicy') }}</p>
		</template>
	</div>
	<teleport
		:to="props.footerTarget ?? 'body'"
		:disabled="!props.footerTarget"
	>
		<div
			v-if="draft"
			class="flex flex-wrap items-center gap-2"
		>
			<el-button
				:disabled="!canEdit || busy || loading || draft.entries.length >= 64"
				data-testid="schedule-add"
				@click="add"
			>
				<template #icon>
					<icon icon="mdi:plus" />
				</template>
				{{ text('add') }}
			</el-button>
			<div class="flex-1" />
			<el-button
				:disabled="busy || loading || !dirty || !configuration"
				data-testid="schedule-discard"
				@click="discard"
			>
				{{ text('discard') }}
			</el-button>
			<el-button
				type="primary"
				:disabled="!canSave"
				:loading="busy"
				data-testid="schedule-save"
				@click="submit"
			>
				{{ text('save') }}
			</el-button>
		</div>
	</teleport>
	<el-dialog
		v-model="editing"
		:title="text('editEntry')"
		width="min(600px, 94vw)"
		:close-on-click-modal="false"
		destroy-on-close
	>
		<el-form
			v-if="entry"
			label-position="top"
			:disabled="!canEdit || busy"
		>
			<el-form-item :label="text('mode')">
				<el-select
					v-model="entry.mode"
					data-testid="schedule-entry-mode"
				>
					<el-option
						v-for="mode in modes"
						:key="mode"
						:value="mode"
						:label="modeText(mode)"
					/>
				</el-select>
			</el-form-item>
			<el-form-item :label="text('time')">
				<el-input
					v-model="entry.time"
					type="time"
					data-testid="schedule-entry-time"
				/>
			</el-form-item>
			<el-form-item :label="text('pattern')">
				<el-select
					:model-value="pattern"
					data-testid="schedule-pattern"
					@update:model-value="setPattern"
				>
					<el-option
						v-for="value in ['daily', 'weekdays', 'weekend', 'custom']"
						:key="value"
						:value="value"
						:label="text(`patterns.${value}`)"
					/>
				</el-select>
			</el-form-item>
			<el-form-item :label="text('daysLabel')">
				<el-checkbox-group
					v-model="entry.days_of_week"
					class="flex! flex-wrap gap-y-1"
					data-testid="schedule-entry-days"
				>
					<el-checkbox-button
						v-for="day in weekdays"
						:key="day"
						:value="day"
					>
						{{ text(`days.${day}`) }}
					</el-checkbox-button>
				</el-checkbox-group>
			</el-form-item>
			<el-form-item :label="text('entryEnabled')"><el-switch v-model="entry.enabled" /></el-form-item>
		</el-form>
		<template #footer>
			<div class="flex flex-wrap items-center gap-2">
				<el-button
					v-if="entry && draft?.entries.some((item) => item.id === entry?.id)"
					type="danger"
					plain
					data-testid="schedule-entry-delete"
					:disabled="!canEdit || busy"
					@click="remove"
				>
					{{ text('remove') }}
				</el-button>
				<div class="flex-1" />
				<el-button @click="editing = false">{{ text('cancel') }}</el-button>
				<el-button
					type="primary"
					data-testid="schedule-entry-apply"
					:disabled="!entryValid || !canEdit || busy"
					@click="apply"
				>
					{{ text('apply') }}
				</el-button>
			</div>
		</template>
	</el-dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import {
	ElAlert,
	ElButton,
	ElCheckboxButton,
	ElCheckboxGroup,
	ElDialog,
	ElForm,
	ElFormItem,
	ElInput,
	ElOption,
	ElSelect,
	ElSwitch,
	ElTable,
	ElTableColumn,
	ElTooltip,
	vLoading,
} from 'element-plus';
import { cloneDeep, isEqual } from 'lodash';
import { v4 as uuid } from 'uuid';

import { Icon } from '@iconify/vue';

import { StatusTag } from '../../../common';
import { useSession } from '../../../modules/auth/composables/useSession';
import { UsersModuleUserRole } from '../../../openapi.constants';
import { ActivityMode } from '../composables/useSpaceActivityModes';
import { type ScheduleDraft, type ScheduleEntry, scheduleDraft, useSpaceModeSchedule } from '../composables/useSpaceModeSchedule';

// footerTarget: the hosting dialog's footer; the actions render there, or inline when there is none
const props = defineProps<{ spaceId: string; footerTarget?: HTMLElement | null }>();
const { t } = useI18n();
const text = (key: string) => t(`spacesHomeControlPlugin.schedules.${key}`);
const modeText = (mode: string) => t(`spacesHomeControlPlugin.activityModes.modes.${mode}`);
const { profile } = useSession();
const canEdit = computed(() => profile.value?.role === UsersModuleUserRole.owner || profile.value?.role === UsersModuleUserRole.admin);
const { configuration, loading, busy, error, load, save } = useSpaceModeSchedule(computed(() => props.spaceId));
const draft = ref<ScheduleDraft | null>(null);
const baseline = ref<ScheduleDraft | null>(null);
const revision = ref(0);
const dirty = computed(() => JSON.stringify(draft.value) !== JSON.stringify(baseline.value));
const modes = Object.values(ActivityMode) as ScheduleEntry['mode'][];
const weekdays = [1, 2, 3, 4, 5, 6, 0];
const timezones = [...new Set(['UTC', ...(typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [])])];
const editing = ref(false);
const entry = ref<ScheduleEntry | null>(null);
const entryValid = computed(() => !!entry.value && /^([01]\d|2[0-3]):[0-5]\d$/.test(entry.value.time) && entry.value.days_of_week.length > 0);
// Enabled entries that share a day and time with another enabled entry; saving is blocked until they differ
const overlapping = computed(() => {
	const seen = new Map<string, string>();
	const ids = new Set<string>();
	for (const item of draft.value?.entries ?? []) {
		if (!item.enabled) continue;
		for (const day of item.days_of_week) {
			const key = `${day}|${item.time}`;
			const other = seen.get(key);
			if (other !== undefined) {
				ids.add(other);
				ids.add(item.id);
			} else seen.set(key, item.id);
		}
	}
	return ids;
});
const valid = computed(() => {
	if (!draft.value) return false;
	if (draft.value.timezone && /^[+-]/.test(draft.value.timezone)) return false;
	try {
		new Intl.DateTimeFormat('en', { timeZone: draft.value.timezone ?? 'UTC' }).format();
	} catch {
		return false;
	}
	return overlapping.value.size === 0;
});
let submission: Promise<void> | null = null;
defineExpose({
	hasUnsavedChanges: computed(
		() =>
			dirty.value ||
			(editing.value &&
				!!entry.value &&
				!isEqual(
					entry.value,
					draft.value?.entries.find((item) => item.id === entry.value?.id)
				))
	),
	waitForSave: () => submission ?? Promise.resolve(),
	discard: () => discard(),
});
const canSave = computed(
	() =>
		configuration.value?.revision === revision.value &&
		canEdit.value &&
		dirty.value &&
		valid.value &&
		!loading.value &&
		!busy.value &&
		error.value !== 'saveUnconfirmed' &&
		error.value !== 'conflict' &&
		error.value !== 'loadFailed'
);
const reset = () => {
	if (!configuration.value) return;
	draft.value = scheduleDraft(configuration.value);
	baseline.value = cloneDeep(draft.value);
	revision.value = configuration.value.revision;
};
watch(
	configuration,
	() => {
		if (!dirty.value) reset();
	},
	{ immediate: true }
);
watch(
	() => props.spaceId,
	() => {
		draft.value = null;
		baseline.value = null;
		revision.value = 0;
		editing.value = false;
		entry.value = null;
	}
);
const discard = () => {
	if (!configuration.value) return;
	reset();
	error.value = null;
};
const rows = computed(() => [...(draft.value?.entries ?? [])].sort((a, b) => a.time.localeCompare(b.time) || a.mode.localeCompare(b.mode)));
const patternOf = (days: number[]) => {
	const key = [...days].sort().join(',');
	return key === '0,1,2,3,4,5,6' ? 'daily' : key === '1,2,3,4,5' ? 'weekdays' : key === '0,6' ? 'weekend' : 'custom';
};
const daysText = (days: number[]) => {
	const value = patternOf(days);
	if (value !== 'custom') return text(`patterns.${value}`);
	return weekdays
		.filter((day) => days.includes(day))
		.map((day) => text(`days.${day}`))
		.join(', ');
};
const add = () => {
	entry.value = { id: uuid(), mode: modes[0]!, time: '08:00', days_of_week: [1, 2, 3, 4, 5], enabled: true };
	editing.value = true;
};
const edit = (item: ScheduleEntry) => {
	entry.value = cloneDeep(item);
	editing.value = true;
};
const pattern = computed(() => patternOf(entry.value?.days_of_week ?? []));
const setPattern = (value: string) => {
	if (!entry.value || value === 'custom') return;
	entry.value.days_of_week = value === 'daily' ? [0, 1, 2, 3, 4, 5, 6] : value === 'weekdays' ? [1, 2, 3, 4, 5] : [0, 6];
};
const apply = () => {
	if (!entry.value || !draft.value || !entryValid.value || !canEdit.value) return;
	const index = draft.value.entries.findIndex((item) => item.id === entry.value?.id);
	if (index < 0) draft.value.entries.push(cloneDeep(entry.value));
	else draft.value.entries[index] = cloneDeep(entry.value);
	editing.value = false;
};
const remove = () => {
	if (draft.value && entry.value && canEdit.value) draft.value.entries = draft.value.entries.filter((item) => item.id !== entry.value?.id);
	editing.value = false;
};
const submit = () => {
	if (!draft.value || !canSave.value || submission) return;
	const value = draft.value;
	submission = (async () => {
		const row = await save(revision.value, value);
		if (row) reset();
	})().finally(() => {
		submission = null;
	});
	return submission;
};
</script>
