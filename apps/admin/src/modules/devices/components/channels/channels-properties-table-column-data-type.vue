<template>
	<span
		class="inline-block max-w-full box-border px-2 rounded-[4px] border border-solid border-default text-[12.5px] leading-[18px] text-regular truncate align-middle"
		:title="label"
	>
		{{ label }}
	</span>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

import type { IChannelsPropertiesTableColumnDataTypeProps } from './channels-properties-table-column-data-type.types';

defineOptions({
	name: 'ChannelsPropertiesTableColumnDataType',
});

const props = defineProps<IChannelsPropertiesTableColumnDataTypeProps>();

const { t } = useI18n();

const label = computed<string>((): string =>
	[t(`devicesModule.dataTypes.${props.property.dataType}`), props.property.unit].filter(Boolean).join(' · ')
);
</script>
