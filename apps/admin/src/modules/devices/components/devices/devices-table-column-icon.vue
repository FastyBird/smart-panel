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

import { useDeviceIcon } from '../../composables/composables';

import type { IDevicesTableColumnIconProps } from './devices-table-column-icon.types';

defineOptions({
	name: 'DevicesTableColumnIcon',
});

const props = defineProps<IDevicesTableColumnIconProps>();

const { icon: iconName } = useDeviceIcon({ id: props.device.id });
</script>
