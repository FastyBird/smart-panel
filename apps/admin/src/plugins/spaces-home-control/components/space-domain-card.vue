<template>
	<section
		:aria-label="props.title"
		class="flex flex-col bg-surface border border-solid border-light rounded-lg"
		data-test-id="space-domain-card"
	>
		<header class="flex items-center gap-2.5 px-4 py-3 border-b border-b-solid border-light">
			<domain-icon :domain="props.domain" />
			<div class="flex flex-col flex-1 min-w-0">
				<h3 class="m-0 text-card-title truncate">{{ props.title }}</h3>
				<span
					v-if="props.summary"
					class="text-help truncate"
					data-test-id="space-domain-summary"
				>
					{{ props.summary }}
				</span>
			</div>
			<status-tag
				v-if="props.status"
				:status="props.status.status"
				:label="props.status.label"
				class="shrink-0"
			/>
		</header>

		<div class="flex flex-col flex-1 px-4 py-2">
			<div
				v-if="props.failed"
				class="flex flex-wrap items-center justify-between gap-2 py-1.5"
				role="alert"
			>
				<span class="text-help text-danger!">{{ t('spacesHomeControlPlugin.configure.loadFailed') }}</span>
				<el-button
					link
					type="primary"
					data-test-id="space-domain-retry"
					@click="emit('retry')"
				>
					{{ t('spacesModule.buttons.retry.title') }}
				</el-button>
			</div>

			<el-skeleton
				v-if="props.loading && props.rows.length === 0 && !props.failed"
				:rows="2"
				animated
				class="py-1.5"
			/>
			<dl
				v-else-if="props.rows.length > 0"
				class="m-0"
			>
				<div
					v-for="row in props.rows"
					:key="row.key"
					class="grid grid-cols-[110px_minmax(0,1fr)] gap-2 py-1.5 border-b border-b-solid border-light last:border-b-0"
					data-test-id="space-domain-row"
				>
					<dt class="text-help">{{ row.label }}</dt>
					<dd
						:class="['m-0 text-[13.5px] leading-[20px] truncate', { 'text-muted': row.devices.length === 0 }]"
						:title="row.devices.join(', ') || undefined"
					>
						{{ row.devices.length > 0 ? row.devices.join(', ') : t('spacesHomeControlPlugin.configure.notAssigned') }}
					</dd>
				</div>
			</dl>
			<p
				v-else-if="!props.failed"
				class="m-0 py-1.5 text-help"
				data-test-id="space-domain-empty"
			>
				{{ props.emptyText }}
			</p>
		</div>

		<footer
			v-if="props.rows.length > 0"
			class="flex items-center gap-2 px-4 py-2.5 border-t border-t-solid border-light"
		>
			<span
				:class="['flex-1 min-w-0 text-help', { 'text-warning!': props.noteWarn }]"
				data-test-id="space-domain-note"
			>
				{{ props.note }}
			</span>
			<el-button
				size="small"
				:aria-label="`${props.title}: ${props.actionLabel}`"
				data-test-id="space-domain-action"
				@click="emit('action')"
			>
				{{ props.actionLabel }}
			</el-button>
		</footer>
	</section>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n';

import { ElButton, ElSkeleton } from 'element-plus';

import { DomainIcon, StatusTag } from '../../../common';

import type { ISpaceDomainCardProps } from './space-domain-card.types';

defineOptions({
	name: 'SpaceDomainCard',
});

const props = withDefaults(defineProps<ISpaceDomainCardProps>(), {
	summary: undefined,
	status: undefined,
	note: undefined,
	noteWarn: false,
	loading: false,
	failed: false,
});

const emit = defineEmits<{
	(e: 'action'): void;
	(e: 'retry'): void;
}>();

const { t } = useI18n();
</script>
