import { ref } from 'vue';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { flushPromises, mount } from '@vue/test-utils';

import { backendKey } from '../../../common/services/backend';
import { socketsKey } from '../../../common/services/sockets';
import type { IChannel, IChannelProperty, IDevice } from '../../../modules/devices';
import { FormResult, SceneCategory } from '../../../modules/scenes/scenes.constants';
import { DevicesModuleDeviceCategory } from '../../../openapi.constants';

import LocalSceneActionAddForm from './local-scene-action-add-form.vue';

const mockDevices = ref<IDevice[]>([]);
const mockChannels = ref<IChannel[]>([]);
const mockProperties = ref<IChannelProperty[]>([]);
const mockBackend = { GET: vi.fn() };
const mockSockets = { on: vi.fn(), off: vi.fn() };
const mountForm = (sceneCategory?: SceneCategory) =>
	mount(LocalSceneActionAddForm, {
		props: { id: 'action-1', sceneId: 'scene-1', sceneCategory },
		global: {
			provide: { [backendKey as symbol]: mockBackend, [socketsKey as symbol]: mockSockets },
			stubs: { Icon: true },
		},
	});
const mockFetchDevices = vi.fn().mockResolvedValue(undefined);

// The device property picker reads the composables from their own module, so that is the one to mock
vi.mock('../../../modules/devices/composables/composables', async () => {
	const actual = await vi.importActual('../../../modules/devices/composables/composables');

	return {
		...actual,
		useDevices: () => ({
			devices: mockDevices,
			fetchDevices: mockFetchDevices,
			areLoading: ref(false),
			loaded: ref(true),
		}),
		useChannels: () => ({
			channels: mockChannels,
			fetchChannels: vi.fn().mockResolvedValue(undefined),
			areLoading: ref(false),
		}),
		useChannelsProperties: () => ({
			properties: mockProperties,
			fetchProperties: vi.fn().mockResolvedValue(undefined),
			areLoading: ref(false),
		}),
	};
});

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({
		t: (key: string) => key,
	}),
}));

describe('LocalSceneActionAddForm.vue', () => {
	beforeEach(() => {
		mockDevices.value = [];
		mockChannels.value = [];
		mockProperties.value = [];
		vi.clearAllMocks();
		mockBackend.GET.mockResolvedValue({ data: undefined });
	});

	it('offers only negotiated screen commands and refuses creation if the display goes offline', async () => {
		const type = 'devices-display';
		mockDevices.value = [{ id: 'device', name: 'Hall', type, identifier: 'registration', enabled: true, status: { online: true } } as IDevice];
		mockChannels.value = [{ id: 'screen', name: 'Screen', device: 'device', category: 'screen', type } as IChannel];
		mockProperties.value = [
			{
				id: 'command',
				type,
				category: 'command',
				channel: 'screen',
				dataType: 'enum',
				format: ['wake', 'sleep'],
				permissions: ['wo'],
			} as IChannelProperty,
		];
		mockBackend.GET.mockResolvedValue({
			data: {
				data: {
					state: 'connected',
					ready: true,
					device_id: 'device',
					server_time: Date.now(),
					functions: [
						{
							channel: 'screen',
							channel_id: 'screen',
							property: 'command',
							property_id: 'command',
							permissions: ['wo'],
							write: 'supported',
							choices: ['sleep'],
						},
					],
				},
			},
		});
		const wrapper = mountForm();
		try {
			const control = (name: string) => wrapper.findAllComponents({ name: 'ElSelect' }).find((item) => item.props('name') === name)!;
			for (const [name, value] of [
				['deviceId', 'device'],
				['channelId', 'screen'],
				['propertyId', 'command'],
			]) {
				control(name).vm.$emit('update:modelValue', value);
				control(name).vm.$emit('change', value);
				await flushPromises();
			}
			expect(
				control('value')
					.findAllComponents({ name: 'ElOption' })
					.map((item) => item.props('value'))
			).toEqual(['sleep']);
			expect(mockBackend.GET).toHaveBeenCalledTimes(1);
			control('value').vm.$emit('update:modelValue', 'sleep');
			mockDevices.value[0].status.online = false;
			await wrapper.setProps({ remoteFormSubmit: true });
			await flushPromises();
			expect(wrapper.emitted('submit')).toBeUndefined();
			expect(wrapper.emitted('update:remote-form-result')?.at(-1)).toEqual([FormResult.ERROR]);
		} finally {
			wrapper.unmount();
		}
	});

	it('does not offer a hidden device', () => {
		mockDevices.value = [
			{ id: 'visible', name: 'Visible device', category: DevicesModuleDeviceCategory.generic, hidden: false } as IDevice,
			{ id: 'concealed', name: 'Concealed device', category: DevicesModuleDeviceCategory.generic, hidden: true } as IDevice,
		];

		const wrapper = mountForm();

		const options = wrapper.findAllComponents({ name: 'ElOption' });

		expect(options.map((option) => option.props('value'))).toEqual(['visible']);
		expect(mockBackend.GET).not.toHaveBeenCalled();
		wrapper.unmount();
	});

	it('does not offer a hidden device among recommended options either', () => {
		mockDevices.value = [
			{ id: 'visible', name: 'Visible device', category: DevicesModuleDeviceCategory.lighting, hidden: false } as IDevice,
			{ id: 'concealed', name: 'Concealed device', category: DevicesModuleDeviceCategory.lighting, hidden: true } as IDevice,
		];

		const wrapper = mountForm(SceneCategory.lighting);

		const options = wrapper.findAllComponents({ name: 'ElOption' });

		expect(options.map((option) => option.props('value'))).toEqual(['visible']);
		expect(mockBackend.GET).not.toHaveBeenCalled();
		wrapper.unmount();
	});
	it.each([true, false])(
		'uses injected dependencies and real group controls for group=%s while retaining ordinary writable controls',
		async (group) => {
			mockDevices.value = [
				{
					id: 'device',
					name: 'Cover',
					category: DevicesModuleDeviceCategory.generic,
					type: group ? 'virtual' : 'physical',
					mode: group ? 'actuator_group' : undefined,
					hidden: false,
				} as unknown as IDevice,
			];
			mockChannels.value = [{ id: 'cover', device: 'device', name: 'Cover' } as IChannel];
			mockProperties.value = [
				{
					id: 'command',
					channel: 'cover',
					name: 'Command',
					category: 'command',
					dataType: 'enum',
					format: ['open', 'stop'],
					permissions: ['wo'],
				} as IChannelProperty,
				{
					id: 'status',
					channel: 'cover',
					name: 'Status',
					category: 'status',
					dataType: 'enum',
					format: ['stopped'],
					permissions: ['ro'],
				} as IChannelProperty,
			];
			mockBackend.GET.mockResolvedValue({
				data: {
					data: {
						profile: 'cover',
						common_capabilities: [
							{ category: 'command', access: 'wo' },
							{ category: 'status', access: 'ro' },
						],
						operations: [
							{ operation: 'open', commandable: true, members: [] },
							{ operation: 'stop', commandable: false, members: [{ source_identity: 'member', reasons: ['tag_unavailable'] }] },
						],
					},
				},
			});
			const wrapper = mountForm();
			const select = async (name: string, value: string) => {
				const control = wrapper.findAllComponents({ name: 'ElSelect' }).find((control) => control.props('name') === name)!;
				expect(control).toBeDefined();
				control.vm.$emit('update:modelValue', value);
				control.vm.$emit('change', value);
				await flushPromises();
			};
			await select('deviceId', 'device');
			await select('channelId', 'cover');
			const propertySelect = wrapper.findAllComponents({ name: 'ElSelect' }).find((control) => control.props('name') === 'propertyId')!;
			expect(propertySelect.findAllComponents({ name: 'ElOption' }).map((option) => option.props('value'))).toEqual(['command']);
			await select('propertyId', 'command');
			const valueSelect = wrapper.findAllComponents({ name: 'ElSelect' }).find((control) => control.props('name') === 'value')!;
			expect(valueSelect.findAllComponents({ name: 'ElOption' }).map((option) => option.props('value'))).toEqual(group ? ['open'] : ['open', 'stop']);
			if (group) {
				expect(mockBackend.GET).toHaveBeenCalledWith('/plugins/devices-virtual/producers/light-groups/{id}', { params: { path: { id: 'cover' } } });
				expect(wrapper.findComponent({ name: 'ElAlert' }).text()).toContain('stop / member: tag_unavailable');
			} else {
				expect(mockBackend.GET).not.toHaveBeenCalled();
				expect(wrapper.findComponent({ name: 'ElAlert' }).exists()).toBe(false);
			}
			wrapper.unmount();
			expect(mockSockets.off).toHaveBeenCalledTimes(3);
		}
	);
});
