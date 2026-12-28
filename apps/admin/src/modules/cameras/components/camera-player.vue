<template>
	<div
		class="camera-player"
		:class="[`camera-player--${variant}`]"
		data-test-id="camera-player"
	>
		<img
			v-if="snapshot.url.value !== null"
			:src="snapshot.url.value"
			alt=""
			class="camera-player__snapshot"
			:class="{ 'is-dimmed': isConnecting && !reconnect }"
		/>

		<video
			v-show="state === 'playing'"
			ref="video"
			class="camera-player__video"
			autoplay
			playsinline
			:muted="muted"
			@play="paused = false"
			@playing="paused = false"
			@pause="paused = true"
			@emptied="paused = true"
		/>

		<template v-if="state === 'snapshot'">
			<div
				v-if="!liveAvailable"
				class="camera-player__notice"
				data-test-id="camera-player-live-off"
			>
				<el-tag
					type="info"
					size="small"
					effect="dark"
				>
					{{ t('camerasModule.states.liveOff') }}
				</el-tag>

				<span
					v-if="variant === 'large'"
					class="camera-player__notice-text"
					data-test-id="camera-player-unavailable"
				>
					{{ unavailableSentence }}
				</span>
			</div>

			<div class="camera-player__overlay camera-player__overlay--corner">
				<span
					v-if="snapshotErrorText !== null"
					class="camera-player__pill truncate"
					data-test-id="camera-player-snapshot-error"
				>
					{{ snapshotErrorText }}
				</span>

				<!-- Around the large player the stage tells the age and LIVE -->
				<span
					v-else-if="snapshotAge !== null && variant === 'tile'"
					class="camera-player__pill"
					data-test-id="camera-player-age"
				>
					{{ formatSnapshotAge(snapshotAge, locale) }}
				</span>
			</div>

			<div
				v-if="controls && liveAvailable"
				class="camera-player__overlay"
			>
				<button
					type="button"
					class="camera-player__play"
					data-test-id="camera-player-play"
					@click="startLive"
				>
					<span class="camera-player__play-icon">
						<icon icon="mdi:play-outline" />
					</span>
					<span class="camera-player__pill">{{ t('camerasModule.states.play') }}</span>
				</button>
			</div>
		</template>

		<template v-else-if="isConnecting">
			<div
				v-if="!reconnect"
				class="camera-player__overlay"
				data-test-id="camera-player-connecting"
			>
				<el-icon
					class="is-loading"
					:size="32"
				>
					<icon icon="mdi:loading" />
				</el-icon>
			</div>
		</template>

		<template v-else-if="state === 'playing'">
			<span
				v-if="variant === 'tile'"
				class="camera-player__pill camera-player__live"
				data-test-id="camera-player-live"
			>
				{{ t('camerasModule.states.live') }}
			</span>

			<div
				v-if="paused && controls"
				class="camera-player__overlay"
			>
				<button
					type="button"
					class="camera-player__play"
					data-test-id="camera-player-resume"
					@click="onResume"
				>
					<span class="camera-player__play-icon">
						<icon icon="mdi:play-outline" />
					</span>
					<span class="camera-player__pill">{{ t('camerasModule.states.play') }}</span>
				</button>
			</div>
		</template>

		<div
			v-else
			class="camera-player__overlay camera-player__overlay--message"
			:data-test-id="`camera-player-${state}`"
		>
			<icon
				:icon="messageIcon"
				class="camera-player__message-icon"
			/>

			<strong class="camera-player__title">{{ title }}</strong>

			<span
				v-if="detail !== null"
				class="camera-player__detail"
			>
				{{ detail }}
			</span>

			<div
				v-if="controls && (showRetry || showSettingsLink)"
				class="camera-player__actions"
			>
				<el-button
					v-if="showRetry"
					size="small"
					data-test-id="camera-player-retry"
					@click="retry"
				>
					{{ t('camerasModule.buttons.retry') }}
				</el-button>

				<router-link
					v-if="showSettingsLink"
					:to="settingsRoute"
				>
					<el-link
						:underline="'always'"
						class="camera-player__settings-link"
						data-test-id="camera-player-settings"
					>
						{{ t('camerasModule.buttons.openSettings') }}
					</el-link>
				</router-link>
			</div>
		</div>
	</div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, toRef, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElButton, ElIcon, ElLink, ElTag } from 'element-plus';

import { Icon } from '@iconify/vue';

import { injectStoresManager } from '../../../common';
import { formatSnapshotAge, isLiveViewAvailable } from '../cameras.utils';
import { type CameraSnapshotError, useCameraSnapshot } from '../composables/useCameraSnapshot';
import { useCamerasSettingsLink } from '../composables/useCamerasSettingsLink';
import { useCamerasSnapshotInterval } from '../composables/useCamerasSnapshotInterval';
import { useLiveView } from '../composables/useLiveView';
import type { LiveViewState } from '../live/live-view-machine';
import type { ICamera } from '../store';
import { camerasStoreKey, relayStatusStoreKey } from '../store/keys';

import type { ICameraPlayerProps } from './camera-player.types';
import { cameraReasonSentenceKey } from './camera-profiles-table.types';

defineOptions({
	name: 'CameraPlayer',
});

const props = withDefaults(defineProps<ICameraPlayerProps>(), {
	profile: null,
	autoStart: false,
	muted: true,
	snapshotActive: true,
	controls: true,
});

const emit = defineEmits<{
	(e: 'state-change', state: LiveViewState): void;
	(e: 'mime-change', mime: string | null): void;
}>();

const { t, locale } = useI18n();

const storesManager = injectStoresManager();
const camerasStore = storesManager.getStore(camerasStoreKey);
const relayStatusStore = storesManager.getStore(relayStatusStoreKey);
const { canOpenSettings, settingsRoute } = useCamerasSettingsLink();

const camera = computed<ICamera | null>(() => camerasStore.findById(props.deviceId));

// Without live view or an available profile a session request can only be refused, so none is ever made.
const liveAvailable = computed<boolean>(() => isLiveViewAvailable(camera.value));

const video = ref<HTMLVideoElement | null>(null);
// A video that has not started is paused; the `play` event clears it, so blocked autoplay keeps it set.
const paused = ref(true);

const { state, retryInMs, reconnect, lastSeen, mime, start, stop, retry } = useLiveView({
	deviceId: toRef(props, 'deviceId'),
	profile: () => props.profile ?? null,
	video,
	autoStart: props.autoStart,
	available: liveAvailable,
});

const startLive = (): void => {
	if (liveAvailable.value) {
		start();
	}
};

// A tile refreshes as often as the viewer chose on the cameras page; the live dialog only on request
const snapshotInterval = useCamerasSnapshotInterval();

const snapshot = useCameraSnapshot(() => props.deviceId, {
	profile: () => props.profile ?? null,
	refreshMs: () => (props.variant === 'tile' ? snapshotInterval.intervalMs.value : null),
	active: () => props.snapshotActive && state.value !== 'playing',
});

const isConnecting = computed<boolean>(() => state.value === 'connecting' || state.value === 'requesting');

const snapshotAge = computed<number | null>(() =>
	snapshot.ageSeconds.value !== null && snapshot.ageSeconds.value > 0 ? snapshot.ageSeconds.value : null
);

const unavailableSentence = computed<string>(() => {
	if (camera.value === null || !camera.value.liveView) {
		return t('camerasModule.section.noLiveView');
	}

	const reason = camera.value.profiles.find((profile) => !profile.available)?.unavailableReason ?? null;

	return reason !== null ? t(cameraReasonSentenceKey(reason)) : t('camerasModule.section.noLiveView');
});

const SHOWN_SNAPSHOT_ERRORS: ReadonlySet<CameraSnapshotError> = new Set<CameraSnapshotError>(['offline', 'busy', 'unavailable', 'failed']);

const snapshotErrorText = computed<string | null>(() => {
	const error = snapshot.error.value;

	return error !== null && SHOWN_SNAPSHOT_ERRORS.has(error) ? t(`camerasModule.snapshotErrors.${error}`) : null;
});

const formatDateTime = (date: Date): string => new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium', timeStyle: 'short' }).format(date);

const sessionLimit = computed<number | null>(() => {
	const sessions = relayStatusStore.status?.sessions;

	if (!sessions) {
		return null;
	}

	return state.value === 'camera_limit' ? Math.min(sessions.maxPerCamera, sessions.max) : sessions.max;
});

const relayReason = computed<string | null>(() => relayStatusStore.status?.relay.reason ?? null);

const MESSAGE_ICONS: Partial<Record<LiveViewState, string>> = {
	codec_unsupported: 'mdi:video-off-outline',
	offline: 'mdi:video-off-outline',
	relay_unavailable: 'mdi:server-network-off',
	camera_limit: 'mdi:account-multiple-remove-outline',
	total_limit: 'mdi:account-multiple-remove-outline',
	module_disabled: 'mdi:power-plug-off-outline',
	error: 'mdi:alert-circle-outline',
};

const messageIcon = computed<string>(() => MESSAGE_ICONS[state.value] ?? 'mdi:alert-circle-outline');

const title = computed<string>(() => {
	switch (state.value) {
		case 'codec_unsupported':
			return t('camerasModule.states.codecUnsupported');
		case 'offline':
			return t('camerasModule.states.offline');
		case 'relay_unavailable':
			return t('camerasModule.states.relayUnavailable');
		case 'camera_limit':
			return sessionLimit.value === null
				? t('camerasModule.states.cameraLimitNoMax')
				: t('camerasModule.states.cameraLimit', { max: sessionLimit.value });
		case 'total_limit':
			return sessionLimit.value === null
				? t('camerasModule.states.totalLimitNoMax')
				: t('camerasModule.states.totalLimit', { max: sessionLimit.value });
		case 'module_disabled':
			return t('camerasModule.states.moduleDisabled');
		default:
			return t('camerasModule.states.error');
	}
});

const detail = computed<string | null>(() => {
	switch (state.value) {
		case 'offline':
			return lastSeen.value !== null ? t('camerasModule.states.lastSeen', { time: formatDateTime(lastSeen.value) }) : null;
		case 'relay_unavailable':
			return relayReason.value !== null ? t(`camerasModule.relayReasons.${relayReason.value}`) : null;
		case 'error':
			return retryInMs.value !== null ? t('camerasModule.states.retryingIn', { seconds: Math.ceil(retryInMs.value / 1000) }) : null;
		default:
			return null;
	}
});

const showRetry = computed<boolean>(
	() =>
		state.value === 'relay_unavailable' ||
		state.value === 'camera_limit' ||
		state.value === 'total_limit' ||
		(state.value === 'error' && retryInMs.value === null)
);

const showSettingsLink = computed<boolean>(() => (state.value === 'relay_unavailable' || state.value === 'module_disabled') && canOpenSettings.value);

const onResume = (): void => {
	// Autoplay was blocked; a click is the user gesture that allows playback.
	void video.value?.play()?.catch((): void => undefined);
};

watch(state, (next) => {
	// The MSE client mutes the video on every (re)connect so autoplay is allowed; the binding only reacts to prop changes.
	if (next === 'playing' && video.value !== null) {
		video.value.muted = props.muted;
	}

	emit('state-change', next);
});
watch(mime, (next) => emit('mime-change', next));

// The live view can leave the snapshot during setup (an automatic start, a device already offline), before the watcher
// above is there to tell
onMounted((): void => emit('state-change', state.value));

// It failed and tries again on its own: shortly, or once the relay is back
const retrying = computed<boolean>(() => state.value === 'relay_unavailable' || (state.value === 'error' && retryInMs.value !== null));

defineExpose({ start: startLive, stop, retry, video, snapshotAge, retrying });
</script>

<style scoped>
.camera-player {
	position: relative;
	width: 100%;
	aspect-ratio: 16 / 9;
	overflow: hidden;
	background-color: var(--el-fill-color-darker);
	border-radius: var(--el-border-radius-base);
	color: var(--el-color-white);
}

.camera-player__snapshot,
.camera-player__video {
	position: absolute;
	inset: 0;
	width: 100%;
	height: 100%;
	object-fit: contain;
}

.camera-player__snapshot.is-dimmed {
	opacity: 0.4;
}

.camera-player__overlay {
	position: absolute;
	inset: 0;
	display: flex;
	align-items: center;
	justify-content: center;
}

.camera-player__overlay--corner {
	align-items: flex-end;
	justify-content: flex-start;
	padding: 8px;
}

.camera-player__play {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 8px;
	padding: 0;
	border: 0;
	background: transparent;
	color: inherit;
	cursor: pointer;
}

.camera-player__play-icon {
	display: flex;
	align-items: center;
	justify-content: center;
	width: 64px;
	height: 64px;
	border-radius: 50%;
	background-color: var(--fb-stage-pill);
	font-size: 32px;
}

.camera-player__play:hover .camera-player__play-icon {
	background-color: var(--fb-stage-bg);
}

.camera-player__play:focus-visible {
	outline: none;
}

.camera-player__play:focus-visible .camera-player__play-icon {
	outline: 2px solid var(--el-color-white);
	outline-offset: 2px;
}

.camera-player__overlay--message {
	flex-direction: column;
	gap: 6px;
	padding: 12px;
	text-align: center;
	background-color: var(--el-overlay-color-lighter);
}

.camera-player__message-icon {
	font-size: 28px;
}

.camera-player__actions {
	display: flex;
	align-items: center;
	gap: 12px;
}

/* The scrim sits over an arbitrary snapshot, so the link is white on its own dark backing to keep 4.5:1 or more. */
.camera-player__settings-link {
	--el-link-text-color: var(--el-color-white);
	--el-link-hover-text-color: var(--el-color-white);
	padding: 2px 8px;
	background-color: var(--el-overlay-color-light);
	border-radius: var(--el-border-radius-small);
}

/* A label over the picture: white on its own dark backing, whatever is behind it */
.camera-player__pill {
	padding: 2px 8px;
	border-radius: 11px;
	background-color: var(--fb-stage-pill);
	font-size: var(--el-font-size-extra-small);
	font-weight: 600;
	line-height: 18px;
}

.camera-player__live {
	position: absolute;
	top: 8px;
	left: 8px;
	background-color: var(--fb-stage-live);
}

.camera-player__notice {
	position: absolute;
	top: 8px;
	left: 8px;
	right: 8px;
	display: flex;
	flex-direction: column;
	align-items: flex-start;
	gap: 4px;
}

.camera-player__notice-text {
	padding: 2px 8px;
	font-size: var(--el-font-size-small);
	background-color: var(--el-overlay-color-light);
	border-radius: var(--el-border-radius-small);
}

.camera-player--tile .camera-player__message-icon {
	font-size: 20px;
}
</style>
