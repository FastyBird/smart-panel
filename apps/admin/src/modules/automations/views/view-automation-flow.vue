<template>
	<div
		class="flex flex-col overflow-hidden h-full"
		data-test-id="automation-flow-view"
	>
		<app-breadcrumbs :items="breadcrumbs" />

		<view-header
			:title="automation?.name ?? t('automations.headings.flow')"
			:subtitle="editing ? summary : undefined"
			:icon="AUTOMATION_FLOW_ICON"
			:back-disabled="saving"
			:actions="appBarActions"
			@back="onClose"
		>
			<template
				v-if="editing && automation"
				#tags
			>
				<el-tooltip
					:content="t(`automations.statuses.${automation.status}.description`)"
					placement="bottom"
				>
					<status-tag
						:status="AUTOMATION_STATUS_TAGS[automation.status]"
						:label="t(`automations.statuses.${automation.status}.title`)"
						data-test-id="flow-status"
					/>
				</el-tooltip>
			</template>

			<template
				v-if="editing && automation"
				#subtitle
			>
				<div class="flex flex-wrap items-center gap-1.5 mt-0.5">
					<el-tag
						v-if="hasUnsaved"
						type="warning"
						size="small"
						disable-transitions
						data-test-id="unsaved-tag"
					>
						{{ t('automations.editor.texts.unsaved') }}
					</el-tag>
					<el-tooltip
						:content="t(`automations.modes.${automation.mode}.description`)"
						placement="bottom"
					>
						<el-tag
							type="info"
							size="small"
							effect="plain"
							disable-transitions
						>
							{{ t('automations.editor.texts.mode', { mode: t(`automations.modes.${automation.mode}.title`) }) }}
						</el-tag>
					</el-tooltip>
					<span class="text-help">{{ summary }}</span>
				</div>
			</template>

			<template
				v-if="editing && automation"
				#actions
			>
				<!-- The switch follows the store: it moves once the backend has accepted the change -->
				<el-switch
					:model-value="automation.enabled"
					:loading="saving"
					:active-text="t('automations.fields.enabled')"
					:aria-label="t('automations.fields.enabled')"
					class="mr-1"
					data-test-id="toggle-automation"
					@change="(value: string | number | boolean): void => onToggleEnabled(value === true)"
				/>

				<el-button-group class="flex">
					<el-tooltip
						:content="t('automations.editor.buttons.undo.title')"
						placement="bottom"
					>
						<el-button
							:disabled="!canUndo"
							:aria-label="t('automations.editor.buttons.undo.title')"
							data-test-id="undo"
							@click="onUndo"
						>
							<template #icon>
								<icon icon="mdi:undo" />
							</template>
						</el-button>
					</el-tooltip>
					<el-tooltip
						:content="t('automations.editor.buttons.redo.title')"
						placement="bottom"
					>
						<el-button
							:disabled="!canRedo"
							:aria-label="t('automations.editor.buttons.redo.title')"
							data-test-id="redo"
							@click="onRedo"
						>
							<template #icon>
								<icon icon="mdi:redo" />
							</template>
						</el-button>
					</el-tooltip>
					<el-tooltip
						:content="t('automations.editor.buttons.removeSelected.title')"
						placement="bottom"
					>
						<el-button
							:disabled="selectedNodeIds.length + selectedEdgeIds.length === 0"
							:aria-label="t('automations.editor.buttons.removeSelected.title')"
							data-test-id="remove-selected"
							@click="canvas?.removeSelected()"
						>
							<template #icon>
								<icon icon="mdi:trash-can-outline" />
							</template>
						</el-button>
					</el-tooltip>
				</el-button-group>

				<el-button
					v-if="shownIssues.length > 0"
					:type="shownIssues.some((issue) => issue.severity === 'error') ? 'danger' : 'warning'"
					plain
					class="ml-0!"
					data-test-id="show-problems"
					@click="showPanelTab('problems')"
				>
					<template #icon>
						<icon icon="mdi:alert-outline" />
					</template>
					{{ t('automations.editor.texts.problemsCount', { count: shownIssues.length }, shownIssues.length) }}
				</el-button>

				<automation-test-button
					:triggers="testTriggers"
					:disabled-reason="testDisabledReason"
					:loading="testing"
					@test="onTest"
				/>

				<el-button
					type="primary"
					class="ml-0!"
					:loading="saving"
					:disabled="saving || !isDirty || draftInvalid"
					data-test-id="save-flow"
					@click="onSave"
				>
					{{ t('automations.buttons.save.title') }}
				</el-button>

				<el-tooltip
					:content="t('automations.buttons.more.title')"
					placement="top"
				>
					<el-dropdown
						trigger="click"
						placement="bottom-end"
						data-test-id="flow-menu"
						@command="onMenuCommand"
					>
						<el-button
							:loading="exporting(automation.id)"
							:aria-label="t('automations.buttons.more.title')"
							class="ml-0!"
							data-test-id="flow-more"
						>
							<template #icon>
								<icon icon="mdi:dots-horizontal" />
							</template>
						</el-button>

						<template #dropdown>
							<el-dropdown-menu>
								<el-dropdown-item
									v-for="item in menuItems"
									:key="item.command"
									:command="item.command"
									:divided="item.command === 'remove'"
									:class="{ 'text-danger!': item.command === 'remove' }"
									:data-test-id="`flow-${item.command}`"
								>
									<template #icon>
										<icon :icon="item.icon" />
									</template>
									{{ item.label }}
								</el-dropdown-item>
							</el-dropdown-menu>
						</template>
					</el-dropdown>
				</el-tooltip>
			</template>
		</view-header>

		<state-view
			v-if="!ready"
			kind="loading"
			:title="t('automations.texts.loadingAutomations')"
			:icon="AUTOMATION_FLOW_ICON"
		/>

		<!-- A read that failed is not an automation that is gone: it can be tried again -->
		<state-view
			v-else-if="loadFailed"
			kind="error"
			:title="t('automations.messages.loadFailed')"
			icon="mdi:alert-circle-outline"
			data-test-id="load-failed"
		>
			<template #action>
				<el-button @click="onClose">
					{{ t('automations.buttons.backToList.title') }}
				</el-button>
				<el-button
					type="primary"
					data-test-id="retry-load"
					@click="loadEditor"
				>
					{{ t('automations.buttons.retry.title') }}
				</el-button>
			</template>
		</state-view>

		<state-view
			v-else-if="notFound || !automation"
			kind="not-found"
			icon="mdi:robot-off-outline"
			:title="t('automations.messages.notFound')"
			data-test-id="not-found"
		>
			<template #action>
				<el-button
					plain
					@click="onClose"
				>
					{{ t('automations.buttons.backToList.title') }}
				</el-button>
			</template>
		</state-view>

		<div
			v-else
			class="page-pad flex flex-col grow-1 min-h-0 box-border overflow-hidden"
		>
			<div
				class="automation-flow"
				:class="{ 'automation-flow--steps': readonly }"
			>
				<el-alert
					v-if="conflict"
					:title="t('automations.editor.conflict.title')"
					type="warning"
					:closable="false"
					show-icon
					class="automation-flow__alert"
					data-test-id="conflict-alert"
				>
					<p class="mt-0 mb-2">{{ t('automations.editor.conflict.description') }}</p>
					<el-button
						size="small"
						:disabled="saving"
						data-test-id="conflict-reload"
						@click="onReloadLatest"
					>
						{{ t('automations.editor.conflict.reload') }}
					</el-button>
					<el-button
						size="small"
						type="warning"
						:loading="saving"
						data-test-id="conflict-overwrite"
						@click="onOverwrite"
					>
						{{ t('automations.editor.conflict.overwrite') }}
					</el-button>
				</el-alert>

				<el-alert
					v-if="hasSeparateFlows"
					:title="t('automations.editor.texts.separateFlows')"
					type="warning"
					show-icon
					class="automation-flow__alert"
					data-test-id="separate-flows-alert"
				/>

				<automation-status-explanation
					v-if="automation.status !== AutomationStatus.ok"
					:status="automation.status"
					:runtime="runtime"
					:graph="graph"
					:node-types="nodeTypes"
					@focus="onFocusNode"
				/>

				<div class="relative flex flex-row grow-1 min-h-0">
					<!-- Template 8: the palette is 240 px, 208 px on tablet landscape; on tablet portrait it is a sheet -->
					<automation-palette
						v-if="!readonly && !isTabletPortrait"
						:node-types="nodeTypes"
						:style="{ flexBasis: isTabletLandscape ? '208px' : '240px' }"
						class="automation-flow__palette"
						@add="onPaletteAdd"
						@drop="onPaletteDrop"
					/>

					<!-- Phone: the flow is read as a list of steps; it is edited from tablet portrait up (canvas PhoneAutomationView) -->
					<el-scrollbar
						v-if="readonly"
						class="grow-1 min-h-0"
					>
						<div class="flex flex-col gap-3">
							<div class="automation-flow__card flex items-center gap-3 px-3.5 py-3">
								<div class="flex flex-col flex-1 min-w-0">
									<span class="text-card-title">{{ t('automations.fields.enabled') }}</span>
									<span class="text-help">{{ lastRun }}</span>
								</div>
								<el-tag
									v-if="hasUnsaved"
									type="warning"
									size="small"
									disable-transitions
									data-test-id="unsaved-tag"
								>
									{{ t('automations.editor.texts.unsaved') }}
								</el-tag>
								<el-switch
									:model-value="automation.enabled"
									:loading="saving"
									:aria-label="t('automations.fields.enabled')"
									data-test-id="toggle-automation"
									@change="(value: string | number | boolean): void => onToggleEnabled(value === true)"
								/>
							</div>

							<automation-run-summary
								v-if="shown"
								:shown="shown"
								:graph="graph"
								:node-types="nodeTypes"
								:revision="automation.revision"
								:unsaved="hasUnsaved"
								class="automation-flow__card"
								@focus="onFocusNode"
								@close="closeRun"
							/>

							<div class="automation-flow__card">
								<automation-step-list
									ref="stepList"
									:graph="graph"
									:node-types="nodeTypes"
									:issues="shownIssues"
									:summary-component="getCardComponent"
									:node-domain="nodeDomain"
									:run="canvasRun"
								/>
							</div>

							<automation-bottom-panel
								v-model:tab="panelTab"
								v-model:open="panelOpen"
								v-bind="bottomPanelProps"
								@focus="onFocusNode"
								@select="onReplay"
								@reload="fetchRuns"
							/>

							<div
								class="flex items-start gap-2.5 px-3.5 py-3 rounded-lg bg-fill text-help"
								data-test-id="readonly-note"
							>
								<icon
									icon="mdi:information-outline"
									class="flex-none mt-0.5"
									width="18"
									height="18"
									aria-hidden="true"
								/>
								{{ t('automations.editor.texts.readonly') }}
							</div>
						</div>
					</el-scrollbar>

					<div
						v-else
						class="flex flex-col grow-1 min-w-0 min-h-0"
					>
						<!-- A run laid over the canvas is only looked at: it never reaches the graph or its undo history -->
						<automation-run-summary
							v-if="shown"
							:shown="shown"
							:graph="graph"
							:node-types="nodeTypes"
							:revision="automation.revision"
							:unsaved="hasUnsaved"
							@focus="onFocusNode"
							@close="closeRun"
						/>

						<div class="relative grow-1 min-h-0">
							<automation-canvas
								:key="automation.id"
								ref="canvas"
								:graph="graph"
								:node-types="nodeTypes"
								:issues="shownIssues"
								:summary-component="getCardComponent"
								:node-domain="nodeDomain"
								:covered-right="isTabletPortrait && panelNode !== null ? INSPECTOR_WIDTH : 0"
								:controls-position="isTabletPortrait ? 'top-left' : 'bottom-left'"
								:run="canvasRun"
								@update:graph="onGraphUpdate"
								@select="onSelect"
								@reject="onReject"
							/>

							<!-- What lies over the lower edge of the canvas: clicks next to it still reach the canvas -->
							<div
								class="automation-flow__dock"
								:class="{ 'automation-flow__dock--wide': isTabletPortrait }"
							>
								<!-- Tablet portrait: the palette waits behind this button, in a sheet from the bottom -->
								<el-button
									v-if="isTabletPortrait"
									type="primary"
									round
									class="self-start"
									data-test-id="add-block"
									@click="paletteSheet = true"
								>
									<template #icon>
										<icon icon="mdi:plus" />
									</template>
									{{ t('automations.editor.buttons.addBlock.title') }}
								</el-button>

								<automation-bottom-panel
									v-model:tab="panelTab"
									v-model:open="panelOpen"
									v-bind="bottomPanelProps"
									class="automation-flow__panel"
									@focus="onFocusNode"
									@select="onReplay"
									@reload="fetchRuns"
								/>
							</div>
						</div>
					</div>

					<!--
						Template 8: the inspector, 340 px beside the canvas (360 px on wide); on tablet portrait it lies over the canvas
						as a drawer. One panel in every layout: turning a tablet keeps the form, and what was typed in it, as it is.
						Rebuilt when text that did not parse is given up. On phone it is only hidden, so what is typed in it is still
						there once there is room to edit again.
					-->
					<automation-node-panel
						v-if="panelNode"
						v-show="!readonly"
						:key="`${panelNode.id}:${draftResets}`"
						:node="panelNode"
						:node-type="getNodeType(panelNode.type)"
						:issues="panelIssues"
						:form="getFormComponent(panelNode.type)"
						:disabled="reloading || readonly"
						:run="canvasRun"
						:class="{ 'automation-flow__inspector--overlay': isTabletPortrait }"
						:style="{ '--automation-inspector-width': `${sizeClass === 'wd' ? INSPECTOR_WIDTH_WIDE : INSPECTOR_WIDTH}px` }"
						@update:config="onConfigUpdate"
						@update:invalid="setDraftInvalid"
						@remove="onRemoveNode"
						@close="onClosePanel"
					/>
				</div>
			</div>

			<!-- Tablet portrait: Add block opens the palette as a sheet; a block tapped or dragged out closes it -->
			<el-drawer
				v-model="paletteSheet"
				:title="t('automations.editor.buttons.addBlock.title')"
				direction="btt"
				size="60%"
				append-to-body
				header-class="mb-0!"
				body-class="px-2! pt-0! pb-0!"
				data-test-id="palette-sheet"
			>
				<automation-palette
					:node-types="nodeTypes"
					@add="onSheetAdd"
					@drag-start="paletteSheet = false"
					@drop="onPaletteDrop"
				/>
			</el-drawer>

			<automation-yaml-dialog
				v-model:visible="showYaml"
				:automation-id="automation.id"
				:unsaved="hasUnsaved"
			/>
		</div>
	</div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeMount, onBeforeUnmount, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useMeta } from 'vue-meta';
import { type RouteLocationNormalized, type RouteLocationResolvedGeneric, onBeforeRouteLeave, onBeforeRouteUpdate, useRouter } from 'vue-router';

import {
	ElAlert,
	ElButton,
	ElButtonGroup,
	ElDrawer,
	ElDropdown,
	ElDropdownItem,
	ElDropdownMenu,
	ElMessageBox,
	ElScrollbar,
	ElSwitch,
	ElTag,
	ElTooltip,
} from 'element-plus';

import { Icon } from '@iconify/vue';
import { useEventListener } from '@vueuse/core';

import { type AppBarAction, AppBreadcrumbs, StateView, StatusTag, ViewHeader, useFlashMessage, useSizeClass } from '../../../common';
import {
	AUTOMATION_FLOW_ICON,
	AUTOMATION_STATUS_TAGS,
	type AutomationConnectionRejection,
	AutomationNodeKind,
	AutomationStatus,
	RouteNames,
} from '../automations.constants';
import { AutomationsApiException, AutomationsTriggerRefusedException } from '../automations.exceptions';
import { issueNodeIds } from '../automations.graph';
import {
	AutomationBottomPanel,
	type AutomationBottomPanelTab,
	AutomationCanvas,
	AutomationNodePanel,
	AutomationPalette,
	AutomationRunSummary,
	AutomationStatusExplanation,
	AutomationStepList,
	AutomationTestButton,
	AutomationYamlDialog,
	type IAutomationBottomPanelProps,
	type IAutomationCanvasRun,
	type IAutomationTestTrigger,
} from '../components/components';
import {
	useAutomationEditor,
	useAutomationExport,
	useAutomationNodeDomain,
	useAutomationNodePlugins,
	useAutomationNodeTypes,
	useAutomationRunPresentation,
	useAutomationRunTrace,
	useAutomationSpaces,
	useAutomationsActions,
} from '../composables/composables';
import { findSelfTriggeringWrites } from '../nodes/nodes.rules';
import type { IAutomationGraph, IAutomationGraphIssue, IAutomationGraphNode } from '../store/automations.store.types';

import type { IViewAutomationFlowProps } from './view-automation-flow.types';

defineOptions({
	name: 'ViewAutomationFlow',
});

const props = defineProps<IViewAutomationFlowProps>();

const router = useRouter();
const { t } = useI18n();

const flashMessage = useFlashMessage();

const { sizeClass, isPhone, isTabletPortrait, isTabletLandscape } = useSizeClass();

const paletteSheet = ref<boolean>(false);

const { nodeTypes, fetchNodeTypes, getNodeType } = useAutomationNodeTypes();

const { getFormComponent, getCardComponent } = useAutomationNodePlugins();

const { nodeDomain } = useAutomationNodeDomain();

const {
	automation,
	graph,
	issues,
	saving,
	reloading,
	conflict,
	isDirty,
	draftInvalid,
	draftResets,
	hasUnsaved,
	hasSeparateFlows,
	canUndo,
	canRedo,
	load,
	updateGraph,
	updateNodeConfig,
	setDraftInvalid,
	discardDraft,
	undo,
	redo,
	save,
	setEnabled,
	reloadLatest,
	overwrite,
} = useAutomationEditor({ id: props.id });

const {
	runs,
	runsLoading,
	runsLoadFailed,
	runtime,
	testing,
	shown,
	fetchRuns,
	fetchRuntime,
	test,
	replay,
	close: closeRun,
} = useAutomationRunTrace({
	id: props.id,
	graph,
});

const { nodeLabel, dateText, outcomeText, refusalText } = useAutomationRunPresentation();

const { getSpaceName, fetchSpaces } = useAutomationSpaces();

const { remove } = useAutomationsActions();

useMeta({
	title: t('automations.headings.flow'),
});

const canvas = ref<InstanceType<typeof AutomationCanvas> | null>(null);

const stepList = ref<InstanceType<typeof AutomationStepList> | null>(null);

// Template 8: the inspector beside the canvas, wider on wide screens
const INSPECTOR_WIDTH = 340;
const INSPECTOR_WIDTH_WIDE = 360;

const ready = ref<boolean>(false);
const loadFailed = ref<boolean>(false);
const notFound = ref<boolean>(false);

// Editing needs room for the canvas: on phone the flow is read as a list of steps, and the automation can be enabled
// or disabled, but not changed (spec section 6)
const readonly = computed<boolean>((): boolean => isPhone.value);

// The flow is on screen: the header has its status and its actions
const editing = computed<boolean>((): boolean => ready.value && !loadFailed.value && !notFound.value && automation.value !== null);

// "Bathroom · 5 blocks"
const summary = computed<string>((): string =>
	[
		getSpaceName(automation.value?.spaceId ?? null),
		t('automations.editor.texts.blocksCount', { count: graph.value.nodes.length }, graph.value.nodes.length),
	]
		.filter(Boolean)
		.join(' · ')
);

// Read only for the name of the room in the header
watch(
	(): string | null => automation.value?.spaceId ?? null,
	(spaceId: string | null): void => {
		if (spaceId !== null) {
			fetchSpaces().catch((): void => {});
		}
	},
	{ immediate: true }
);

const lastRun = computed<string>((): string =>
	automation.value?.lastTriggeredAt
		? t('automations.runs.texts.lastRun', { time: dateText(automation.value.lastTriggeredAt) })
		: t('automations.runs.texts.neverRun')
);

const breadcrumbs = computed<{ label: string; route: RouteLocationResolvedGeneric }[]>(
	(): { label: string; route: RouteLocationResolvedGeneric }[] => [
		{
			label: t('automations.breadcrumbs.automations'),
			route: router.resolve({ name: RouteNames.AUTOMATIONS }),
		},
		{
			label: automation.value?.name ?? t('automations.breadcrumbs.flow'),
			route: router.resolve({ name: RouteNames.AUTOMATIONS_FLOW, params: { id: props.id } }),
		},
	]
);

/*
 * Selection and the panel of the selected card
 */

const selectedNodeIds = ref<string[]>([]);
const selectedEdgeIds = ref<string[]>([]);

// The node whose form is open. It follows the selection, but text typed into the form that does not parse
// is not left behind without asking: until the user agrees, the form stays open with it.
const panelFor = ref<string | null>(null);

// Kept while the view is read-only, hidden: text typed into the form must not be lost to a narrowed window
const panelNode = computed<IAutomationGraphNode | null>((): IAutomationGraphNode | null =>
	panelFor.value !== null ? (graph.value.nodes.find((node) => node.id === panelFor.value) ?? null) : null
);

// What the backend reported on the last save or check, and what the editor sees in the flow as it is drawn
const shownIssues = computed<IAutomationGraphIssue[]>((): IAutomationGraphIssue[] => [...issues.value, ...findSelfTriggeringWrites(graph.value)]);

const panelIssues = computed<IAutomationGraphIssue[]>((): IAutomationGraphIssue[] => {
	const id = panelNode.value?.id;

	return typeof id === 'string' ? shownIssues.value.filter((issue) => issueNodeIds(issue).includes(id)) : [];
});

// The panel takes its room from the canvas; a card that ends up behind it is brought back into view
watch(
	(): string | null => panelNode.value?.id ?? null,
	(id: string | null): void => {
		if (id !== null && !readonly.value) {
			void nextTick((): void => {
				canvas.value?.revealNode(id);
			});
		}
	}
);

// The text that did not parse goes with the form that held it: once the form is gone (the user agreed, the
// node was removed), nothing is waiting to be saved any more
watch(
	(): string | null => panelNode.value?.id ?? null,
	(): void => {
		setDraftInvalid(false);
	}
);

const confirmDiscardDraft = async (): Promise<boolean> => {
	if (!draftInvalid.value) {
		return true;
	}

	try {
		await ElMessageBox.confirm(t('automations.editor.texts.confirmDiscardDraft'), t('automations.headings.discard'), {
			confirmButtonText: t('automations.buttons.yes.title'),
			cancelButtonText: t('automations.buttons.no.title'),
			type: 'warning',
		});

		return true;
	} catch {
		return false;
	}
};

const showPanel = async (nodeId: string | null): Promise<void> => {
	const keeping = panelFor.value;

	if (nodeId === keeping) {
		return;
	}

	// The form cannot be seen while the view is read-only: it is not asked about, and stays as it is
	if (readonly.value && draftInvalid.value) {
		return;
	}

	if (!(await confirmDiscardDraft())) {
		// The form stays with what is typed in it, and the canvas goes back to its card
		if (keeping !== null && (selectedNodeIds.value.length !== 1 || selectedNodeIds.value[0] !== keeping)) {
			canvas.value?.focusNode(keeping);
		}

		return;
	}

	panelFor.value = nodeId;
};

const onSelect = (nodeIds: string[], edgeIds: string[]): void => {
	selectedNodeIds.value = nodeIds;
	selectedEdgeIds.value = edgeIds;

	void showPanel(nodeIds.length === 1 ? (nodeIds[0] as string) : null);
};

const onClosePanel = (): void => {
	void showPanel(null);
};

// On tablet portrait the panel lies over the canvas like a drawer, and Escape closes it the way its close button does:
// a form holding text that does not parse asks first, and stays open when the answer is no
// Only when the panel is what lies on top: a dialog, a sheet or a question over it takes Escape for itself
const anOverlayIsOpen = (): boolean =>
	paletteSheet.value || showYaml.value || Array.from(document.querySelectorAll<HTMLElement>('.el-overlay')).some((el) => el.style.display !== 'none');

useEventListener(window, 'keydown', (event: KeyboardEvent): void => {
	if (event.key !== 'Escape' || event.defaultPrevented || !isTabletPortrait.value || panelNode.value === null || readonly.value) {
		return;
	}

	if (!anOverlayIsOpen()) {
		onClosePanel();
	}
});

/*
 * Edits
 */

const onGraphUpdate = (next: IAutomationGraph): void => {
	updateGraph(next);
};

const onConfigUpdate = (config: Record<string, unknown>, field: string): void => {
	if (panelNode.value) {
		updateNodeConfig(panelNode.value.id, config, field);
	}
};

const onPaletteAdd = (type: string): void => {
	canvas.value?.addNode(type);
};

const onSheetAdd = (type: string): void => {
	paletteSheet.value = false;

	onPaletteAdd(type);
};

// A block dragged out of the palette with a long press (touch): dropped on the canvas, it lands where the finger
// lifted; anywhere else it is not added
const onPaletteDrop = (type: string, clientX: number, clientY: number): void => {
	canvas.value?.addNodeAt(type, clientX, clientY);
};

const onRemoveNode = (): void => {
	if (panelNode.value) {
		canvas.value?.removeNode(panelNode.value.id);
	}
};

const onFocusNode = async (nodeId: string): Promise<void> => {
	await showPanel(nodeId);

	// On phone the flow is the list of steps: the step is scrolled to there
	if (readonly.value) {
		stepList.value?.focusStep(nodeId);
	} else if (panelFor.value === nodeId) {
		canvas.value?.focusNode(nodeId);
	}
};

const onReject = (reason: AutomationConnectionRejection): void => {
	flashMessage.warning(t(`automations.editor.rejections.${reason}`));
};

// A step back or forth replaces the configuration the form shows: text in it that does not parse would
// be lost without asking, so it is given up only once the user agrees
const stepHistory = async (step: () => void): Promise<void> => {
	if (draftInvalid.value) {
		if (!(await confirmDiscardDraft())) {
			return;
		}

		discardDraft();
	}

	step();
};

const onUndo = (): void => {
	void stepHistory(undo);
};

const onRedo = (): void => {
	void stepHistory(redo);
};

/*
 * Saving
 */

// Saving now would save the graph without what is typed in the form, and report it saved
const refuseInvalidDraft = (): boolean => {
	if (draftInvalid.value) {
		flashMessage.error(t('automations.editor.messages.invalidDraft'));
	}

	return draftInvalid.value;
};

const onSave = (): void => {
	if (readonly.value || saving.value || refuseInvalidDraft() || !isDirty.value) {
		return;
	}

	void save();
};

const onToggleEnabled = (enabled: boolean): void => {
	void setEnabled(enabled);
};

const onReloadLatest = async (): Promise<void> => {
	if (hasUnsaved.value) {
		try {
			await ElMessageBox.confirm(t('automations.editor.conflict.confirmReload'), t('automations.headings.discard'), {
				confirmButtonText: t('automations.buttons.yes.title'),
				cancelButtonText: t('automations.buttons.no.title'),
				type: 'warning',
			});
		} catch {
			return;
		}
	}

	try {
		await reloadLatest();
	} catch {
		flashMessage.error(t('automations.messages.requestError'));
	}
};

const onOverwrite = (): void => {
	if (refuseInvalidDraft()) {
		return;
	}

	void overwrite();
};

/*
 * Test and trace. The backend runs the flow it has saved, so a test is offered only for what is saved; the
 * run it starts is followed on the canvas, and a past run can be laid over it from the history.
 */

const panelTab = ref<AutomationBottomPanelTab>('problems');
const panelOpen = ref<boolean>(false);

const bottomPanelProps = computed<IAutomationBottomPanelProps>(
	(): IAutomationBottomPanelProps => ({
		issues: shownIssues.value,
		runs: runs.value,
		selectedRunId: shown.value?.runId ?? null,
		runsLoading: runsLoading.value,
		runsFailed: runsLoadFailed.value,
		graph: graph.value,
		nodeTypes: nodeTypes.value,
	})
);

const showPanelTab = (tab: AutomationBottomPanelTab): void => {
	panelTab.value = tab;
	panelOpen.value = true;
};

// A problem that turned up is shown at once; one that is gone leaves the panel as it is
// (every check brings the whole list anew, so a problem is known by what it is about)
watch(
	(): string[] =>
		shownIssues.value.map(({ severity, code, field, node_id, node_ids, edge_id }) =>
			JSON.stringify([severity, code, field, node_id, node_ids, edge_id])
		),
	(problems: string[], before: string[] | undefined): void => {
		if (problems.some((problem) => !before?.includes(problem))) {
			showPanelTab('problems');
		}
	},
	{ immediate: true }
);

// Runs that could not be read are read again when they are asked for
watch(
	(): boolean => panelOpen.value && panelTab.value === 'runs',
	(asked: boolean): void => {
		if (asked && runsLoadFailed.value) {
			void fetchRuns();
		}
	}
);

// The stored automation as YAML: exported as a file, or shown read only
const { exporting, exportAutomation } = useAutomationExport();

const showYaml = ref<boolean>(false);

type MenuCommand = 'edit' | 'export-yaml' | 'view-yaml' | 'remove';

const menuItems = computed<{ command: MenuCommand; icon: string; label: string }[]>((): { command: MenuCommand; icon: string; label: string }[] => [
	{ command: 'edit', icon: 'mdi:pencil-outline', label: t('automations.buttons.settings.title') },
	{ command: 'export-yaml', icon: 'mdi:download-outline', label: t('automations.buttons.exportYaml.title') },
	{ command: 'view-yaml', icon: 'mdi:code-braces', label: t('automations.buttons.viewYaml.title') },
	{ command: 'remove', icon: 'mdi:trash-can-outline', label: t('automations.buttons.remove.title') },
]);

// The automation is gone: there is nothing left to ask about on the way out
let removed = false;

// Another page may be open by the time a removal is answered: it is not left for the list then
let left = false;

onBeforeUnmount((): void => {
	left = true;
});

const onRemove = async (id: string): Promise<void> => {
	// Turned down or refused, the page stays: also when somebody else removed the automation meanwhile, as what is
	// unsaved is then still asked about
	if ((await remove(id)) && !left) {
		removed = true;

		router.push({ name: RouteNames.AUTOMATIONS });
	}
};

const onMenuCommand = (command: MenuCommand): void => {
	if (!automation.value) {
		return;
	}

	switch (command) {
		case 'edit':
			router.push({ name: RouteNames.AUTOMATIONS_EDIT, params: { id: automation.value.id } });
			break;
		case 'export-yaml':
			void exportAutomation(automation.value.id);
			break;
		case 'view-yaml':
			showYaml.value = true;
			break;
		case 'remove':
			void onRemove(automation.value.id);
			break;
	}
};

// Only looked at by the canvas: it is worked out from the trace and never written into the graph
const canvasRun = computed<IAutomationCanvasRun | null>((): IAutomationCanvasRun | null =>
	shown.value ? { overlay: shown.value.overlay, ended: shown.value.ended } : null
);

// The triggers of the flow, in the order they were placed; the backend starts at the first one by default
const testTriggers = computed<IAutomationTestTrigger[]>((): IAutomationTestTrigger[] =>
	graph.value.nodes
		.filter((node) => getNodeType(node.type)?.kind === AutomationNodeKind.trigger)
		.map((node) => ({ id: node.id, label: nodeLabel(node.id, graph.value, nodeTypes.value) ?? node.id }))
);

const testDisabledReason = computed<string | null>((): string | null => {
	if (!automation.value) {
		return null;
	}

	if (hasUnsaved.value) {
		return t('automations.runs.test.disabled.unsaved');
	}

	if (!automation.value.enabled) {
		return t('automations.runs.test.disabled.disabled');
	}

	if (automation.value.status !== AutomationStatus.ok) {
		return t(`automations.runs.test.disabled.${automation.value.status}`);
	}

	if (testTriggers.value.length === 0) {
		return t('automations.runs.test.disabled.noTrigger');
	}

	return null;
});

const onTest = async (nodeId?: string): Promise<void> => {
	// The app bar on phone has no room for the reason, so it is told when the button is pressed
	if (testDisabledReason.value !== null) {
		flashMessage.info(testDisabledReason.value);

		return;
	}

	try {
		const result = await test(nodeId);

		if (!result.started) {
			flashMessage.warning(outcomeText(result.outcome));
		}
	} catch (error) {
		if (error instanceof AutomationsTriggerRefusedException) {
			flashMessage.error(refusalText(error.reason));
		} else {
			flashMessage.error(t('automations.runs.messages.testFailed'));
		}
	}
};

// Phone: Test and the menu are in the app bar
const appBarActions = computed<AppBarAction[]>((): AppBarAction[] => {
	if (!editing.value) {
		return [];
	}

	const testAction = { icon: 'mdi:play-outline', label: t('automations.runs.buttons.test.title'), loading: testing.value };

	return [
		testTriggers.value.length > 1 && testDisabledReason.value === null
			? {
					...testAction,
					menu: testTriggers.value.map((trigger) => ({
						icon: 'mdi:play-outline',
						label: t('automations.runs.buttons.test.startAt', { trigger: trigger.label }),
						handler: (): void => void onTest(trigger.id),
					})),
				}
			: { ...testAction, handler: (): void => void onTest() },
		{
			icon: 'mdi:dots-horizontal',
			label: t('automations.buttons.more.title'),
			menu: menuItems.value.map((item) => ({ icon: item.icon, label: item.label, handler: (): void => onMenuCommand(item.command) })),
		},
	];
});

const onReplay = (runId: string): void => {
	// Picked again: laid off the canvas
	if (shown.value?.runId === runId && shown.value.source === 'replay') {
		closeRun();

		return;
	}

	replay(runId);
};

// Why the automation does not run is read from the engine, with the cards it is about
watch(
	(): AutomationStatus | null => automation.value?.status ?? null,
	(status: AutomationStatus | null): void => {
		if (status === AutomationStatus.invalid || status === AutomationStatus.suspended) {
			void fetchRuntime();
		}
	},
	{ immediate: true }
);

/*
 * Keyboard. Inside a text field the browser's own undo is what the user expects, so the shortcuts of the
 * canvas stand back there; saving works from anywhere.
 */

const isTextTarget = (target: EventTarget | null): boolean => {
	return target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));
};

useEventListener(window, 'keydown', (event: KeyboardEvent): void => {
	if (readonly.value || !(event.ctrlKey || event.metaKey) || event.altKey) {
		return;
	}

	const key = event.key.toLowerCase();

	if (key === 's') {
		event.preventDefault();

		onSave();

		return;
	}

	if (isTextTarget(event.target)) {
		return;
	}

	if (key === 'z' && !event.shiftKey) {
		event.preventDefault();

		onUndo();
	} else if (key === 'y' || (key === 'z' && event.shiftKey)) {
		event.preventDefault();

		onRedo();
	}
});

/*
 * Leaving with unsaved changes
 */

useEventListener(window, 'beforeunload', (event: BeforeUnloadEvent): void => {
	if (hasUnsaved.value) {
		event.preventDefault();
		// Still what some browsers need to show their prompt
		event.returnValue = '';
	}
});

const confirmLeave = async (): Promise<boolean> => {
	if (removed) {
		return true;
	}

	// A save on its way cannot be taken back: leaving now would look like discarding what is then saved anyway
	if (saving.value) {
		return false;
	}

	if (!hasUnsaved.value) {
		return true;
	}

	try {
		await ElMessageBox.confirm(t('automations.texts.confirmDiscard'), t('automations.headings.discard'), {
			confirmButtonText: t('automations.buttons.yes.title'),
			cancelButtonText: t('automations.buttons.no.title'),
			type: 'warning',
		});

		return true;
	} catch {
		return false;
	}
};

onBeforeRouteLeave(confirmLeave);

// Going from one flow straight to another reuses the route: the view is keyed by the automation where the
// route renders it (`view-automation-flow-route.vue`), so the other automation gets an editor of its own,
// and this one is left only as any other way out of it is
onBeforeRouteUpdate(
	(to: RouteLocationNormalized, from: RouteLocationNormalized): Promise<boolean> | boolean => to.params.id === from.params.id || confirmLeave()
);

const onClose = (): void => {
	// The guard above asks before anything unsaved is left behind
	router.push({ name: RouteNames.AUTOMATIONS });
};

// Not found or not reachable: the view says which instead of the canvas
const loadEditor = async (): Promise<void> => {
	ready.value = false;
	loadFailed.value = false;
	notFound.value = false;

	// Only the automation can be missing: a catalogue that cannot be read is a read to try again
	const [catalogue, automationRead] = await Promise.allSettled([fetchNodeTypes(), load()]);

	if (automationRead.status === 'rejected') {
		notFound.value = automationRead.reason instanceof AutomationsApiException && automationRead.reason.code === 404;
		loadFailed.value = !notFound.value;
	} else {
		loadFailed.value = catalogue.status === 'rejected';

		// The history is read along: the events of new runs are merged into it, and a suspension is about the
		// trigger of the last run
		void fetchRuns();
	}

	ready.value = true;
};

onBeforeMount(loadEditor);
</script>

<style scoped lang="scss">
.automation-flow {
	display: flex;
	flex: 1 1 auto;
	flex-direction: column;
	min-height: 0;
	overflow: hidden;
	border: 1px solid var(--el-border-color-lighter);
	border-radius: 8px;
	background-color: var(--el-bg-color);

	// Phone: cards of their own on the page instead of one around everything
	&--steps {
		gap: 12px;
		border: 0;
		border-radius: 0;
		background-color: transparent;
	}

	&__card {
		overflow: hidden;
		border: 1px solid var(--el-border-color-lighter);
		border-radius: 8px;
		background-color: var(--el-bg-color);
	}

	&__alert {
		flex: none;
		border-radius: 0;
	}

	&__palette {
		flex: 0 0 240px;
		border-right: 1px solid var(--el-border-color-lighter);
	}

	// Right of the zoom buttons, which are 32 px wide and 15 px from the edge
	&__dock {
		position: absolute;
		right: 16px;
		bottom: 15px;
		left: 63px;
		z-index: 6;
		display: flex;
		flex-direction: column;
		gap: 12px;
		pointer-events: none;

		> * {
			pointer-events: auto;
		}

		&--wide {
			left: 16px;
		}
	}

	&__panel {
		width: 100%;
		max-width: 640px;
		box-shadow: var(--fb-shadow-overlay);
	}

	// Tablet portrait: the inspector lies over the canvas, as a drawer from the right
	&__inspector--overlay {
		position: absolute;
		top: 0;
		right: 0;
		bottom: 0;
		z-index: 10;
		box-shadow: var(--fb-shadow-overlay);
	}

	@media (pointer: coarse) {
		&__dock:not(&__dock--wide) {
			left: 71px;
		}
	}
}
</style>
