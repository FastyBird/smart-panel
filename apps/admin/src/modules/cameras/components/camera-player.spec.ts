import { type MaybeRefOrGetter, computed, ref, toValue } from 'vue';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { VueWrapper, mount } from '@vue/test-utils';

import { UsersModuleUserRole } from '../../../openapi.constants';
import { SNAPSHOT_REFRESH_MS } from '../cameras.constants';
import { useCamerasSnapshotInterval } from '../composables/useCamerasSnapshotInterval';
import type { LiveViewState } from '../live/live-view-machine';

import CameraPlayer from './camera-player.vue';

const mocks = vi.hoisted(() => ({
	state: undefined as unknown as { value: LiveViewState },
	retryInMs: undefined as unknown as { value: number | null },
	reconnect: undefined as unknown as { value: boolean },
	lastSeen: undefined as unknown as { value: Date | null },
	snapshot: {
		url: undefined as unknown as { value: string | null },
		ageSeconds: undefined as unknown as { value: number | null },
		error: undefined as unknown as { value: string | null },
	},
	camera: undefined as unknown as { value: unknown },
	liveViewOptions: [] as { autoStart?: boolean; available?: MaybeRefOrGetter<boolean> }[],
	locale: undefined as unknown as { value: string },
	snapshotArgs: [] as unknown[][],
	relayStatus: undefined as unknown as { value: unknown },
	mime: undefined as unknown as { value: string | null },
	role: undefined as unknown as { value: string },
	start: vi.fn(),
	stop: vi.fn(),
	retry: vi.fn(),
}));

vi.mock('vue-i18n', () => ({
	useI18n: () => ({
		t: (key: string, params?: Record<string, unknown>) => (params ? `${key}|${JSON.stringify(params)}` : key),
		locale: mocks.locale,
	}),
}));

vi.mock('../../../common', () => ({
	injectStoresManager: () => ({
		// One object stands in for the cameras and the relay status store.
		getStore: () => ({
			get status() {
				return mocks.relayStatus.value;
			},
			findById: () => mocks.camera.value,
		}),
	}),
}));

vi.mock('../../auth/composables/useSession', () => ({
	useSession: () => ({ profile: computed(() => ({ role: mocks.role.value })) }),
}));

vi.mock('../composables/useLiveView', () => ({
	useLiveView: (options: { autoStart?: boolean; available?: MaybeRefOrGetter<boolean> }) => {
		mocks.liveViewOptions.push(options);

		return {
			state: mocks.state,
			retryInMs: mocks.retryInMs,
			reconnect: mocks.reconnect,
			lastSeen: computed(() => mocks.lastSeen.value),
			mime: mocks.mime,
			start: mocks.start,
			stop: mocks.stop,
			retry: mocks.retry,
		};
	},
}));

vi.mock('../composables/useCameraSnapshot', () => ({
	useCameraSnapshot: (...args: unknown[]) => {
		mocks.snapshotArgs.push(args);

		return {
			url: mocks.snapshot.url,
			ageSeconds: mocks.snapshot.ageSeconds,
			takenAt: ref(null),
			error: mocks.snapshot.error,
			loading: ref(false),
			mimeType: ref(null),
			reload: vi.fn(),
		};
	},
}));

const camera = (overrides: Record<string, unknown> = {}) => ({
	deviceId: 'cam-1',
	name: 'Front door',
	category: 'camera',
	type: 't',
	liveView: true,
	profiles: [
		{
			id: 'low',
			channelId: null,
			width: null,
			height: null,
			fps: null,
			videoCodec: 'h264',
			audioCodec: null,
			available: false,
			unavailableReason: 'camera_offline',
		},
		{
			id: 'high',
			channelId: null,
			width: null,
			height: null,
			fps: null,
			videoCodec: 'h264',
			audioCodec: null,
			available: true,
			unavailableReason: null,
		},
	],
	...overrides,
});

const RouterLinkStub = { props: ['to'], template: '<a data-test-id="settings-link" :data-to="JSON.stringify(to)"><slot /></a>' };

const mountPlayer = (props: Partial<InstanceType<typeof CameraPlayer>['$props']> = {}): VueWrapper =>
	mount(CameraPlayer, {
		props: { deviceId: 'cam-1', variant: 'large', ...props },
		global: { stubs: { RouterLink: RouterLinkStub, ElIcon: { template: '<i class="el-icon"><slot /></i>' }, Icon: true } },
	});

const setState = (state: LiveViewState): void => {
	mocks.state.value = state;
};

const find = (wrapper: VueWrapper, id: string) => wrapper.find(`[data-test-id="${id}"]`);

describe('CameraPlayer', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.snapshotArgs.length = 0;
		mocks.liveViewOptions.length = 0;
		mocks.snapshot.error = ref<string | null>(null);
		mocks.locale = ref('en-US');
		mocks.camera = ref(camera());
		mocks.state = ref<LiveViewState>('snapshot');
		mocks.retryInMs = ref<number | null>(null);
		mocks.reconnect = ref(false);
		mocks.lastSeen = ref<Date | null>(null);
		mocks.snapshot.url = ref<string | null>('blob:snapshot');
		mocks.snapshot.ageSeconds = ref<number | null>(3);
		mocks.relayStatus = ref(null);
		mocks.mime = ref<string | null>(null);
		mocks.role = ref(UsersModuleUserRole.admin);
	});

	it('shows the snapshot with a play button in the snapshot state, and leaves its age to the stage around it', async () => {
		const wrapper = mountPlayer();

		expect(wrapper.find('img').attributes('src')).toBe('blob:snapshot');
		expect(find(wrapper, 'camera-player-age').exists()).toBe(false);
		expect((wrapper.vm as unknown as { snapshotAge: number }).snapshotAge).toBe(3);

		await find(wrapper, 'camera-player-play').trigger('click');

		expect(mocks.start).toHaveBeenCalledTimes(1);
	});

	it('shows the snapshot age in a tile', () => {
		expect(find(mountPlayer({ variant: 'tile' }), 'camera-player-age').text()).toBe('3s ago');
	});

	it('omits the age when the snapshot is fresh', () => {
		mocks.snapshot.ageSeconds.value = 0;

		expect(find(mountPlayer({ variant: 'tile' }), 'camera-player-age').exists()).toBe(false);
	});

	it.each(['connecting', 'requesting'] as const)('dims the snapshot and shows a spinner while %s', (state) => {
		setState(state);

		const wrapper = mountPlayer();

		expect(find(wrapper, 'camera-player-connecting').exists()).toBe(true);
		expect(wrapper.find('img').classes()).toContain('is-dimmed');
		expect(find(wrapper, 'camera-player-play').exists()).toBe(false);
	});

	it('shows no connecting overlay during a seamless reconnect and keeps the snapshot visible', () => {
		setState('connecting');
		mocks.reconnect.value = true;

		const wrapper = mountPlayer();

		expect(find(wrapper, 'camera-player-connecting').exists()).toBe(false);
		expect(wrapper.find('img').exists()).toBe(true);
		expect(wrapper.find('img').classes()).not.toContain('is-dimmed');
	});

	it('shows the video while playing, with the LIVE pill in a tile', () => {
		setState('playing');

		const wrapper = mountPlayer({ variant: 'tile' });

		expect(find(wrapper, 'camera-player-live').text()).toBe('camerasModule.states.live');
		expect(find(mountPlayer(), 'camera-player-live').exists()).toBe(false);
		expect(wrapper.find('video').isVisible()).toBe(true);
	});

	it('keeps the video element mounted but hidden outside playing', () => {
		const wrapper = mountPlayer();

		expect(wrapper.find('video').exists()).toBe(true);
		expect(wrapper.find('video').isVisible()).toBe(false);
	});

	it('shows a play button when playback is blocked and plays the video on click', async () => {
		setState('playing');

		const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
		const wrapper = mountPlayer();

		expect(find(wrapper, 'camera-player-resume').exists()).toBe(true);

		await find(wrapper, 'camera-player-resume').trigger('click');

		expect(play).toHaveBeenCalledTimes(1);

		await wrapper.find('video').trigger('playing');

		expect(find(wrapper, 'camera-player-resume').exists()).toBe(false);

		play.mockRestore();
	});

	it('offers the play button when playing starts with the video still paused (blocked autoplay)', async () => {
		setState('connecting');

		const wrapper = mountPlayer();

		setState('playing');
		await wrapper.vm.$nextTick();

		expect((wrapper.find('video').element as HTMLVideoElement).paused).toBe(true);
		expect(find(wrapper, 'camera-player-resume').exists()).toBe(true);
	});

	it('applies the muted prop again once playing starts, after the client muted the video', async () => {
		setState('connecting');

		const wrapper = mountPlayer({ muted: false });
		const video = wrapper.find('video').element as HTMLVideoElement;

		// The MSE client mutes the video for autoplay on every (re)connect.
		video.muted = true;

		setState('playing');
		await wrapper.vm.$nextTick();

		expect(video.muted).toBe(false);

		await wrapper.setProps({ muted: true });

		video.muted = true;
		setState('connecting');
		await wrapper.vm.$nextTick();
		setState('playing');
		await wrapper.vm.$nextTick();

		expect(video.muted).toBe(true);
	});

	it.each([
		['live view turned off', { liveView: false }, 'camerasModule.section.noLiveView'],
		[
			'no available profile',
			{
				profiles: [
					{
						id: 'low',
						channelId: null,
						width: null,
						height: null,
						fps: null,
						videoCodec: 'h264',
						audioCodec: null,
						available: false,
						unavailableReason: 'camera_offline',
					},
				],
			},
			'camerasModule.reasons.camera_offline',
		],
	])('never starts a session for a camera with %s and says why', async (_, overrides, sentence) => {
		mocks.camera.value = camera(overrides);

		const wrapper = mountPlayer({ autoStart: true });

		// The auto start intent stays; the live view waits until the camera can stream.
		expect(mocks.liveViewOptions[0].autoStart).toBe(true);
		expect(toValue(mocks.liveViewOptions[0].available)).toBe(false);
		expect(find(wrapper, 'camera-player-play').exists()).toBe(false);
		expect(find(wrapper, 'camera-player-live-off').text()).toContain('camerasModule.states.liveOff');
		expect(find(wrapper, 'camera-player-unavailable').text()).toBe(sentence);

		(wrapper.vm as unknown as { start: () => void }).start();

		expect(mocks.start).not.toHaveBeenCalled();
	});

	it('keeps the picture of a camera that has snapshots only next to the reason', () => {
		const [profile] = camera().profiles;

		mocks.camera.value = camera({ profiles: [{ ...profile, id: 'main', available: false, unavailableReason: 'snapshots_only' }] });
		mocks.snapshot.url = ref<string | null>('blob:snapshot');

		const wrapper = mountPlayer({ autoStart: true });

		expect(wrapper.find('img').attributes('src')).toBe('blob:snapshot');
		expect(find(wrapper, 'camera-player-unavailable').text()).toBe('camerasModule.reasons.snapshots_only');
	});

	it('treats a camera missing from the store as unable to stream', () => {
		mocks.camera.value = null;

		const wrapper = mountPlayer({ autoStart: true });

		expect(toValue(mocks.liveViewOptions[0].available)).toBe(false);
		expect(find(wrapper, 'camera-player-live-off').exists()).toBe(true);
	});

	it('tells the live view when a camera that could not stream gains an available profile', async () => {
		mocks.camera.value = camera({ liveView: false });

		const wrapper = mountPlayer({ autoStart: true });

		expect(mocks.liveViewOptions[0].autoStart).toBe(true);
		expect(toValue(mocks.liveViewOptions[0].available)).toBe(false);

		mocks.camera.value = camera();
		await wrapper.vm.$nextTick();

		expect(toValue(mocks.liveViewOptions[0].available)).toBe(true);
		expect(find(wrapper, 'camera-player-live-off').exists()).toBe(false);
	});

	it('auto starts a camera that can stream and shows no live off badge', () => {
		const wrapper = mountPlayer({ autoStart: true });

		expect(mocks.liveViewOptions[0].autoStart).toBe(true);
		expect(toValue(mocks.liveViewOptions[0].available)).toBe(true);
		expect(find(wrapper, 'camera-player-live-off').exists()).toBe(false);
	});

	it('shows only the badge, not the sentence, in a tile', () => {
		mocks.camera.value = camera({ liveView: false });

		const wrapper = mountPlayer({ variant: 'tile' });

		expect(find(wrapper, 'camera-player-live-off').exists()).toBe(true);
		expect(find(wrapper, 'camera-player-unavailable').exists()).toBe(false);
	});

	it.each(['offline', 'busy', 'unavailable', 'failed'])('shows a one line notice for the %s snapshot error instead of the age', (error) => {
		mocks.snapshot.error.value = error;

		const wrapper = mountPlayer();

		expect(find(wrapper, 'camera-player-snapshot-error').text()).toBe(`camerasModule.snapshotErrors.${error}`);
		expect(find(wrapper, 'camera-player-age').exists()).toBe(false);
	});

	it.each(['not_found', 'module_disabled'])('shows no snapshot notice for %s', (error) => {
		mocks.snapshot.error.value = error;

		expect(find(mountPlayer(), 'camera-player-snapshot-error').exists()).toBe(false);
	});

	it('formats the last seen time in the app locale', () => {
		setState('offline');
		mocks.locale.value = 'de-DE';
		mocks.lastSeen.value = new Date('2026-11-19T10:00:00Z');

		const expected = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeStyle: 'short' }).format(mocks.lastSeen.value);

		expect(find(mountPlayer(), 'camera-player-offline').text()).toContain(`camerasModule.states.lastSeen|${JSON.stringify({ time: expected })}`);
	});

	it('names the supported browsers when the codec is unsupported', () => {
		setState('codec_unsupported');

		expect(find(mountPlayer(), 'camera-player-codec_unsupported').text()).toContain('camerasModule.states.codecUnsupported');
	});

	it('shows that the camera is offline and when it was last seen', () => {
		setState('offline');
		mocks.lastSeen.value = new Date('2026-11-19T10:00:00Z');

		const text = find(mountPlayer(), 'camera-player-offline').text();

		expect(text).toContain('camerasModule.states.offline');
		expect(text).toContain('camerasModule.states.lastSeen');
	});

	it('shows the relay reason sentence, Retry and the settings link for an admin when the relay is unavailable', async () => {
		setState('relay_unavailable');
		mocks.relayStatus.value = { relay: { reason: 'binary_missing' }, sessions: { max: 8, maxPerCamera: 4 } };

		const wrapper = mountPlayer();
		const overlay = find(wrapper, 'camera-player-relay_unavailable');

		expect(overlay.text()).toContain('camerasModule.states.relayUnavailable');
		expect(overlay.text()).toContain('camerasModule.relayReasons.binary_missing');
		expect(JSON.parse(find(wrapper, 'settings-link').attributes('data-to')!)).toEqual({
			name: 'config_module-config_module_edit',
			params: { module: 'cameras-module' },
		});

		await find(wrapper, 'camera-player-retry').trigger('click');

		expect(mocks.retry).toHaveBeenCalledTimes(1);
	});

	it('omits the reason sentence when the relay reason is unknown', () => {
		setState('relay_unavailable');

		expect(find(mountPlayer(), 'camera-player-relay_unavailable').text()).not.toContain('relayReasons');
	});

	it('shows the smaller of the two limits and a Retry button for the camera limit', async () => {
		setState('camera_limit');
		mocks.relayStatus.value = { relay: { reason: null }, sessions: { max: 3, maxPerCamera: 4 } };

		const wrapper = mountPlayer();

		expect(find(wrapper, 'camera-player-camera_limit').text()).toContain('camerasModule.states.cameraLimit|{"max":3}');

		await find(wrapper, 'camera-player-retry').trigger('click');

		expect(mocks.retry).toHaveBeenCalledTimes(1);
	});

	it('uses the per camera limit when it is smaller', () => {
		setState('camera_limit');
		mocks.relayStatus.value = { relay: { reason: null }, sessions: { max: 8, maxPerCamera: 2 } };

		expect(find(mountPlayer(), 'camera-player-camera_limit').text()).toContain('{"max":2}');
	});

	it('shows the total limit and a Retry button', () => {
		setState('total_limit');
		mocks.relayStatus.value = { relay: { reason: null }, sessions: { max: 8, maxPerCamera: 2 } };

		const wrapper = mountPlayer();

		expect(find(wrapper, 'camera-player-total_limit').text()).toContain('camerasModule.states.totalLimit|{"max":8}');
		expect(find(wrapper, 'camera-player-retry').exists()).toBe(true);
	});

	it('leaves the number out of the limit text without a relay status', () => {
		setState('camera_limit');

		const text = find(mountPlayer(), 'camera-player-camera_limit').text();

		expect(text).toContain('camerasModule.states.cameraLimitNoMax');
		expect(text).not.toContain('{"max"');
	});

	it('draws the settings link in the light scrim style, not as a primary link', () => {
		setState('relay_unavailable');

		const link = find(mountPlayer(), 'camera-player-settings');

		// Primary blue on the dark scrim is about 1.7:1; the scrim link is white on its own dark backing.
		expect(link.classes()).toContain('camera-player__settings-link');
		expect(link.classes()).not.toContain('el-link--primary');
	});

	it('shows the module turned off state with the settings link for an owner', () => {
		setState('module_disabled');
		mocks.role.value = UsersModuleUserRole.owner;

		const wrapper = mountPlayer();

		expect(find(wrapper, 'camera-player-module_disabled').text()).toContain('camerasModule.states.moduleDisabled');
		expect(find(wrapper, 'settings-link').exists()).toBe(true);
	});

	it('hides the settings link for a regular user', () => {
		mocks.role.value = UsersModuleUserRole.user;

		for (const state of ['module_disabled', 'relay_unavailable'] as const) {
			setState(state);

			expect(find(mountPlayer(), 'settings-link').exists()).toBe(false);
		}
	});

	it('shows the countdown while an error retries and Retry only after retries stopped', async () => {
		setState('error');
		mocks.retryInMs.value = 4000;

		const wrapper = mountPlayer();

		expect(find(wrapper, 'camera-player-error').text()).toContain('camerasModule.states.error');
		expect(find(wrapper, 'camera-player-error').text()).toContain('camerasModule.states.retryingIn|{"seconds":4}');
		expect(find(wrapper, 'camera-player-retry').exists()).toBe(false);

		mocks.retryInMs.value = null;
		await wrapper.vm.$nextTick();

		expect(find(wrapper, 'camera-player-retry').exists()).toBe(true);
		expect(find(wrapper, 'camera-player-error').text()).not.toContain('retryingIn');
	});

	it('tells when it tries again on its own: during the countdown, and while it waits for the relay', () => {
		const wrapper = mountPlayer();
		const retrying = (): boolean => (wrapper.vm as unknown as { retrying: boolean }).retrying;

		setState('relay_unavailable');
		expect(retrying()).toBe(true);

		setState('camera_limit');
		expect(retrying()).toBe(false);

		setState('error');
		expect(retrying()).toBe(false);

		mocks.retryInMs.value = 4000;
		expect(retrying()).toBe(true);
	});

	it('refreshes the tile snapshot every 10 s and stops refreshing while playing', () => {
		const wrapper = mountPlayer({ variant: 'tile' });
		const options = mocks.snapshotArgs[0][1] as { refreshMs: () => number | null; active: () => boolean };

		expect(toValue(options.refreshMs)).toBe(SNAPSHOT_REFRESH_MS);
		expect(options.active()).toBe(true);

		setState('playing');

		expect(options.active()).toBe(false);

		wrapper.unmount();
	});

	it('refreshes the tile snapshot as often as the viewer chose', () => {
		const wrapper = mountPlayer({ variant: 'tile' });
		const options = mocks.snapshotArgs[0][1] as { refreshMs: () => number | null };

		useCamerasSnapshotInterval().setIntervalMs(30_000);

		expect(toValue(options.refreshMs)).toBe(30_000);

		useCamerasSnapshotInterval().setIntervalMs(SNAPSHOT_REFRESH_MS);

		wrapper.unmount();
	});

	it('hides the inline controls when controls is false', () => {
		expect(find(mountPlayer({ controls: false }), 'camera-player-play').exists()).toBe(false);
		expect(find(mountPlayer({ controls: true }), 'camera-player-play').exists()).toBe(true);

		setState('relay_unavailable');

		const wrapper = mountPlayer({ controls: false });

		expect(find(wrapper, 'camera-player-retry').exists()).toBe(false);
		expect(find(wrapper, 'camera-player-settings').exists()).toBe(false);
		expect(find(wrapper, 'camera-player-relay_unavailable').exists()).toBe(true);
	});

	it('holds the snapshot back while snapshotActive is false', () => {
		const wrapper = mountPlayer({ variant: 'tile', snapshotActive: false });
		const options = mocks.snapshotArgs[0][1] as { active: () => boolean };

		expect(options.active()).toBe(false);

		wrapper.unmount();
	});

	it('emits the negotiated mime type', async () => {
		const wrapper = mountPlayer();

		mocks.mime.value = 'video/mp4; codecs="avc1.640029"';
		await wrapper.vm.$nextTick();

		expect(wrapper.emitted('mime-change')?.[0]).toEqual(['video/mp4; codecs="avc1.640029"']);
	});

	it('does not refresh the large player snapshot on a timer', () => {
		mountPlayer({ variant: 'large' });

		expect(toValue((mocks.snapshotArgs[0][1] as { refreshMs: () => number | null }).refreshMs)).toBeNull();
	});

	it('leaves restarting a changed profile to the live view', async () => {
		setState('codec_unsupported');

		const wrapper = mountPlayer({ profile: 'high' });

		await wrapper.setProps({ profile: 'low' });

		expect(mocks.start).not.toHaveBeenCalled();
	});

	it('tells the state it starts in', () => {
		setState('offline');

		expect(mountPlayer().emitted('state-change')).toEqual([['offline']]);
	});

	it('emits state-change when the state changes', async () => {
		const wrapper = mountPlayer();

		setState('connecting');
		await wrapper.vm.$nextTick();

		expect(wrapper.emitted('state-change')).toEqual([['snapshot'], ['connecting']]);
	});

	it('exposes start, stop, retry and the video element', () => {
		const wrapper = mountPlayer();
		const exposed = wrapper.vm as unknown as { start: () => void; stop: () => void; retry: () => void; video: HTMLVideoElement | null };

		exposed.start();
		exposed.stop();
		exposed.retry();

		expect(mocks.start).toHaveBeenCalled();
		expect(mocks.stop).toHaveBeenCalled();
		expect(mocks.retry).toHaveBeenCalled();
		expect(exposed.video).toBe(wrapper.find('video').element);
	});
});
