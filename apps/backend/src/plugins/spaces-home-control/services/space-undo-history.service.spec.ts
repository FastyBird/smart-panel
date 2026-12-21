/*
eslint-disable @typescript-eslint/unbound-method,
@typescript-eslint/no-unsafe-enum-comparison
*/
/*
Reason: The mocking and test setup requires dynamic assignment and
handling of Jest mocks, which ESLint rules flag unnecessarily.
*/
import { v4 as uuid } from 'uuid';

import { Test, TestingModule } from '@nestjs/testing';

import { ChannelCategory, PropertyCategory } from '../../../modules/devices/devices.constants';
import { ChannelEntity, ChannelPropertyEntity, DeviceEntity } from '../../../modules/devices/entities/devices.entity';
import { IDevicePlatform, IDevicePropertyData } from '../../../modules/devices/platforms/device.platform';
import { DevicesService } from '../../../modules/devices/services/devices.service';
import { PlatformRegistryService } from '../../../modules/devices/services/platform.registry.service';
import { PropertyCommandDispatchService } from '../../../modules/devices/services/property-command-dispatch.service';
import { IntentTimeseriesService } from '../../../modules/intents/services/intent-timeseries.service';
import { SpacesService } from '../../../modules/spaces/services/spaces.service';
import { ClimateMode } from '../spaces-home-control.constants';

import {
	ClimateDeviceSnapshot,
	CoverStateSnapshot,
	LightStateSnapshot,
	SpaceContextSnapshot,
} from './space-context-snapshot.service';
import { SpaceUndoHistoryService } from './space-undo-history.service';

describe('SpaceUndoHistoryService', () => {
	let module: TestingModule | undefined;
	let service: SpaceUndoHistoryService;
	let devicesService: jest.Mocked<DevicesService>;
	let platformRegistryService: jest.Mocked<PlatformRegistryService>;

	/** The devices each room has now: every device a snapshot captured, unless a test moves one away. */
	const roomDevices = new Map<string, Set<string>>();
	const placeInRoom = (spaceId: string, deviceIds: string[]): void => {
		roomDevices.set(spaceId, new Set([...(roomDevices.get(spaceId) ?? []), ...deviceIds]));
	};

	const createSnapshot = (
		spaceId: string,
		lights: LightStateSnapshot[] = [],
		covers: CoverStateSnapshot[] = [],
	): SpaceContextSnapshot => (
		placeInRoom(
			spaceId,
			[...lights, ...covers].map((device) => device.deviceId),
		),
		{
			spaceId,
			spaceName: 'Test Space',
			capturedAt: new Date(),
			lighting: {
				summary: {
					totalLights: lights.length,
					lightsOn: lights.filter((l) => l.isOn).length,
					averageBrightness: null,
				},
				lights,
			},
			climate: {
				hasClimate: false,
				mode: ClimateMode.OFF,
				currentTemperature: null,
				currentHumidity: null,
				heatingSetpoint: null,
				coolingSetpoint: null,
				minSetpoint: 5,
				maxSetpoint: 35,
				supportsHeating: false,
				supportsCooling: false,
				isHeating: false,
				isCooling: false,
				isMixed: false,
				devicesCount: 0,
				primaryThermostatId: null,
				lastAppliedMode: null,
				lastAppliedAt: null,
			},
			covers: {
				summary: {
					totalCovers: covers.length,
					averagePosition: null,
				},
				covers,
			},
		}
	);

	const createLightSnapshot = (
		deviceId: string,
		channelId: string,
		isOn: boolean,
		brightness: number | null = null,
	): LightStateSnapshot => ({
		deviceId,
		deviceName: 'Test Light',
		channelId,
		channelName: 'Light',
		role: null,
		isOn,
		brightness,
		colorTemperature: null,
		color: null,
	});

	const createMockDevice = (deviceId: string, channelId: string): DeviceEntity => {
		const channel: ChannelEntity = {
			id: channelId,
			name: 'Light',
			properties: [
				{
					id: uuid(),
					category: PropertyCategory.ON,
					name: 'On',
				} as ChannelPropertyEntity,
				{
					id: uuid(),
					category: PropertyCategory.BRIGHTNESS,
					name: 'Brightness',
				} as ChannelPropertyEntity,
			],
		} as ChannelEntity;

		return {
			id: deviceId,
			name: 'Test Light',
			channels: [channel],
		} as DeviceEntity;
	};

	/** A device with a heater and a cooler, each with its own on state and whole-degree target. */
	const createMockClimateDevice = (deviceId: string, online = true): DeviceEntity => {
		const channel = (kind: string, category: ChannelCategory): ChannelEntity =>
			({
				id: `${deviceId}-${kind}`,
				category,
				properties: [
					{ id: `${deviceId}-${kind}-on`, category: PropertyCategory.ON },
					{
						id: `${deviceId}-${kind}-target`,
						category: PropertyCategory.TEMPERATURE,
						format: [16, 30],
						step: 1,
					},
				] as ChannelPropertyEntity[],
			}) as ChannelEntity;

		return {
			id: deviceId,
			name: 'Test Climate Device',
			status: { online },
			channels: [channel('heater', ChannelCategory.HEATER), channel('cooler', ChannelCategory.COOLER)],
		} as unknown as DeviceEntity;
	};

	const climateDeviceState = (
		deviceId: string,
		values: { heaterOn?: boolean; coolerOn?: boolean; heating?: number; cooling?: number },
	): ClimateDeviceSnapshot => ({
		deviceId,
		properties: [
			['heater', 'on', values.heaterOn],
			['cooler', 'on', values.coolerOn],
			['heater', 'target', values.heating],
			['cooler', 'target', values.cooling],
		]
			.filter(([, , value]) => value !== undefined)
			.map(([kind, property, value]) => ({
				kind: property === 'on' ? ('on' as const) : ('target' as const),
				channelId: `${deviceId}-${kind}`,
				propertyId: `${deviceId}-${kind}-${property}`,
				value: value as boolean | number,
			})),
	});

	const createClimateSnapshot = (
		spaceId: string,
		devices: ClimateDeviceSnapshot[],
		lights: LightStateSnapshot[] = [],
	): SpaceContextSnapshot => {
		const snapshot = createSnapshot(spaceId, lights);

		placeInRoom(
			spaceId,
			devices.map((device) => device.deviceId),
		);

		snapshot.climate = {
			...snapshot.climate,
			hasClimate: devices.length > 0,
			supportsHeating: devices.length > 0,
			supportsCooling: devices.length > 0,
			devicesCount: devices.length,
			primaryThermostatId: devices[0]?.deviceId ?? null,
			devices,
		};

		return snapshot;
	};

	const sentValues = (processBatch: jest.Mock): Record<string, unknown>[] =>
		processBatch.mock.calls.map(([commands]: [IDevicePropertyData[]]) =>
			Object.fromEntries(commands.map((command) => [command.property.id, command.value])),
		);

	beforeEach(async () => {
		module = await Test.createTestingModule({
			providers: [
				SpaceUndoHistoryService,
				{
					provide: SpacesService,
					useValue: {
						findDevicesBySpace: jest.fn((spaceId: string) =>
							Promise.resolve([...(roomDevices.get(spaceId) ?? [])].map((id) => ({ id }))),
						),
					},
				},
				{
					provide: IntentTimeseriesService,
					useValue: {
						storeClimateModeChange: jest.fn().mockResolvedValue(undefined),
					},
				},
				{
					provide: DevicesService,
					useValue: {
						getOneOrThrow: jest.fn(),
					},
				},
				{
					provide: PlatformRegistryService,
					useValue: {
						get: jest.fn(),
					},
				},
				{
					provide: PropertyCommandDispatchService,
					useValue: {
						dispatchBatch: jest.fn(async (updates: IDevicePropertyData[]) => {
							const platform = platformRegistryService.get(updates[0].device);
							return { success: await platform.processBatch(updates) };
						}),
					},
				},
			],
		}).compile();

		service = module.get<SpaceUndoHistoryService>(SpaceUndoHistoryService);
		devicesService = module.get(DevicesService);
		platformRegistryService = module.get(PlatformRegistryService);
	});

	afterEach(async () => {
		const moduleToClose = module;
		module = undefined;
		await moduleToClose?.close();
		// Destroy the service to clean up timers
		service.onModuleDestroy();
	});

	describe('pushSnapshot', () => {
		it('should push a snapshot onto the stack', () => {
			const spaceId = uuid();
			const snapshot = createSnapshot(spaceId);

			const entry = service.pushSnapshot(snapshot, 'Turn lights on', 'lighting');

			expect(entry).toBeDefined();
			expect(entry.spaceId).toBe(spaceId);
			expect(entry.actionDescription).toBe('Turn lights on');
			expect(entry.intentCategory).toBe('lighting');
			expect(entry.snapshot).toBe(snapshot);
		});

		it('should return the created entry with an ID', () => {
			const spaceId = uuid();
			const snapshot = createSnapshot(spaceId);

			const entry = service.pushSnapshot(snapshot, 'Test action', 'lighting');

			expect(entry.id).toBeDefined();
			expect(entry.id).toMatch(/^undo-\d+-[a-z0-9]+$/);
		});

		it('should replace old entries when stack is full (max 1 entry per space)', () => {
			const spaceId = uuid();
			const snapshot1 = createSnapshot(spaceId);
			const snapshot2 = createSnapshot(spaceId);

			service.pushSnapshot(snapshot1, 'First action', 'lighting');
			service.pushSnapshot(snapshot2, 'Second action', 'lighting');

			const entry = service.peekUndoEntry(spaceId);

			expect(entry).not.toBeNull();
			expect(entry.actionDescription).toBe('Second action');
		});

		it('should maintain separate stacks for different spaces', () => {
			const spaceId1 = uuid();
			const spaceId2 = uuid();

			service.pushSnapshot(createSnapshot(spaceId1), 'Action for space 1', 'lighting');
			service.pushSnapshot(createSnapshot(spaceId2), 'Action for space 2', 'climate');

			const entry1 = service.peekUndoEntry(spaceId1);
			const entry2 = service.peekUndoEntry(spaceId2);

			expect(entry1).not.toBeNull();
			expect(entry1.actionDescription).toBe('Action for space 1');
			expect(entry1.intentCategory).toBe('lighting');

			expect(entry2).not.toBeNull();
			expect(entry2.actionDescription).toBe('Action for space 2');
			expect(entry2.intentCategory).toBe('climate');
		});
	});

	describe('peekUndoEntry', () => {
		it('should return null for space with no entries', () => {
			const entry = service.peekUndoEntry(uuid());

			expect(entry).toBeNull();
		});

		it('should return the most recent entry without removing it', () => {
			const spaceId = uuid();
			const snapshot = createSnapshot(spaceId);

			service.pushSnapshot(snapshot, 'Test action', 'lighting');

			const entry1 = service.peekUndoEntry(spaceId);
			const entry2 = service.peekUndoEntry(spaceId);

			expect(entry1).not.toBeNull();
			expect(entry2).not.toBeNull();
			expect(entry1.id).toBe(entry2.id);
		});

		it('should return null for expired entries', () => {
			const spaceId = uuid();
			const snapshot = createSnapshot(spaceId);

			// Push an entry
			service.pushSnapshot(snapshot, 'Test action', 'lighting');

			// Manually expire the entry by setting capturedAt to 6 minutes ago
			const entry = service.peekUndoEntry(spaceId);
			if (entry) {
				// Access the internal stack and modify the entry for testing
				// @ts-expect-error - accessing private property for testing
				const stack = service.undoStacks.get(spaceId);
				if (stack && stack[0]) {
					stack[0].capturedAt = new Date(Date.now() - 6 * 60 * 1000);
				}
			}

			// Should return null because the entry is expired
			const expiredEntry = service.peekUndoEntry(spaceId);
			expect(expiredEntry).toBeNull();
		});
	});

	describe('executeUndo', () => {
		it('should return failure when no undo entry is available', async () => {
			const result = await service.executeUndo(uuid());

			expect(result.success).toBe(false);
			expect(result.restoredDevices).toBe(0);
			expect(result.failedDevices).toBe(0);
			expect(result.message).toBe('No undo entry available');
		});

		it('should restore light state successfully', async () => {
			const spaceId = uuid();
			const deviceId = uuid();
			const channelId = uuid();

			const lightSnapshot = createLightSnapshot(deviceId, channelId, true, 80);
			const snapshot = createSnapshot(spaceId, [lightSnapshot]);

			service.pushSnapshot(snapshot, 'Test action', 'lighting');

			const mockDevice = createMockDevice(deviceId, channelId);
			devicesService.getOneOrThrow.mockResolvedValue(mockDevice);

			const mockPlatform: jest.Mocked<IDevicePlatform> = {
				processBatch: jest.fn().mockResolvedValue(true),
			} as unknown as jest.Mocked<IDevicePlatform>;
			platformRegistryService.get.mockReturnValue(mockPlatform);

			const result = await service.executeUndo(spaceId);

			expect(result.success).toBe(true);
			expect(result.restoredDevices).toBe(1);
			expect(result.failedDevices).toBe(0);
			expect(mockPlatform.processBatch).toHaveBeenCalledTimes(1);
		});

		it('should remove entry after undo is executed', async () => {
			const spaceId = uuid();
			const deviceId = uuid();
			const channelId = uuid();

			const lightSnapshot = createLightSnapshot(deviceId, channelId, false, null);
			const snapshot = createSnapshot(spaceId, [lightSnapshot]);

			service.pushSnapshot(snapshot, 'Test action', 'lighting');

			const mockDevice = createMockDevice(deviceId, channelId);
			devicesService.getOneOrThrow.mockResolvedValue(mockDevice);

			const mockPlatform: jest.Mocked<IDevicePlatform> = {
				processBatch: jest.fn().mockResolvedValue(true),
			} as unknown as jest.Mocked<IDevicePlatform>;
			platformRegistryService.get.mockReturnValue(mockPlatform);

			await service.executeUndo(spaceId);

			// Entry should be consumed
			const entry = service.peekUndoEntry(spaceId);
			expect(entry).toBeNull();
		});

		it('should handle platform failure gracefully', async () => {
			const spaceId = uuid();
			const deviceId = uuid();
			const channelId = uuid();

			const lightSnapshot = createLightSnapshot(deviceId, channelId, true, 50);
			const snapshot = createSnapshot(spaceId, [lightSnapshot]);

			service.pushSnapshot(snapshot, 'Test action', 'lighting');

			const mockDevice = createMockDevice(deviceId, channelId);
			devicesService.getOneOrThrow.mockResolvedValue(mockDevice);

			const mockPlatform: jest.Mocked<IDevicePlatform> = {
				processBatch: jest.fn().mockResolvedValue(false),
			} as unknown as jest.Mocked<IDevicePlatform>;
			platformRegistryService.get.mockReturnValue(mockPlatform);

			const result = await service.executeUndo(spaceId);

			// Still success=true because we attempted, but failedDevices=1
			expect(result.failedDevices).toBe(1);
			expect(result.restoredDevices).toBe(0);
		});

		it('should handle missing device gracefully', async () => {
			const spaceId = uuid();
			const deviceId = uuid();
			const channelId = uuid();

			const lightSnapshot = createLightSnapshot(deviceId, channelId, true, 80);
			const snapshot = createSnapshot(spaceId, [lightSnapshot]);

			service.pushSnapshot(snapshot, 'Test action', 'lighting');

			devicesService.getOneOrThrow.mockRejectedValue(new Error('Device not found'));

			const result = await service.executeUndo(spaceId);

			expect(result.failedDevices).toBe(1);
			expect(result.restoredDevices).toBe(0);
		});

		it('should restore multiple lights', async () => {
			const spaceId = uuid();
			const light1 = { deviceId: uuid(), channelId: uuid() };
			const light2 = { deviceId: uuid(), channelId: uuid() };

			const snapshot = createSnapshot(spaceId, [
				createLightSnapshot(light1.deviceId, light1.channelId, true, 100),
				createLightSnapshot(light2.deviceId, light2.channelId, false, 0),
			]);

			service.pushSnapshot(snapshot, 'Test action', 'lighting');

			devicesService.getOneOrThrow
				.mockResolvedValueOnce(createMockDevice(light1.deviceId, light1.channelId))
				.mockResolvedValueOnce(createMockDevice(light2.deviceId, light2.channelId));

			const mockPlatform: jest.Mocked<IDevicePlatform> = {
				processBatch: jest.fn().mockResolvedValue(true),
			} as unknown as jest.Mocked<IDevicePlatform>;
			platformRegistryService.get.mockReturnValue(mockPlatform);

			const result = await service.executeUndo(spaceId);

			expect(result.success).toBe(true);
			expect(result.restoredDevices).toBe(2);
			expect(result.failedDevices).toBe(0);
		});
	});

	describe('clearSpace', () => {
		it('should clear all entries for a space', () => {
			const spaceId = uuid();
			const snapshot = createSnapshot(spaceId);

			service.pushSnapshot(snapshot, 'Test action', 'lighting');

			// Verify entry exists
			expect(service.peekUndoEntry(spaceId)).not.toBeNull();

			// Clear
			service.clearSpace(spaceId);

			// Verify entry is gone
			expect(service.peekUndoEntry(spaceId)).toBeNull();
		});

		it('should not affect other spaces', () => {
			const spaceId1 = uuid();
			const spaceId2 = uuid();

			service.pushSnapshot(createSnapshot(spaceId1), 'Action 1', 'lighting');
			service.pushSnapshot(createSnapshot(spaceId2), 'Action 2', 'climate');

			service.clearSpace(spaceId1);

			expect(service.peekUndoEntry(spaceId1)).toBeNull();
			expect(service.peekUndoEntry(spaceId2)).not.toBeNull();
		});
	});

	describe('buildLightRestoreCommands', () => {
		it('should include on/off command', async () => {
			const spaceId = uuid();
			const deviceId = uuid();
			const channelId = uuid();

			const lightSnapshot = createLightSnapshot(deviceId, channelId, true, null);
			const snapshot = createSnapshot(spaceId, [lightSnapshot]);

			service.pushSnapshot(snapshot, 'Test action', 'lighting');

			const mockDevice = createMockDevice(deviceId, channelId);
			devicesService.getOneOrThrow.mockResolvedValue(mockDevice);

			const mockPlatform: jest.Mocked<IDevicePlatform> = {
				processBatch: jest.fn().mockResolvedValue(true),
			} as unknown as jest.Mocked<IDevicePlatform>;
			platformRegistryService.get.mockReturnValue(mockPlatform);

			await service.executeUndo(spaceId);

			const commands = mockPlatform.processBatch.mock.calls[0][0];

			// Should include on command
			const onCommand = commands.find(
				(c: { property: { category: string } }) => c.property.category === PropertyCategory.ON,
			);
			expect(onCommand).toBeDefined();
			expect(onCommand.value).toBe(true);
		});

		it('should include brightness command when light is on and has brightness', async () => {
			const spaceId = uuid();
			const deviceId = uuid();
			const channelId = uuid();

			const lightSnapshot = createLightSnapshot(deviceId, channelId, true, 75);
			const snapshot = createSnapshot(spaceId, [lightSnapshot]);

			service.pushSnapshot(snapshot, 'Test action', 'lighting');

			const mockDevice = createMockDevice(deviceId, channelId);
			devicesService.getOneOrThrow.mockResolvedValue(mockDevice);

			const mockPlatform: jest.Mocked<IDevicePlatform> = {
				processBatch: jest.fn().mockResolvedValue(true),
			} as unknown as jest.Mocked<IDevicePlatform>;
			platformRegistryService.get.mockReturnValue(mockPlatform);

			await service.executeUndo(spaceId);

			const commands = mockPlatform.processBatch.mock.calls[0][0];

			// Should include brightness command
			const brightnessCommand = commands.find(
				(c: { property: { category: string } }) => c.property.category === PropertyCategory.BRIGHTNESS,
			);
			expect(brightnessCommand).toBeDefined();
			expect(brightnessCommand.value).toBe(75);
		});

		it('should not include brightness when light is off', async () => {
			const spaceId = uuid();
			const deviceId = uuid();
			const channelId = uuid();

			const lightSnapshot = createLightSnapshot(deviceId, channelId, false, 50);
			const snapshot = createSnapshot(spaceId, [lightSnapshot]);

			service.pushSnapshot(snapshot, 'Test action', 'lighting');

			const mockDevice = createMockDevice(deviceId, channelId);
			devicesService.getOneOrThrow.mockResolvedValue(mockDevice);

			const mockPlatform: jest.Mocked<IDevicePlatform> = {
				processBatch: jest.fn().mockResolvedValue(true),
			} as unknown as jest.Mocked<IDevicePlatform>;
			platformRegistryService.get.mockReturnValue(mockPlatform);

			await service.executeUndo(spaceId);

			const commands = mockPlatform.processBatch.mock.calls[0][0];

			// Should NOT include brightness command when light is off
			const brightnessCommand = commands.find(
				(c: { property: { category: string } }) => c.property.category === PropertyCategory.BRIGHTNESS,
			);
			expect(brightnessCommand).toBeUndefined();
		});
	});

	describe('restoreClimateDeviceState', () => {
		let processBatch: jest.Mock;

		beforeEach(() => {
			processBatch = jest.fn().mockResolvedValue(true);
			platformRegistryService.get.mockReturnValue({ processBatch } as unknown as IDevicePlatform);
			devicesService.getOneOrThrow.mockImplementation((id: string) =>
				Promise.resolve(createMockClimateDevice(id, !id.startsWith('offline'))),
			);
		});

		it("restores every climate device's own on states and both targets", async () => {
			const spaceId = uuid();

			service.pushSnapshot(
				createClimateSnapshot(spaceId, [
					climateDeviceState('first', { heaterOn: true, coolerOn: false, heating: 21, cooling: 25 }),
					climateDeviceState('second', { heaterOn: false, heating: 19 }),
				]),
				'Turn the climate off',
				'climate',
			);

			const result = await service.executeUndo(spaceId);

			expect(result).toEqual(expect.objectContaining({ success: true, restoredDevices: 2, failedDevices: 0 }));
			expect(sentValues(processBatch)).toEqual([
				{ 'first-heater-on': true, 'first-cooler-on': false },
				{ 'first-heater-target': 21, 'first-cooler-target': 25 },
				{ 'second-heater-on': false },
				{ 'second-heater-target': 19 },
			]);
		});

		it("puts a target back on the device's own steps", async () => {
			const spaceId = uuid();

			service.pushSnapshot(
				createClimateSnapshot(spaceId, [climateDeviceState('first', { heating: 22.4, cooling: 40 })]),
				'Set temperature',
				'climate',
			);

			await service.executeUndo(spaceId);

			expect(sentValues(processBatch)).toEqual([{ 'first-heater-target': 22, 'first-cooler-target': 30 }]);
		});

		it('reports an offline or changed device and still restores the others', async () => {
			const spaceId = uuid();
			const changed = climateDeviceState('changed', { heating: 21 });

			changed.properties[0].propertyId = 'removed';

			service.pushSnapshot(
				createClimateSnapshot(spaceId, [
					climateDeviceState('offline', { heating: 20 }),
					changed,
					climateDeviceState('first', { heating: 22 }),
				]),
				'Set temperature',
				'climate',
			);

			const result = await service.executeUndo(spaceId);

			expect(result).toEqual(expect.objectContaining({ success: true, restoredDevices: 1, failedDevices: 2 }));
			expect(sentValues(processBatch)).toEqual([{ 'first-heater-target': 22 }]);
		});

		it('reports a device that refuses the values or is gone', async () => {
			const spaceId = uuid();

			processBatch.mockResolvedValueOnce(false);
			devicesService.getOneOrThrow
				.mockImplementationOnce((id: string) => Promise.resolve(createMockClimateDevice(id)))
				.mockRejectedValueOnce(new Error('Device not found'));

			service.pushSnapshot(
				createClimateSnapshot(spaceId, [
					climateDeviceState('first', { heating: 22 }),
					climateDeviceState('second', { heating: 22 }),
				]),
				'Set temperature',
				'climate',
			);

			const result = await service.executeUndo(spaceId);

			expect(result).toEqual(expect.objectContaining({ success: false, restoredDevices: 0, failedDevices: 2 }));
		});

		it('restores nothing when no climate device was captured', async () => {
			const spaceId = uuid();

			service.pushSnapshot(createClimateSnapshot(spaceId, []), 'Set temperature', 'climate');

			const result = await service.executeUndo(spaceId);

			expect(result).toEqual(expect.objectContaining({ success: true, restoredDevices: 0, failedDevices: 0 }));
			expect(devicesService.getOneOrThrow).not.toHaveBeenCalled();
		});

		it.each([
			['lighting', 'light'],
			['climate', 'first'],
		] as const)('undoing a %s action restores only that part of the room', async (category, restoredId) => {
			const spaceId = uuid();
			const light = createLightSnapshot('light', 'light-channel', false);

			devicesService.getOneOrThrow.mockImplementation((id: string) =>
				Promise.resolve(id === 'light' ? createMockDevice(id, 'light-channel') : createMockClimateDevice(id)),
			);
			service.pushSnapshot(
				createClimateSnapshot(spaceId, [climateDeviceState('first', { heating: 22 })], [light]),
				'Action',
				category,
			);

			const result = await service.executeUndo(spaceId);

			expect(result.restoredDevices).toBe(1);
			expect(devicesService.getOneOrThrow.mock.calls).toEqual([[restoredId]]);
		});

		it('sends the mode before the targets, each as its own batch', async () => {
			const spaceId = uuid();

			service.pushSnapshot(
				createClimateSnapshot(spaceId, [climateDeviceState('first', { heaterOn: true, heating: 21 })]),
				'Turn the climate off',
				'climate',
			);

			const result = await service.executeUndo(spaceId);

			expect(result.restoredDevices).toBe(1);
			expect(sentValues(processBatch)).toEqual([{ 'first-heater-on': true }, { 'first-heater-target': 21 }]);
		});

		it('does not send the targets when the mode is refused', async () => {
			const spaceId = uuid();

			processBatch.mockResolvedValueOnce(false);
			service.pushSnapshot(
				createClimateSnapshot(spaceId, [climateDeviceState('first', { heaterOn: true, heating: 21 })]),
				'Turn the climate off',
				'climate',
			);

			const result = await service.executeUndo(spaceId);

			expect(result).toEqual(expect.objectContaining({ restoredDevices: 0, failedDevices: 1 }));
			expect(processBatch).toHaveBeenCalledTimes(1);
		});

		it('leaves a device moved to another room alone and reports it', async () => {
			const spaceId = uuid();

			service.pushSnapshot(
				createClimateSnapshot(spaceId, [
					climateDeviceState('moved', { heating: 20 }),
					climateDeviceState('first', { heating: 22 }),
				]),
				'Set temperature',
				'climate',
			);
			roomDevices.get(spaceId).delete('moved');

			const result = await service.executeUndo(spaceId);

			expect(result).toEqual(expect.objectContaining({ restoredDevices: 1, failedDevices: 1 }));
			expect(devicesService.getOneOrThrow.mock.calls).toEqual([['first']]);
		});

		it("records the restored room climate as the room's last applied one", async () => {
			const spaceId = uuid();
			const snapshot = createClimateSnapshot(spaceId, [
				climateDeviceState('first', { heaterOn: true }),
				climateDeviceState('offline', { heaterOn: true }),
			]);

			Object.assign(snapshot.climate, {
				mode: ClimateMode.AUTO,
				lastAppliedMode: ClimateMode.HEAT,
				heatingSetpoint: 21,
				coolingSetpoint: null,
			});
			service.pushSnapshot(snapshot, 'Turn the climate off', 'climate');

			await service.executeUndo(spaceId);

			expect(module.get(IntentTimeseriesService).storeClimateModeChange).toHaveBeenCalledWith(
				spaceId,
				ClimateMode.HEAT,
				21,
				null,
				2,
				1,
				1,
			);
		});

		it('records nothing when no climate device was restored', async () => {
			const spaceId = uuid();

			service.pushSnapshot(
				createClimateSnapshot(spaceId, [climateDeviceState('offline', { heaterOn: true })]),
				'Turn the climate off',
				'climate',
			);

			await service.executeUndo(spaceId);

			expect(module.get(IntentTimeseriesService).storeClimateModeChange).not.toHaveBeenCalled();
		});

		it('leaves lights and climate alone when covers are undone', async () => {
			const spaceId = uuid();

			service.pushSnapshot(
				createClimateSnapshot(
					spaceId,
					[climateDeviceState('first', { heating: 22 })],
					[createLightSnapshot('light', 'light-channel', false)],
				),
				'Close covers',
				'covers',
			);

			await service.executeUndo(spaceId);

			expect(devicesService.getOneOrThrow).not.toHaveBeenCalled();
		});
	});
});
