<template>
	<section
		class="automation-issues-list"
		:aria-label="t('automations.editor.headings.issues')"
		data-test-id="automation-issues-list"
	>
		<ul class="automation-issues-list__items">
			<li
				v-for="(item, index) in items"
				:key="index"
				class="automation-issues-list__item"
				:data-test-issue="item.issue.code"
			>
				<status-tag
					:status="item.issue.severity === 'error' ? 'danger' : 'warn'"
					:label="t(`automations.editor.severities.${item.issue.severity === 'error' ? 'error' : 'warning'}`)"
					class="flex-none"
				/>
				<span class="flex-1 min-w-0">
					<strong
						v-if="item.nodeId !== null"
						class="font-600"
					>
						{{ item.nodeLabel }}
					</strong>
					{{ item.text }}
				</span>
				<el-button
					v-if="item.nodeId !== null"
					link
					type="primary"
					class="flex-none"
					data-test-id="issue-node"
					@click="emit('focus', item.nodeId)"
				>
					{{ t('automations.editor.buttons.selectNode.title') }}
				</el-button>
			</li>
		</ul>
	</section>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElButton } from 'element-plus';

import { StatusTag } from '../../../../common';
import { issueNodeIds } from '../../automations.graph';
import { useAutomationNodePresentation } from '../../composables/useAutomationNodePresentation';
import type { IAutomationGraphIssue } from '../../store/automations.store.types';

import type { IAutomationIssuesListProps } from './automation-issues-list.types';

defineOptions({
	name: 'AutomationIssuesList',
});

interface IIssueItem {
	issue: IAutomationGraphIssue;
	// The node the entry leads to; null for an issue about the graph as a whole
	nodeId: string | null;
	nodeLabel: string;
	text: string;
}

const props = defineProps<IAutomationIssuesListProps>();

const emit = defineEmits<{
	(e: 'focus', nodeId: string): void;
}>();

const { t } = useI18n();

const { issueText, nodeTitle } = useAutomationNodePresentation();

// What stops the save comes first
const items = computed<IIssueItem[]>((): IIssueItem[] =>
	[...props.issues]
		.sort((a, b) => Number(b.severity === 'error') - Number(a.severity === 'error'))
		.map((issue): IIssueItem => {
			const nodeId = issueNodeIds(issue).find((id) => props.graph.nodes.some((node) => node.id === id)) ?? null;
			const node = nodeId === null ? undefined : props.graph.nodes.find((item) => item.id === nodeId);

			return {
				issue,
				nodeId,
				nodeLabel: node ? `${nodeTitle(node.type, props.nodeTypes.find((nodeType) => nodeType.type === node.type) ?? null)}: ` : '',
				text: issueText(issue),
			};
		})
);
</script>

<style scoped lang="scss">
.automation-issues-list {
	color: var(--el-text-color-primary);
	font-size: 13.5px;
	line-height: 18px;

	&__items {
		margin: 0;
		padding: 4px 14px;
		list-style: none;
	}

	&__item {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 6px 0;
	}
}
</style>
