<template>
	<!-- Template 6: the System panel -->
	<el-card
		v-loading="props.loading"
		shadow="never"
		body-class="p-4!"
		data-test-id="system-information"
	>
		<template #header>
			<h2 class="text-card-title m-0">{{ t('statsModule.headings.systemInformation') }}</h2>
		</template>

		<kv-grid
			:items="items"
			:cols="2"
			class="grid-cols-2! gap-x-4! gap-y-3.5!"
		/>
	</el-card>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElCard, vLoading } from 'element-plus';

import { KvGrid, type KvGridItem, useDayTime, useNumberFormat } from '../../../common';
import { useIsAdmin } from '../composables/useIsAdmin';

import type { ISystemInformationProps } from './system-information.types';

defineOptions({
	name: 'SystemInformation',
});

const props = withDefaults(defineProps<ISystemInformationProps>(), {
	loading: false,
});

const { t } = useI18n();
const { format } = useNumberFormat();
const { formatDayTime } = useDayTime();
const { isAdmin } = useIsAdmin();

const gigabytes = (bytes: number): string => format(bytes / 1024 ** 3, { maximumFractionDigits: 1 });

const storage = computed<string | null>((): string | null => {
	const disk = props.systemInfo?.primaryStorage;

	return disk
		? t('statsModule.fields.systemInformation.storage.used', { used: gigabytes(disk.used), total: gigabytes(disk.size), unit: 'GB' })
		: null;
});

const items = computed<KvGridItem[]>((): KvGridItem[] => [
	{
		label: t('statsModule.fields.systemInformation.operatingSystem.title'),
		value: [props.systemInfo?.os.distro, props.systemInfo?.os.release].filter((part) => part).join(' '),
	},
	{ label: t('statsModule.fields.systemInformation.hostname.title'), value: props.systemInfo?.defaultNetwork.hostname },
	{ label: t('statsModule.fields.systemInformation.ipAddress.title'), value: props.systemInfo?.defaultNetwork.ip4 },
	{ label: t('statsModule.fields.systemInformation.storage.title'), value: storage.value },
	// Only admins and owners may read the backups
	...(isAdmin.value
		? [
				{
					label: t('statsModule.fields.systemInformation.lastBackup.title'),
					value: props.lastBackup ? formatDayTime(props.lastBackup) : props.lastBackup === null ? t('statsModule.texts.noBackup') : null,
				},
			]
		: []),
	{
		label: t('statsModule.fields.systemInformation.displaysOnline.title'),
		value:
			props.displaysTotal === null
				? null
				: t('statsModule.fields.systemInformation.displaysOnline.count', { online: props.displaysOnline, total: props.displaysTotal }),
	},
]);
</script>
