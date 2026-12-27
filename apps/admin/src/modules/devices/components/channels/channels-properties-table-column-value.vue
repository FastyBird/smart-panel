<template>
	<span
		class="block text-[14px] leading-[22px] font-600 text-default tabular-nums truncate"
		:title="exactValue"
	>
		{{ value }}
		<span
			v-if="trendIcon"
			:title="trendLabel"
		>
			{{ trendIcon }}
		</span>
	</span>
</template>

<script setup lang="ts">
import { computed } from 'vue';

import { useChannelPropertyValue } from '../../composables/composables';

import type { IChannelsPropertiesTableColumnValueProps } from './channels-properties-table-column-value.types';

defineOptions({
	name: 'ChannelsPropertiesTableColumnValue',
});

const props = defineProps<IChannelsPropertiesTableColumnValueProps>();

const { displayValue } = useChannelPropertyValue();

const value = computed<string>((): string => displayValue(props.property));

// The cell rounds a number, the tooltip has it as the device sent it
const exactValue = computed<string>((): string => {
	const reading = props.property.value?.value;

	return typeof reading === 'number' ? [reading, props.property.unit].filter((part) => part !== null).join(' ') : value.value;
});

const trendIcon = computed(() => {
	const val = props.property.value;
	if (val !== null && typeof val === 'object' && 'trend' in val) {
		switch (val.trend) {
			case 'rising':
				return '↑';
			case 'falling':
				return '↓';
			case 'stable':
				return '→';
		}
	}
	return null;
});

const trendLabel = computed(() => {
	const val = props.property.value;
	if (val !== null && typeof val === 'object' && 'trend' in val) {
		return val.trend ?? '';
	}
	return '';
});
</script>
