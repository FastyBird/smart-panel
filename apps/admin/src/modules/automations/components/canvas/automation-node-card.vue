<template>
	<div
		class="automation-node-card"
		:class="[
			`automation-node-card--${props.variant}`,
			`automation-node-card--${props.kind ?? 'unknown'}`,
			{
				'automation-node-card--selected': props.selected,
				'automation-node-card--error': props.issue === 'error',
				'automation-node-card--warning': props.issue === 'warning',
				[`automation-node-card--run-${props.run?.state}`]: Boolean(props.run),
				'automation-node-card--run-none': props.run === null,
			},
		]"
		:data-test-kind="props.kind ?? 'unknown'"
		:data-test-issue="props.issue"
		:data-test-run-state="props.run === undefined ? undefined : (props.run?.state ?? 'none')"
	>
		<span class="automation-node-card__icon">
			<icon
				:icon="props.icon"
				:width="props.variant === 'step' ? 18 : 16"
				:height="props.variant === 'step' ? 18 : 16"
				aria-hidden="true"
			/>
		</span>

		<span class="automation-node-card__kind">{{ props.kindLabel }}</span>

		<span class="automation-node-card__state">
			<domain-icon
				v-if="props.domain"
				:domain="props.domain"
				:size="16"
				data-test-id="node-domain"
			/>
			<icon
				v-if="props.issue"
				:icon="props.issue === 'error' ? 'mdi:alert-circle-outline' : 'mdi:alert-outline'"
				class="automation-node-card__issue"
				width="16"
				height="16"
				aria-hidden="true"
			/>
		</span>

		<span
			class="automation-node-card__title"
			data-test-id="node-title"
		>
			{{ props.title }}
		</span>

		<span
			class="automation-node-card__summary"
			:title="props.summaryComponent ? undefined : props.summary"
			data-test-id="node-summary"
		>
			<component
				:is="props.summaryComponent"
				v-if="props.summaryComponent && props.summaryProps"
				v-bind="props.summaryProps"
			/>
			<template v-else>
				{{ props.summary }}
			</template>
		</span>

		<span
			v-if="props.run"
			class="automation-node-card__run"
			:title="props.run.text"
			data-test-id="node-run"
		>
			<icon
				:icon="RUN_STATE_ICONS[props.run.state]"
				class="flex-none"
				width="12"
				height="12"
				aria-hidden="true"
			/>
			<span class="automation-node-card__run-text">{{ props.run.text }}</span>
			<span
				v-if="props.run.visits > 1"
				class="flex-none"
			>
				×{{ props.run.visits }}
			</span>
		</span>
	</div>
</template>

<script setup lang="ts">
import { Icon } from '@iconify/vue';

import DomainIcon from '../../../../common/components/domain-icon.vue';
import type { AutomationRunNodeState } from '../../automations.trace';

import type { IAutomationNodeCardProps } from './automation-node-card.types';

defineOptions({
	name: 'AutomationNodeCard',
});

const props = withDefaults(defineProps<IAutomationNodeCardProps>(), {
	kind: null,
	variant: 'card',
	selected: false,
	issue: undefined,
	summaryComponent: undefined,
	summaryProps: undefined,
	run: undefined,
});

const RUN_STATE_ICONS: Record<AutomationRunNodeState, string> = {
	reached: 'mdi:progress-clock',
	passed: 'mdi:check-circle-outline',
	failed: 'mdi:close-circle-outline',
	skipped: 'mdi:minus-circle-outline',
};
</script>

<style scoped lang="scss">
.automation-node-card {
	position: relative;
	display: grid;
	grid-template-columns: auto minmax(0, 1fr) auto;
	column-gap: 6px;
	align-items: center;
	box-sizing: border-box;
	color: var(--el-text-color-primary);

	// On the canvas: a white card with the kind above the title (canvas AutomationEditor)
	&--card {
		grid-template-areas:
			'icon kind state'
			'title title title'
			'summary summary summary'
			'run run run';
		width: 220px;
		padding: 8px 12px;
		border: 1px solid var(--el-border-color);
		border-radius: 8px;
		background-color: var(--el-bg-color);
	}

	// On phone: one step of the list, with the icon in a ring (canvas PhoneAutomationView)
	&--step {
		grid-template-areas:
			'icon kind state'
			'icon title title'
			'icon summary summary'
			'icon run run';
		column-gap: 14px;
	}

	&--unknown#{&}--card {
		border-color: var(--el-color-danger);
		border-style: dashed;
	}

	&__icon {
		display: flex;
		grid-area: icon;
		color: var(--el-text-color-secondary);
	}

	&--step &__icon {
		align-items: center;
		align-self: start;
		justify-content: center;
		box-sizing: border-box;
		width: 36px;
		height: 36px;
		border: 2px solid var(--automation-node-tone, var(--el-border-color));
		border-radius: 50%;
		background-color: var(--el-bg-color);
		color: var(--el-text-color-regular);
	}

	&__kind {
		grid-area: kind;
		overflow: hidden;
		color: var(--el-text-color-secondary);
		font-size: 11px;
		font-weight: 600;
		letter-spacing: 0.05em;
		line-height: 16px;
		text-overflow: ellipsis;
		text-transform: uppercase;
		white-space: nowrap;
	}

	&__state {
		display: flex;
		grid-area: state;
		align-items: center;
		gap: 6px;
	}

	&__title {
		grid-area: title;
		margin-top: 2px;
		overflow: hidden;
		font-size: 14px;
		font-weight: 600;
		line-height: 18px;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	// Two lines at most, so a long device name does not make the card grow without end
	&__summary {
		display: -webkit-box;
		grid-area: summary;
		margin-top: 2px;
		overflow: hidden;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		color: var(--el-text-color-secondary);
		font-size: 12.5px;
		line-height: 16px;
		overflow-wrap: anywhere;
	}

	&__run {
		display: flex;
		grid-area: run;
		align-items: center;
		gap: 4px;
		min-width: 0;
		margin-top: 4px;
		color: var(--automation-node-tone, var(--el-text-color-secondary));
		font-size: 12px;
		font-weight: 600;
		line-height: 16px;
	}

	&__run-text {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	&__issue {
		color: var(--automation-node-tone);
	}

	// A run laid over the canvas: the cards it reached are lit, the others step back
	&--run-reached {
		--automation-node-tone: var(--fb-status-primary-text);
	}

	&--run-passed {
		--automation-node-tone: var(--fb-status-ok-text);
	}

	&--run-failed {
		--automation-node-tone: var(--fb-status-danger-text);
	}

	&--run-skipped {
		--automation-node-tone: var(--fb-status-info-text);
	}

	&--run-none {
		opacity: 0.55;
	}

	// An issue is told over what a run did: it is what has to be corrected
	&--warning {
		--automation-node-tone: var(--fb-status-warn-text);
	}

	&--error {
		--automation-node-tone: var(--fb-status-danger-text);
	}

	// The second pixel of the border is a shadow, so the card does not change its size
	&--warning#{&}--card,
	&--error#{&}--card,
	&--run-reached#{&}--card,
	&--run-passed#{&}--card,
	&--run-failed#{&}--card,
	&--run-skipped#{&}--card {
		border-color: var(--automation-node-tone);
		box-shadow: 0 0 0 1px var(--automation-node-tone);
	}

	&--selected#{&}--card {
		border-color: var(--el-color-primary);
		box-shadow:
			0 0 0 1px var(--el-color-primary),
			0 0 0 5px var(--el-color-primary-light-9);
	}

	&--selected#{&}--step &__title {
		color: var(--el-color-primary);
	}
}
</style>
