<template>
	<el-card
		shadow="never"
		body-class="px-2! py-2!"
		data-test-id="device-usage"
	>
		<template #header>
			<h2 class="text-card-title m-0">{{ t('devicesModule.headings.devices.usedIn') }}</h2>
		</template>

		<router-link
			v-for="row in rows"
			:key="row.key"
			:to="row.to"
			class="flex items-center gap-3 px-2 py-1.5 rounded text-regular no-underline hover:bg-fill-light"
			:data-test-id="`device-usage-${row.key}`"
		>
			<icon
				:icon="row.icon"
				width="18"
				height="18"
				class="shrink-0"
			/>
			<span class="flex flex-col flex-1 min-w-0">
				<span class="text-body">{{ row.label }}</span>
				<span
					v-if="row.names"
					class="text-help truncate"
					:title="row.names"
				>
					{{ row.names }}
				</span>
			</span>
			<span class="text-help tabular-nums">{{ row.count }}</span>
			<icon
				icon="mdi:chevron-right"
				width="18"
				height="18"
				class="shrink-0 text-secondary"
			/>
		</router-link>
	</el-card>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import type { RouteLocationRaw } from 'vue-router';

import { ElCard } from 'element-plus';

import { Icon } from '@iconify/vue';

import { RouteNames as DashboardRouteNames } from '../../../dashboard/dashboard.constants';
import { RouteNames as ScenesRouteNames } from '../../../scenes/scenes.constants';
import { useDeviceUsage } from '../../composables/composables';

import type { IDeviceUsageProps } from './device-usage.types';

defineOptions({
	name: 'DeviceUsage',
});

interface IUsageRow {
	key: string;
	icon: string;
	label: string;
	count: string;
	names: string;
	to: RouteLocationRaw;
}

const props = defineProps<IDeviceUsageProps>();

const { t } = useI18n();

const { scenes, pages } = useDeviceUsage(() => props.device.id);

// A single user opens at once, more of them open their list
const rows = computed<IUsageRow[]>((): IUsageRow[] =>
	[
		{
			key: 'scenes',
			icon: 'mdi:play-box-multiple-outline',
			label: t('devicesModule.labels.scenes'),
			items: scenes.value,
			list: ScenesRouteNames.SCENES,
			detail: ScenesRouteNames.SCENES_EDIT,
		},
		{
			key: 'pages',
			icon: 'mdi:view-dashboard-outline',
			label: t('devicesModule.labels.displayPages'),
			items: pages.value,
			list: DashboardRouteNames.PAGES,
			detail: DashboardRouteNames.PAGE,
		},
	].map(({ key, icon, label, items, list, detail }) => ({
		key,
		icon,
		label,
		count: items === null ? '—' : String(items.length),
		names: (items ?? []).map((item) => item.name).join(', '),
		to: items?.length === 1 ? { name: detail, params: { id: items[0].id } } : { name: list },
	}))
);
</script>
