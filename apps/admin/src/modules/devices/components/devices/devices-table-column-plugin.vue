<template>
	<span
		class="inline-block max-w-full box-border px-2 rounded-[4px] border border-solid border-default text-[12.5px] leading-[18px] text-regular truncate align-middle"
		:title="label"
		data-test-id="device-integration"
	>
		{{ label }}
	</span>
</template>

<script setup lang="ts">
import { computed } from 'vue';

import { useDevicesPlugin } from '../../composables/composables';

import type { IDevicesTableColumnPluginProps } from './devices-table-column-plugin.types';

defineOptions({
	name: 'DevicesTableColumnPlugin',
});

const props = defineProps<IDevicesTableColumnPluginProps>();

const { plugin } = useDevicesPlugin({ type: props.device.type });

const label = computed<string>((): string => plugin.value?.name || props.device.type);
</script>
