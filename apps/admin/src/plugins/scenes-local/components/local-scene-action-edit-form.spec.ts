import { ref } from 'vue';

import { ElAlert, ElForm } from 'element-plus';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';

import { StateView } from '../../../common';
import { backendKey } from '../../../common/services/backend';
import type { IChannel, IChannelProperty, IDevice } from '../../../modules/devices';
import { FormResult } from '../../../modules/scenes/scenes.constants';
import type { ISceneAction } from '../../../modules/scenes/store/scenes.actions.store.types';

import LocalSceneActionEditForm from './local-scene-action-edit-form.vue';

enableAutoUnmount(afterEach);

const groupDevice = { id: 'group', name: 'Cover group', type: 'virtual' } as IDevice;
const mockDevices = ref<IDevice[]>([]);
const mockChannels = ref<IChannel[]>([]);
const mockProperties = ref<IChannelProperty[]>([]);
const mockDevicesLoaded = ref<boolean>(true);
const mockFetchDevices = vi.fn();

vi.mock('vue-i18n', async (original) => ({ ...(await original<typeof import('vue-i18n')>()), useI18n: () => ({ t: (key: string) => key }) }));
// The device property picker reads the composables from their own module, so that is the one to mock
vi.mock('../../../modules/devices/composables/composables', async (original) => ({
	...(await original<typeof import('../../../modules/devices/composables/composables')>()),
	useDevices: () => ({
		devices: mockDevices,
		fetchDevices: mockFetchDevices,
		areLoading: ref(false),
		loaded: mockDevicesLoaded,
	}),
	useChannels: () => ({ channels: mockChannels, fetchChannels: vi.fn(), areLoading: ref(false) }),
	useChannelsProperties: () => ({
		properties: mockProperties,
		fetchProperties: vi.fn(),
		areLoading: ref(false),
	}),
}));
vi.mock('../../devices-virtual/composables/useGroupSceneControls', () => ({
	useGroupSceneControls: () => ({
		isGroup: ref(mockDevices.value[0]?.type === 'virtual'),
		diagnostics: ref(['stop: tag_unavailable']),
		allowed: (_property: unknown, value?: unknown) => value !== 'stop',
	}),
}));

const action = {
	id: 'action',
	type: 'scenes-local',
	deviceId: 'group',
	channelId: 'cover',
	propertyId: 'command',
	value: 'stop',
	enabled: true,
} as never;

describe('local scene action edit form', () => {
	beforeEach(() => {
		mockDevices.value = [groupDevice];
		mockChannels.value = [{ id: 'cover', device: 'group', name: 'Covers' } as IChannel];
		mockProperties.value = [
			{ id: 'command', channel: 'cover', name: 'Command', category: 'command', dataType: 'enum', format: ['open', 'stop'] } as IChannelProperty,
		];
		mockDevicesLoaded.value = true;
		mockFetchDevices.mockReset();
	});

	describe('saved display action', () => {
		const type = 'devices-display';
		const target = { deviceId: 'device', channelId: 'screen', propertyId: 'command', value: 'wake' };
		const command = {
			channel: 'screen',
			channel_id: 'screen',
			property: 'command',
			property_id: 'command',
			write: 'supported',
			permissions: ['wo'],
			choices: ['wake', 'sleep'],
		};
		const hardware = (state: string, functions: unknown[]) => ({
			data: { data: { device_id: 'device', state, ready: true, server_time: Date.now(), functions } },
		});
		const backend = { GET: vi.fn() };
		const edit = async (overrides: Partial<ISceneAction> = {}) => {
			const action = { id: 'action', type: 'scenes-local', ...target, enabled: true, ...overrides } as ISceneAction;
			const wrapper = mount(LocalSceneActionEditForm, {
				props: { sceneId: 'scene', action },
				global: { provide: { [backendKey as symbol]: backend } },
			});
			await flushPromises();
			return wrapper;
		};
		const submit = async (wrapper: Awaited<ReturnType<typeof edit>>) => {
			await wrapper.setProps({ remoteFormSubmit: true });
			await flushPromises();
			return wrapper.emitted('submit')?.[0]?.[0];
		};

		beforeEach(() => {
			mockDevices.value = [{ id: 'device', type, identifier: 'registration', name: 'Hall', enabled: true, status: { online: true } } as IDevice];
			mockChannels.value = [{ id: 'screen', type, name: 'Screen', device: 'device', category: 'screen' } as IChannel];
			mockProperties.value = [
				{
					id: 'command',
					channel: 'screen',
					type,
					category: 'command',
					dataType: 'enum',
					format: ['wake', 'sleep'],
					permissions: ['wo'],
				} as IChannelProperty,
			];
			backend.GET.mockReset().mockResolvedValue(hardware('connected', [{ ...command, permissions: [], write: 'unavailable' }]));
		});

		it('can disable an offline action and keeps its original write intact', async () => {
			mockDevices.value[0].status.online = false;
			const wrapper = await edit();
			expect(wrapper.get('input[name="value"]').attributes('disabled')).toBeDefined();
			await wrapper.get('input[name="enabled"]').setValue(false);
			expect(await submit(wrapper)).toMatchObject({ ...target, enabled: false });
			expect(backend.GET).not.toHaveBeenCalled();
		});

		it('can disable a saved command that is no longer among the connected display choices', async () => {
			backend.GET.mockResolvedValue(hardware('connected', [{ ...command, choices: ['sleep'] }]));
			const wrapper = await edit();
			await wrapper.get('input[name="enabled"]').setValue(false);
			expect(await submit(wrapper)).toMatchObject({ ...target, enabled: false });
		});

		it('cannot re-enable a saved command outside the connected display choices', async () => {
			backend.GET.mockResolvedValue(hardware('connected', [{ ...command, choices: ['sleep'] }]));
			const wrapper = await edit({ enabled: false });
			await wrapper.get('input[name="enabled"]').setValue(true);
			expect(await submit(wrapper)).toBeUndefined();
		});

		it('keeps an unchanged saved reference during grant loss without offering it as a new choice', async () => {
			const wrapper = await edit();
			const picker = wrapper.findAllComponents({ name: 'ElSelect' }).find((control) => control.props('name') === 'propertyId')!;
			expect(picker.findAllComponents({ name: 'ElOption' })).toHaveLength(0);
			expect(await submit(wrapper)).toMatchObject({ ...target, enabled: true });
		});

		it('does not re-enable a disabled action without a fresh grant', async () => {
			const wrapper = await edit({ enabled: false });
			expect(wrapper.get('input[name="enabled"]').attributes('disabled')).toBeDefined();
			wrapper.findComponent({ name: 'ElSwitch' }).vm.$emit('update:modelValue', true);
			expect(await submit(wrapper)).toBeUndefined();
		});

		it.each([
			{ category: 'brightness', dataType: 'uchar', format: [0, 100], value: 0 },
			{ category: 'on', dataType: 'bool', format: null, value: false },
		])('preserves $category set to $value while offline', async ({ category, dataType, format, value }) => {
			mockDevices.value[0].status.online = false;
			mockProperties.value = [{ id: category, type, category, channel: 'screen', permissions: ['rw'], dataType, format } as IChannelProperty];
			const wrapper = await edit({ propertyId: category, value });
			expect(await submit(wrapper)).toMatchObject({ propertyId: category, value });
		});

		it.each(['propertyId', 'value'] as const)('rejects a changed %s if the grant is lost before submit', async (field) => {
			vi.useFakeTimers();
			const other = { ...command, property_id: 'another' };
			mockProperties.value.push({ ...mockProperties.value[0], id: 'another' });
			backend.GET.mockResolvedValueOnce(hardware('connected', [command, other]));
			const wrapper = await edit();
			try {
				const control = (name: string) => wrapper.findAllComponents({ name: 'ElSelect' }).find((item) => item.props('name') === name)!;
				if (field === 'propertyId') {
					control('propertyId').vm.$emit('update:modelValue', 'another');
					control('propertyId').vm.$emit('change', 'another');
					await flushPromises();
				}
				control('value').vm.$emit('update:modelValue', field === 'value' ? 'sleep' : 'wake');
				await vi.advanceTimersByTimeAsync(3000);
				expect(wrapper.get('input[name="value"]').attributes('disabled')).toBeDefined();
				expect(await submit(wrapper)).toBeUndefined();
				expect(wrapper.emitted('update:remote-form-result')?.at(-1)).toEqual([FormResult.ERROR]);
			} finally {
				vi.useRealTimers();
			}
		});

		it.each(['revoked', 'removed', 'read-only', 'invalid value', 'narrowed choices'] as const)(
			'refuses %s even with matching saved fields',
			async (reason) => {
				if (reason === 'revoked') backend.GET.mockResolvedValue(hardware('revoked', [command]));
				if (reason === 'removed') mockProperties.value = [];
				if (reason === 'read-only') mockProperties.value[0].permissions = [];
				if (reason === 'invalid value') mockProperties.value[0].format = ['sleep'];
				if (reason === 'narrowed choices') backend.GET.mockResolvedValue(hardware('connected', [{ ...command, choices: ['sleep'] }]));
				const wrapper = await edit();
				expect(await submit(wrapper)).toBeUndefined();
				expect(wrapper.emitted('update:remote-form-result')?.at(-1)).toEqual([FormResult.ERROR]);
			}
		);
	});

	it('loads the devices itself when they were not loaded yet, as the empty state hides the picker', async () => {
		mockDevices.value = [];
		mockDevicesLoaded.value = false;
		mockFetchDevices.mockImplementation((): Promise<void> => {
			mockDevices.value = [groupDevice];
			mockDevicesLoaded.value = true;

			return Promise.resolve();
		});
		const wrapper = mount(LocalSceneActionEditForm, { props: { sceneId: 'scene', action } });
		await flushPromises();
		expect(mockFetchDevices).toHaveBeenCalledTimes(1);
		expect(wrapper.findComponent(StateView).exists()).toBe(false);
		expect(wrapper.findComponent(ElForm).exists()).toBe(true);
	});

	it('renders the imported Element Plus alert and qualified group refusal in the actual edit form', async () => {
		const warn = vi.fn();
		const wrapper = mount(LocalSceneActionEditForm, {
			props: {
				sceneId: 'scene',
				action,
			},
			global: { config: { warnHandler: warn } },
		});
		await flushPromises();
		const alert = wrapper.findComponent(ElAlert);
		expect(alert.exists()).toBe(true);
		expect(alert.props('description')).toBe('stop: tag_unavailable');
		expect(alert.text()).toContain('stop: tag_unavailable');
		expect(wrapper.find('el-alert').exists()).toBe(false);
		expect(warn.mock.calls.flat().join(' ')).not.toContain('Failed to resolve component');
	});

	it('renders only the empty state, with its real icon components resolved, when there are no devices', async () => {
		mockDevices.value = [];
		const warn = vi.fn();
		// Deliberately no Icon / StateView stubs: a stub would resolve the tag even if the component forgot to import it.
		const wrapper = mount(LocalSceneActionEditForm, {
			props: { sceneId: 'scene', action },
			global: { config: { warnHandler: warn } },
		});
		await flushPromises();
		const result = wrapper.findComponent(StateView);
		expect(result.exists()).toBe(true);
		expect(result.text()).toContain('scenesLocalPlugin.messages.noDevices');
		expect(result.props('kind')).toBe('empty');
		expect(wrapper.find('state-view').exists()).toBe(false);
		expect(wrapper.find('icon').exists()).toBe(false);
		expect(wrapper.findComponent(ElForm).exists()).toBe(false);
		expect(warn.mock.calls.flat().join(' ')).not.toContain('Failed to resolve component');
	});
});
