import { computed, ref } from 'vue';

import { describe, expect, it, vi } from 'vitest';

import { mount } from '@vue/test-utils';

import {
	DevicesModuleChannelCategory,
	DevicesModuleChannelPropertyCategory,
	DevicesModuleDeviceCategory,
	DevicesModuleDeviceConnectionStatus,
} from '../../../../openapi.constants';
import type { IChannelProperty } from '../../store/channels.properties.store.types';
import type { IChannel } from '../../store/channels.store.types';
import type { IDevice } from '../../store/devices.store.types';

import DeviceDetail from './device-detail.vue';

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({ t: (key: string) => key, te: () => false }),
}));

const channels = ref<IChannel[]>([]);
const properties = ref<IChannelProperty[]>([]);

vi.mock('../../composables/composables', () => ({
	useChannelPropertyLabel: () => ({ categoryLabel: (category: string) => category }),
	useChannels: () => ({ channels }),
	useChannelsProperties: () => ({ properties: computed(() => properties.value) }),
	useDeviceIcon: () => ({ icon: computed(() => 'mdi:devices') }),
	useDevicesPlugin: ({ type }: { type: string }) => ({ plugin: computed(() => ({ name: type === 'virtual' ? 'Virtual Devices' : 'Shelly' })) }),
}));

const property = (category: DevicesModuleChannelPropertyCategory, value: string): IChannelProperty =>
	({ id: `${category}-id`, channel: 'info', category, value: { value, lastUpdated: null, trend: null } }) as unknown as IChannelProperty;

const SERIAL_NUMBER = 'SN-4711-0815';

// Each summary row's label mapped to the value shown next to it, so a value is asserted in its own row
// rather than anywhere in the card.
const rows = (wrapper: ReturnType<typeof mount>): Record<string, string> =>
	Object.fromEntries(
		wrapper
			.find('[data-test-id="device-summary"]')
			.findAll('dl > div')
			.map((row) => [row.find('dt').text(), row.find('dd').text()])
	);

const render = (type: string): ReturnType<typeof mount> => {
	channels.value = [{ id: 'info', device: 'device', category: DevicesModuleChannelCategory.device_information } as unknown as IChannel];
	properties.value = [
		property(DevicesModuleChannelPropertyCategory.manufacturer, 'FastyBird'),
		property(DevicesModuleChannelPropertyCategory.model, 'Virtual Thermostat'),
		// Deliberately distinct from the device id and from every label, so only the serial row can match.
		property(DevicesModuleChannelPropertyCategory.serial_number, SERIAL_NUMBER),
		property(DevicesModuleChannelPropertyCategory.status, 'connected'),
	];

	return mount(DeviceDetail, {
		props: {
			device: {
				id: 'device',
				type,
				name: 'Living room thermostat',
				category: DevicesModuleDeviceCategory.thermostat,
				status: { status: DevicesModuleDeviceConnectionStatus.connected },
			} as unknown as IDevice,
		},
	});
};

describe('DeviceDetail', () => {
	// #1867: a virtual device's identification is read from the same device_information channel as a
	// physical device's, so the summary must not treat either type differently.
	it.each(['virtual', 'devices-shelly-ng'])('shows manufacturer, model and serial number for a %s device', (type) => {
		const summary = rows(render(type));

		expect(summary.manufacturer).toBe('FastyBird');
		expect(summary.model).toBe('Virtual Thermostat');
		expect(summary.serial_number).toBe(SERIAL_NUMBER);
	});
});
