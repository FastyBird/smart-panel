<template>
	<!-- The dark frame around one camera: its name and state above the picture, the controls below it. Keyed by the camera -->
	<section
		ref="root"
		class="camera-stage"
		:aria-label="camera.name"
		data-test-id="camera-stage"
	>
		<header class="camera-stage__title">
			<div class="flex flex-col flex-1 min-w-0">
				<span class="font-600 truncate">{{ camera.name }}</span>
				<span
					v-if="subtitle"
					class="camera-stage__muted truncate"
					data-test-id="camera-stage-subtitle"
				>
					{{ subtitle }}
				</span>
			</div>

			<span
				v-if="isPlaying"
				class="camera-stage__pill is-live"
				data-test-id="camera-stage-live"
			>
				{{ t('camerasModule.states.live') }} · {{ elapsed }}
			</span>
			<span
				v-else-if="snapshotAge !== null"
				class="camera-stage__pill"
				data-test-id="camera-stage-age"
			>
				{{ t('camerasModule.states.snapshotTaken', { age: formatSnapshotAge(snapshotAge, locale) }) }}
			</span>

			<slot name="actions" />
		</header>

		<camera-player
			ref="player"
			:device-id="camera.deviceId"
			:profile="selectedProfile"
			:auto-start="autoStart"
			:snapshot-active="snapshotActive"
			:muted="muted"
			variant="large"
			class="camera-stage__player"
			@state-change="onStateChange"
			@mime-change="mime = $event"
		/>

		<footer class="camera-stage__bar">
			<button
				type="button"
				class="camera-stage__button"
				:disabled="!isActive && !canPlay"
				:title="isActive ? t('camerasModule.buttons.pause') : t('camerasModule.states.play')"
				:aria-label="isActive ? t('camerasModule.buttons.pause') : t('camerasModule.states.play')"
				data-test-id="camera-stage-play"
				@click="onTogglePlay"
			>
				<icon :icon="isActive ? 'mdi:pause' : 'mdi:play-outline'" />
			</button>

			<button
				type="button"
				class="camera-stage__button"
				:disabled="!isPlaying"
				:title="muted ? t('camerasModule.buttons.unmute') : t('camerasModule.buttons.mute')"
				:aria-label="muted ? t('camerasModule.buttons.unmute') : t('camerasModule.buttons.mute')"
				data-test-id="camera-stage-mute"
				@click="muted = !muted"
			>
				<icon :icon="muted ? 'mdi:volume-off' : 'mdi:volume-high'" />
			</button>

			<el-segmented
				v-if="profileOptions.length > 1"
				:model-value="selectedProfile ?? undefined"
				:options="profileOptions"
				:aria-label="t('camerasModule.profiles.selector')"
				class="camera-stage__profiles"
				data-test-id="camera-stage-profiles"
				@update:model-value="selectedProfile = String($event)"
			/>

			<span
				class="camera-stage__muted camera-stage__transport"
				data-test-id="camera-stage-transport"
			>
				{{ transport }}
			</span>

			<button
				type="button"
				class="camera-stage__button camera-stage__snapshot"
				:disabled="snapshot.loading.value"
				:title="t('camerasModule.buttons.snapshot')"
				:aria-label="t('camerasModule.buttons.snapshot')"
				data-test-id="camera-stage-snapshot"
				@click="onSnapshot"
			>
				<icon icon="mdi:camera-outline" />
			</button>

			<button
				type="button"
				class="camera-stage__button"
				:title="t('camerasModule.buttons.fullScreen')"
				:aria-label="t('camerasModule.buttons.fullScreen')"
				data-test-id="camera-stage-fullscreen"
				@click="onFullscreen"
			>
				<icon icon="mdi:fullscreen" />
			</button>
		</footer>
	</section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElSegmented } from 'element-plus';

import { Icon } from '@iconify/vue';
import { useNow } from '@vueuse/core';

import { useFlashMessage } from '../../../common';
import { cameraProfileName, codecLabel, formatSnapshotAge, isLiveViewAvailable } from '../cameras.utils';
import { useCameraSnapshot } from '../composables/useCameraSnapshot';
import { describeMime } from '../live/codecs';
import type { LiveViewState } from '../live/live-view-machine';
import type { ICameraProfile } from '../store';

import CameraPlayer from './camera-player.vue';
import type { ICameraStageProps } from './camera-stage.types';

defineOptions({
	name: 'CameraStage',
});

const props = withDefaults(defineProps<ICameraStageProps>(), {
	subtitle: null,
	autoStart: false,
	snapshotActive: true,
});

// The parent keeps it when it replaces the stage by the one of another camera
const muted = defineModel<boolean>('muted', { default: true });

const { t, locale } = useI18n();
const flashMessage = useFlashMessage();

const root = ref<HTMLElement | null>(null);
const player = ref<InstanceType<typeof CameraPlayer> | null>(null);
const selectedProfile = ref<string | null>(null);
const mime = ref<string | null>(null);
const playerState = ref<LiveViewState>('snapshot');
const playingSince = ref<number | null>(null);

const now = useNow({ interval: 1000 });

const availableProfiles = computed<ICameraProfile[]>(() => props.camera.profiles.filter((profile) => profile.available));

const profileOptions = computed(() => availableProfiles.value.map((profile) => ({ label: cameraProfileName(profile, t), value: profile.id })));

const currentProfile = computed<ICameraProfile | null>(() => availableProfiles.value.find((profile) => profile.id === selectedProfile.value) ?? null);

const isPlaying = computed<boolean>(() => playerState.value === 'playing');

// A session is open, being opened or tried again on its own: the button ends it, also once no new one can be started
const isActive = computed<boolean>(() => ['requesting', 'connecting', 'playing'].includes(playerState.value) || (player.value?.retrying ?? false));

const canPlay = computed<boolean>(() => isLiveViewAvailable(props.camera) && !['offline', 'module_disabled'].includes(playerState.value));

const snapshotAge = computed<number | null>(() => player.value?.snapshotAge ?? null);

// "00:42", with hours only once there are any
const elapsed = computed<string>(() => {
	const seconds = playingSince.value !== null ? Math.max(0, Math.floor((now.value.getTime() - playingSince.value) / 1000)) : 0;
	const parts = [Math.floor(seconds / 60) % 60, seconds % 60];

	return (seconds >= 3600 ? [Math.floor(seconds / 3600), ...parts] : parts).map((part) => String(part).padStart(2, '0')).join(':');
});

// While it plays, what the stream really carries; before that, what the profile says about itself
const transport = computed<string>(() => {
	const profile = currentProfile.value;
	const resolution = profile?.width != null && profile.height != null ? `${profile.width}×${profile.height}` : null;

	if (!isPlaying.value) {
		const known = [codecLabel(profile?.videoCodec ?? null), resolution].filter(Boolean);

		// The name alone would only repeat the selected profile next to it
		return profile !== null && known.length > 0 ? [cameraProfileName(profile, t), ...known].join(' · ') : '';
	}

	const codecs = mime.value !== null ? describeMime(mime.value) : { video: null, audio: null };
	const fps = profile?.fps != null ? t('camerasModule.dialog.fps', { fps: profile.fps }) : null;

	return ['MSE', codecs.video, codecs.audio, resolution, fps].filter(Boolean).join(' · ');
});

const onStateChange = (state: LiveViewState): void => {
	playerState.value = state;
	playingSince.value = state === 'playing' ? Date.now() : null;
};

const onTogglePlay = (): void => {
	if (isActive.value) {
		player.value?.stop();
	} else if (playerState.value === 'snapshot') {
		player.value?.start();
	} else {
		player.value?.retry();
	}
};

const onFullscreen = (): void => {
	if (document.fullscreenElement) {
		void document.exitFullscreen().catch((): void => undefined);
	} else {
		void root.value?.requestFullscreen?.()?.catch((): void => undefined);
	}
};

// Used only for the snapshot button: it never refreshes on its own.
const snapshot = useCameraSnapshot(() => props.camera.deviceId, {
	profile: () => selectedProfile.value,
	refreshMs: null,
	active: () => false,
});

const EXTENSIONS: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

let unmounted = false;

const onSnapshot = async (): Promise<void> => {
	const result = await snapshot.reload({ hq: true });

	// Another profile, or a newer reload, cancelled this one: it neither failed nor produced an image.
	if (result === 'superseded' || unmounted) {
		return;
	}

	// A failed reload keeps the previous image; downloading it would pass it off as a fresh one.
	if (result === 'failed' || snapshot.url.value === null) {
		flashMessage.error(t('camerasModule.dialog.snapshotFailed'));

		return;
	}

	const extension = EXTENSIONS[snapshot.mimeType.value ?? ''] ?? 'jpg';
	const link = document.createElement('a');

	link.href = snapshot.url.value;
	link.download = `${props.camera.name}-${new Date().toISOString().replace(/[:.]/g, '-')}.${extension}`;
	link.click();
};

watch(
	availableProfiles,
	(profiles) => {
		if (!profiles.some((profile) => profile.id === selectedProfile.value)) {
			selectedProfile.value = profiles[0]?.id ?? null;
		}
	},
	{ immediate: true }
);

onBeforeUnmount(() => {
	unmounted = true;
});

defineExpose({ stop: (): void => player.value?.stop() });
</script>

<style scoped>
/* The same dark frame in both themes, as the picture inside it */
.camera-stage {
	display: flex;
	flex-direction: column;
	container-type: inline-size;
	overflow: hidden;
	background-color: var(--fb-stage-bg);
	border-radius: var(--fb-radius-card);
	color: var(--el-color-white);
	font-size: 14px;
	line-height: 20px;
}

.camera-stage__title {
	display: flex;
	align-items: center;
	gap: 10px;
	min-height: 52px;
	box-sizing: border-box;
	padding: 6px 12px 6px 16px;
}

.camera-stage__muted {
	color: var(--fb-stage-text-muted);
	font-size: 12px;
	line-height: 16px;
}

.camera-stage__pill {
	display: inline-flex;
	align-items: center;
	gap: 5px;
	height: 22px;
	padding: 0 8px;
	border-radius: 11px;
	font-size: 12px;
	font-weight: 600;
	font-variant-numeric: tabular-nums;
	white-space: nowrap;
}

.camera-stage__pill.is-live {
	background-color: var(--fb-stage-live);
}

.camera-stage__pill.is-live::before {
	width: 7px;
	height: 7px;
	border-radius: 50%;
	background-color: currentcolor;
	content: '';
}

.camera-stage__player {
	border-radius: 0;
}

.camera-stage__bar {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 6px;
	padding: 8px 10px;
	background-color: var(--fb-stage-bar);
}

.camera-stage__transport {
	flex: 1 1 0;
	text-align: right;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
	font-variant-numeric: tabular-nums;
}

/* A narrow stage: the transport line goes under the buttons */
@container (max-width: 520px) {
	.camera-stage__transport {
		order: 1;
		flex-basis: 100%;
		padding: 0 6px;
		text-align: left;
	}

	.camera-stage__transport:empty {
		display: none;
	}

	.camera-stage__snapshot {
		margin-left: auto;
	}
}

.camera-stage__profiles {
	--el-segmented-color: var(--el-color-white);
	--el-segmented-bg-color: var(--fb-stage-fill);
	--el-segmented-item-selected-bg-color: var(--el-color-white);
	--el-segmented-item-selected-color: var(--fb-stage-bg);
	--el-segmented-item-hover-color: var(--el-color-white);
	--el-segmented-item-hover-bg-color: var(--fb-stage-fill);
	--el-segmented-item-active-bg-color: var(--fb-stage-fill);
	max-width: 100%;
	overflow-x: auto;
}

/* A stage of a given height, full screen or in a full screen dialog: the picture takes what the two bars leave */
.camera-stage:fullscreen,
.camera-stage.is-filled {
	border-radius: 0;
}

.camera-stage:fullscreen .camera-stage__player,
.camera-stage.is-filled .camera-stage__player {
	flex: 1;
	min-height: 0;
	aspect-ratio: auto;
}
</style>

<!-- The title bar's slot gets the same buttons as the control bar -->
<style>
.camera-stage__button {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	flex-shrink: 0;
	width: 36px;
	height: 36px;
	padding: 0;
	border: 0;
	border-radius: 6px;
	background: transparent;
	color: var(--el-color-white);
	font-size: 20px;
	cursor: pointer;
}

.camera-stage__button:hover:not(:disabled) {
	background-color: var(--fb-stage-fill);
}

.camera-stage__button:disabled {
	opacity: 0.4;
	cursor: not-allowed;
}

.camera-stage__button:focus-visible {
	outline: 2px solid var(--el-color-white);
	outline-offset: -2px;
}

@media (pointer: coarse) {
	.camera-stage__button {
		width: 44px;
		height: 44px;
	}
}
</style>
