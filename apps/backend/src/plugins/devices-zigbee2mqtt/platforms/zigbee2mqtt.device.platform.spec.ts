import { performance } from 'node:perf_hooks';

import { ChannelCategory, PropertyCategory } from '../../../modules/devices/devices.constants';
import { MAX_SEQUENTIAL_COMMAND_MS } from '../../../modules/devices/platforms/sequential-requests';
import { Z2M_PUBLISH_TIMEOUT_MS } from '../devices-zigbee2mqtt.constants';
import {
	Zigbee2mqttChannelEntity,
	Zigbee2mqttChannelPropertyEntity,
	Zigbee2mqttDeviceEntity,
} from '../entities/devices-zigbee2mqtt.entity';
import { ConfigDrivenConverter } from '../mappings/config-driven.converter';
import { Z2mDeviceMapperService } from '../services/device-mapper.service';
import { Z2mVirtualPropertyService } from '../services/virtual-property.service';
import { Zigbee2mqttService } from '../services/zigbee2mqtt.service';

import { Zigbee2mqttDevicePlatform } from './zigbee2mqtt.device.platform';

describe('Zigbee2mqttDevicePlatform read requests', () => {
	let acknowledge: () => void;
	let adapter: {
		isConnected: jest.Mock<boolean, []>;
		hasPendingCommands: jest.Mock<boolean, [string]>;
		whenCommandsAcknowledged: jest.Mock<Promise<void>, [string]>;
		requestState: jest.Mock<Promise<boolean>, [string, string[]?]>;
	};
	let service: { getActiveAdapter: jest.Mock };
	let mapper: { getPropertySampleMapping: jest.Mock };
	let platform: Zigbee2mqttDevicePlatform;
	let dispatching: jest.Mock<void, []>;

	const device = Object.assign(new Zigbee2mqttDeviceEntity(), { id: 'd', identifier: 'plug', enabled: true });
	const channel = Object.assign(new Zigbee2mqttChannelEntity(), { id: 'c', category: ChannelCategory.SWITCHER });
	const property = (identifier = 'state'): Zigbee2mqttChannelPropertyEntity =>
		Object.assign(new Zigbee2mqttChannelPropertyEntity(), { id: 'p', identifier, category: PropertyCategory.ON });
	const flush = async (): Promise<void> => {
		for (let i = 0; i < 5; i++) await Promise.resolve();
	};

	beforeEach(() => {
		dispatching = jest.fn<void, []>();
		adapter = {
			isConnected: jest.fn(() => true),
			hasPendingCommands: jest.fn<boolean, [string]>().mockReturnValueOnce(true).mockReturnValue(false),
			whenCommandsAcknowledged: jest.fn<Promise<void>, [string]>(
				() =>
					new Promise<void>((resolve) => {
						acknowledge = resolve;
					}),
			),
			requestState: jest.fn<Promise<boolean>, [string, string[]?]>(() => Promise.resolve(true)),
		};
		service = { getActiveAdapter: jest.fn(() => adapter) };
		mapper = { getPropertySampleMapping: jest.fn(() => ({ field: 'state', transformer: null })) };
		platform = new Zigbee2mqttDevicePlatform(
			service as unknown as Zigbee2mqttService,
			{} as Z2mVirtualPropertyService,
			{} as ConfigDrivenConverter,
			mapper as unknown as Z2mDeviceMapperService,
		);
	});

	it('requests the mapped field only after pending commands to the device were acknowledged', async () => {
		const result = platform.requestPropertyRead({ device, channel, property: property(), dispatching });
		await flush();
		expect(adapter.whenCommandsAcknowledged).toHaveBeenCalledWith('plug');
		expect(adapter.requestState).not.toHaveBeenCalled();
		expect(dispatching).not.toHaveBeenCalled();

		acknowledge();
		await expect(result).resolves.toBe(true);
		expect(adapter.requestState).toHaveBeenCalledWith('plug', ['state']);
		expect(dispatching.mock.invocationCallOrder[0]).toBeLessThan(adapter.requestState.mock.invocationCallOrder[0]);
	});

	it('waits again for a command queued between the end of the wait and the read', async () => {
		adapter.hasPendingCommands.mockReset().mockReturnValueOnce(true).mockReturnValueOnce(true).mockReturnValue(false);
		const result = platform.requestPropertyRead({ device, channel, property: property(), dispatching });
		await flush();
		acknowledge();
		await flush();
		expect(adapter.whenCommandsAcknowledged).toHaveBeenCalledTimes(2);
		expect(adapter.requestState).not.toHaveBeenCalled();
		expect(dispatching).not.toHaveBeenCalled();
		acknowledge();
		await expect(result).resolves.toBe(true);
		expect(adapter.requestState).toHaveBeenCalledTimes(1);
	});

	it('reads at once when no command is pending', async () => {
		adapter.hasPendingCommands.mockReset().mockReturnValue(false);
		await expect(platform.requestPropertyRead({ device, channel, property: property(), dispatching })).resolves.toBe(
			true,
		);
		expect(adapter.whenCommandsAcknowledged).not.toHaveBeenCalled();
		expect(dispatching).toHaveBeenCalledTimes(1);
	});

	it('does not request when the connection was lost while waiting', async () => {
		const result = platform.requestPropertyRead({ device, channel, property: property(), dispatching });
		await flush();
		adapter.isConnected.mockReturnValue(false);
		acknowledge();
		await expect(result).resolves.toBe(false);
		expect(adapter.requestState).not.toHaveBeenCalled();
		expect(dispatching).not.toHaveBeenCalled();
	});

	it.each([
		['a virtual command property', property('fb_virtual_command'), 'state'],
		['a composite colour property', property('hue'), 'color'],
	])('does not request %s', async (_label, target, field) => {
		mapper.getPropertySampleMapping.mockReturnValue({ field, transformer: null });
		await expect(platform.requestPropertyRead({ device, channel, property: target, dispatching })).resolves.toBe(false);
		expect(adapter.whenCommandsAcknowledged).not.toHaveBeenCalled();
	});

	it('does not request for a disabled device', async () => {
		const disabled = Object.assign(new Zigbee2mqttDeviceEntity(), { ...device, enabled: false });
		await expect(
			platform.requestPropertyRead({ device: disabled, channel, property: property(), dispatching }),
		).resolves.toBe(false);
	});
});

describe('Zigbee2mqttDevicePlatform commands', () => {
	const device = Object.assign(new Zigbee2mqttDeviceEntity(), { id: 'd', identifier: 'plug', enabled: true });
	const channel = Object.assign(new Zigbee2mqttChannelEntity(), { id: 'c', category: ChannelCategory.LIGHT });
	const on = Object.assign(new Zigbee2mqttChannelPropertyEntity(), {
		id: 'on',
		identifier: 'state',
		category: PropertyCategory.ON,
	});
	const unmapped = Object.assign(new Zigbee2mqttChannelPropertyEntity(), {
		id: 'unmapped',
		identifier: 'unknown',
		category: PropertyCategory.GENERIC,
	});
	const untranslated = Object.assign(new Zigbee2mqttChannelPropertyEntity(), {
		id: 'virtual',
		identifier: 'fb_virtual_command',
		category: PropertyCategory.COMMAND,
	});

	let publishCommand: jest.Mock<Promise<boolean>, [string, Record<string, unknown>, () => boolean]>;
	let platform: Zigbee2mqttDevicePlatform;

	beforeEach(() => {
		publishCommand = jest.fn<Promise<boolean>, [string, Record<string, unknown>, () => boolean]>(() =>
			Promise.resolve(true),
		);

		const adapter = { isConnected: () => true, getSourceIdentityGuard: () => () => true, publishCommand };

		platform = new Zigbee2mqttDevicePlatform(
			{ getActiveAdapter: () => adapter, isConnected: () => true } as unknown as Zigbee2mqttService,
			{ getCommandTranslation: () => null } as unknown as Z2mVirtualPropertyService,
			{
				getWriteMapping: (_channel: ChannelCategory, category: PropertyCategory) =>
					category === PropertyCategory.ON
						? { z2mProperty: 'state', transformer: { write: (value: unknown) => (value ? 'ON' : 'OFF') } }
						: null,
			} as unknown as ConfigDrivenConverter,
			{
				getPropertySampleMapping: () => ({ field: 'state', transformer: null }),
				transformWriteValue: () => null,
			} as unknown as Z2mDeviceMapperService,
		);
	});

	it('reports success when everything was sent', async () => {
		await expect(platform.processBatch([{ device, channel, property: on, value: true }])).resolves.toBe(true);
		expect(publishCommand).toHaveBeenCalledWith('plug', { state: 'ON' }, expect.any(Function), expect.any(Number));
	});

	it.each([
		['without a write mapping', unmapped],
		['without a virtual command translation', untranslated],
	])('sends nothing for a command with a property %s', async (_label, property) => {
		await expect(
			platform.processBatch([
				{ device, channel, property: on, value: true },
				{ device, channel, property, value: 'x' },
			]),
		).resolves.toBe(false);
		expect(publishCommand).not.toHaveBeenCalled();
	});

	it('declares the time of the messages of a command', () => {
		expect(platform.getCommandTimeoutMs(1)).toBe(Z2M_PUBLISH_TIMEOUT_MS);
		expect(platform.getCommandTimeoutMs(3)).toBe(3 * Z2M_PUBLISH_TIMEOUT_MS);
		expect(platform.getCommandTimeoutMs(30)).toBe(MAX_SEQUENTIAL_COMMAND_MS);
		expect(platform.getCommandTimeoutMs(0)).toBe(0);
	});

	it('does not send another message after the broker did not answer in time', async () => {
		const other = Object.assign(new Zigbee2mqttChannelEntity(), { id: 'c2', category: ChannelCategory.LIGHT });
		const now = jest.spyOn(performance, 'now');
		const startedAt = performance.now();

		publishCommand.mockImplementation(() => {
			now.mockReturnValue(startedAt + Z2M_PUBLISH_TIMEOUT_MS + 1_000);

			return Promise.resolve(false);
		});

		try {
			await expect(
				platform.processBatch([
					{ device, channel, property: on, value: true },
					{ device, channel: other, property: on, value: true },
				]),
			).resolves.toBe(false);
		} finally {
			now.mockRestore();
		}

		expect(publishCommand).toHaveBeenCalledTimes(1);
	});

	it('sends every message to a broker that answers slowly', async () => {
		const other = Object.assign(new Zigbee2mqttChannelEntity(), { id: 'c2', category: ChannelCategory.LIGHT });
		const now = jest.spyOn(performance, 'now');
		let time = performance.now();

		publishCommand.mockImplementation(() => {
			now.mockReturnValue((time += Z2M_PUBLISH_TIMEOUT_MS - 1_000));

			return Promise.resolve(true);
		});

		try {
			await expect(
				platform.processBatch([
					{ device, channel, property: on, value: true },
					{ device, channel: other, property: on, value: true },
					{
						device,
						channel: Object.assign(new Zigbee2mqttChannelEntity(), other, { id: 'c3' }),
						property: on,
						value: true,
					},
				]),
			).resolves.toBe(true);
		} finally {
			now.mockRestore();
		}

		expect(publishCommand).toHaveBeenCalledTimes(3);
	});
});
