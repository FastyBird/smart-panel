<template>
	<div
		class="flex flex-col gap-4"
		data-test-id="camera-device-section"
	>
		<template v-if="loadError === null && camera !== null">
			<camera-stage
				:key="device.id"
				ref="stage"
				:camera="camera"
				:subtitle="roomName"
				:snapshot-active="active"
			/>

			<camera-profiles-table :camera="camera" />
		</template>

		<el-card
			v-else-if="loadError !== null"
			shadow="never"
		>
			<state-view
				v-if="loadError === 'module_disabled'"
				kind="empty"
				icon="mdi:power-plug-off-outline"
				:title="t('camerasModule.states.moduleDisabled')"
			>
				<template
					v-if="canOpenSettings"
					#action
				>
					<router-link :to="settingsRoute">
						<el-link type="primary">
							{{ t('camerasModule.buttons.openSettings') }}
						</el-link>
					</router-link>
				</template>
			</state-view>

			<state-view
				v-else-if="loadError === 'not_found'"
				kind="empty"
				icon="mdi:cctv-off"
				:title="t('camerasModule.section.noStream')"
			/>

			<state-view
				v-else-if="loadError === 'failed'"
				kind="error"
				:title="t('camerasModule.section.loadFailed')"
			>
				<template #action>
					<el-button
						data-test-id="camera-section-retry"
						@click="load"
					>
						{{ t('camerasModule.buttons.retry') }}
					</el-button>
				</template>
			</state-view>
		</el-card>
	</div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElButton, ElCard, ElLink } from 'element-plus';

import { StateView, injectStoresManager } from '../../../common';
import { spacesStoreKey } from '../../spaces/store/keys';
import { CamerasApiException } from '../cameras.exceptions';
import { isModuleDisabledException } from '../cameras.utils';
import { useCamerasSettingsLink } from '../composables/useCamerasSettingsLink';
import type { ICamera } from '../store';
import { camerasStoreKey } from '../store/keys';

import type { ICameraDeviceSectionProps } from './camera-device-section.types';
import CameraProfilesTable from './camera-profiles-table.vue';
import CameraStage from './camera-stage.vue';

defineOptions({
	name: 'CameraDeviceSection',
});

const props = withDefaults(defineProps<ICameraDeviceSectionProps>(), {
	active: true,
});

const { t } = useI18n();

const storesManager = injectStoresManager();
const camerasStore = storesManager.getStore(camerasStoreKey);
const spacesStore = storesManager.getStore(spacesStoreKey);
const { canOpenSettings, settingsRoute } = useCamerasSettingsLink();

const stage = ref<InstanceType<typeof CameraStage> | null>(null);

const loadError = ref<'module_disabled' | 'not_found' | 'failed' | null>(null);

const camera = computed<ICamera | null>(() => camerasStore.findById(props.device.id));

const roomName = computed<string | null>(() => (props.device.roomId ? (spacesStore.findById(props.device.roomId)?.name ?? null) : null));

let loadId = 0;

const load = async (): Promise<void> => {
	const id = ++loadId;

	loadError.value = null;

	try {
		await camerasStore.get({ deviceId: props.device.id });
	} catch (error) {
		// A response for a device the section has since switched away from changes nothing.
		if (id !== loadId) {
			return;
		}

		if (isModuleDisabledException(error)) {
			loadError.value = 'module_disabled';
		} else if (error instanceof CamerasApiException && error.code === 404) {
			loadError.value = 'not_found';
		} else {
			loadError.value = 'failed';
		}
	}
};

watch(
	() => props.device.id,
	() => {
		void load();
	},
	{ immediate: true }
);

// The store replaces a camera object whenever it reads it again, so a new one after a failed load (a reconnect refresh,
// the cameras list) is fresh data that resolves the failure.
watch(camera, (next, previous) => {
	if (loadError.value !== null && next !== null && next !== previous) {
		loadError.value = null;
	}
});

// The overview tab stays mounted while another tab is open; a live view must not keep streaming behind it.
watch(
	() => props.active,
	(active) => {
		if (!active) {
			stage.value?.stop();
		}
	}
);
</script>
