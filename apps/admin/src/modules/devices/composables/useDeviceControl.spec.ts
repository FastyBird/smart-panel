import { ref } from 'vue';

import { createPinia, defineStore, setActivePinia } from 'pinia';

import { beforeEach, describe, expect, it, vi } from 'vitest';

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
};

const useMockChannelsPropertiesStore = defineStore('channels-properties-mock-store', () => ({
	semaphore: ref({
		fetching: {
			items: false,
		},
	}),
	firstLoad: ref<string[]>([...propertiesStoreState.firstLoad]),
	findForChannel: (channelId: string) => mockProperties[channelId] ?? [],
	findById: (propertyId: string) => Object.values(mockProperties).flat().find((property) => property.id === propertyId) ?? null,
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

			expect(await result).toBe(true);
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
});
