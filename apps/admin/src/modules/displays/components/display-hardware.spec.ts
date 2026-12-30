import { nextTick } from 'vue';
import { createI18n } from 'vue-i18n';

import { ElSlider, ElSwitch } from 'element-plus';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { RouterLinkStub, enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';

import devicesModule from '../../devices/locales/en-US.json';
import type { IDevice } from '../../devices/store/devices.store.types';
import { type Hardware, type HardwareFunction, canSaveSetting, hardwareSettings, modeFor, targets, writable } from '../display-hardware';
import { locales } from '../locales';
import displaysModule from '../locales/en-US.json';
import { DisplaySchema } from '../store/displays.store.schemas';

import DisplayDeviceSection from './display-device-section.vue';
import DisplayOverview from './display-overview.vue';

const get = vi.fn();
const edit = vi.fn();
const send = vi.fn();
const flash = vi.fn();

vi.mock('../../../common', () => ({
	useBackend: () => ({ client: { GET: get } }),
	useNumberFormat: () => ({ format: (value: number) => String(value) }),
	injectStoresManager: () => ({ getStore: () => ({ edit }) }),
	useFlashMessage: () => ({ error: flash }),
	KvGrid: { props: ['items'], template: '<div><span v-for="item in items" :key="item.label">{{item.value}}</span></div>' },
	StatusTag: { props: ['label'], template: '<span>{{label}}</span>' },
}));
vi.mock('../../devices/composables/useDeviceControl', () => ({
	useDeviceControl: () => ({ setPropertyValue: send }),
}));
vi.mock('../composables/composables', async () => import('../composables/useDisplayLiveSettings'));

const hall = '00000000-0000-4000-8000-00000000d001';
const bedroom = '00000000-0000-4000-8000-00000000d002';
const panel = (id: string) =>
	DisplaySchema.parse({
		id,
		name: 'Panel',
		version: '1.0.0',
		macAddress: 'aa:bb:cc:dd:ee:ff',
		createdAt: '2026-12-01T10:00:00Z',
		online: true,
		status: 'connected',
		brightness: 40,
		audioOutputSupported: true,
		audioInputSupported: true,
	});

// The API returns null for unreported enum fields, which openapi-typescript omits from the generated enum.
const slot = (channel: string, property: string, mode: string, extra: Record<string, unknown> = {}): HardwareFunction =>
	({
		channel,
		property,
		channel_id: 'channel-' + channel,
		property_id: channel + '-' + property,
		permissions: mode ? [mode] : [],
		choices: [],
		event: 'unknown',
		write: ['rw', 'wo'].includes(mode) ? 'supported' : 'unknown',
		read: ['rw', 'ro'].includes(mode) ? 'supported' : 'unknown',
		result: null,
		requested: null,
		observed_at: null,
		fresh_until: null,
		value: null,
		brightness: null,
		...extra,
	}) as unknown as HardwareFunction;

const hardware = (id: string, functions: HardwareFunction[], state = 'connected'): Hardware =>
	({
		device_id: 'device-' + id,
		state,
		ready: true,
		server_time: 100000,
		last_report: 99000,
		functions,
	}) as Hardware;
const panels = new Map<string, Hardware>();
const global = {
	plugins: [createI18n({ legacy: false, locale: 'en-US', messages: { 'en-US': { displaysModule, devicesModule } } })],
	stubs: { RouterLink: RouterLinkStub },
};
const open = (id: string) => mount(DisplayOverview, { props: { display: panel(id) }, global });
const refresh = async (wrapper: ReturnType<typeof open>) => {
	await wrapper.get('[data-test-id="refresh-hardware"]').trigger('click');
	await flushPromises();
};
const slider = (wrapper: ReturnType<typeof open>, key = 'brightness') =>
	wrapper.get(`[data-test-id="display-setting-${key}"]`).getComponent(ElSlider);
const diagnostics = (wrapper: ReturnType<typeof open>) => wrapper.get('[data-test-id="display-hardware"]').text();

enableAutoUnmount(afterEach);
beforeEach(() => {
	vi.resetAllMocks();
	panels.clear();
	get.mockImplementation(async (_path, { params }) => ({ data: { data: panels.get(params.path.id) } }));
	edit.mockResolvedValue(undefined);
});
afterEach(() => vi.useRealTimers());

describe('registered display hardware', () => {
	it.each(hardwareSettings)('allows one negotiated mode per %s, never the default or a combination', (key) => {
		const [channel, property] = targets[key];
		for (const mode of ['ro', 'wo', 'rw']) {
			const item = slot(channel, property, mode);
			expect(modeFor(item)).toBe(mode);
			expect(canSaveSetting(hardware(hall, [item]), panel(hall), key)).toBe(mode !== 'ro');
			expect(canSaveSetting(hardware(hall, [{ ...item, permissions: [...item.permissions, ...item.permissions] }]), panel(hall), key)).toBe(false);
			expect(canSaveSetting(hardware(hall, [slot(channel, property, 'ev')]), panel(hall), key)).toBe(false);
		}
	});

	it('treats a button event as occurrence-only and drops the live mode on permission loss', () => {
		const event = slot('button', 'event', 'ev', { event: 'supported', choices: ['press', 'up'] });
		const command = slot('screen', 'command', 'wo', { choices: ['wake'] });
		const current = hardware(hall, [event, command]);
		expect(modeFor(event)).toBe('ev');
		expect(writable(current, event)).toBe(false);
		expect(writable(current, command)).toBe(true);
		expect(command.choices).toEqual(['wake']);
		expect(modeFor(slot('button', 'event', '', { event: 'permission_denied' }))).toBeNull();
		const denied = slot('screen', 'command', '', { write: 'permission_denied' });
		const updated = hardware(hall, [denied]);
		expect(writable(updated, denied)).toBe(false);
		expect(writable(updated, command)).toBe(false);
	});

	it('keeps only preferences for old clients and waits for Ready on negotiated sessions', () => {
		const display = panel(hall);
		const legacy = hardware(hall, [], 'legacy');
		expect(canSaveSetting(legacy, display, 'brightness')).toBe(true);
		expect(canSaveSetting(legacy, { ...display, audioInputSupported: false }, 'microphone')).toBe(false);
		expect(canSaveSetting(legacy, { ...display, online: false }, 'brightness')).toBe(false);
		expect(canSaveSetting(hardware(hall, []), display, 'speaker')).toBe(false);
		const awaiting = { ...hardware(hall, [slot('screen', 'brightness', 'rw')]), ready: false };
		expect(canSaveSetting(awaiting, display, 'brightness')).toBe(false);
	});

	it('ignores a late response from the previous registration when the view changes', async () => {
		let finish!: () => void;
		get.mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					finish = () => resolve({ data: { data: hardware(hall, [slot('screen', 'brightness', 'rw')]) } });
				})
		);
		const wrapper = open(hall);
		panels.set(bedroom, hardware(bedroom, [slot('screen', 'brightness', 'ro')]));
		await wrapper.setProps({ display: panel(bedroom) });
		await flushPromises();
		finish();
		await flushPromises();
		expect(slider(wrapper).props('disabled')).toBe(true);
		expect(wrapper.getComponent(RouterLinkStub).props('to')).toEqual({ name: 'devices_module-device', params: { id: 'device-' + bedroom } });
	});

	it('targets two equal names by registration, differentiates live and retained samples and blocks lost grants', async () => {
		vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] });
		const first = slot('screen', 'brightness', 'wo', { brightness: 'window', read: 'unsupported' });
		panels.set(
			hall,
			hardware(hall, [
				first,
				slot('speaker', 'active', 'ro'),
				slot('speaker', 'volume', 'rw'),
				slot('microphone', 'active', '', { write: 'permission_denied' }),
				slot('microphone', 'volume', '', { write: 'unsupported' }),
				slot('button', 'event', '', { event: 'permission_denied' }),
				slot('illuminance', 'illuminance', 'ro', { value: 0, observed_at: 99000, fresh_until: 101000 }),
				slot('proximity', 'detected', 'ro', { value: false, observed_at: 99000, fresh_until: 101000 }),
				slot('diagnostic_temperature', 'value', 'ro', { value: 51.5, observed_at: 99000, fresh_until: 101000 }),
				slot('device_information', 'link_quality', 'ro', { value: 0, observed_at: 99000, fresh_until: 101000 }),
			])
		);
		panels.set(bedroom, hardware(bedroom, [slot('screen', 'brightness', 'ro')]));
		const a = open(hall);
		const b = open(bedroom);
		await flushPromises();
		expect(a.getComponent(RouterLinkStub).props('to')).toEqual({ name: 'devices_module-device', params: { id: 'device-' + hall } });
		expect(b.getComponent(RouterLinkStub).props('to')).toEqual({ name: 'devices_module-device', params: { id: 'device-' + bedroom } });
		for (const text of [
			'Write only',
			'Read only',
			'Read & write',
			'Window dimming',
			'Write · Permission denied',
			'Read · Unsupported',
			'Events · Permission denied',
			'Reported',
			'0 lx',
			'0 %',
			'Far',
			'diagnostic',
			'51.5 °C',
		]) {
			expect(diagnostics(a)).toContain(text);
		}
		expect(diagnostics(a)).not.toContain(hall);
		expect(diagnostics(a)).not.toContain('aa:bb');
		expect(diagnostics(b)).not.toContain('0 lx');
		expect(slider(b).props('disabled')).toBe(true);
		expect(slider(a).props('disabled')).toBe(false);
		expect(slider(a, 'speakerVolume').props('disabled')).toBe(false);
		expect(slider(a, 'microphoneVolume').props('disabled')).toBe(true);
		expect(a.get('[data-test-id="display-setting-speaker"]').getComponent(ElSwitch).props('disabled')).toBe(true);
		slider(b).vm.$emit('change', 90);
		slider(a, 'microphoneVolume').vm.$emit('change', 90);
		slider(a, 'speakerVolume').vm.$emit('change', 0);
		await flushPromises();
		expect(edit.mock.calls).toEqual([[{ id: hall, data: { speakerVolume: 0 } }]]);
		await vi.advanceTimersByTimeAsync(1500);
		expect(diagnostics(a)).toContain('Stale reading');
		expect(diagnostics(a)).not.toContain('Reported');
		slider(a).vm.$emit('update:modelValue', 70);
		panels.set(hall, hardware(hall, [slot('screen', 'brightness', 'ro', { write: 'permission_denied' })]));
		await refresh(a);
		slider(a).vm.$emit('change', 70);
		expect(slider(a).props('modelValue')).toBe(40);
		expect(edit).toHaveBeenCalledTimes(1);
		for (const state of ['offline', 'revoked', 'unavailable']) {
			panels.set(hall, hardware(hall, [first], state));
			await refresh(a);
			expect(slider(a).props('disabled')).toBe(true);
			expect(diagnostics(a)).toContain(displaysModule.hardware[state as 'offline' | 'revoked' | 'unavailable']);
		}
	});

	it('rolls back a failed slider, recovers after refresh, and shows pending and rejected separately from readback', async () => {
		const screen = slot('screen', 'brightness', 'rw');
		panels.set(hall, hardware(hall, [screen]));
		const wrapper = open(hall);
		await flushPromises();
		edit.mockRejectedValueOnce(new Error('private token'));
		slider(wrapper).vm.$emit('change', 75);
		await flushPromises();
		expect(slider(wrapper).props('modelValue')).toBe(40);
		expect(wrapper.text()).toContain('Save failed');
		expect(wrapper.text()).not.toContain('private token');
		get.mockRejectedValueOnce(new Error('offline'));
		await refresh(wrapper);
		expect(slider(wrapper).props('disabled')).toBe(true);
		await refresh(wrapper);
		expect(slider(wrapper).props('disabled')).toBe(false);
		let finish!: () => void;
		edit.mockImplementationOnce(
			() =>
				new Promise<void>((resolve) => {
					finish = resolve;
				})
		);
		slider(wrapper).vm.$emit('change', 0);
		await nextTick();
		expect(wrapper.text()).toContain('Saving');
		panels.set(hall, hardware(hall, [slot('screen', 'brightness', 'rw', { result: 'pending', requested: 0 })]));
		finish();
		await flushPromises();
		expect(wrapper.text()).not.toContain('Save failed');
		expect(diagnostics(wrapper)).toContain('Requested 0 %');
		expect(diagnostics(wrapper)).toContain('Awaiting confirmation');
		expect(diagnostics(wrapper)).toContain('No current reading');
		panels.set(hall, hardware(hall, [slot('screen', 'brightness', 'rw', { result: 'rejected', requested: 0 })]));
		await refresh(wrapper);
		expect(diagnostics(wrapper)).toContain('Rejected');
		expect(diagnostics(wrapper)).toContain('try again');
		expect(diagnostics(wrapper)).not.toContain('Reported');
		await wrapper.setProps({ display: { ...panel(hall), brightness: 0 } });
		panels.set(hall, hardware(hall, [slot('screen', 'brightness', 'rw', { result: 'applied', requested: 0 })]));
		const retry = wrapper.findAll('button').find((button) => button.text().includes(devicesModule.buttons.retry.title));
		expect(retry).toBeDefined();
		const attempts = edit.mock.calls.length;
		await retry!.trigger('click');
		await flushPromises();
		expect(edit).toHaveBeenCalledTimes(attempts + 1);
		expect(edit).toHaveBeenLastCalledWith({ id: hall, data: { brightness: 0 } });
		expect(diagnostics(wrapper)).toContain('Applied by display');
		expect(diagnostics(wrapper)).toContain('No current reading');
	});

	it('shows the last outcome offline without granting another write or implying a reading', async () => {
		const last = slot('screen', 'brightness', '', { result: 'rejected', requested: 0 });
		panels.set(hall, { ...hardware(hall, [last], 'offline'), ready: false });
		const wrapper = open(hall);
		await flushPromises();

		expect(diagnostics(wrapper)).toContain('Requested 0 %');
		expect(diagnostics(wrapper)).toContain('Rejected');
		expect(diagnostics(wrapper)).not.toContain('Reported');
		expect(slider(wrapper).props('disabled')).toBe(true);
		expect(wrapper.findAll('button').some((button) => button.text().includes(devicesModule.buttons.retry.title))).toBe(false);
		slider(wrapper).vm.$emit('change', 90);
		expect(edit).not.toHaveBeenCalled();
	});

	it('offers only negotiated transient choices on the matching device, never microphone or persistent writes', async () => {
		panels.set(
			hall,
			hardware(hall, [slot('screen', 'command', 'wo', { choices: ['wake'] }), slot('speaker', 'active', 'rw'), slot('microphone', 'active', 'wo')])
		);
		const wrapper = mount(DisplayDeviceSection, {
			props: { active: true, device: { type: 'devices-display', id: 'device-' + hall, identifier: hall, status: { online: true } } as IDevice },
			global,
		});
		await flushPromises();
		const buttons = wrapper.findAll('button');
		expect(buttons.map((b) => b.text())).toEqual(['Refresh', 'Wake']);
		send.mockResolvedValueOnce({ status: 'failed', reason: 'private token' });
		await buttons[1]!.trigger('click');
		await flushPromises();
		expect(send.mock.calls).toEqual([['channel-screen', 'screen-command', 'wake']]);
		expect(wrapper.text()).toContain('try again');
		expect(wrapper.text()).not.toContain('private token');
		expect(edit).not.toHaveBeenCalled();
		await wrapper.setProps({ active: false });
		expect(wrapper.text()).not.toContain('Wake');
	});

	it.each(Object.entries(locales))('keeps all hardware messages translated in %s', (_, locale) => {
		expect(Object.keys(locale.hardware as object).sort()).toEqual(Object.keys(displaysModule.hardware).sort());
	});
});
