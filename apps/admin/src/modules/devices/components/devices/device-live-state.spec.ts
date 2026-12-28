import { ref } from 'vue';

import { ElSwitch } from 'element-plus';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { flushPromises, mount } from '@vue/test-utils';

import type { IChannelProperty } from '../../store/channels.properties.store.types';
import type { IChannel } from '../../store/channels.store.types';
import type { IDevice } from '../../store/devices.store.types';

import DeviceLiveState from './device-live-state.vue';

const mocks = vi.hoisted(() => ({ properties: {} as Record<string, unknown[]>, setPropertyValue: vi.fn(), reportResult: vi.fn() }));

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({ t: (key: string, params?: object) => (params ? `${key} ${JSON.stringify(params)}` : key), locale: ref('en-US') }),
}));

vi.mock('../../composables/composables', () => ({
	channelIcon: () => 'mdi:chip',
	channelPropertyIcon: () => 'mdi:tune',
	useChannelPropertyLabel: () => ({ propertyLabel: (property: IChannelProperty) => property.category }),
	useChannelPropertyValue: () => ({
		isOn: (value: unknown) => value === true,
		displayValue: (_: unknown, value: unknown) => String(value),
		exactValue: (_: unknown, value: unknown) => String(value),
	}),
	usePropertyCommandReport: () => ({ reportResult: mocks.reportResult }),
	useDeviceControl: () => ({
		getPropertiesForChannel: (id: string) => mocks.properties[id] ?? [],
		getPropertyValue: (id: string) =>
			(Object.values(mocks.properties).flat() as IChannelProperty[]).find((property) => property.id === id)?.value?.value ?? null,
		isPropertyLoading: () => false,
		isPropertyWritable: (property: IChannelProperty) => !property.permissions.includes('ro' as never),
		setPropertyValue: mocks.setPropertyValue,
	}),
}));

const property = (channel: string, category: string, permission: string, dataType = 'bool', value: unknown = true) => ({
	id: `${channel}-${category}`,
	channel,
	category,
	permissions: [permission],
	dataType,
	draft: false,
	value: { value, lastUpdated: new Date().toISOString(), trend: null },
});

const mountState = (channels: Record<string, string>, byChannel = false) =>
	mount(DeviceLiveState, {
		props: {
			device: { id: 'device-1' } as IDevice,
			byChannel,
			channels: Object.entries(channels).map(([id, category]) => ({ id, name: id, category })) as unknown as IChannel[],
		},
	});

const rows = (wrapper: ReturnType<typeof mountState>): string[] =>
	wrapper.findAll('[data-test-id="device-live-state-row"]').map((row) => row.find('.text-row-title').text());

describe('DeviceLiveState', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.setPropertyValue.mockResolvedValue({ status: 'confirmed' });
	});

	it('shows the states of the channels, and of the device information only the signal', () => {
		mocks.properties = {
			relay: [property('relay', 'on', 'rw'), property('relay', 'reset', 'wo')],
			info: [property('info', 'model', 'ro', 'string', 'X1'), property('info', 'link_quality', 'ro', 'uchar', 80)],
		};

		const wrapper = mountState({ relay: 'switcher', info: 'device_information' });

		expect(rows(wrapper)).toEqual(['on', 'link_quality']);
		expect(wrapper.text()).toContain('devicesModule.texts.devices.updated');
	});

	it('switches a plain on/off and tells how the command ended', async () => {
		mocks.properties = { relay: [property('relay', 'on', 'rw')] };

		const wrapper = mountState({ relay: 'switcher' });

		wrapper.findComponent(ElSwitch).vm.$emit('change', false);
		await flushPromises();

		expect(mocks.setPropertyValue).toHaveBeenCalledWith('relay', 'relay-on', false);
		expect(mocks.reportResult).toHaveBeenCalledWith(expect.objectContaining({ id: 'relay-on' }), { status: 'confirmed' });
	});

	// A stray click must not open the front door
	it.each(['lock', 'door', 'valve', 'alarm'])('only shows the value of a %s', (category) => {
		mocks.properties = { front: [property('front', 'on', 'rw')] };

		expect(mountState({ front: category }).findComponent(ElSwitch).exists()).toBe(false);
	});

	it('leaves a child lock to the control form', () => {
		mocks.properties = { relay: [property('relay', 'on', 'rw'), property('relay', 'locked', 'rw')] };

		expect(mountState({ relay: 'switcher' }).findAllComponents(ElSwitch)).toHaveLength(1);
	});

	it('does not show a switch without a reading as off', () => {
		mocks.properties = { relay: [property('relay', 'on', 'rw', 'bool', null)] };

		const wrapper = mountState({ relay: 'switcher' });

		expect(rows(wrapper)).toEqual(['on']);
		expect(wrapper.findComponent(ElSwitch).exists()).toBe(false);
	});

	it('shows the first rows of a long list and a way to the others', async () => {
		mocks.properties = { meter: Array.from({ length: 12 }, (_, index) => property('meter', `value_${index}`, 'ro', 'float', index)) };

		const wrapper = mountState({ meter: 'electrical_power' });

		expect(rows(wrapper)).toHaveLength(8);

		await wrapper.find('[data-test-id="device-live-state-all"]').trigger('click');

		expect(wrapper.emitted('show-properties')).toHaveLength(1);
	});

	it('shows one row per channel with its main value where asked to', () => {
		mocks.properties = {
			Person: [property('Person', 'object_type', 'ro', 'string', 'person'), property('Person', 'detected', 'ro')],
			Motion: [property('Motion', 'detected', 'ro', 'bool', false)],
			Microphone: [property('Microphone', 'active', 'ro')],
			Speech: [property('Speech', 'detected', 'ro', 'bool', null)],
			Stream: [property('Stream', 'status', 'ro')],
			...Object.fromEntries([1, 2, 3, 4, 5].map((index) => [`Lamp ${index}`, [property(`Lamp ${index}`, 'on', 'rw')]])),
		};

		const wrapper = mountState(
			{
				Person: 'object_detection',
				Motion: 'motion',
				Microphone: 'microphone',
				Speech: 'sound_detection',
				Stream: 'camera',
				...Object.fromEntries([1, 2, 3, 4, 5].map((index) => [`Lamp ${index}`, 'light'])),
			},
			true
		);

		// All of the channels, however many, apart from the stream the camera card shows
		expect(rows(wrapper)).toEqual(['Person', 'Motion', 'Microphone', 'Speech', 'Lamp 1', 'Lamp 2', 'Lamp 3', 'Lamp 4', 'Lamp 5']);
		expect(
			wrapper
				.findAll('[data-test-id="device-live-state-row"]')
				.slice(0, 4)
				.map((row) => row.text())
		).toEqual([
			expect.stringContaining('devicesModule.texts.devices.detected'),
			expect.stringContaining('devicesModule.texts.devices.clear'),
			expect.stringContaining('devicesModule.texts.devices.on'),
			expect.stringContaining('null'),
		]);
		expect(wrapper.findAllComponents(ElSwitch)).toHaveLength(5);
	});

	it('does not take an empty reading for a clear one', () => {
		mocks.properties = { Motion: [property('Motion', 'detected', 'ro', 'bool', '')] };

		expect(mountState({ Motion: 'motion' }, true).text()).not.toContain('devicesModule.texts.devices.clear');
	});
});
