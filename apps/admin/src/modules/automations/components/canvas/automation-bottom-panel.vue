<template>
	<!-- Template 8, the bottom panel: what is wrong with the flow and what its runs did -->
	<section
		class="automation-bottom-panel"
		data-test-id="automation-bottom-panel"
	>
		<div :class="['automation-bottom-panel__bar', { 'automation-bottom-panel__bar--open': open }]">
			<!-- One Tab stop; the arrow keys move between the tabs -->
			<div
				class="flex items-center gap-1"
				role="tablist"
				@keydown.left.prevent="onArrow"
				@keydown.right.prevent="onArrow"
			>
				<button
					v-for="item in tabs"
					:id="`${id}-${item.key}`"
					:key="item.key"
					type="button"
					role="tab"
					:tabindex="tab === item.key ? 0 : -1"
					:aria-selected="open && tab === item.key"
					:aria-controls="open && tab === item.key ? `${id}-content` : undefined"
					:class="['automation-bottom-panel__tab', { 'automation-bottom-panel__tab--active': open && tab === item.key }]"
					:data-test-id="`panel-tab-${item.key}`"
					@click="onTab(item.key)"
				>
					{{ item.label }}
				</button>
			</div>

			<span class="flex-1" />

			<el-tooltip
				v-if="open && tab === 'runs'"
				:content="t('automations.runs.buttons.reload.title')"
				placement="top"
			>
				<el-button
					:loading="props.runsLoading"
					:aria-label="t('automations.runs.buttons.reload.title')"
					text
					circle
					size="small"
					data-test-id="reload-runs"
					@click="emit('reload')"
				>
					<template #icon>
						<icon icon="mdi:refresh" />
					</template>
				</el-button>
			</el-tooltip>

			<el-button
				:aria-label="t(open ? 'automations.editor.buttons.collapsePanel.title' : 'automations.editor.buttons.expandPanel.title')"
				:aria-expanded="open"
				class="ml-0!"
				text
				circle
				size="small"
				data-test-id="toggle-panel"
				@click="open = !open"
			>
				<template #icon>
					<icon :icon="open ? 'mdi:chevron-down' : 'mdi:chevron-up'" />
				</template>
			</el-button>
		</div>

		<div
			v-if="open"
			:id="`${id}-content`"
			role="tabpanel"
			tabindex="0"
			:aria-labelledby="`${id}-${tab}`"
		>
			<el-scrollbar max-height="200px">
				<template v-if="tab === 'problems'">
					<automation-issues-list
						v-if="props.issues.length > 0"
						:issues="props.issues"
						:graph="props.graph"
						:node-types="props.nodeTypes"
						@focus="(nodeId: string) => emit('focus', nodeId)"
					/>
					<p
						v-else
						class="m-0 px-3.5 py-2.5 text-help"
						data-test-id="no-problems"
					>
						{{ t('automations.editor.texts.noProblems') }}
					</p>
				</template>

				<automation-run-history
					v-else
					:runs="props.runs"
					:selected-run-id="props.selectedRunId"
					:loading="props.runsLoading"
					:failed="props.runsFailed"
					:graph="props.graph"
					:node-types="props.nodeTypes"
					@select="(runId: string) => emit('select', runId)"
				/>
			</el-scrollbar>
		</div>
	</section>
</template>

<script setup lang="ts">
import { computed, useId } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElButton, ElScrollbar, ElTooltip } from 'element-plus';

import { Icon } from '@iconify/vue';

import AutomationRunHistory from '../runs/automation-run-history.vue';

import type { AutomationBottomPanelTab, IAutomationBottomPanelProps } from './automation-bottom-panel.types';
import AutomationIssuesList from './automation-issues-list.vue';

defineOptions({
	name: 'AutomationBottomPanel',
});

const props = withDefaults(defineProps<IAutomationBottomPanelProps>(), {
	selectedRunId: null,
	runsLoading: false,
	runsFailed: false,
});

const emit = defineEmits<{
	(e: 'focus', nodeId: string): void;
	(e: 'select', runId: string): void;
	(e: 'reload'): void;
}>();

const tab = defineModel<AutomationBottomPanelTab>('tab', { required: true });
const open = defineModel<boolean>('open', { required: true });

const { t } = useI18n();

const id = useId();

const tabs = computed<{ key: AutomationBottomPanelTab; label: string }[]>((): { key: AutomationBottomPanelTab; label: string }[] => [
	{ key: 'problems', label: t('automations.editor.texts.problemsTab', { count: props.issues.length }) },
	{ key: 'runs', label: t('automations.editor.texts.runsTab', { count: props.runs.length }) },
]);

const onTab = (key: AutomationBottomPanelTab): void => {
	tab.value = key;
	open.value = true;
};

// There are two tabs, so either arrow leads to the other one
const onArrow = (): void => {
	const next = tab.value === 'problems' ? 'runs' : 'problems';

	onTab(next);
	document.getElementById(`${id}-${next}`)?.focus();
};
</script>

<style scoped lang="scss">
.automation-bottom-panel {
	border: 1px solid var(--el-border-color-lighter);
	border-radius: 8px;
	background-color: var(--el-bg-color);

	&__bar {
		display: flex;
		align-items: center;
		gap: 4px;
		padding: 0 8px 0 12px;

		&--open {
			border-bottom: 1px solid var(--el-border-color-lighter);
		}
	}

	&__tab {
		height: 36px;
		margin-bottom: -1px;
		padding: 0 8px;
		border: 0;
		border-bottom: 2px solid transparent;
		background: transparent;
		color: var(--el-text-color-secondary);
		font: inherit;
		font-size: 13px;
		cursor: pointer;

		&:hover {
			color: var(--el-text-color-primary);
		}

		&--active {
			border-bottom-color: var(--el-color-primary);
			color: var(--fb-status-primary-text);
			font-weight: 600;
		}
	}

	@media (pointer: coarse) {
		&__tab {
			height: 40px;
		}
	}
}
</style>
