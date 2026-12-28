/* eslint-disable vue/one-component-per-file, vue/require-prop-types */
import { defineComponent, h, ref } from 'vue';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { VueWrapper, flushPromises, mount } from '@vue/test-utils';

import type { ICamera } from '../store';

import CameraStage from './camera-stage.vue';

const mocks = vi.hoisted(() => ({
	start: vi.fn(),
	stop: vi.fn(),
	retry: vi.fn(),
	message: vi.fn(),
	reload: vi.fn(),
	url: undefined as unknown as { value: string | null },
	mimeType: undefined as unknown as { value: string | null },
	snapshotAge: undefined as unknown as { value: number | null },
	retrying: undefined as unknown as { value: boolean },
	emitMime: undefined as unknown as (mime: string | null) => void,
	emitState: undefined as unknown as (state: string) => void,
}));

vi.mock('vue-i18n', () => ({
	useI18n: () => ({
		t: (key: string, params?: Record<string, unknown>) => (params ? `${key}|${JSON.stringify(params)}` : key),
		locale: ref('en-US'),
	}),
}));

vi.mock('../../../common', () => ({
	useFlashMessage: () => ({ error: mocks.message }),
}));

vi.mock('./camera-player.vue', async () => {
	const { defineComponent: define, h: render } = await import('vue');

	return {
		default: define({
			name: 'CameraPlayer',
			props: { deviceId: String, profile: String, variant: String, autoStart: Boolean, muted: Boolean, snapshotActive: Boolean },
			emits: ['mime-change', 'state-change'],
			setup(_, { expose, emit }) {
				mocks.emitMime = (mime: string | null) => emit('mime-change', mime);
				mocks.emitState = (state: string) => emit('state-change', state);
				expose({ start: mocks.start, stop: mocks.stop, retry: mocks.retry, snapshotAge: mocks.snapshotAge, retrying: mocks.retrying });

				return () => render('div', { 'data-test-id': 'camera-player-stub' });
			},
		}),
	};
});

vi.mock('../composables/useCameraSnapshot', () => ({
	useCameraSnapshot: () => ({ url: mocks.url, mimeType: mocks.mimeType, loading: ref(false), reload: mocks.reload }),
}));

const ElSegmentedStub = defineComponent({
	name: 'ElSegmented',
	props: ['modelValue', 'options'],
	emits: ['update:modelValue'],
	setup:
		(props, { emit }) =>
		() =>
			h(
				'div',
				(props.options as { value: string; label: string }[]).map((option) =>
					h('button', { 'data-test-id': `profile-${option.value}`, onClick: () => emit('update:modelValue', option.value) }, option.label)
				)
			),
});

const profile = (id: string, overrides: Partial<ICamera['profiles'][number]> = {}): ICamera['profiles'][number] => ({
	id,
	channelId: null,
	width: 1280,
	height: 720,
	fps: 25,
	videoCodec: 'h264',
	audioCodec: null,
	available: true,
	unavailableReason: null,
	...overrides,
});

const camera = (overrides: Partial<ICamera> = {}): ICamera => ({
	deviceId: 'cam-1',
	name: 'Front door',
	category: 'camera',
	type: 't',
	liveView: true,
	profiles: [profile('low', { available: false }), profile('high'), profile('medium', { width: null, height: null, fps: null, videoCodec: null })],
	...overrides,
});

const mountStage = (props: Partial<InstanceType<typeof CameraStage>['$props']> = {}): VueWrapper =>
	mount(CameraStage, { props: { camera: camera(), ...props }, global: { stubs: { ElSegmented: ElSegmentedStub, Icon: true } } });

const find = (wrapper: VueWrapper, id: string) => wrapper.find(`[data-test-id="camera-stage-${id}"]`);
const player = (wrapper: VueWrapper) => wrapper.findComponent({ name: 'CameraPlayer' });

const enter = async (state: string): Promise<void> => {
	mocks.emitState(state);
	await flushPromises();
};

describe('CameraStage', () => {
	const click = vi.spyOn(HTMLAnchorElement.prototype, 'click');
	let clicked: HTMLAnchorElement[] = [];

	beforeEach(() => {
		vi.clearAllMocks();
		clicked = [];
		click.mockImplementation(function (this: HTMLAnchorElement) {
			clicked.push(this);
		});
		mocks.url = ref<string | null>('blob:snap');
		mocks.mimeType = ref<string | null>('image/png');
		mocks.snapshotAge = ref<number | null>(12);
		mocks.retrying = ref(false);
		// A reload of this click sets a new image, as the real composable does.
		mocks.reload.mockImplementation(async () => {
			mocks.url.value = 'blob:fresh';

			return 'loaded';
		});
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it('plays the first available profile, muted, and switches to another one', async () => {
		const wrapper = mountStage();

		expect(player(wrapper).props()).toMatchObject({ deviceId: 'cam-1', profile: 'high', variant: 'large', autoStart: false, muted: true });
		expect(wrapper.find('[data-test-id="profile-low"]').exists()).toBe(false);
		expect(wrapper.find('[data-test-id="profile-high"]').text()).toBe('camerasModule.profiles.names.high');

		await wrapper.find('[data-test-id="profile-medium"]').trigger('click');

		expect(player(wrapper).props('profile')).toBe('medium');
	});

	it('selects another profile once the selected one is no longer available', async () => {
		const wrapper = mountStage();

		await wrapper.setProps({ camera: camera({ profiles: [profile('high', { available: false }), profile('medium')] }) });

		expect(player(wrapper).props('profile')).toBe('medium');
		// One profile leaves nothing to choose
		expect(find(wrapper, 'profiles').exists()).toBe(false);
	});

	it('tells the name, the room and the age of the snapshot, and how long the live view runs', async () => {
		vi.useFakeTimers();

		const wrapper = mountStage({ subtitle: 'Entrance' });

		await flushPromises();

		expect(wrapper.text()).toContain('Front door');
		expect(find(wrapper, 'subtitle').text()).toBe('Entrance');
		expect(find(wrapper, 'age').text()).toBe('camerasModule.states.snapshotTaken|{"age":"12s ago"}');

		await enter('playing');
		await vi.advanceTimersByTimeAsync(42_000);

		expect(find(wrapper, 'live').text()).toBe('camerasModule.states.live · 00:42');
		expect(find(wrapper, 'age').exists()).toBe(false);
	});

	it('plays, pauses and tries again with the play button', async () => {
		const wrapper = mountStage();

		await find(wrapper, 'play').trigger('click');
		expect(mocks.start).toHaveBeenCalledTimes(1);

		await enter('connecting');
		await find(wrapper, 'play').trigger('click');
		expect(mocks.stop).toHaveBeenCalledTimes(1);

		await enter('error');
		await find(wrapper, 'play').trigger('click');
		expect(mocks.retry).toHaveBeenCalledTimes(1);
	});

	it('ends the automatic retry of a failed live view with the play button', async () => {
		const wrapper = mountStage();

		mocks.retrying.value = true;
		await enter('error');
		await find(wrapper, 'play').trigger('click');

		expect(find(wrapper, 'play').attributes('title')).toBe('camerasModule.buttons.pause');
		expect(mocks.stop).toHaveBeenCalledTimes(1);
		expect(mocks.retry).not.toHaveBeenCalled();
	});

	it('can still be stopped when the camera loses its live view while it plays', async () => {
		const wrapper = mountStage();

		await enter('playing');
		await wrapper.setProps({ camera: camera({ liveView: false }) });
		await find(wrapper, 'play').trigger('click');

		expect(mocks.stop).toHaveBeenCalledTimes(1);

		await enter('snapshot');

		expect(find(wrapper, 'play').attributes('disabled')).toBeDefined();
	});

	it('cannot be played while offline, or without live view', async () => {
		const wrapper = mountStage();

		await enter('offline');

		expect(find(wrapper, 'play').attributes('disabled')).toBeDefined();
		expect(find(mountStage({ camera: camera({ liveView: false }) }), 'play').attributes('disabled')).toBeDefined();
	});

	it('describes the profile before the stream plays, and the stream while it does', async () => {
		const wrapper = mountStage();

		expect(find(wrapper, 'transport').text()).toBe('camerasModule.profiles.names.high · H.264 · 1280×720');

		await enter('playing');

		expect(find(wrapper, 'transport').text()).toBe('MSE · 1280×720 · camerasModule.dialog.fps|{"fps":25}');

		mocks.emitMime('video/mp4; codecs="avc1.640029,mp4a.40.2"');
		await flushPromises();

		expect(find(wrapper, 'transport').text()).toBe('MSE · H.264 · AAC · 1280×720 · camerasModule.dialog.fps|{"fps":25}');
	});

	it('leaves unknown parts of the transport line out', async () => {
		const wrapper = mountStage();

		await wrapper.find('[data-test-id="profile-medium"]').trigger('click');

		expect(find(wrapper, 'transport').text()).toBe('');

		await enter('playing');

		expect(find(wrapper, 'transport').text()).toBe('MSE');
	});

	it('can be muted only while it plays', async () => {
		const wrapper = mountStage();

		expect(find(wrapper, 'mute').attributes('disabled')).toBeDefined();

		await enter('playing');
		await find(wrapper, 'mute').trigger('click');

		expect(player(wrapper).props('muted')).toBe(false);
		expect(wrapper.emitted('update:muted')).toEqual([[false]]);
	});

	it('shows the whole stage in full screen', async () => {
		const wrapper = mountStage();
		const fullscreen = vi.fn(() => Promise.resolve());

		wrapper.get<HTMLElement>('[data-test-id="camera-stage"]').element.requestFullscreen = fullscreen;

		await find(wrapper, 'fullscreen').trigger('click');

		expect(fullscreen).toHaveBeenCalledTimes(1);
	});

	it('downloads a fresh snapshot named after the camera and the blob type', async () => {
		const wrapper = mountStage();

		await find(wrapper, 'snapshot').trigger('click');
		await flushPromises();

		expect(mocks.reload).toHaveBeenCalledWith({ hq: true });
		expect(clicked).toHaveLength(1);
		expect(clicked[0].href).toBe('blob:fresh');
		expect(clicked[0].download).toMatch(/^Front door-\d{4}-\d{2}-\d{2}T[\d-]+Z\.png$/);
	});

	it('does not download the previous image when a new snapshot fails', async () => {
		const wrapper = mountStage();

		mocks.reload.mockResolvedValue('failed');

		await find(wrapper, 'snapshot').trigger('click');
		await flushPromises();

		expect(mocks.url.value).toBe('blob:snap');
		expect(clicked).toHaveLength(0);
		expect(mocks.message).toHaveBeenCalledWith('camerasModule.dialog.snapshotFailed');
	});

	it('neither downloads nor reports a failure when the reload was superseded', async () => {
		const wrapper = mountStage();

		mocks.reload.mockResolvedValue('superseded');

		await find(wrapper, 'snapshot').trigger('click');
		await flushPromises();

		expect(clicked).toHaveLength(0);
		expect(mocks.message).not.toHaveBeenCalled();
	});

	it.each(['loaded', 'failed'])('ignores a snapshot that comes %s after the stage is gone', async (result) => {
		const wrapper = mountStage();
		let finish!: (result: string) => void;

		mocks.reload.mockImplementation(() => new Promise((resolve) => (finish = resolve)));

		await find(wrapper, 'snapshot').trigger('click');
		wrapper.unmount();
		finish(result);
		await flushPromises();

		expect(clicked).toHaveLength(0);
		expect(mocks.message).not.toHaveBeenCalled();
	});
});
