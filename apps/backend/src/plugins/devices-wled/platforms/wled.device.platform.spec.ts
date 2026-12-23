/*
eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/unbound-method
*/
/*
Reason: The mocking and test setup requires dynamic assignment and
handling of Jest mocks, which ESLint rules flag unnecessarily.
*/
import { performance } from 'node:perf_hooks';

import { Test, TestingModule } from '@nestjs/testing';

import {
	ChannelCategory,
	DataTypeType,
	DeviceCategory,
	PermissionType,
	PropertyCategory,
} from '../../../modules/devices/devices.constants';
import { MAX_SEQUENTIAL_COMMAND_MS } from '../../../modules/devices/platforms/sequential-requests';
import {
	DEFAULT_CONNECTION_TIMEOUT_MS,
	DEVICES_WLED_TYPE,
	WLED_CHANNEL_IDENTIFIERS,
	WLED_LIGHT_PROPERTY_IDENTIFIERS,
} from '../devices-wled.constants';
import { WledWrongDeviceException } from '../devices-wled.exceptions';
import { WledChannelEntity, WledChannelPropertyEntity, WledDeviceEntity } from '../entities/devices-wled.entity';
import { WledClientAdapterService } from '../services/wled-client-adapter.service';

import { WledDevicePlatform } from './wled.device.platform';

describe('WledDevicePlatform', () => {
	let module: TestingModule | undefined;
	let platform: WledDevicePlatform;
	let wledAdapter: jest.Mocked<WledClientAdapterService>;

	// Quiet logger noise

	beforeAll(() => {});

	afterAll(() => {});

	beforeEach(async () => {
		const mockWledAdapter = {
			getDevice: jest.fn().mockReturnValue({
				host: '192.168.1.100',
				identifier: 'wled-test',
				connected: true,
				enabled: true,
				context: {
					state: {
						on: true,
						brightness: 128,
						segments: [
							{ id: 0, colors: [[100, 150, 200]], effect: 0 },
							{ id: 1, colors: [[50, 75, 100]], effect: 0 },
						],
					},
				},
			}),
			getDeviceByIdentifier: jest.fn(),
			captureDeviceIdentity: jest.fn(),
			updateState: jest.fn(),
			updateStateExtended: jest.fn(),
			setNightlight: jest.fn(),
			setUdpSync: jest.fn(),
		};

		module = await Test.createTestingModule({
			providers: [
				WledDevicePlatform,
				{
					provide: WledClientAdapterService,
					useValue: mockWledAdapter,
				},
			],
		}).compile();

		platform = module.get<WledDevicePlatform>(WledDevicePlatform);
		wledAdapter = module.get(WledClientAdapterService);
	});

	const createMockDevice = (identifier: string, enabled = true): WledDeviceEntity => {
		const device = new WledDeviceEntity();
		device.id = 'device-uuid';
		device.identifier = identifier;
		device.name = 'Test WLED';
		device.enabled = enabled;
		device.category = DeviceCategory.LIGHTING;
		device.hostname = '192.168.1.100';
		return device;
	};

	const createMockChannel = (identifier: string): WledChannelEntity => {
		const channel = new WledChannelEntity();
		channel.id = 'channel-uuid';
		channel.identifier = identifier;
		channel.name = 'Light';
		channel.category = ChannelCategory.LIGHT;
		channel.device = 'device-uuid';
		return channel;
	};

	const createMockProperty = (
		identifier: string,
		category: PropertyCategory,
		dataType: DataTypeType,
	): WledChannelPropertyEntity => {
		const property = new WledChannelPropertyEntity();
		property.id = 'property-uuid';
		property.identifier = identifier;
		property.name = identifier;
		property.category = category;
		property.dataType = dataType;
		property.permissions = [PermissionType.READ_WRITE];
		property.channel = 'channel-uuid';
		return property;
	};

	describe('getType', () => {
		it('should return WLED device type', () => {
			expect(platform.getType()).toBe(DEVICES_WLED_TYPE);
		});
	});

	describe('process', () => {
		it('should delegate to processBatch', async () => {
			const device = createMockDevice('wled-test');
			const channel = createMockChannel(WLED_CHANNEL_IDENTIFIERS.LIGHT);
			const property = createMockProperty(WLED_LIGHT_PROPERTY_IDENTIFIERS.ON, PropertyCategory.ON, DataTypeType.BOOL);

			wledAdapter.getDeviceByIdentifier.mockReturnValue({
				host: '192.168.1.100',
				identifier: 'wled-test',
				connected: true,
				enabled: true,
			});
			wledAdapter.updateStateExtended.mockResolvedValue(true);

			const result = await platform.process({
				device,
				channel,
				property,
				value: true,
			});

			expect(result).toBe(true);
			expect(wledAdapter.updateStateExtended).toHaveBeenCalled();
		});
	});

	describe('prepared composite identity', () => {
		it('fences captured device identity and physical layout before dispatch', async () => {
			const device = createMockDevice('wled-test');
			device.mac = 'aabbccddeeff';
			const registered = wledAdapter.getDevice(device.hostname);
			if (!registered?.context) throw new Error('Missing test context');
			wledAdapter.getDeviceByIdentifier.mockReturnValue(registered);
			let current = true;
			wledAdapter.captureDeviceIdentity.mockReturnValue(() => current);
			const prepared = await platform.prepareCompositeBatch([
				{
					device,
					channel: createMockChannel('light'),
					property: createMockProperty('on', PropertyCategory.ON, DataTypeType.BOOL),
					value: true,
				},
			]);
			expect(prepared?.isCurrent()).toBe(true);
			current = false;
			expect(await prepared?.dispatch(() => true)).toBe(false);
			expect(wledAdapter.updateStateExtended).not.toHaveBeenCalled();
			current = true;
			registered.context.state.segments[0].id = 7;
			expect(prepared?.isCurrent()).toBe(false);
		});
		it('refuses legacy indexed segments whose actual ID differs and rechecks admission at the adapter', async () => {
			const device = createMockDevice('wled-test');
			device.mac = 'aabbccddeeff';
			const registered = wledAdapter.getDevice(device.hostname);
			if (!registered?.context) throw new Error('Missing test context');
			wledAdapter.getDeviceByIdentifier.mockReturnValue(registered);
			wledAdapter.captureDeviceIdentity.mockReturnValue(() => true);
			registered.context.state.segments[0].id = 7;
			expect(
				await platform.prepareCompositeBatch([
					{
						device,
						channel: createMockChannel('segment_0'),
						property: createMockProperty('on', PropertyCategory.ON, DataTypeType.BOOL),
						value: true,
					},
				]),
			).toBeNull();
			registered.context.state.segments[0].id = 0;
			const prepared = await platform.prepareCompositeBatch([
				{
					device,
					channel: createMockChannel('light'),
					property: createMockProperty('on', PropertyCategory.ON, DataTypeType.BOOL),
					value: true,
				},
			]);
			wledAdapter.updateStateExtended.mockImplementation((_host, _update, canDispatch) =>
				Promise.resolve(canDispatch?.() ?? false),
			);
			expect(await prepared?.dispatch(() => false)).toBe(false);
			expect(wledAdapter.updateStateExtended).not.toHaveBeenCalled();
			expect(await prepared?.dispatch(() => true)).toBe(true);
		});
	});

	describe('processBatch', () => {
		it('should return false for disabled device', async () => {
			const device = createMockDevice('wled-test', false);
			const channel = createMockChannel(WLED_CHANNEL_IDENTIFIERS.LIGHT);
			const property = createMockProperty(WLED_LIGHT_PROPERTY_IDENTIFIERS.ON, PropertyCategory.ON, DataTypeType.BOOL);

			const result = await platform.processBatch([
				{
					device,
					channel,
					property,
					value: true,
				},
			]);

			expect(result).toBe(false);
			expect(wledAdapter.updateStateExtended).not.toHaveBeenCalled();
		});

		it('should return false if device not found in adapter', async () => {
			const device = createMockDevice('wled-test');
			const channel = createMockChannel(WLED_CHANNEL_IDENTIFIERS.LIGHT);
			const property = createMockProperty(WLED_LIGHT_PROPERTY_IDENTIFIERS.ON, PropertyCategory.ON, DataTypeType.BOOL);

			wledAdapter.getDeviceByIdentifier.mockReturnValue(undefined);

			const result = await platform.processBatch([
				{
					device,
					channel,
					property,
					value: true,
				},
			]);

			expect(result).toBe(false);
		});

		it('should return false if device not connected', async () => {
			const device = createMockDevice('wled-test');
			const channel = createMockChannel(WLED_CHANNEL_IDENTIFIERS.LIGHT);
			const property = createMockProperty(WLED_LIGHT_PROPERTY_IDENTIFIERS.ON, PropertyCategory.ON, DataTypeType.BOOL);

			wledAdapter.getDeviceByIdentifier.mockReturnValue({
				host: '192.168.1.100',
				identifier: 'wled-test',
				connected: false,
				enabled: true,
			});

			const result = await platform.processBatch([
				{
					device,
					channel,
					property,
					value: true,
				},
			]);

			expect(result).toBe(false);
		});

		it('should update state property', async () => {
			const device = createMockDevice('wled-test');
			const channel = createMockChannel(WLED_CHANNEL_IDENTIFIERS.LIGHT);
			const property = createMockProperty(WLED_LIGHT_PROPERTY_IDENTIFIERS.ON, PropertyCategory.ON, DataTypeType.BOOL);

			wledAdapter.getDeviceByIdentifier.mockReturnValue({
				host: '192.168.1.100',
				identifier: 'wled-test',
				connected: true,
				enabled: true,
			});
			wledAdapter.updateStateExtended.mockResolvedValue(true);

			const result = await platform.processBatch([
				{
					device,
					channel,
					property,
					value: true,
				},
			]);

			expect(result).toBe(true);
			expect(wledAdapter.updateStateExtended).toHaveBeenCalledWith(
				'192.168.1.100',
				expect.objectContaining({ on: true }),
				undefined,
				expect.any(Number),
			);
		});

		it('should update brightness property (spec 0-100% to WLED 0-255)', async () => {
			const device = createMockDevice('wled-test');
			const channel = createMockChannel(WLED_CHANNEL_IDENTIFIERS.LIGHT);
			const property = createMockProperty(
				WLED_LIGHT_PROPERTY_IDENTIFIERS.BRIGHTNESS,
				PropertyCategory.BRIGHTNESS,
				DataTypeType.UCHAR,
			);

			wledAdapter.getDeviceByIdentifier.mockReturnValue({
				host: '192.168.1.100',
				identifier: 'wled-test',
				connected: true,
				enabled: true,
			});
			wledAdapter.updateStateExtended.mockResolvedValue(true);

			// Input: spec brightness 80% -> Output: WLED brightness 204 (80% of 255)
			const result = await platform.processBatch([
				{
					device,
					channel,
					property,
					value: 80, // spec percentage
				},
			]);

			expect(result).toBe(true);
			expect(wledAdapter.updateStateExtended).toHaveBeenCalledWith(
				'192.168.1.100',
				expect.objectContaining({ brightness: 204 }), // 80% of 255 = 204
				undefined,
				expect.any(Number),
			);
		});

		it('should update color properties', async () => {
			const device = createMockDevice('wled-test');
			const channel = createMockChannel(WLED_CHANNEL_IDENTIFIERS.LIGHT);
			const redProperty = createMockProperty(
				WLED_LIGHT_PROPERTY_IDENTIFIERS.COLOR_RED,
				PropertyCategory.COLOR_RED,
				DataTypeType.UCHAR,
			);
			redProperty.id = 'red-uuid';
			const greenProperty = createMockProperty(
				WLED_LIGHT_PROPERTY_IDENTIFIERS.COLOR_GREEN,
				PropertyCategory.COLOR_GREEN,
				DataTypeType.UCHAR,
			);
			greenProperty.id = 'green-uuid';
			const blueProperty = createMockProperty(
				WLED_LIGHT_PROPERTY_IDENTIFIERS.COLOR_BLUE,
				PropertyCategory.COLOR_BLUE,
				DataTypeType.UCHAR,
			);
			blueProperty.id = 'blue-uuid';

			wledAdapter.getDeviceByIdentifier.mockReturnValue({
				host: '192.168.1.100',
				identifier: 'wled-test',
				connected: true,
				enabled: true,
			});
			wledAdapter.updateStateExtended.mockResolvedValue(true);

			const result = await platform.processBatch([
				{ device, channel, property: redProperty, value: 255 },
				{ device, channel, property: greenProperty, value: 128 },
				{ device, channel, property: blueProperty, value: 64 },
			]);

			expect(result).toBe(true);
			expect(wledAdapter.updateStateExtended).toHaveBeenCalledWith(
				'192.168.1.100',
				expect.objectContaining({
					segment: expect.objectContaining({
						colors: [[255, 128, 64]],
					}),
				}),
				undefined,
				expect.any(Number),
			);
		});

		it('should ignore non-light channel commands', async () => {
			const device = createMockDevice('wled-test');
			const channel = createMockChannel('device_information');
			const property = createMockProperty('firmware_revision', PropertyCategory.FIRMWARE_REVISION, DataTypeType.STRING);

			wledAdapter.getDeviceByIdentifier.mockReturnValue({
				host: '192.168.1.100',
				identifier: 'wled-test',
				connected: true,
				enabled: true,
			});

			const result = await platform.processBatch([
				{
					device,
					channel,
					property,
					value: '1.0.0',
				},
			]);

			expect(result).toBe(false);
			expect(wledAdapter.updateStateExtended).not.toHaveBeenCalled();
		});

		it('should handle string boolean values', async () => {
			const device = createMockDevice('wled-test');
			const channel = createMockChannel(WLED_CHANNEL_IDENTIFIERS.LIGHT);
			const property = createMockProperty(WLED_LIGHT_PROPERTY_IDENTIFIERS.ON, PropertyCategory.ON, DataTypeType.BOOL);

			wledAdapter.getDeviceByIdentifier.mockReturnValue({
				host: '192.168.1.100',
				identifier: 'wled-test',
				connected: true,
				enabled: true,
			});
			wledAdapter.updateStateExtended.mockResolvedValue(true);

			await platform.processBatch([{ device, channel, property, value: 'true' }]);

			expect(wledAdapter.updateStateExtended).toHaveBeenCalledWith(
				'192.168.1.100',
				expect.objectContaining({ on: true }),
				undefined,
				expect.any(Number),
			);
		});

		it('should handle numeric boolean values', async () => {
			const device = createMockDevice('wled-test');
			const channel = createMockChannel(WLED_CHANNEL_IDENTIFIERS.LIGHT);
			const property = createMockProperty(WLED_LIGHT_PROPERTY_IDENTIFIERS.ON, PropertyCategory.ON, DataTypeType.BOOL);

			wledAdapter.getDeviceByIdentifier.mockReturnValue({
				host: '192.168.1.100',
				identifier: 'wled-test',
				connected: true,
				enabled: true,
			});
			wledAdapter.updateStateExtended.mockResolvedValue(true);

			await platform.processBatch([{ device, channel, property, value: 1 }]);

			expect(wledAdapter.updateStateExtended).toHaveBeenCalledWith(
				'192.168.1.100',
				expect.objectContaining({ on: true }),
				undefined,
				expect.any(Number),
			);
		});
	});

	afterEach(async () => {
		const moduleToClose = module;
		module = undefined;
		await moduleToClose?.close();
	});

	describe('command time limit', () => {
		it('should declare the time of one request', () => {
			expect(platform.getCommandTimeoutMs(1)).toBe(DEFAULT_CONNECTION_TIMEOUT_MS);
			expect(platform.getCommandTimeoutMs(4)).toBe(MAX_SEQUENTIAL_COMMAND_MS);
			expect(platform.getCommandTimeoutMs(0)).toBe(0);
		});

		it('should give a later request only the time the command has left', async () => {
			const device = createMockDevice('wled-test');
			const property = createMockProperty(WLED_LIGHT_PROPERTY_IDENTIFIERS.ON, PropertyCategory.ON, DataTypeType.BOOL);
			const channels = ['light', 'segment_0', 'segment_1'].map((identifier) =>
				Object.assign(createMockChannel(identifier), { id: identifier }),
			);

			wledAdapter.getDeviceByIdentifier.mockReturnValue({
				host: '192.168.1.100',
				identifier: 'wled-test',
				connected: true,
				enabled: true,
			});

			const now = jest.spyOn(performance, 'now');
			let time = performance.now();

			// Each request succeeds just before its own limit.
			wledAdapter.updateStateExtended.mockImplementation(() => {
				now.mockReturnValue((time += DEFAULT_CONNECTION_TIMEOUT_MS - 1_000));

				return Promise.resolve(true);
			});

			try {
				await expect(
					platform.processBatch(channels.map((channel) => ({ device, channel, property, value: true }))),
				).resolves.toBe(true);
			} finally {
				now.mockRestore();
			}

			expect(wledAdapter.updateStateExtended.mock.calls.map(([, , , timeoutMs]) => timeoutMs)).toEqual([
				DEFAULT_CONNECTION_TIMEOUT_MS,
				DEFAULT_CONNECTION_TIMEOUT_MS,
				MAX_SEQUENTIAL_COMMAND_MS - 2 * (DEFAULT_CONNECTION_TIMEOUT_MS - 1_000),
			]);
		});

		it.each(['the answer comes from another device', 'the device got another address'])(
			'should not send the rest when %s',
			async (reason) => {
				const device = createMockDevice('wled-test');
				const property = createMockProperty(WLED_LIGHT_PROPERTY_IDENTIFIERS.ON, PropertyCategory.ON, DataTypeType.BOOL);
				const registered = { host: '192.168.1.100', identifier: 'wled-test', connected: true, enabled: true };
				wledAdapter.getDeviceByIdentifier.mockReturnValue(registered);
				wledAdapter.updateStateExtended.mockImplementation(() => {
					if (reason === 'the device got another address') {
						wledAdapter.getDeviceByIdentifier.mockReturnValue({ ...registered, host: '192.168.1.101' });
						return Promise.resolve(true);
					}
					return Promise.reject(new WledWrongDeviceException('192.168.1.100'));
				});

				await expect(
					platform.processBatch(
						['segment_0', 'segment_1'].map((identifier) => ({
							device,
							channel: Object.assign(createMockChannel(identifier), { id: identifier }),
							property,
							value: true,
						})),
					),
				).resolves.toBe(false);
				expect(wledAdapter.updateStateExtended).toHaveBeenCalledTimes(1);
			},
		);

		it('should not start another request after a device did not answer in time', async () => {
			const device = createMockDevice('wled-test');
			const property = createMockProperty(WLED_LIGHT_PROPERTY_IDENTIFIERS.ON, PropertyCategory.ON, DataTypeType.BOOL);
			const light = createMockChannel(WLED_CHANNEL_IDENTIFIERS.LIGHT);
			const other = createMockChannel(WLED_CHANNEL_IDENTIFIERS.LIGHT);
			other.id = 'other-channel-uuid';

			wledAdapter.getDeviceByIdentifier.mockReturnValue({
				host: '192.168.1.100',
				identifier: 'wled-test',
				connected: true,
				enabled: true,
			});

			const now = jest.spyOn(performance, 'now');
			const startedAt = performance.now();

			wledAdapter.updateStateExtended.mockImplementation(() => {
				now.mockReturnValue(startedAt + DEFAULT_CONNECTION_TIMEOUT_MS + 1_000);

				return Promise.resolve(false);
			});

			try {
				const result = await platform.processBatch([
					{ device, channel: light, property, value: true },
					{ device, channel: other, property, value: true },
				]);

				expect(result).toBe(false);
			} finally {
				now.mockRestore();
			}

			expect(wledAdapter.updateStateExtended).toHaveBeenCalledTimes(1);
		});
	});
});
