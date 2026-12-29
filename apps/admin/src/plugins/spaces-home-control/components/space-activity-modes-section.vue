<template>
	<div
		v-loading="loading"
		class="flex flex-col gap-3"
		data-testid="activity-modes"
	>
		<el-alert
			v-if="error && !visible"
			:title="text(error)"
			type="warning"
			:closable="false"
			show-icon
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
			class="list-none m-0 p-0 border border-solid border-light rounded-lg"
		>
			<li
				v-for="(mode, index) in configs"
				:key="mode.activity_mode"
				:class="['flex flex-wrap items-center gap-3 px-4 py-3', { 'border-t border-t-solid border-light': index > 0 }]"
			>
				<icon
					:icon="icons[mode.activity_mode]"
					width="20"
					height="20"
					class="shrink-0 text-secondary"
				/>
				<!-- On a phone the controls go below the text, which would be left a narrow column beside them -->
				<div class="flex flex-col flex-1 min-w-[70%] tp:min-w-0">
					<span class="text-card-title">{{ text(`modes.${mode.activity_mode}`) }}</span>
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
	<el-dialog
		v-model="visible"
		:title="text('editTitle')"
		width="min(640px, 94vw)"
		destroy-on-close
		:close-on-click-modal="false"
		:before-close="close"
	>
		<div class="flex flex-col gap-3">
			<el-alert
				v-if="error && error !== 'conflict'"
				:title="text(error)"
				type="error"
				:closable="false"
				show-icon
			/>
			<el-alert
				v-if="error === 'conflict'"
				:title="text('conflict')"
				type="warning"
				:closable="false"
				show-icon
			>
				<p class="m-0">{{ text('conflictReview') }}</p>
				<el-button
					size="small"
					class="mt-2"
					data-testid="discard"
					@click="discard"
				>
					{{ text('discard') }}
				</el-button>
			</el-alert>
			<el-collapse
				:model-value="selected?.activity_mode ?? ''"
				accordion
				:before-collapse="confirmSwitch"
				data-testid="modes-accordion"
				@update:model-value="openMode"
			>
				<el-collapse-item
					v-for="mode in configs"
					:key="mode.activity_mode"
					:name="mode.activity_mode"
					:data-testid="`panel-${mode.activity_mode}`"
				>
					<template #title>
						<div class="flex items-center gap-3 flex-1 min-w-0 pr-2">
							<icon
								:icon="icons[mode.activity_mode]"
								width="20"
								height="20"
								class="shrink-0 text-secondary"
							/>
							<span class="text-card-title flex-1 min-w-0 text-left">{{ text(`modes.${mode.activity_mode}`) }}</span>
							<status-tag
								:status="mode.activity_enabled ? 'ok' : 'info'"
								:label="text(mode.activity_enabled ? 'enabled' : 'disabled')"
							/>
						</div>
					</template>
					<template v-if="draft && selected?.activity_mode === mode.activity_mode">
						<el-form
							label-position="top"
							:disabled="!canEdit || busy || previewing"
						>
							<el-form-item :label="text('enabled')">
								<el-switch
									v-model="draft.enabled"
									data-testid="mode-enabled"
								/>
							</el-form-item>
							<el-form-item :label="text('order')">
								<el-input-number
									v-model="draft.display_order"
									:min="0"
									:max="1000"
									:precision="0"
									data-testid="mode-order"
								/>
								<p class="w-full m-0 text-help">{{ text('orderHelp') }}</p>
							</el-form-item>
							<fieldset
								v-for="domain in domains"
								:key="domain"
								class="m-0 mb-3 p-4 border border-solid border-light rounded-lg min-w-0"
							>
								<legend class="px-1 text-label">{{ text(domain) }}</legend>
								<el-form-item :label="text(domain)">
									<el-select
										v-model="draft.configuration[domain].enabled"
										:data-testid="`${domain}-enabled`"
									>
										<el-option
											:value="false"
											:label="text('leaveUnchanged')"
										/>
										<el-option
											:value="true"
											:label="text('apply')"
										/>
									</el-select>
								</el-form-item>
								<template v-if="draft.configuration[domain].enabled">
									<template v-if="domain === 'lighting'">
										<el-form-item :label="text('lightingMode')">
											<el-select
												v-model="draft.configuration.lighting.mode"
												@change="lightingChanged"
											>
												<el-option
													v-for="value in LightingMode"
													:key="value"
													:value="value"
													:label="text(`lightingModes.${value}`)"
												/>
											</el-select>
										</el-form-item>
										<el-form-item
											v-if="draft.configuration.lighting.mode !== LightingMode.off"
											:label="text('brightness')"
										>
											<el-input-number
												:model-value="draft.configuration.lighting.brightness"
												:min="0"
												:max="100"
												:precision="0"
												:placeholder="text('defaultBrightness')"
												@update:model-value="brightnessChanged"
											/>
										</el-form-item>
									</template>
									<template v-if="domain === 'climate'">
										<el-alert
											:title="text('climateAutomation')"
											type="info"
											:closable="false"
											class="mb-3"
										/>
										<el-form-item :label="text('climateKind')">
											<el-select
												:model-value="climateKind"
												data-testid="climate-kind"
												@update:model-value="setClimateKind"
											>
												<el-option
													v-for="value in climateKinds"
													:key="value"
													:value="value"
													:label="text(`climateKinds.${value}`)"
												/>
											</el-select>
										</el-form-item>
										<el-form-item
											v-if="climateKind === 'preset'"
											:label="text('preset')"
										>
											<el-select
												v-model="draft.configuration.climate.thermostat_preset"
												data-testid="thermostat-preset"
											>
												<el-option
													v-for="value in Preset"
													:key="value"
													:value="value"
													:label="text(`presets.${value}`)"
												/>
											</el-select>
										</el-form-item>
										<template v-if="climateKind === 'setpoint' || climateKind === 'delta'">
											<el-form-item :label="text('climateMode')">
												<el-select v-model="draft.configuration.climate.mode">
													<el-option
														v-for="value in [ClimateMode.heat, ClimateMode.cool]"
														:key="value"
														:value="value"
														:label="text(`climateModes.${value}`)"
													/>
												</el-select>
											</el-form-item>
											<el-form-item :label="text(climateKind)">
												<el-input-number
													v-if="climateKind === 'setpoint'"
													v-model="draft.configuration.climate.setpoint"
													:precision="1"
													:step="0.5"
												/>
												<el-input-number
													v-else
													v-model="draft.configuration.climate.setpoint_delta"
													:precision="1"
													:step="0.5"
												/>
											</el-form-item>
										</template>
									</template>
									<el-form-item
										v-if="domain === 'covers'"
										:label="text('position')"
									>
										<el-input-number
											v-model="draft.configuration.covers.position"
											:min="0"
											:max="100"
											:precision="0"
										/>
									</el-form-item>
									<el-form-item
										v-if="domain === 'media'"
										:label="text('mediaActivity')"
									>
										<el-select v-model="draft.configuration.media.activity">
											<el-option
												v-for="value in MediaActivity"
												:key="value"
												:value="value"
												:label="text(`mediaActivities.${value}`)"
											/>
										</el-select>
									</el-form-item>
									<el-alert
										v-if="domain === 'security'"
										:title="text('securityUnsupported')"
										type="warning"
										:closable="false"
									/>
								</template>
							</fieldset>
						</el-form>
						<el-alert
							v-if="!valid"
							:title="text('invalid')"
							type="warning"
							:closable="false"
							show-icon
						/>
						<p
							v-if="previewHint"
							class="m-0 mt-2 text-help"
							data-testid="preview-hint"
						>
							{{ text(previewHint) }}
						</p>
					</template>
				</el-collapse-item>
			</el-collapse>
		</div>
		<template #footer>
			<div class="flex flex-wrap items-center gap-2">
				<el-button
					:disabled="!canPreview"
					:loading="previewing"
					data-testid="preview"
					@click="showPreview"
				>
					<template #icon>
						<icon icon="mdi:eye-outline" />
					</template>
					{{ text('preview') }}
				</el-button>
				<div class="flex-1" />
				<el-button
					:disabled="busy"
					@click="visible = false"
				>
					{{ text('cancel') }}
				</el-button>
				<el-button
					:disabled="!draft || !canEdit || busy || previewing || error === 'conflict'"
					data-testid="reset"
					@click="reset"
				>
					{{ text('reset') }}
				</el-button>
				<el-button
					type="primary"
					:disabled="!draft || !canEdit || !valid || !dirty || busy || previewing || error === 'conflict'"
					:loading="busy"
					data-testid="save"
					@click="save"
				>
					{{ text('save') }}
				</el-button>
			</div>
		</template>
	</el-dialog>
	<el-dialog
		v-model="previewVisible"
		:title="previewTitle"
		width="min(560px, 94vw)"
		destroy-on-close
		data-testid="preview-dialog"
	>
		<div
			v-loading="previewing"
			class="flex flex-col gap-3 min-h-16"
		>
			<el-alert
				v-if="previewError"
				:title="text('loadFailed')"
				type="error"
				:closable="false"
				show-icon
			/>
			<p
				v-if="previewResults && !previewResults.length"
				class="m-0 text-help"
			>
				{{ text('noChanges') }}
			</p>
			<section
				v-for="result in previewResults ?? []"
				:key="result.domain"
				class="flex flex-col gap-2 p-4 border border-solid border-light rounded-lg"
				data-testid="domain-result"
			>
				<div class="flex items-center gap-3">
					<h3 class="m-0 flex-1 text-card-title">{{ text(result.domain) }}</h3>
					<status-tag
						:status="previewStatus(result.status)"
						:label="text(`statuses.${result.status}`)"
					/>
				</div>
				<el-alert
					v-if="previewMessage(result)"
					:title="previewMessage(result)"
					:type="result.status === 'failed' ? 'error' : 'warning'"
					:closable="false"
					show-icon
				/>
			</section>
		</div>
		<template #footer>
			<el-button @click="previewVisible = false">{{ text('close') }}</el-button>
		</template>
	</el-dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import {
	type CollapseModelValue,
	ElAlert,
	ElButton,
	ElCollapse,
	ElCollapseItem,
	ElDialog,
	ElForm,
	ElFormItem,
	ElInputNumber,
	ElMessageBox,
	ElOption,
	ElSelect,
	ElSwitch,
	vLoading,
} from 'element-plus';

import { Icon } from '@iconify/vue';

import { StatusTag, type StatusTagStatus } from '../../../common';
import { useSession } from '../../../modules/auth/composables/useSession';
import { UsersModuleUserRole } from '../../../openapi.constants';
import { ActivityDraftSchema, ClimateMode, LightingMode, MediaActivity, Preset } from '../composables/activityModes.schemas';
import {
	type ActivityConfig,
	type ActivityDraft,
	ActivityMode,
	type ActivityPreview,
	activityDraft,
	useSpaceActivityModes,
} from '../composables/useSpaceActivityModes';

const props = defineProps<{ spaceId: string }>();
const { t } = useI18n();
const text = (key: string) => t(`spacesHomeControlPlugin.activityModes.${key}`);
const { profile } = useSession();
const canEdit = computed(() => profile.value?.role === UsersModuleUserRole.owner || profile.value?.role === UsersModuleUserRole.admin);
const { configs, loading, busy, error, load, write, preview } = useSpaceActivityModes(computed(() => props.spaceId));
const visible = ref(false);
const selected = ref<ActivityConfig | null>(null);
const draft = ref<ActivityDraft | null>(null);
const previewResults = ref<ActivityPreview | null>(null);
const previewing = ref(false);
const previewError = ref(false);
const previewVisible = ref(false);
let previewGeneration = 0;
const domains = ['lighting', 'climate', 'covers', 'media', 'security'] as const;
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
	if (config.security.enabled) parts.push(text('securityUnsupported'));
	return parts.join(' · ') || text('noChanges');
};
const dirty = computed(() => !!draft.value && !!selected.value && JSON.stringify(draft.value) !== JSON.stringify(activityDraft(selected.value)));
const valid = computed(() => ActivityDraftSchema.safeParse(draft.value).success);
const canPreview = computed(
	() => selected.value?.activity_enabled === true && !dirty.value && !busy.value && !previewing.value && error.value !== 'conflict'
);
const climateKinds = ['none', 'preset', 'setpoint', 'delta'] as const;
const climateInputKind = ref('none');
const climateKind = computed(() => climateInputKind.value);
const setClimateKind = (kind: string) => {
	if (!draft.value) return;
	// Choosing an input type does not invent a preset or a numeric intent.
	draft.value.configuration.climate = { enabled: draft.value.configuration.climate.enabled };
	climateInputKind.value = kind;
};

const selectDraft = (row: ActivityConfig) => {
	selected.value = row;
	draft.value = activityDraft(row);
	const climate = draft.value.configuration.climate;
	climateInputKind.value =
		climate.thermostat_preset !== undefined
			? 'preset'
			: climate.setpoint !== undefined
				? 'setpoint'
				: climate.setpoint_delta !== undefined
					? 'delta'
					: 'none';
	error.value = null;
};
const edit = (row: ActivityConfig) => {
	selectDraft(row);
	visible.value = true;
};
const clearSelection = () => {
	selected.value = null;
	draft.value = null;
	error.value = null;
};
// One mode is open at a time and the draft belongs to it, so leaving unsaved changes asks first.
const confirmSwitch = async (): Promise<boolean> => {
	if (busy.value || previewing.value) return false;
	if (!dirty.value) return true;
	try {
		await ElMessageBox.confirm(text('switchConfirm'), text('switchTitle'), {
			confirmButtonText: text('discard'),
			cancelButtonText: text('cancel'),
			type: 'warning',
		});
		return true;
	} catch {
		return false;
	}
};
const openMode = (name: CollapseModelValue) => {
	const mode = Array.isArray(name) ? name[0] : name;
	if (mode === selected.value?.activity_mode) return;
	const row = configs.value.find((config) => config.activity_mode === mode);
	if (row) selectDraft(row);
	else clearSelection();
};
const previewHint = computed(() => {
	if (!selected.value) return null;
	if (!selected.value.activity_enabled) return 'enableBeforePreview';
	return dirty.value ? 'saveBeforePreview' : null;
});
const previewTitle = computed(() =>
	selected.value ? `${text('previewTitle')}: ${text(`modes.${selected.value.activity_mode}`)}` : text('previewTitle')
);
const toggle = async (row: ActivityConfig, enabled: boolean) => {
	if (!canEdit.value || busy.value || loading.value) return;
	selectDraft(row);
	const pendingDraft = draft.value;
	if (!pendingDraft) return;
	pendingDraft.enabled = enabled;
	const saved = await write(row.activity_mode, row.activity_revision, pendingDraft);
	if (saved) {
		selected.value = saved;
		draft.value = activityDraft(saved);
	} else visible.value = true;
};
const discard = () => {
	const fresh = configs.value.find((row) => row.activity_mode === selected.value?.activity_mode);
	if (fresh) edit(fresh);
};
const lightingChanged = () => {
	if (draft.value?.configuration.lighting.mode === LightingMode.off) delete draft.value.configuration.lighting.brightness;
};
const brightnessChanged = (value: number | null | undefined) => {
	if (!draft.value) return;
	if (value === undefined || value === null) delete draft.value.configuration.lighting.brightness;
	else draft.value.configuration.lighting.brightness = value;
};
const save = async () => {
	if (!selected.value || !draft.value || !valid.value || !canEdit.value) return;
	const row = await write(selected.value.activity_mode, selected.value.activity_revision, draft.value);
	if (row) edit(row);
};
const reset = async () => {
	if (!selected.value || !canEdit.value) return;
	const row = await write(selected.value.activity_mode, selected.value.activity_revision);
	if (row) edit(row);
};
const showPreview = async () => {
	if (!selected.value || !canPreview.value) return;
	const token = ++previewGeneration;
	previewing.value = true;
	previewResults.value = null;
	previewError.value = false;
	previewVisible.value = true;
	try {
		const results = await preview(selected.value.activity_mode, selected.value.activity_revision);
		if (token === previewGeneration) previewResults.value = results;
	} catch {
		if (token === previewGeneration) previewError.value = true;
	} finally {
		if (token === previewGeneration) previewing.value = false;
	}
};
const previewReason = (reason: string) => {
	if (reason.startsWith('covers_require_')) return text('reasons.coversUnsupported');
	if (reason === 'operator_media_binding_missing_or_invalid') return text('reasons.mediaBindingMissing');
	if (reason === 'media_plan_empty_or_incompatible' || reason === 'media_deactivation_targets_unavailable') return text('reasons.mediaUnavailable');
	if (reason === 'no_active_media_activity') return text('reasons.noActiveMedia');
	if (reason.startsWith('no_compatible_') || reason === 'no_media_endpoints') return text('reasons.noTargets');
	return '';
};
const previewStatus = (status: string): StatusTagStatus => {
	if (status === 'ready' || status === 'succeeded') return 'ok';
	if (status === 'failed') return 'danger';
	if (status === 'no_targets' || status === 'unsupported') return 'warn';
	return 'info';
};
const previewMessage = (result: ActivityPreview[number]): string => {
	if (result.status === 'unsupported' && (result.domain === 'climate' || result.domain === 'security')) return text(`${result.domain}Unsupported`);
	return previewReason(result.reason);
};
const invalidatePreview = () => {
	previewGeneration++;
	previewResults.value = null;
	previewError.value = false;
	previewing.value = false;
	previewVisible.value = false;
};
const close = (done: () => void) => {
	if (!busy.value) done();
};
watch(draft, invalidatePreview, { deep: true, flush: 'sync' });
watch(visible, invalidatePreview);
watch(
	() => props.spaceId,
	() => {
		visible.value = false;
		selected.value = null;
		draft.value = null;
	}
);
</script>
