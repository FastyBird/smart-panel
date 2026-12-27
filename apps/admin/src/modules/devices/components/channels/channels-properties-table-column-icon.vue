<template>
	<span
		class="icon-tile"
		aria-hidden="true"
	>
		<icon
			:icon="iconName"
			width="18"
			height="18"
		/>
	</span>
</template>

<script setup lang="ts">
import { Icon } from '@iconify/vue';

import { useChannelPropertyIcon } from '../../composables/composables';

import type { IChannelsPropertiesTableColumnIconProps } from './channels-properties-table-column-icon.types';

defineOptions({
	name: 'ChannelsPropertiesTableColumnIcon',
});

const props = defineProps<IChannelsPropertiesTableColumnIconProps>();

const { icon: iconName } = useChannelPropertyIcon({ id: props.property.id });
</script>
