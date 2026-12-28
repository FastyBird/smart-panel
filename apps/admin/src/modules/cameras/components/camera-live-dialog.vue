<template>
	<el-dialog
		:model-value="camera !== null"
		:title="camera?.name ?? ''"
		:fullscreen="isTabletLandscape"
		:show-close="false"
		width="min(1040px, 95vw)"
		class="camera-live-dialog"
		modal-class="camera-live-dialog-scrim"
		destroy-on-close
		append-to-body
		data-test-id="camera-live-dialog"
		@update:model-value="onDialogChange"
	>
		<template v-if="camera !== null">
			<camera-stage
				:key="camera.deviceId"
				ref="stage"
				v-model:muted="muted"
				:camera="camera"
				:subtitle="roomNames[camera.deviceId]"
				:class="{ 'is-filled': isTabletLandscape }"
				auto-start
			>
				<template #actions>
					<button
						type="button"
						class="camera-stage__button"
						:title="t('camerasModule.buttons.close')"
						:aria-label="t('camerasModule.buttons.close')"
						data-test-id="camera-live-dialog-close"
						@click="close"
					>
						<icon icon="mdi:close" />
					</button>
				</template>
			</camera-stage>

			<div class="camera-live-dialog__footer">
				<div
					v-if="hasOtherCameras"
					class="flex flex-wrap items-center gap-2"
					role="group"
					:aria-label="t('camerasModule.dialog.switchCamera')"
					data-test-id="camera-live-dialog-switcher"
				>
					<span aria-hidden="true">{{ t('camerasModule.dialog.otherCameras') }}</span>

					<button
						v-for="item in cameras"
						:key="item.deviceId"
						type="button"
						class="camera-live-dialog__camera"
						:aria-pressed="item.deviceId === camera.deviceId"
						data-test-id="camera-live-dialog-camera"
						@click="onSwitchCamera(item.deviceId)"
					>
						{{ item.name }}
					</button>
				</div>

				<router-link
					v-if="canOpenSettings"
					:to="{ name: DevicesRouteNames.DEVICE, params: { id: camera.deviceId } }"
					class="camera-live-dialog__link"
					data-test-id="camera-live-dialog-device"
				>
					{{ t('camerasModule.buttons.openDevice') }}
				</router-link>
			</div>
		</template>
	</el-dialog>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElDialog } from 'element-plus';

import { Icon } from '@iconify/vue';

import { RouteNames as DevicesRouteNames } from '../../devices/devices.constants';
import { useCamerasSettingsLink } from '../composables/useCamerasSettingsLink';
import type { ICamera } from '../store';

import type { ICameraLiveDialogProps } from './camera-live-dialog.types';
import CameraStage from './camera-stage.vue';

defineOptions({
	name: 'CameraLiveDialog',
});

const props = withDefaults(defineProps<ICameraLiveDialogProps>(), {
	roomNames: () => ({}),
});

const emit = defineEmits<{
	(e: 'update:modelValue', value: string | null): void;
}>();

const { t } = useI18n();
// The device page is open to the same people as the settings
const { canOpenSettings } = useCamerasSettingsLink();

const stage = ref<InstanceType<typeof CameraStage> | null>(null);
const muted = ref(true);
const isTabletLandscape = ref(false);

const camera = computed<ICamera | null>(() => props.cameras.find((item) => item.deviceId === props.modelValue) ?? null);

const hasOtherCameras = computed<boolean>(() => props.cameras.some((item) => item.deviceId !== props.modelValue));

const stopPlayer = (): void => {
	stage.value?.stop();
};

const close = (): void => {
	stopPlayer();
	emit('update:modelValue', null);
};

const onDialogChange = (open: boolean): void => {
	if (!open) {
		close();
	}
};

const onSwitchCamera = (deviceId: string): void => {
	if (deviceId !== props.modelValue) {
		emit('update:modelValue', deviceId);
	}
};

// The open camera was removed: clear the model so the stale id cannot reopen the dialog.
watch(
	camera,
	(next) => {
		if (next === null && props.modelValue !== null) {
			emit('update:modelValue', null);
		}
	},
	{ immediate: true }
);

// A parent that sets the model to `null` closes the dialog without `close`; the player is still mounted for this flush.
watch(
	() => props.modelValue,
	(next) => {
		if (next === null) {
			stopPlayer();
		}
	},
	{ flush: 'pre' }
);

let query: MediaQueryList | null = null;

const onQueryChange = (event: MediaQueryListEvent): void => {
	isTabletLandscape.value = event.matches;
};

onMounted(() => {
	if (typeof window.matchMedia !== 'function') {
		return;
	}

	query = window.matchMedia('(min-width: 1024px) and (max-width: 1279px)');
	isTabletLandscape.value = query.matches;
	query.addEventListener('change', onQueryChange);
});

onBeforeUnmount(() => {
	query?.removeEventListener('change', onQueryChange);
});
</script>

<style>
/* Darker than under an ordinary dialog: the other cameras stand right on it, in white */
.camera-live-dialog-scrim {
	background-color: var(--fb-stage-scrim) !important;
}

/* The stage is the dialog: no surface, header or padding of its own */
.camera-live-dialog.el-dialog {
	--el-dialog-bg-color: transparent;
	--el-dialog-padding-primary: 0;
	box-shadow: none;
}

.camera-live-dialog.el-dialog.is-fullscreen {
	--el-dialog-bg-color: var(--fb-stage-bg);
}

.camera-live-dialog.is-fullscreen .el-dialog__body {
	display: flex;
	flex-direction: column;
	height: 100%;
}

.camera-live-dialog.is-fullscreen .camera-stage {
	flex: 1;
	min-height: 0;
}

.camera-live-dialog .el-dialog__header {
	display: none;
}
</style>

<style scoped>
.camera-live-dialog__footer {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: space-between;
	gap: 8px 16px;
	padding: 10px 0;
	color: var(--el-color-white);
	font-size: 13px;
}

.is-fullscreen .camera-live-dialog__footer {
	padding: 10px 16px;
}

.camera-live-dialog__camera {
	height: 30px;
	padding: 0 12px;
	border: 1px solid var(--fb-stage-text-muted);
	border-radius: 15px;
	background: transparent;
	color: inherit;
	font: inherit;
	cursor: pointer;
}

.camera-live-dialog__camera:hover,
.camera-live-dialog__camera[aria-pressed='true'] {
	background-color: var(--fb-stage-fill-strong);
}

.camera-live-dialog__camera:focus-visible,
.camera-live-dialog__link:focus-visible {
	outline: 2px solid var(--el-color-white);
	outline-offset: 2px;
}

.camera-live-dialog__link {
	margin-left: auto;
	color: inherit;
	text-decoration: underline;
}

@media (pointer: coarse) {
	.camera-live-dialog__camera {
		height: 44px;
		border-radius: 22px;
	}
}
</style>
