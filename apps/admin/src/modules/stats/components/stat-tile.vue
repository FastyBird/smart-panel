<template>
	<!-- Template 6: a stat tile. Four rows of a fixed height (label, figure, note, meter), so the figures of a row of tiles
	     line up whether a tile has a note and a meter or not -->
	<component
		:is="linked ? RouterLink : 'div'"
		v-bind="linked ? { to: props.to } : {}"
		:class="['stat-tile block h-full min-w-0 no-underline', { 'is-link': linked }]"
		:data-test-id="`stat-tile-${props.icon}`"
	>
		<el-card
			shadow="never"
			class="h-full box-border"
			body-class="flex flex-col gap-1 py-3.5! px-4! h-full box-border"
		>
			<div class="flex items-center gap-2 h-5 min-w-0">
				<icon
					:icon="props.icon"
					width="16"
					height="16"
					class="shrink-0 text-secondary"
					aria-hidden="true"
				/>
				<span
					:title="props.label"
					class="flex-1 min-w-0 truncate text-help"
				>
					{{ props.label }}
				</span>

				<el-tooltip
					v-if="props.lastUpdated"
					:content="updated"
					placement="top"
				>
					<icon
						:icon="props.stale ? 'mdi:alert-outline' : 'mdi:information-outline'"
						width="14"
						height="14"
						:class="['shrink-0', props.stale ? 'text-warning' : 'text-muted']"
						:aria-label="updated"
						role="img"
						data-test-id="stat-tile-updated"
					/>
				</el-tooltip>
			</div>

			<el-skeleton
				v-if="props.loading && props.value === ''"
				class="stat-tile__skeleton"
				animated
			>
				<template #template>
					<el-skeleton-item variant="text" />
				</template>
			</el-skeleton>

			<span
				v-else
				:title="figure === '' ? undefined : figure"
				class="stat-tile__value truncate"
				data-test-id="stat-tile-value"
			>
				{{ props.value === '' ? '—' : props.value }}
				<span
					v-if="props.unit && props.value !== ''"
					class="stat-tile__unit"
				>
					{{ props.unit }}
				</span>
			</span>

			<span
				:title="props.hint"
				:class="['stat-tile__hint truncate', props.hintDanger ? 'text-danger' : props.stale && props.hint ? 'text-warning' : 'text-secondary']"
				data-test-id="stat-tile-hint"
			>
				{{ props.hint }}
			</span>

			<div class="h-1 mt-auto">
				<el-progress
					v-if="props.progress !== null && props.progress !== undefined"
					:percentage="Math.max(0, Math.min(100, props.progress))"
					:stroke-width="4"
					:show-text="false"
					:aria-label="props.label"
					:color="METER_COLORS"
				/>
			</div>
		</el-card>
	</component>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { RouterLink } from 'vue-router';

import { ElCard, ElProgress, ElSkeleton, ElSkeletonItem, ElTooltip } from 'element-plus';

import { Icon } from '@iconify/vue';
import { useNow } from '@vueuse/core';

import { formatRelativeTime } from '../../notifications/notifications.utils';
import { useIsAdmin } from '../composables/useIsAdmin';

import type { IStatTileProps } from './stat-tile.types';

defineOptions({
	name: 'StatTile',
});

const props = withDefaults(defineProps<IStatTileProps>(), {
	unit: undefined,
	hint: undefined,
	hintDanger: false,
	lastUpdated: null,
	stale: false,
	progress: null,
	loading: false,
	to: undefined,
});

const { t, locale } = useI18n();

const { isAdmin } = useIsAdmin();

// Each colour applies below its percentage: the primary one until 75 %, the warning one until 90 %, danger from there
const METER_COLORS = [
	{ color: 'var(--el-color-primary)', percentage: 75 },
	{ color: 'var(--el-color-warning)', percentage: 90 },
	{ color: 'var(--el-color-danger)', percentage: 101 },
];

const linked = computed<boolean>((): boolean => props.to !== undefined && isAdmin.value);

const figure = computed<string>((): string => (props.value === '' ? '' : [props.value, props.unit].filter((part) => part).join(' ')));

const now = useNow({ interval: 30_000 });

const updated = computed<string>((): string =>
	props.lastUpdated
		? t(props.stale ? 'statsModule.texts.stale' : 'statsModule.texts.updated', {
				time: formatRelativeTime(props.lastUpdated, locale.value, now.value),
			})
		: ''
);
</script>

<style scoped>
.stat-tile {
	color: inherit;
	border-radius: var(--fb-radius-card);
}

.stat-tile.is-link:hover :deep(.el-card) {
	border-color: var(--el-color-primary);
}

.stat-tile__value {
	height: 34px;
	font-size: 26px;
	line-height: 34px;
	font-weight: 600;
	font-variant-numeric: tabular-nums;
	color: var(--el-text-color-primary);
}

.stat-tile__unit {
	font-size: 14px;
	font-weight: 500;
	color: var(--el-text-color-secondary);
}

.stat-tile__skeleton {
	display: flex;
	align-items: center;
	height: 34px;
}

.stat-tile__hint {
	height: 18px;
	font-size: 12.5px;
	line-height: 18px;
}
</style>
