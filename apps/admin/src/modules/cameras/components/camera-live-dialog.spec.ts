/* eslint-disable vue/one-component-per-file, vue/require-prop-types */
import { defineComponent, h, ref } from 'vue';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { VueWrapper, flushPromises, mount } from '@vue/test-utils';

import type { ICamera } from '../store';

import CameraLiveDialog from './camera-live-dialog.vue';

const mocks = vi.hoisted(() => ({
	stop: vi.fn(),
	canOpenSettings: undefined as unknown as { value: boolean },
}));

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));

vi.mock('../composables/useCamerasSettingsLink', () => ({
	useCamerasSettingsLink: () => ({ canOpenSettings: mocks.canOpenSettings, settingsRoute: {} }),
}));

vi.mock('./camera-stage.vue', async () => {
	const { defineComponent: define, h: render } = await import('vue');

	return {
		default: define({
			name: 'CameraStage',
			props: { camera: Object, subtitle: String, autoStart: Boolean, muted: Boolean },
			emits: ['update:muted'],
			setup(_, { expose, slots }) {
				expose({ stop: mocks.stop });

				return () => render('div', { 'data-test-id': 'camera-stage' }, slots.actions?.());
			},
		}),
	};
});

const ElDialogStub = defineComponent({
	name: 'ElDialog',
	props: ['modelValue', 'title', 'fullscreen'],
	emits: ['update:modelValue'],
	setup:
		(props, { slots, emit }) =>
		() =>
			props.modelValue
				? h('div', { 'data-fullscreen': String(props.fullscreen) }, [
						h('button', { 'data-test-id': 'dialog-escape', onClick: () => emit('update:modelValue', false) }),
						slots.default?.(),
					])
				: null,
});

const cameras: ICamera[] = [
	{ deviceId: 'cam-1', name: 'Front door', category: 'camera', type: 't', liveView: true, profiles: [] },
	{ deviceId: 'cam-2', name: 'Garage', category: 'camera', type: 't', liveView: true, profiles: [] },
];

const mountDialog = (list: ICamera[] = cameras): VueWrapper =>
	mount(CameraLiveDialog, {
		props: { cameras: list, modelValue: 'cam-1', roomNames: { 'cam-1': 'Entrance' } },
		global: {
			stubs: {
				ElDialog: ElDialogStub,
				RouterLink: { props: ['to'], template: '<a :data-to="JSON.stringify(to)"><slot /></a>' },
				Icon: true,
			},
		},
	});

const stage = (wrapper: VueWrapper) => wrapper.findComponent({ name: 'CameraStage' });

describe('CameraLiveDialog', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.canOpenSettings = ref(true);
	});

	it('starts the live view of the open camera at once', () => {
		const wrapper = mountDialog();

		expect(stage(wrapper).props()).toMatchObject({ camera: cameras[0], subtitle: 'Entrance', autoStart: true, muted: true });
	});

	it('switches to another camera in the same dialog and keeps the sound setting', async () => {
		const wrapper = mountDialog();
		const buttons = wrapper.findAll('[data-test-id="camera-live-dialog-camera"]');

		expect(buttons.map((button) => [button.text(), button.attributes('aria-pressed')])).toEqual([
			['Front door', 'true'],
			['Garage', 'false'],
		]);

		stage(wrapper).vm.$emit('update:muted', false);
		await buttons[1].trigger('click');

		expect(wrapper.emitted('update:modelValue')).toEqual([['cam-2']]);

		await wrapper.setProps({ modelValue: 'cam-2' });

		expect(stage(wrapper).props()).toMatchObject({ camera: cameras[1], muted: false });
	});

	it('hides the switcher when there is no other camera', () => {
		expect(mountDialog([cameras[0]]).find('[data-test-id="camera-live-dialog-switcher"]').exists()).toBe(false);
	});

	it.each(['camera-live-dialog-close', 'dialog-escape'])('stops the player when closed by %s', async (id) => {
		const wrapper = mountDialog();

		await wrapper.find(`[data-test-id="${id}"]`).trigger('click');

		expect(mocks.stop).toHaveBeenCalled();
		expect(wrapper.emitted('update:modelValue')).toEqual([[null]]);
	});

	it('stops the player when the parent clears the model', async () => {
		const wrapper = mountDialog();

		await wrapper.setProps({ modelValue: null });

		expect(mocks.stop).toHaveBeenCalled();
	});

	it('clears the model when the open camera disappears', async () => {
		const wrapper = mountDialog();

		await wrapper.setProps({ cameras: [cameras[1]] });

		expect(wrapper.emitted('update:modelValue')).toEqual([[null]]);
	});

	it('links the device page for those who may open it', async () => {
		const wrapper = mountDialog();
		const link = () => wrapper.find('[data-test-id="camera-live-dialog-device"]');

		expect(JSON.parse(link().attributes('data-to') ?? '')).toEqual({ name: 'devices_module-device', params: { id: 'cam-1' } });

		mocks.canOpenSettings.value = false;
		await flushPromises();

		expect(link().exists()).toBe(false);
	});

	it('goes full screen on tablet landscape widths', async () => {
		const original = window.matchMedia;
		const listeners: ((event: { matches: boolean }) => void)[] = [];

		window.matchMedia = vi.fn(() => ({
			matches: true,
			addEventListener: (_: string, listener: (event: { matches: boolean }) => void) => listeners.push(listener),
			removeEventListener: vi.fn(),
		})) as unknown as typeof window.matchMedia;

		const wrapper = mountDialog();

		await flushPromises();

		expect(wrapper.find('[data-fullscreen]').attributes('data-fullscreen')).toBe('true');

		listeners.forEach((listener) => listener({ matches: false }));
		await flushPromises();

		expect(wrapper.find('[data-fullscreen]').attributes('data-fullscreen')).toBe('false');

		window.matchMedia = original;
	});
});
