<template>
	<!-- The Cameras panel of the overview: snapshots of the first cameras, never live video, so it takes no relay session.
	     A home without cameras, or with the module turned off, has no panel -->
	<el-card
		v-if="cameras.length > 0"
		shadow="never"
		body-class="grid grid-cols-2 tp:grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-3 py-3.5! px-4!"
		footer-class="flex flex-wrap gap-x-4 gap-y-1 py-2.5! px-4! text-help"
		data-test-id="cameras-overview"
	>
		<template #header>
			<div class="flex flex-wrap items-center gap-2">
				<icon
					icon="mdi:cctv"
					width="18"
					height="18"
					class="shrink-0 text-secondary"
					aria-hidden="true"
				/>
				<h2 class="flex-1 text-card-title m-0">{{ t('camerasModule.headings.cameras') }}</h2>
				<span
					v-if="onlineCount !== null"
					class="text-help"
					data-test-id="cameras-overview-online"
				>
					{{ t('camerasModule.overview.online', { online: onlineCount, total: cameras.length }) }}
				</span>
				<relay-status-chip
					:status="relayStatusStore.status"
					:stale="relayStatusStore.stale"
					sessions
				/>
			</div>
		</template>

		<camera-tile
			v-for="camera in cameras.slice(0, SHOWN)"
			:key="camera.deviceId"
			:camera="camera"
			:online="isOnline(camera)"
			compact
			@open="onOpen"
		/>

		<template #footer>
			<router-link
				:to="{ name: RouteNames.CAMERAS }"
				class="text-link no-underline hover:underline"
				data-test-id="cameras-overview-open"
			>
				{{ t('camerasModule.buttons.openCameras') }}
			</router-link>
			<span>{{ t('camerasModule.overview.note', { seconds: intervalMs / 1000 }) }}</span>
		</template>
	</el-card>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted } from 'vue';
import { useI18n } from 'vue-i18n';
import { RouterLink, useRouter } from 'vue-router';

import { ElCard } from 'element-plus';

import { Icon } from '@iconify/vue';

import { injectStoresManager } from '../../../common';
import { devicesStoreKey } from '../../devices/store/keys';
import { RouteNames } from '../cameras.constants';
import { useCamerasSnapshotInterval } from '../composables/useCamerasSnapshotInterval';
import type { ICamera } from '../store';
import { camerasStoreKey, relayStatusStoreKey } from '../store/keys';

import CameraTile from './camera-tile.vue';
import RelayStatusChip from './relay-status-chip.vue';

defineOptions({
	name: 'CamerasOverview',
});

// One row on desktop; the rest is on the cameras page
const SHOWN = 4;

const { t } = useI18n();
const router = useRouter();

const storesManager = injectStoresManager();
const camerasStore = storesManager.getStore(camerasStoreKey);
const relayStatusStore = storesManager.getStore(relayStatusStoreKey);
const devicesStore = storesManager.getStore(devicesStoreKey);

const { intervalMs } = useCamerasSnapshotInterval();

const cameras = computed<ICamera[]>(() => camerasStore.findAll());

const isOnline = (camera: ICamera): boolean | null => devicesStore.findById(camera.deviceId)?.status.online ?? null;

// Known once the devices are loaded
const onlineCount = computed<number | null>(() => {
	const states = cameras.value.map(isOnline);

	return states.includes(null) ? null : states.filter((online) => online).length;
});

const onOpen = (deviceId: string): void => {
	void router.push({ name: RouteNames.CAMERAS, query: { camera: deviceId } });
};

let releasePolling: (() => void) | null = null;
let left = false;

/** Reads the cameras and their devices again; it fails only when the panel shows cameras that could not be read again */
const refresh = async (): Promise<void> => {
	let failure: unknown = null;

	try {
		await camerasStore.fetch();
	} catch (error: unknown) {
		// The cameras page explains what is wrong; the overview shows the cameras it knows, or no panel
		failure = error;
	}

	if (left || cameras.value.length === 0) {
		return;
	}

	releasePolling ??= relayStatusStore.startPolling();

	await devicesStore.fetch();

	if (failure !== null) {
		throw failure;
	}
};

onMounted((): void => {
	refresh().catch((): void => undefined);
});

onBeforeUnmount((): void => {
	left = true;
	releasePolling?.();
});

defineExpose({ refresh });
</script>
