<template>
	<span
		class="icon-tile"
		aria-hidden="true"
	>
		<icon
			:icon="channelPropertyIcon(props.property.category)"
			width="18"
			height="18"
		/>
	</span>
</template>

<script setup lang="ts">
import { Icon } from '@iconify/vue';

import { channelPropertyIcon } from '../../composables/composables';

import type { IChannelsPropertiesTableColumnIconProps } from './channels-properties-table-column-icon.types';

defineOptions({
	name: 'ChannelsPropertiesTableColumnIcon',
});

const props = defineProps<IChannelsPropertiesTableColumnIconProps>();
</script>
