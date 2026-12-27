import { computed, ref } from 'vue';

import { describe, expect, it, vi } from 'vitest';

import { RouterLinkStub, mount } from '@vue/test-utils';

import {
	DevicesModuleChannelCategory,
	DevicesModuleChannelPropertyCategory,
	DevicesModuleDeviceCategory,
	DevicesModuleDeviceConnectionStatus,
} from '../../../../openapi.constants';
import { RouteNames as SpacesRouteNames } from '../../../spaces/spaces.constants';
import type { IChannelProperty } from '../../store/channels.properties.store.types';
import type { IChannel } from '../../store/channels.store.types';
import type { IDevice } from '../../store/devices.store.types';

import DeviceDetail from './device-detail.vue';

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({ t: (key: string) => key, te: () => false }),
}));

const spaces = vi.hoisted(() => ({ found: null as { id: string; name: string } | null, fetch: vi.fn(() => Promise.resolve()) }));

vi.mock('../../../spaces/composables/useSpaces', () => ({
	useSpaces: () => ({ firstLoadFinished: ref(false), fetchSpaces: spaces.fetch, findById: () => spaces.found }),
}));
vi.mock('../../../spaces/composables/useSpaceConfigureRoute', () => ({ useSpaceConfigureRoute: () => ({ configureRoute: () => null }) }));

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

const render = (type: string, roomId: string | null = null): ReturnType<typeof mount> => {
	channels.value = [{ id: 'info', device: 'device', category: DevicesModuleChannelCategory.device_information } as unknown as IChannel];
	properties.value = [
		property(DevicesModuleChannelPropertyCategory.manufacturer, 'FastyBird'),
		property(DevicesModuleChannelPropertyCategory.model, 'Virtual Thermostat'),
		// Deliberately distinct from the device id and from every label, so only the serial row can match.
		property(DevicesModuleChannelPropertyCategory.serial_number, SERIAL_NUMBER),
		property(DevicesModuleChannelPropertyCategory.firmware_revision, '1.4.4'),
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
				roomId,
			} as unknown as IDevice,
		},
		global: { stubs: { RouterLink: RouterLinkStub } },
	});
};

describe('DeviceDetail', () => {
	// #1867: a virtual device's identification is read from the same device_information channel as a
	// physical device's, so the summary must not treat either type differently.
	it.each(['virtual', 'devices-shelly-ng'])('shows manufacturer, model and serial number for a %s device', (type) => {
		const wrapper = render(type);

		expect(wrapper.find('[data-test-id="device-identity"]').text()).toBe('FastyBird Virtual Thermostat · devicesModule.texts.devices.firmware');
		expect(rows(wrapper).serial_number).toBe(SERIAL_NUMBER);
	});

	it('links the room of the device, and says when it has none', () => {
		const room = 'devicesModule.fields.devices.room.title';

		expect(rows(render('virtual'))[room]).toBe('devicesModule.texts.devices.notInRoom');
		expect(spaces.fetch).not.toHaveBeenCalled();

		// Its room is not loaded, or could not be
		expect(rows(render('virtual', 'room-1'))[room]).toBe('—');

		spaces.found = { id: 'room-1', name: 'Kitchen' };

		const wrapper = render('virtual', 'room-1');

		expect(rows(wrapper)[room]).toBe('Kitchen');
		expect(wrapper.findComponent(RouterLinkStub).props('to')).toEqual({ name: SpacesRouteNames.SPACES_EDIT, params: { id: 'room-1' } });
		expect(spaces.fetch).toHaveBeenCalledTimes(2);
	});

	it('loads the rooms when the device gets its first one while its page is open', async () => {
		spaces.fetch.mockClear();

		const wrapper = render('virtual');

		expect(spaces.fetch).not.toHaveBeenCalled();

		await wrapper.setProps({ device: { ...(wrapper.props() as { device: IDevice }).device, roomId: 'room-1' } });

		expect(spaces.fetch).toHaveBeenCalledTimes(1);
	});
});
