<template>
	<!-- The status cards of the system info page: hardware and the network -->
	<el-card
		shadow="never"
		body-class="p-4!"
	>
		<template #header>
			<h2 class="text-card-title m-0">{{ t('systemModule.headings.system.hardware') }}</h2>
		</template>

		<kv-grid
			:items="hardware"
			:cols="2"
		/>
	</el-card>

	<el-card
		shadow="never"
		body-class="p-4!"
	>
		<template #header>
			<h2 class="text-card-title m-0">{{ t('systemModule.headings.system.network') }}</h2>
		</template>

		<kv-grid
			:items="network"
			:cols="2"
		/>
	</el-card>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElCard } from 'element-plus';

import { KvGrid, type KvGridItem, useNumberFormat } from '../../../../common';

import type { ISystemInfoDetailProps } from './system-info-detail.types';

defineOptions({
	name: 'SystemInfoDetail',
});

const props = defineProps<ISystemInfoDetailProps>();

const { t } = useI18n();
const { format } = useNumberFormat();

const megabytes = (bytes: number): string => `${format(bytes / 1024 / 1024, { maximumFractionDigits: 0 })} MB`;

const temperature = (value: number | null | undefined): string | null =>
	value === null || value === undefined ? null : `${format(value, { maximumFractionDigits: 1 })} °C`;

const hardware = computed<KvGridItem[]>(() => {
	const info = props.systemInfo;

	return [
		{
			label: t('systemModule.systemInfo.cpuLoad'),
			value: info ? `${format(info.cpuLoad, { maximumFractionDigits: 2 })} %` : null,
		},
		{
			label: t('systemModule.systemInfo.memoryUsage'),
			value: info ? `${megabytes(info.memory.used)} / ${megabytes(info.memory.total)}` : null,
		},
		{ label: t('systemModule.systemInfo.cpuTemperature'), value: temperature(info?.temperature.cpu) },
		{ label: t('systemModule.systemInfo.gpuTemperature'), value: temperature(info?.temperature.gpu) },
	];
});

const network = computed<KvGridItem[]>(() => [
	{ label: t('systemModule.systemInfo.hostname'), value: props.systemInfo?.defaultNetwork.hostname, mono: true },
	{ label: t('systemModule.systemInfo.networkInterface'), value: props.systemInfo?.defaultNetwork.interface, mono: true },
	{ label: t('systemModule.systemInfo.ip4Address'), value: props.systemInfo?.defaultNetwork.ip4, mono: true },
	{ label: t('systemModule.systemInfo.ip6Address'), value: props.systemInfo?.defaultNetwork.ip6, mono: true },
	{ label: t('systemModule.systemInfo.macAddress'), value: props.systemInfo?.defaultNetwork.mac, mono: true },
]);
</script>
