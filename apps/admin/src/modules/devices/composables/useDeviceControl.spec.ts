import { defineComponent, ref } from 'vue';

import { createPinia, defineStore, setActivePinia } from 'pinia';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { mount } from '@vue/test-utils';

import { SocketDisconnectedError } from '../../../common';
import { DevicesModuleChannelCategory, DevicesModuleChannelPropertyPermissions } from '../../../openapi.constants';
import type { IChannelProperty } from '../store/channels.properties.store.types';
import type { IChannel } from '../store/channels.store.types';
import type { IDevice } from '../store/devices.store.types';
import { channelsPropertiesStoreKey, channelsStoreKey, devicesStoreKey } from '../store/keys';

import { useDeviceControl } from './useDeviceControl';

const mockChannels: Record<string, IChannel> = {
	'ch-light': {
		id: 'ch-light',
		device: 'dev-1',
		type: 'device-channel',
		category: DevicesModuleChannelCategory.light,
		name: 'Light',
		identifier: 'light',
		description: null,
		parent: null,
		draft: false,
		createdAt: new Date(),
		updatedAt: null,
	},
	'ch-btn': {
		id: 'ch-btn',
		device: 'dev-1',
		type: 'device-channel',
		category: DevicesModuleChannelCategory.button,
		name: 'Button',
		identifier: 'btn',
		description: null,
		parent: null,
		draft: false,
		createdAt: new Date(),
		updatedAt: null,
	},
	'ch-bin': {
		id: 'ch-bin',
		device: 'dev-1',
		type: 'device-channel',
		category: DevicesModuleChannelCategory.binary_input,
		name: 'Binary Input',
		identifier: 'bin',
		description: null,
		parent: null,
		draft: false,
		createdAt: new Date(),
		updatedAt: null,
	},
	'ch-analog': {
		id: 'ch-analog',
		device: 'dev-1',
		type: 'device-channel',
		category: DevicesModuleChannelCategory.analog_input,
		name: 'Analog Input',
		identifier: 'analog',
		description: null,
		parent: null,
		draft: false,
		createdAt: new Date(),
		updatedAt: null,
	},
};

const mockProperties: Record<string, IChannelProperty[]> = {
	'ch-light': [
		{
			id: 'prop-light-brightness',
			channel: 'ch-light',
			permissions: [DevicesModuleChannelPropertyPermissions.rw],
		} as unknown as IChannelProperty,
	],
	'ch-btn': [
		{
			id: 'prop-btn-event',
			channel: 'ch-btn',
			permissions: [DevicesModuleChannelPropertyPermissions.rw], // Even if theoretically writable
		} as unknown as IChannelProperty,
	],
	'ch-bin': [
		{
			id: 'prop-bin-detected',
			channel: 'ch-bin',
			permissions: [DevicesModuleChannelPropertyPermissions.rw],
		} as unknown as IChannelProperty,
	],
	'ch-analog': [
		{
			id: 'prop-analog-value',
			channel: 'ch-analog',
			permissions: [DevicesModuleChannelPropertyPermissions.rw],
		} as unknown as IChannelProperty,
	],
};

const useMockDevicesStore = defineStore('devices-mock-store', () => ({
	data: ref<Record<string, IDevice>>({
		'dev-1': { id: 'dev-1', name: 'Test Device' } as IDevice,
	}),
	semaphore: ref({
		fetching: {
			item: [],
		},
	}),
}));

const useMockChannelsStore = defineStore('channels-mock-store', () => ({
	data: ref(mockChannels),
	semaphore: ref({
		fetching: {
			items: false,
		},
	}),
	firstLoad: ref(true),
}));

const sendCommand = vi.hoisted(() => vi.fn());

const propertiesStoreState = {
	firstLoad: [] as string[],
	fetch: vi.fn(),
	get: vi.fn(),
	getting: vi.fn(),
	values: {} as Record<string, unknown>,
};

const useMockChannelsPropertiesStore = defineStore('channels-properties-mock-store', () => ({
	semaphore: ref({
		fetching: {
			items: false,
		},
	}),
	firstLoad: ref<string[]>([...propertiesStoreState.firstLoad]),
	findForChannel: (channelId: string) => mockProperties[channelId] ?? [],
	findById: (propertyId: string) => {
		const property = Object.values(mockProperties)
			.flat()
			.find((item) => item.id === propertyId);

		return property ? { ...property, value: { value: propertiesStoreState.values[propertyId] ?? null } } : null;
	},
	get: propertiesStoreState.get,
	getting: propertiesStoreState.getting,
	fetch: propertiesStoreState.fetch,
}));

vi.mock('../../../common', async () => {
	const actual = await vi.importActual('../../../common');

	return {
		...actual,
		injectStoresManager: () => ({
			getStore: (key: unknown) => {
				if (key === devicesStoreKey) {
					return useMockDevicesStore();
				}
				if (key === channelsStoreKey) {
					return useMockChannelsStore();
				}
				if (key === channelsPropertiesStoreKey) {
					return useMockChannelsPropertiesStore();
				}
				return {};
			},
		}),
		useSockets: () => ({
			sendCommand,
		}),
	};
});

describe('useDeviceControl', () => {
	beforeEach(() => {
		setActivePinia(createPinia());

		propertiesStoreState.firstLoad = [];
		propertiesStoreState.fetch = vi.fn().mockResolvedValue([]);
		propertiesStoreState.get = vi.fn().mockResolvedValue({});
		propertiesStoreState.getting = vi.fn().mockReturnValue(false);
		propertiesStoreState.values = {};
	});

	it('excludes hardware input channels (button, binary_input, analog_input) from controllable channels', () => {
		const { controllableChannels, hasControllableProperties } = useDeviceControl({ id: 'dev-1' });

		expect(hasControllableProperties.value).toBe(true);
		expect(controllableChannels.value).toHaveLength(1);
		expect(controllableChannels.value[0].id).toBe('ch-light');
	});

	it('waits for a command as long as a slow integration may need to confirm it', async () => {
		vi.useFakeTimers();

		try {
			sendCommand.mockReset().mockResolvedValue(true);

			const { setPropertyValue } = useDeviceControl({ id: 'dev-1' });
			const result = setPropertyValue('ch-light', 'prop-light-brightness', 40);

			await vi.runOnlyPendingTimersAsync();

			expect(await result).toEqual({ status: 'confirmed' });
			expect(sendCommand).toHaveBeenCalledTimes(1);
			// UniFi Protect confirms a command within 24 s; the answer must not be given up on before.
			expect(sendCommand.mock.calls[0][3]).toBeGreaterThanOrEqual(24_000);
		} finally {
			vi.useRealTimers();
		}
	});

	it('fetches properties only for channels the channel list did not deliver them for', async () => {
		propertiesStoreState.firstLoad = ['ch-light', 'ch-btn'];

		const { fetchProperties, propertiesLoadFailed } = useDeviceControl({ id: 'dev-1' });

		await fetchProperties();

		expect(propertiesStoreState.fetch).toHaveBeenCalledTimes(2);
		expect(propertiesStoreState.fetch).toHaveBeenCalledWith({ channelId: 'ch-bin' });
		expect(propertiesStoreState.fetch).toHaveBeenCalledWith({ channelId: 'ch-analog' });
		expect(propertiesLoadFailed.value).toBe(false);
	});

	it('sends no property request when every channel already has its properties', async () => {
		propertiesStoreState.firstLoad = Object.keys(mockChannels);

		const { fetchProperties } = useDeviceControl({ id: 'dev-1' });

		await fetchProperties();

		expect(propertiesStoreState.fetch).not.toHaveBeenCalled();
	});

	it('reports a failed property fetch as state instead of rejecting', async () => {
		propertiesStoreState.fetch = vi.fn((payload: { channelId: string }) =>
			payload.channelId === 'ch-bin' ? Promise.reject(new Error('Failed to fetch channel properties.')) : Promise.resolve([])
		);

		const { fetchProperties, propertiesLoadFailed } = useDeviceControl({ id: 'dev-1' });

		await expect(fetchProperties()).resolves.toBeUndefined();

		// The other channels were still asked for
		expect(propertiesStoreState.fetch).toHaveBeenCalledTimes(Object.keys(mockChannels).length);
		expect(propertiesLoadFailed.value).toBe(true);

		propertiesStoreState.fetch.mockImplementation(() => Promise.resolve([]));

		await fetchProperties();

		expect(propertiesLoadFailed.value).toBe(false);
	});

	it('ignores a failed property fetch for a channel that got its properties meanwhile', async () => {
		propertiesStoreState.fetch = vi.fn((payload: { channelId: string }) => {
			if (payload.channelId === 'ch-bin') {
				// A channels refresh delivered the properties while this request was pending
				useMockChannelsPropertiesStore().firstLoad.push('ch-bin');

				return Promise.reject(new Error('Failed to fetch channel properties.'));
			}

			return Promise.resolve([]);
		});

		const { fetchProperties, propertiesLoadFailed } = useDeviceControl({ id: 'dev-1' });

		await fetchProperties();

		expect(propertiesLoadFailed.value).toBe(false);
	});

	it('does not block the form when only a device information channel fails to load', async () => {
		useMockChannelsStore().data = {
			...mockChannels,
			'ch-info': {
				...mockChannels['ch-light'],
				id: 'ch-info',
				category: DevicesModuleChannelCategory.device_information,
				name: 'Device information',
				identifier: 'device_information',
			},
		};
		propertiesStoreState.fetch = vi.fn((payload: { channelId: string }) =>
			payload.channelId === 'ch-info' ? Promise.reject(new Error('Failed to fetch channel properties.')) : Promise.resolve([])
		);

		const { fetchProperties, propertiesLoadFailed } = useDeviceControl({ id: 'dev-1' });

		await fetchProperties();

		expect(propertiesStoreState.fetch).toHaveBeenCalledWith({ channelId: 'ch-info' });
		expect(propertiesLoadFailed.value).toBe(false);
	});

	it('clears a failure once another request loads the channel', async () => {
		propertiesStoreState.fetch = vi.fn((payload: { channelId: string }) =>
			payload.channelId === 'ch-bin' ? Promise.reject(new Error('Failed to fetch channel properties.')) : Promise.resolve([])
		);

		const { fetchProperties, propertiesLoadFailed } = useDeviceControl({ id: 'dev-1' });

		await fetchProperties();

		expect(propertiesLoadFailed.value).toBe(true);

		// A later channels refresh delivers the properties
		useMockChannelsPropertiesStore().firstLoad.push('ch-bin');

		expect(propertiesLoadFailed.value).toBe(false);
	});

	describe('property commands', () => {
		const CHANNEL = 'ch-light';
		const PROPERTY = 'prop-light-brightness';
		const DEBOUNCE = 300;

		// The commands sent, each answered by the test
		let commands: { value: unknown; answer: (result: true | string) => void; fail: (error: Error) => void }[] = [];

		const sentValues = (): unknown[] => commands.map(({ value }) => value);

		const mountControl = (id: string) => {
			let control!: ReturnType<typeof useDeviceControl>;

			const wrapper = mount(
				defineComponent({
					setup() {
						control = useDeviceControl({ id });

						return () => null;
					},
				})
			);

			return { control, wrapper };
		};

		beforeEach(() => {
			vi.useFakeTimers();

			commands = [];
			propertiesStoreState.values[PROPERTY] = 10;

			sendCommand
				.mockReset()
				.mockImplementation(
					(_event: string, payload: { properties: { value: unknown }[] }) =>
						new Promise((answer, fail) => commands.push({ value: payload.properties[0]?.value, answer, fail }))
				);
		});

		afterEach(async () => {
			// The commands outlive the view that sent them, so none may be left for the next test
			propertiesStoreState.get.mockReset();

			while (commands.length > 0) {
				commands.splice(0).forEach(({ answer }) => answer(true));
				await vi.advanceTimersByTimeAsync(10_000);
			}

			vi.useRealTimers();
		});

		it('shows the value the device confirmed when it differs from the requested one', async () => {
			const { getPropertyValue, setPropertyValue } = useDeviceControl({ id: 'dev-1' });

			propertiesStoreState.get.mockImplementation(async () => {
				propertiesStoreState.values[PROPERTY] = 49;
			});

			const result = setPropertyValue(CHANNEL, PROPERTY, 50);

			await vi.advanceTimersByTimeAsync(DEBOUNCE);

			expect(getPropertyValue(PROPERTY)).toBe(50);

			commands[0]?.answer(true);

			expect(await result).toEqual({ status: 'confirmed' });

			await vi.advanceTimersByTimeAsync(0);

			expect(propertiesStoreState.get).toHaveBeenCalledWith({ id: PROPERTY, channelId: CHANNEL });
			expect(getPropertyValue(PROPERTY)).toBe(49);
		});

		it('asks again when a read from before the answer is still running', async () => {
			const { setPropertyValue } = useDeviceControl({ id: 'dev-1' });

			propertiesStoreState.getting.mockReturnValue(true);

			void setPropertyValue(CHANNEL, PROPERTY, 50);
			await vi.advanceTimersByTimeAsync(DEBOUNCE);
			commands[0]?.answer(true);
			await vi.advanceTimersByTimeAsync(0);

			expect(propertiesStoreState.get).toHaveBeenCalledTimes(2);
		});

		it('does not hold the requested value back while the property cannot be read', async () => {
			const { getPropertyValue, setPropertyValue } = useDeviceControl({ id: 'dev-1' });

			propertiesStoreState.get.mockReturnValue(new Promise(() => undefined));

			void setPropertyValue(CHANNEL, PROPERTY, 50);
			await vi.advanceTimersByTimeAsync(DEBOUNCE);
			commands[0]?.answer('Execution failed');
			await vi.advanceTimersByTimeAsync(10_000);

			expect(getPropertyValue(PROPERTY)).toBe(10);
		});

		it.each([
			['Device is offline', { status: 'offline' }],
			['Superseded by a newer command', { status: 'superseded' }],
			['Property is not writable', { status: 'failed', reason: 'Property is not writable' }],
			['err', { status: 'failed' }],
		])('reports a command answered with "%s" and shows the stored value again', async (reason, expected) => {
			const { getPropertyValue, setPropertyValue } = useDeviceControl({ id: 'dev-1' });

			const result = setPropertyValue(CHANNEL, PROPERTY, 50);

			await vi.advanceTimersByTimeAsync(DEBOUNCE);
			commands[0]?.answer(reason);

			expect(await result).toEqual(expected);

			await vi.advanceTimersByTimeAsync(0);

			expect(getPropertyValue(PROPERTY)).toBe(10);
		});

		it('tells a command that was not sent from one that got no answer', async () => {
			const { getPropertyValue, setPropertyValue } = useDeviceControl({ id: 'dev-1' });

			const notSent = setPropertyValue(CHANNEL, PROPERTY, 50);

			await vi.advanceTimersByTimeAsync(DEBOUNCE);
			commands[0]?.fail(new SocketDisconnectedError());

			expect(await notSent).toEqual({ status: 'disconnected' });
			expect(propertiesStoreState.get).not.toHaveBeenCalled();
			expect(getPropertyValue(PROPERTY)).toBe(10);

			const unanswered = setPropertyValue(CHANNEL, PROPERTY, 60);

			await vi.advanceTimersByTimeAsync(DEBOUNCE);
			commands[1]?.fail(new Error('operation has timed out'));

			expect(await unanswered).toEqual({ status: 'unconfirmed' });
			expect(propertiesStoreState.get).toHaveBeenCalledTimes(1);
		});

		it('keeps one command in flight and sends only the newest value after it', async () => {
			const { getPropertyValue, isPropertyLoading, setPropertyValue } = useDeviceControl({ id: 'dev-1' });

			const first = setPropertyValue(CHANNEL, PROPERTY, 20);
			await vi.advanceTimersByTimeAsync(DEBOUNCE);

			// The user goes on dragging, with another pause in between
			const second = setPropertyValue(CHANNEL, PROPERTY, 30);
			await vi.advanceTimersByTimeAsync(DEBOUNCE);
			const third = setPropertyValue(CHANNEL, PROPERTY, 40);
			await vi.advanceTimersByTimeAsync(DEBOUNCE);

			expect(sentValues()).toEqual([20]);
			expect(await second).toEqual({ status: 'replaced' });

			commands[0]?.answer(true);

			expect(await first).toEqual({ status: 'confirmed' });

			await vi.advanceTimersByTimeAsync(0);

			expect(sentValues()).toEqual([20, 40]);
			expect(isPropertyLoading(PROPERTY)).toBe(true);
			expect(getPropertyValue(PROPERTY)).toBe(40);

			propertiesStoreState.values[PROPERTY] = 40;
			commands[1]?.answer(true);

			expect(await third).toEqual({ status: 'confirmed' });
			expect(isPropertyLoading(PROPERTY)).toBe(false);

			await vi.advanceTimersByTimeAsync(DEBOUNCE);

			expect(sentValues()).toEqual([20, 40]);
		});

		it('sends the newest value also after the one before it got no answer', async () => {
			const { setPropertyValue } = useDeviceControl({ id: 'dev-1' });

			void setPropertyValue(CHANNEL, PROPERTY, 20);
			await vi.advanceTimersByTimeAsync(DEBOUNCE);
			void setPropertyValue(CHANNEL, PROPERTY, 30);
			await vi.advanceTimersByTimeAsync(DEBOUNCE);

			commands[0]?.fail(new Error('operation has timed out'));
			await vi.advanceTimersByTimeAsync(0);

			expect(sentValues()).toEqual([20, 30]);

			// The server may still hold the unanswered one: the numbers tell it which of them is out of date
			const [older, newer] = sendCommand.mock.calls.map((call) => (call[1] as { order: { session: string; sequence: number } }).order);

			expect(newer?.session).toBe(older?.session);
			expect(newer?.sequence).toBeGreaterThan(older?.sequence ?? Infinity);
		});

		it('keeps a value the user is still changing when the command before it is answered', async () => {
			const { getPropertyValue, setPropertyValue } = useDeviceControl({ id: 'dev-1' });

			void setPropertyValue(CHANNEL, PROPERTY, 20);
			await vi.advanceTimersByTimeAsync(DEBOUNCE);
			void setPropertyValue(CHANNEL, PROPERTY, 30);

			commands[0]?.answer(true);
			await vi.advanceTimersByTimeAsync(0);

			expect(getPropertyValue(PROPERTY)).toBe(30);
			// Its debounce is still running
			expect(sentValues()).toEqual([20]);

			await vi.advanceTimersByTimeAsync(DEBOUNCE);

			expect(sentValues()).toEqual([20, 30]);
		});

		it('shares the pending value and the queue between the views of a device', async () => {
			const overview = useDeviceControl({ id: 'dev-1' });
			const form = useDeviceControl({ id: 'dev-1' });

			void overview.setPropertyValue(CHANNEL, PROPERTY, 20);
			await vi.advanceTimersByTimeAsync(DEBOUNCE);

			expect(form.getPropertyValue(PROPERTY)).toBe(20);
			expect(form.isPropertyLoading(PROPERTY)).toBe(true);

			void form.setPropertyValue(CHANNEL, PROPERTY, 30);
			await vi.advanceTimersByTimeAsync(DEBOUNCE);

			expect(overview.getPropertyValue(PROPERTY)).toBe(30);
			expect(sentValues()).toEqual([20]);

			commands[0]?.answer(true);
			await vi.advanceTimersByTimeAsync(0);

			expect(sentValues()).toEqual([20, 30]);
		});

		it('leaves the change of another device alone when the user leaves the page', async () => {
			const { setPropertyValue } = useDeviceControl({ id: 'dev-1' });

			void setPropertyValue(CHANNEL, PROPERTY, 50);

			mountControl('dev-2').wrapper.unmount();

			expect(sentValues()).toEqual([]);

			await vi.advanceTimersByTimeAsync(DEBOUNCE);

			expect(sendCommand.mock.calls.map((call) => (call[1] as { properties: { device: string }[] }).properties[0]?.device)).toEqual(['dev-1']);
		});

		it('sends the last change at once when the user leaves the page', async () => {
			const { control, wrapper } = mountControl('dev-1');

			const result = control.setPropertyValue(CHANNEL, PROPERTY, 50);

			wrapper.unmount();

			expect(sentValues()).toEqual([50]);

			commands[0]?.answer(true);

			expect(await result).toEqual({ status: 'confirmed' });

			await vi.advanceTimersByTimeAsync(DEBOUNCE);

			expect(sentValues()).toEqual([50]);
		});
	});
});
