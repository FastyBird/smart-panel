<template>
	<span
		class="icon-tile"
		aria-hidden="true"
	>
		<icon
			:icon="iconName"
			width="20"
			height="20"
		/>
	</span>
</template>

<script setup lang="ts">
import { Icon } from '@iconify/vue';

import { useChannelIcon } from '../../composables/composables';

import type { IChannelsTableColumnIconProps } from './channels-table-column-icon.types';

defineOptions({
	name: 'ChannelsTableColumnIcon',
});

const props = defineProps<IChannelsTableColumnIconProps>();

const { icon: iconName } = useChannelIcon({ id: props.channel.id });
</script>
