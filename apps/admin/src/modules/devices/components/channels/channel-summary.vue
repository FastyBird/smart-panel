<template>
	<el-card
		shadow="never"
		data-test-id="channel-summary"
	>
		<kv-grid
			:items="items"
			class="grid-cols-[repeat(auto-fit,minmax(145px,1fr))]!"
		>
			<kv-grid-row :label="t('devicesModule.table.channels.columns.device.title')">
				<router-link
					:to="{ name: RouteNames.DEVICE, params: { id: props.channel.device } }"
					class="text-link no-underline hover:underline"
				>
					{{ device?.name ?? props.channel.device }}
				</router-link>
			</kv-grid-row>
			<kv-grid-row :label="t('devicesModule.table.devices.columns.type.title')">{{ plugin?.name ?? props.channel.type }}</kv-grid-row>
			<kv-grid-row
				v-if="props.channel.identifier"
				:label="t('devicesModule.fields.devices.identifier.title')"
				mono
			>
				{{ props.channel.identifier }}
			</kv-grid-row>
		</kv-grid>
	</el-card>
</template>

<script setup lang="ts">
import { computed, onBeforeMount } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElCard } from 'element-plus';

import { KvGrid, type KvGridItem, KvGridRow } from '../../../../common';
import { useChannelsPlugin, useDevice } from '../../composables/composables';
import { RouteNames } from '../../devices.constants';

import type { IChannelSummaryProps } from './channel-summary.types';

defineOptions({
	name: 'ChannelSummary',
});

const props = defineProps<IChannelSummaryProps>();

const { t } = useI18n();

const { device, fetchDevice } = useDevice({ id: props.channel.device });
const { plugin } = useChannelsPlugin({ type: props.channel.type });

const items = computed<KvGridItem[]>((): KvGridItem[] => [
	{ label: t('devicesModule.texts.devices.category'), value: t(`devicesModule.categories.channels.${props.channel.category}`) },
]);

onBeforeMount((): void => {
	if (device.value === null) {
		fetchDevice().catch((): void => {
			// The device is then named by its id
		});
	}
});
</script>
