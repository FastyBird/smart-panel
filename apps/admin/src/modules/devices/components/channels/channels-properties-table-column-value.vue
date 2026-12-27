<template>
	<span
		class="block text-[14px] leading-[22px] font-600 text-default tabular-nums truncate"
		:title="exactValue(props.property)"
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

const { displayValue, exactValue } = useChannelPropertyValue();

const value = computed<string>((): string => displayValue(props.property));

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
