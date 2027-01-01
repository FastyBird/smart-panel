<template>
	<relay-status-panel
		:status="relayStatusStore.status"
		:stale="relayStatusStore.stale"
	/>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue';

import { injectStoresManager } from '../../../common';
import { relayStatusStoreKey } from '../store/keys';

import RelayStatusPanel from './relay-status-panel.vue';

defineOptions({
	name: 'CamerasConfigStatus',
});

const relayStatusStore = injectStoresManager().getStore(relayStatusStoreKey);

let releasePolling: (() => void) | null = null;

onMounted((): void => {
	releasePolling = relayStatusStore.startPolling();
});

onBeforeUnmount((): void => {
	releasePolling?.();

	releasePolling = null;
});
</script>
