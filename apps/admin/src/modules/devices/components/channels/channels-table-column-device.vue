<template>
	<!-- The device's name is a link to it; the row itself opens the channel -->
	<router-link
		v-if="props.device"
		:to="{ name: RouteNames.DEVICE, params: { id: props.device.id } }"
		class="block truncate text-body text-primary no-underline hover:underline"
		data-test-id="channel-device"
		@click.stop
		@keydown.enter.stop
	>
		{{ props.device.name }}
	</router-link>
	<span
		v-else
		class="text-help"
	>
		—
	</span>
</template>

<script setup lang="ts">
import { RouterLink } from 'vue-router';

import { RouteNames } from '../../devices.constants';

import type { IChannelsTableColumnDeviceProps } from './channels-table-column-device.types';

defineOptions({
	name: 'ChannelsTableColumnDevice',
});

const props = defineProps<IChannelsTableColumnDeviceProps>();
</script>
