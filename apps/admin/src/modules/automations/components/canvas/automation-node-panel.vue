<template>
	<aside
		class="automation-node-panel"
		:aria-label="title"
		data-test-id="automation-node-panel"
	>
		<!--
			A panel beside the canvas, not `el-drawer`: the drawer traps keyboard focus and covers the cards on
			the right (ADR 0003, decision 1).
		-->
		<header class="automation-node-panel__header">
			<icon
				:icon="nodeIcon(props.node.type, props.nodeType)"
				class="flex-none text-secondary"
				width="18"
				height="18"
				aria-hidden="true"
			/>
			<div class="flex flex-col flex-1 min-w-0">
				<span class="automation-node-panel__kind">{{ kindLabel(props.nodeType?.kind ?? null) }}</span>
				<span class="text-card-title truncate">{{ title }}</span>
			</div>
			<el-button
				text
				circle
				:aria-label="t('automations.buttons.close.title')"
				data-test-id="close-node-panel"
				@click="emit('close')"
			>
				<template #icon>
					<icon icon="mdi:close" />
				</template>
			</el-button>
		</header>

		<el-scrollbar class="grow-1 min-h-0">
			<div class="flex flex-col p-4">
				<p
					v-if="description"
					class="mt-0 mb-4 text-help"
				>
					{{ description }}
				</p>

				<el-alert
					v-for="(issue, index) in generalIssues"
					:key="index"
					:title="
						issue.code === AUTOMATION_SAFETY_ISSUE_CODE
							? t(`automations.editor.safety.${issue.severity === 'error' ? 'refused' : 'checkedOnRun'}`)
							: issueText(issue)
					"
					:description="issue.code === AUTOMATION_SAFETY_ISSUE_CODE ? issue.message : undefined"
					:type="issue.severity === 'error' ? 'error' : 'warning'"
					:closable="false"
					show-icon
					class="mb-3!"
					:data-test-issue="issue.code"
				/>

				<el-alert
					v-if="props.nodeType === null"
					:title="t('automations.editor.texts.unknownNodeTypeHint', { type: props.node.type })"
					type="error"
					:closable="false"
					show-icon
				/>

				<!--
					A card with an admin element brings its own form (`automationNodeForm`, resolved by
					`useAutomationNodePlugins`); it takes the same props and emits the same events as the generic form,
					so it is disabled with the panel and keeps the editor from saving while it holds what has not reached the
					configuration yet.
				-->
				<component
					:is="props.form ?? AutomationNodeGenericForm"
					v-else
					:key="props.node.id"
					:node-type="props.nodeType"
					:config="props.node.config"
					:field-errors="fieldErrors"
					:issues="props.form ? props.issues : undefined"
					:disabled="props.disabled"
					@update:config="(config: Record<string, unknown>, field: string): void => emit('update:config', config, field)"
					@update:invalid="(invalid: boolean): void => emit('update:invalid', invalid)"
				/>

				<copy-field
					:label="t('automations.editor.texts.nodeId')"
					:value="props.node.id"
					class="mt-2"
					data-test-id="node-id"
				/>

				<!-- What the block did in the run laid over the canvas -->
				<div
					v-if="runResult"
					:class="['automation-node-panel__run', `automation-node-panel__run--${runResult.state}`]"
					data-test-id="node-run-result"
				>
					<icon
						:icon="runResult.state === 'failed' ? 'mdi:close' : runResult.state === 'passed' ? 'mdi:check' : 'mdi:progress-clock'"
						class="flex-none"
						width="16"
						height="16"
						aria-hidden="true"
					/>
					<span class="min-w-0 text-default">{{ runResult.text }}</span>
				</div>
			</div>
		</el-scrollbar>

		<footer
			v-if="!props.disabled"
			class="automation-node-panel__footer"
		>
			<el-button
				type="danger"
				text
				data-test-id="remove-node"
				@click="emit('remove')"
			>
				<template #icon>
					<icon icon="mdi:trash-can-outline" />
				</template>
				{{ t('automations.editor.buttons.removeNode.title') }}
			</el-button>
		</footer>
	</aside>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElAlert, ElButton, ElScrollbar } from 'element-plus';

import { Icon } from '@iconify/vue';

import { CopyField } from '../../../../common';
import { describeConfigSchema, issueFieldKey } from '../../automations.config-schema';
import type { AutomationRunNodeState } from '../../automations.trace';
import { useAutomationNodePresentation } from '../../composables/useAutomationNodePresentation';
import { useAutomationRunPresentation } from '../../composables/useAutomationRunPresentation';
import { AUTOMATION_SAFETY_ISSUE_CODE } from '../../nodes/nodes.constants';
import type { IAutomationGraphIssue } from '../../store/automations.store.types';

import AutomationNodeGenericForm from './automation-node-generic-form.vue';
import type { IAutomationNodePanelProps } from './automation-node-panel.types';

defineOptions({
	name: 'AutomationNodePanel',
});

const props = withDefaults(defineProps<IAutomationNodePanelProps>(), {
	issues: () => [],
	form: null,
	run: null,
	disabled: false,
});

const emit = defineEmits<{
	(e: 'update:config', config: Record<string, unknown>, field: string): void;
	// Something entered into the form (text that does not parse, a choice lacking its value) is not in the configuration yet
	(e: 'update:invalid', invalid: boolean): void;
	(e: 'remove'): void;
	(e: 'close'): void;
}>();

const { t } = useI18n();

const { kindLabel, nodeTitle, nodeDescription, nodeIcon, issueText } = useAutomationNodePresentation();

const { nodeRunText } = useAutomationRunPresentation();

const runResult = computed<{ state: AutomationRunNodeState; text: string } | null>((): { state: AutomationRunNodeState; text: string } | null => {
	const overlay = props.run?.overlay.nodes[props.node.id];

	return props.run && overlay ? { state: overlay.state, text: nodeRunText(overlay, props.run.ended) } : null;
});

const title = computed<string>((): string => nodeTitle(props.node.type, props.nodeType));

const description = computed<string>((): string => nodeDescription(props.node.type, props.nodeType));

const formFieldKeys = computed<Set<string>>(
	(): Set<string> => new Set(props.nodeType ? describeConfigSchema(props.nodeType.configSchema).fields.map((field) => field.key) : [])
);

// An issue about a field the form shows goes under that field, everything else above the form
const fieldOf = (issue: IAutomationGraphIssue): string | null => {
	const key = issueFieldKey(issue.field);

	return key !== null && formFieldKeys.value.has(key) ? key : null;
};

const generalIssues = computed<IAutomationGraphIssue[]>((): IAutomationGraphIssue[] => props.issues.filter((issue) => fieldOf(issue) === null));

const fieldErrors = computed<Record<string, string[]>>((): Record<string, string[]> => {
	const errors: Record<string, string[]> = {};

	for (const issue of props.issues) {
		const key = fieldOf(issue);

		if (key !== null) {
			errors[key] = [...(errors[key] ?? []), issueText(issue)];
		}
	}

	return errors;
});
</script>

<style scoped lang="scss">
.automation-node-panel {
	display: flex;
	flex: 0 0 var(--automation-inspector-width, 340px);
	flex-direction: column;
	width: var(--automation-inspector-width, 340px);
	min-height: 0;
	border-left: 1px solid var(--el-border-color-lighter);
	background-color: var(--el-bg-color);

	&__header {
		display: flex;
		flex: none;
		align-items: center;
		gap: 10px;
		padding: 12px 16px;
		border-bottom: 1px solid var(--el-border-color-lighter);
	}

	&__kind {
		color: var(--el-text-color-secondary);
		font-size: 11px;
		font-weight: 600;
		letter-spacing: 0.05em;
		line-height: 14px;
		text-transform: uppercase;
	}

	&__run {
		display: flex;
		align-items: center;
		gap: 8px;
		margin-top: 16px;
		padding: 10px 12px;
		border: 1px solid var(--fb-status-info-border);
		border-radius: var(--el-border-radius-base);
		background-color: var(--fb-status-info-soft);
		color: var(--fb-status-info-text);
		font-size: 13px;

		&--passed {
			border-color: var(--fb-status-ok-border);
			background-color: var(--fb-status-ok-soft);
			color: var(--fb-status-ok-text);
		}

		&--failed {
			border-color: var(--fb-status-danger-border);
			background-color: var(--fb-status-danger-soft);
			color: var(--fb-status-danger-text);
		}
	}

	&__footer {
		display: flex;
		flex: none;
		padding: 8px 12px 12px;
	}
}
</style>
