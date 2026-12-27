<template>
	<span class="block text-body truncate">{{ channel?.name || property.channel }}</span>
</template>

<script setup lang="ts">
import { onMounted } from 'vue';

import { useChannel } from '../../composables/composables';

import type { IChannelsPropertiesTableColumnChannelProps } from './channels-properties-table-column-channel.types';

defineOptions({
	name: 'ChannelsPropertiesTableColumnChannel',
});

const props = defineProps<IChannelsPropertiesTableColumnChannelProps>();

const { channel, fetchChannel } = useChannel({ id: props.property.channel });

onMounted((): void => {
	fetchChannel().catch(() => {
		// Could be ignored
	});
});
</script>
