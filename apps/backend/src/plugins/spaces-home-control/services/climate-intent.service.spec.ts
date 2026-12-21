/* eslint-disable @typescript-eslint/unbound-method, @typescript-eslint/no-unsafe-assignment */
import { v4 as uuid } from 'uuid';

import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test, TestingModule } from '@nestjs/testing';

import { ConnectionState, DataTypeType, DeviceCategory } from '../../../modules/devices/devices.constants';
import { ChannelEntity, ChannelPropertyEntity, DeviceEntity } from '../../../modules/devices/entities/devices.entity';
import { type IDevicePropertyData } from '../../../modules/devices/platforms/device.platform';
import { PlatformRegistryService } from '../../../modules/devices/services/platform.registry.service';
import { PropertyCommandDispatchService } from '../../../modules/devices/services/property-command-dispatch.service';
import { DEFAULT_TTL_SPACE_COMMAND } from '../../../modules/intents/intents.constants';
import { IntentTimeseriesService } from '../../../modules/intents/services/intent-timeseries.service';
import { IntentsService } from '../../../modules/intents/services/intents.service';
import { SpacesService } from '../../../modules/spaces/services/spaces.service';
import { ClimateIntentDto } from '../dto/climate-intent.dto';
import {
	ClimateIntentType,
	ClimateMode,
	ClimateRole,
	DEFAULT_MAX_SETPOINT,
	DEFAULT_MIN_SETPOINT,
	SetpointDelta,
} from '../spaces-home-control.constants';
import { IntentSpecLoaderService } from '../spec';

import { ClimateIntentService, ClimateState, PrimaryClimateDevice } from './climate-intent.service';
import { SpaceClimateStateService } from './space-climate-state.service';
import { SpaceContextSnapshotService } from './space-context-snapshot.service';
import { SpaceUndoHistoryService } from './space-undo-history.service';

describe('ClimateIntentService', () => {
	let module: TestingModule | undefined;
	let service: ClimateIntentService;
	let spacesService: jest.Mocked<SpacesService>;
	let climateStateService: jest.Mocked<SpaceClimateStateService>;
	let platformRegistryService: jest.Mocked<PlatformRegistryService>;
	let intentTimeseriesService: jest.Mocked<IntentTimeseriesService>;

	const mockSpaceId = uuid();
	const mockIntentId = uuid();

	const createMockClimateState = (overrides: Partial<ClimateState> = {}): ClimateState => ({
		hasClimate: true,
		mode: ClimateMode.HEAT,
		currentTemperature: 21.5,
		currentHumidity: 45,
		heatingSetpoint: 22.0,
		coolingSetpoint: null,
		minSetpoint: 15,
		maxSetpoint: 30,
		supportsHeating: true,
		supportsCooling: false,
		isHeating: true,
		isCooling: false,
		isMixed: false,
		devicesCount: 1,
		lastAppliedMode: null,
		lastAppliedAt: null,
		...overrides,
	});

	const createMockPrimaryClimateDevice = (overrides: Partial<PrimaryClimateDevice> = {}): PrimaryClimateDevice => ({
		device: {
			id: uuid(),
			name: 'Test Device',
			category: DeviceCategory.HEATING_UNIT,
			type: 'test-device',
			status: { online: true, status: ConnectionState.CONNECTED },
		} as DeviceEntity,
		deviceCategory: DeviceCategory.HEATING_UNIT,
		role: ClimateRole.AUTO,
		temperatureChannel: null,
		temperatureProperty: null,
		humidityChannel: null,
		humidityProperty: null,
		heaterChannel: { id: uuid() } as any,
		heaterOnProperty: { id: uuid() } as any,
		heaterStatusProperty: null,
		heaterSetpointProperty: { id: uuid() } as any,
		heaterMinSetpoint: 15,
		heaterMaxSetpoint: 30,
		coolerChannel: null,
		coolerOnProperty: null,
		coolerStatusProperty: null,
		coolerSetpointProperty: null,
		coolerMinSetpoint: DEFAULT_MIN_SETPOINT,
		coolerMaxSetpoint: DEFAULT_MAX_SETPOINT,
		thermostatChannel: null,
		thermostatLockedProperty: null,
		fanChannel: null,
		fanOnProperty: null,
		supportsHeating: true,
		supportsCooling: false,
		...overrides,
	});

	const mockPlatform = {
		getType: jest.fn().mockReturnValue('test-device'),
		setPropertyValue: jest.fn().mockResolvedValue(true),
		prepareBatch: jest.fn(),
		processBatch: jest.fn().mockResolvedValue(true),
	};

	beforeEach(async () => {
		module = await Test.createTestingModule({
			providers: [
				ClimateIntentService,
				{
					provide: SpacesService,
					useValue: {
						findOne: jest.fn().mockResolvedValue({ id: mockSpaceId }),
					},
				},
				{
					provide: PlatformRegistryService,
					useValue: {
						get: jest.fn().mockReturnValue(mockPlatform),
						getCommandTtlMs: jest.fn().mockReturnValue(DEFAULT_TTL_SPACE_COMMAND),
					},
				},
				{
					provide: PropertyCommandDispatchService,
					useValue: {
						dispatchBatch: jest.fn(async (updates: IDevicePropertyData[]) => ({
							success: await mockPlatform.processBatch(updates),
						})),
					},
				},
				{
					provide: SpaceClimateStateService,
					useValue: {
						getClimateState: jest.fn().mockResolvedValue(createMockClimateState()),
						getPrimaryClimateDevicesInSpace: jest.fn().mockResolvedValue([createMockPrimaryClimateDevice()]),
					},
				},
				{
					provide: SpaceContextSnapshotService,
					useValue: {
						captureSnapshot: jest.fn().mockResolvedValue(null),
					},
				},
				{
					provide: SpaceUndoHistoryService,
					useValue: {
						pushSnapshot: jest.fn(),
					},
				},
				{
					provide: IntentTimeseriesService,
					useValue: {
						storeClimateModeChange: jest.fn().mockResolvedValue(undefined),
					},
				},
				{
					provide: EventEmitter2,
					useValue: {
						emit: jest.fn(),
					},
				},
				{
					provide: IntentSpecLoaderService,
					useValue: {
						getClimateSpec: jest.fn().mockReturnValue(null),
						getSetpointDeltaStep: jest.fn().mockReturnValue(null),
					},
				},
				{
					provide: IntentsService,
					useValue: {
						createIntent: jest.fn().mockReturnValue({ id: mockIntentId }),
						completeIntent: jest.fn(),
					},
				},
			],
		}).compile();

		service = module.get<ClimateIntentService>(ClimateIntentService);
		spacesService = module.get(SpacesService);
		climateStateService = module.get(SpaceClimateStateService);
		platformRegistryService = module.get(PlatformRegistryService);
		intentTimeseriesService = module.get(IntentTimeseriesService);

		// Reset mock between tests
		jest.clearAllMocks();
		mockPlatform.setPropertyValue.mockResolvedValue(true);
		mockPlatform.prepareBatch.mockImplementation((updates: IDevicePropertyData[]) => updates);
		mockPlatform.processBatch.mockResolvedValue(true);
	});

	it('retains the activity target plan and supplies its original currentness guard at physical dispatch', async () => {
		const device = createMockPrimaryClimateDevice();
		let current = true;
		const isCurrent = () => current;
		const dispatch = module.get(PropertyCommandDispatchService);
		const guarded = jest.spyOn(dispatch, 'dispatchBatch').mockImplementation((commands, options) => {
			expect(commands.every((command) => command.device.id === device.device.id)).toBe(true);
			expect(options?.isRequestCurrent).toBe(isCurrent);
			current = false;
			expect(options.isRequestCurrent()).toBe(false);
			return Promise.resolve({ success: false } as Awaited<
				ReturnType<PropertyCommandDispatchService['dispatchBatch']>
			>);
		});
		const result = await service.executeClimateIntent(
			mockSpaceId,
			{ type: ClimateIntentType.SET_MODE, mode: ClimateMode.HEAT },
			{
				targets: [device],
				isCurrent,
			},
		);
		expect(guarded).toHaveBeenCalled();
		expect(result.success).toBe(false);
		expect(climateStateService.getPrimaryClimateDevicesInSpace).not.toHaveBeenCalled();
	});

	it.each([ClimateMode.HEAT, ClimateMode.COOL, undefined] as const)(
		'keeps activity delta branch %s separate from ordinary dual-branch manual delta',
		async (mode) => {
			const device = createMockPrimaryClimateDevice({
				coolerChannel: { id: uuid() } as ChannelEntity,
				coolerOnProperty: { id: uuid() } as ChannelPropertyEntity,
				coolerSetpointProperty: { id: uuid() } as ChannelPropertyEntity,
				supportsCooling: true,
			});
			climateStateService.getClimateState.mockResolvedValue(
				createMockClimateState({
					mode: ClimateMode.AUTO,
					heatingSetpoint: 20,
					coolingSetpoint: 24,
					supportsCooling: true,
				}),
			);
			climateStateService.getPrimaryClimateDevicesInSpace.mockResolvedValue([device]);
			for (const delta of [-1, 0, 1]) {
				mockPlatform.prepareBatch.mockClear();
				await service.executeClimateIntent(
					mockSpaceId,
					{ type: ClimateIntentType.SETPOINT_DELTA, delta: SetpointDelta.SMALL, increase: delta >= 0 },
					mode === undefined
						? undefined
						: {
								targets: [device],
								isCurrent: () => true,
								numericDelta: Math.abs(delta),
								numericDeltaMode: mode,
							},
				);
				const setpoints = mockPlatform.prepareBatch.mock.calls
					.flatMap(([updates]: [IDevicePropertyData[]]) => updates)
					.filter((update) =>
						[device.heaterSetpointProperty.id, device.coolerSetpointProperty.id].includes(update.property.id),
					);
				if (mode !== undefined) {
					const selected = mode === ClimateMode.HEAT ? device.heaterSetpointProperty : device.coolerSetpointProperty;
					expect(setpoints).toHaveLength(1);
					expect(setpoints[0]).toMatchObject({
						property: { id: selected.id },
						value: (mode === ClimateMode.HEAT ? 20 : 24) + delta,
					});
				} else {
					expect(setpoints.map((update) => update.property.id).sort()).toEqual(
						[device.heaterSetpointProperty.id, device.coolerSetpointProperty.id].sort(),
					);
					const step = delta >= 0 ? 0.5 : -0.5;
					expect(setpoints.find((update) => update.property.id === device.heaterSetpointProperty.id)?.value).toBe(
						20 + step,
					);
					expect(setpoints.find((update) => update.property.id === device.coolerSetpointProperty.id)?.value).toBe(
						24 + step,
					);
				}
			}
		},
	);
	it.each([ClimateMode.HEAT, ClimateMode.COOL] as const)(
		'refuses a %s activity delta with no current branch setpoint',
		async (mode) => {
			const device = createMockPrimaryClimateDevice();
			climateStateService.getClimateState.mockResolvedValue(
				createMockClimateState({
					heatingSetpoint: mode === ClimateMode.HEAT ? null : 20,
					coolingSetpoint: mode === ClimateMode.COOL ? null : 24,
				}),
			);
			const dispatch = jest.spyOn(module.get(PropertyCommandDispatchService), 'dispatchBatch');
			const result = await service.executeClimateIntent(
				mockSpaceId,
				{ type: ClimateIntentType.SETPOINT_DELTA, delta: SetpointDelta.SMALL, increase: true },
				{ targets: [device], isCurrent: () => true, numericDelta: 1, numericDeltaMode: mode },
			);
			expect(result).toMatchObject({ success: false, affectedDevices: 0, failedDevices: 1 });
			expect(dispatch).not.toHaveBeenCalled();
			expect(mockPlatform.prepareBatch).not.toHaveBeenCalled();
		},
	);
	it.each([ClimateMode.HEAT, ClimateMode.COOL] as const)(
		'does not count an empty combined %s command as affected while preserving standalone mode',
		async (mode) => {
			const device = createMockPrimaryClimateDevice({
				heaterChannel: null,
				heaterOnProperty: null,
				heaterSetpointProperty: null,
				supportsHeating: false,
				supportsCooling: false,
			});
			device.device.category = DeviceCategory.THERMOSTAT;
			climateStateService.getClimateState.mockResolvedValue(createMockClimateState());
			climateStateService.getPrimaryClimateDevicesInSpace.mockResolvedValue([device]);
			const dispatch = jest.spyOn(module.get(PropertyCommandDispatchService), 'dispatchBatch');
			expect(await service.executeClimateIntent(mockSpaceId, { type: ClimateIntentType.SET_MODE, mode })).toMatchObject(
				{ success: true, affectedDevices: 1 },
			);
			expect(
				await service.executeClimateIntent(
					mockSpaceId,
					{
						type: ClimateIntentType.CLIMATE_SET,
						mode,
						heatingSetpoint: mode === ClimateMode.HEAT ? 20 : undefined,
						coolingSetpoint: mode === ClimateMode.COOL ? 24 : undefined,
					},
					{ targets: [device], isCurrent: () => true },
				),
			).toMatchObject({ success: false, affectedDevices: 0, failedDevices: 1 });
			expect(dispatch).not.toHaveBeenCalled();
			expect(mockPlatform.prepareBatch).not.toHaveBeenCalled();
		},
	);
	it('refuses an already retired activity context before intent creation or physical dispatch', async () => {
		const dispatch = jest.spyOn(module.get(PropertyCommandDispatchService), 'dispatchBatch');
		const result = await service.executeClimateIntent(
			mockSpaceId,
			{ type: ClimateIntentType.SET_MODE, mode: ClimateMode.HEAT },
			{
				targets: [createMockPrimaryClimateDevice()],
				isCurrent: () => false,
			},
		);
		expect(result.success).toBe(false);
		expect(dispatch).not.toHaveBeenCalled();
		expect(spacesService.findOne).not.toHaveBeenCalled();
	});

	describe('getClimateState', () => {
		it('should delegate to SpaceClimateStateService', async () => {
			const expectedState = createMockClimateState();
			climateStateService.getClimateState.mockResolvedValue(expectedState);

			const result = await service.getClimateState(mockSpaceId);

			expect(climateStateService.getClimateState).toHaveBeenCalledWith(mockSpaceId);
			expect(result).toEqual(expectedState);
		});

		it('should return null when service returns null', async () => {
			climateStateService.getClimateState.mockResolvedValue(null);

			const result = await service.getClimateState(mockSpaceId);

			expect(result).toBeNull();
		});
	});

	describe('executeClimateIntent', () => {
		it('should return null when space does not exist', async () => {
			spacesService.findOne.mockResolvedValue(null);

			const intent: ClimateIntentDto = {
				type: ClimateIntentType.SET_MODE,
				mode: ClimateMode.HEAT,
			};

			const result = await service.executeClimateIntent(mockSpaceId, intent);

			expect(result).toBeNull();
		});

		it('should return success with zero affected when climate state is null', async () => {
			climateStateService.getClimateState.mockResolvedValue(null);

			const intent: ClimateIntentDto = {
				type: ClimateIntentType.SET_MODE,
				mode: ClimateMode.HEAT,
			};

			const result = await service.executeClimateIntent(mockSpaceId, intent);

			expect(result).not.toBeNull();
			expect(result?.success).toBe(true);
			expect(result?.affectedDevices).toBe(0);
		});

		it('should return success with zero affected when space has no climate devices', async () => {
			climateStateService.getClimateState.mockResolvedValue(createMockClimateState({ hasClimate: false }));

			const intent: ClimateIntentDto = {
				type: ClimateIntentType.SET_MODE,
				mode: ClimateMode.HEAT,
			};

			const result = await service.executeClimateIntent(mockSpaceId, intent);

			expect(result).not.toBeNull();
			expect(result?.success).toBe(true);
			expect(result?.affectedDevices).toBe(0);
		});

		it('should return success with zero affected when no controllable devices', async () => {
			climateStateService.getPrimaryClimateDevicesInSpace.mockResolvedValue([]);

			const intent: ClimateIntentDto = {
				type: ClimateIntentType.SET_MODE,
				mode: ClimateMode.HEAT,
			};

			const result = await service.executeClimateIntent(mockSpaceId, intent);

			expect(result).not.toBeNull();
			expect(result?.success).toBe(true);
			expect(result?.affectedDevices).toBe(0);
		});

		describe('SET_MODE intent', () => {
			it('should create intent and call platform for SET_MODE', async () => {
				const device = createMockPrimaryClimateDevice();
				climateStateService.getPrimaryClimateDevicesInSpace.mockResolvedValue([device]);

				const intent: ClimateIntentDto = {
					type: ClimateIntentType.SET_MODE,
					mode: ClimateMode.HEAT,
				};

				const result = await service.executeClimateIntent(mockSpaceId, intent);

				expect(result).not.toBeNull();
				expect(result?.mode).toBe(ClimateMode.HEAT);
				// Platform should have been called
				expect(platformRegistryService.get).toHaveBeenCalledWith(device.device);
			});

			it('should handle platform returning null (no platform registered)', async () => {
				const device = createMockPrimaryClimateDevice();
				climateStateService.getPrimaryClimateDevicesInSpace.mockResolvedValue([device]);
				platformRegistryService.get.mockReturnValue(null);

				const intent: ClimateIntentDto = {
					type: ClimateIntentType.SET_MODE,
					mode: ClimateMode.HEAT,
				};

				const result = await service.executeClimateIntent(mockSpaceId, intent);

				expect(result).not.toBeNull();
				expect(result?.success).toBe(false);
				expect(result?.failedDevices).toBe(1);
			});

			it('should return correct mode in result', async () => {
				const device = createMockPrimaryClimateDevice();
				climateStateService.getPrimaryClimateDevicesInSpace.mockResolvedValue([device]);

				const intent: ClimateIntentDto = {
					type: ClimateIntentType.SET_MODE,
					mode: ClimateMode.OFF,
				};

				const result = await service.executeClimateIntent(mockSpaceId, intent);

				expect(result).not.toBeNull();
				expect(result?.mode).toBe(ClimateMode.OFF);
			});
		});

		describe('SETPOINT_SET intent', () => {
			it.each([ClimateIntentType.SETPOINT_SET, ClimateIntentType.CLIMATE_SET])(
				'returns and persists the exact setpoints prepared by the device platform for %s',
				async (type) => {
					const heaterSetpointPropertyId = uuid();
					const coolerSetpointPropertyId = uuid();
					const heaterSetpointProperty = { id: heaterSetpointPropertyId } as any;
					const coolerSetpointProperty = { id: coolerSetpointPropertyId } as any;
					const device = createMockPrimaryClimateDevice({
						deviceCategory: DeviceCategory.THERMOSTAT,
						coolerChannel: { id: uuid() } as any,
						coolerOnProperty: { id: uuid() } as any,
						coolerSetpointProperty,
						heaterSetpointProperty,
						supportsCooling: true,
					});
					climateStateService.getClimateState.mockResolvedValue(
						createMockClimateState({
							mode: ClimateMode.AUTO,
							heatingSetpoint: 21,
							coolingSetpoint: 25,
							supportsCooling: true,
						}),
					);
					climateStateService.getPrimaryClimateDevicesInSpace.mockResolvedValue([device]);
					mockPlatform.prepareBatch.mockImplementation((updates: IDevicePropertyData[]) =>
						updates.map((update) =>
							[heaterSetpointPropertyId, coolerSetpointPropertyId].includes(update.property.id)
								? { ...update, value: 23 }
								: update,
						),
					);

					const result = await service.executeClimateIntent(mockSpaceId, {
						type,
						...(type === ClimateIntentType.CLIMATE_SET ? { mode: ClimateMode.AUTO } : {}),
						heatingSetpoint: 21,
						coolingSetpoint: 25,
					});

					expect(result).toMatchObject({ success: true, heatingSetpoint: 23, coolingSetpoint: 23 });
					expect(intentTimeseriesService.storeClimateModeChange).toHaveBeenCalledWith(
						mockSpaceId,
						ClimateMode.AUTO,
						23,
						23,
						1,
						1,
						0,
					);
				},
			);

			it.each([
				{
					label: 'heating',
					intent: { heatingSetpoint: 22.5 },
					projected: 23,
					expectedResult: { heatingSetpoint: 23, coolingSetpoint: null },
				},
				{
					label: 'cooling',
					intent: { coolingSetpoint: 24.5 },
					projected: 25,
					expectedResult: { heatingSetpoint: null, coolingSetpoint: 25 },
				},
			])('persists both shared-target projections after a one-sided $label update', async (testCase) => {
				const heaterChannel = Object.assign(new ChannelEntity(), { id: uuid() });
				const coolerChannel = Object.assign(new ChannelEntity(), { id: uuid() });
				const heaterSetpointProperty = Object.assign(new ChannelPropertyEntity(), { id: uuid() });
				const coolerSetpointProperty = Object.assign(new ChannelPropertyEntity(), { id: uuid() });
				const device = createMockPrimaryClimateDevice({
					deviceCategory: DeviceCategory.THERMOSTAT,
					heaterChannel,
					coolerChannel,
					coolerOnProperty: { id: uuid() } as any,
					coolerSetpointProperty,
					heaterSetpointProperty,
					supportsCooling: true,
				});
				climateStateService.getClimateState.mockResolvedValue(
					createMockClimateState({
						mode: ClimateMode.AUTO,
						heatingSetpoint: 21,
						coolingSetpoint: 25,
						supportsCooling: true,
					}),
				);
				climateStateService.getPrimaryClimateDevicesInSpace.mockResolvedValue([device]);
				mockPlatform.prepareBatch.mockImplementation((updates: IDevicePropertyData[]) => {
					const update = updates[0];

					return [
						{ ...update, value: testCase.projected },
						{
							device: update.device,
							channel: update.property.id === heaterSetpointProperty.id ? coolerChannel : heaterChannel,
							property:
								update.property.id === heaterSetpointProperty.id ? coolerSetpointProperty : heaterSetpointProperty,
							value: testCase.projected,
						},
					];
				});

				const result = await service.executeClimateIntent(mockSpaceId, {
					type: ClimateIntentType.SETPOINT_SET,
					...testCase.intent,
				});

				expect(result).toMatchObject({ success: true, ...testCase.expectedResult });
				expect(intentTimeseriesService.storeClimateModeChange).toHaveBeenCalledWith(
					mockSpaceId,
					ClimateMode.AUTO,
					testCase.projected,
					testCase.projected,
					1,
					1,
					0,
				);
			});

			it.each([
				{
					label: 'heating-only',
					intent: { heatingSetpoint: 22.5 },
					projected: 23,
					supportsHeating: true,
					supportsCooling: false,
					expectedHeating: 23,
					expectedCooling: 25,
				},
				{
					label: 'cooling-only',
					intent: { coolingSetpoint: 23.5 },
					projected: 24,
					supportsHeating: false,
					supportsCooling: true,
					expectedHeating: 21,
					expectedCooling: 24,
				},
			])('does not persist a role-disabled sibling after a $label update', async (testCase) => {
				const heaterChannel = Object.assign(new ChannelEntity(), { id: uuid() });
				const coolerChannel = Object.assign(new ChannelEntity(), { id: uuid() });
				const heaterSetpointProperty = Object.assign(new ChannelPropertyEntity(), { id: uuid() });
				const coolerSetpointProperty = Object.assign(new ChannelPropertyEntity(), { id: uuid() });
				const device = createMockPrimaryClimateDevice({
					deviceCategory: DeviceCategory.THERMOSTAT,
					heaterChannel,
					coolerChannel,
					coolerOnProperty: { id: uuid() } as any,
					coolerSetpointProperty,
					heaterSetpointProperty,
					supportsHeating: testCase.supportsHeating,
					supportsCooling: testCase.supportsCooling,
				});
				climateStateService.getClimateState.mockResolvedValue(
					createMockClimateState({
						mode: ClimateMode.AUTO,
						heatingSetpoint: 21,
						coolingSetpoint: 25,
						supportsCooling: true,
					}),
				);
				climateStateService.getPrimaryClimateDevicesInSpace.mockResolvedValue([device]);
				mockPlatform.prepareBatch.mockImplementation((updates: IDevicePropertyData[]) => {
					const update = updates[0];

					return [
						{ ...update, value: testCase.projected },
						{
							device: update.device,
							channel: update.property.id === heaterSetpointProperty.id ? coolerChannel : heaterChannel,
							property:
								update.property.id === heaterSetpointProperty.id ? coolerSetpointProperty : heaterSetpointProperty,
							value: testCase.projected,
						},
					];
				});

				await service.executeClimateIntent(mockSpaceId, {
					type: ClimateIntentType.SETPOINT_SET,
					...testCase.intent,
				});

				expect(intentTimeseriesService.storeClimateModeChange).toHaveBeenCalledWith(
					mockSpaceId,
					ClimateMode.AUTO,
					testCase.expectedHeating,
					testCase.expectedCooling,
					1,
					1,
					0,
				);
			});

			it('should return requested setpoint value', async () => {
				const device = createMockPrimaryClimateDevice();
				climateStateService.getPrimaryClimateDevicesInSpace.mockResolvedValue([device]);

				const intent: ClimateIntentDto = {
					type: ClimateIntentType.SETPOINT_SET,
					heatingSetpoint: 23.5,
				};

				const result = await service.executeClimateIntent(mockSpaceId, intent);

				expect(result).not.toBeNull();
				// Result should contain the setpoint that was requested
				expect(result?.heatingSetpoint).toBe(23.5);
			});

			describe('devices with their own steps', () => {
				const createStepDevice = (step: number | null, format: number[]) =>
					createMockPrimaryClimateDevice({
						heaterSetpointProperty: { id: uuid(), dataType: DataTypeType.FLOAT, step, format } as ChannelPropertyEntity,
						heaterMinSetpoint: format[0],
						heaterMaxSetpoint: format[1],
					});
				const sent = () =>
					mockPlatform.processBatch.mock.calls.flatMap(([updates]: [IDevicePropertyData[]]) =>
						updates.filter((update) => typeof update.value === 'number').map((update) => update.value),
					);

				it.each([ClimateIntentType.SETPOINT_SET, ClimateIntentType.CLIMATE_SET])(
					'sends each device the closest target it takes and reports the finest one for %s',
					async (type) => {
						climateStateService.getPrimaryClimateDevicesInSpace.mockResolvedValue([
							createStepDevice(1, [16, 30]),
							createStepDevice(0.5, [16.2, 30]),
							createStepDevice(null, [15, 30]),
						]);

						const result = await service.executeClimateIntent(mockSpaceId, { type, heatingSetpoint: 22.6 });

						expect(sent()).toEqual([23, 22.7, 22.5]);
						expect(result).toMatchObject({ success: true, heatingSetpoint: 22.7 });
					},
				);

				it.each([
					[true, 23],
					[false, 21],
				])('moves a whole-degree device with the smallest delta (increase: %s)', async (increase, expected) => {
					climateStateService.getPrimaryClimateDevicesInSpace.mockResolvedValue([createStepDevice(1, [16, 30])]);

					await service.executeClimateIntent(mockSpaceId, {
						type: ClimateIntentType.SETPOINT_DELTA,
						delta: SetpointDelta.SMALL,
						increase,
					});

					expect(sent()).toEqual([expected]);
				});
			});

			it('should clamp setpoint to device limits', async () => {
				const device = createMockPrimaryClimateDevice({
					heaterMinSetpoint: 15,
					heaterMaxSetpoint: 30,
				});
				climateStateService.getPrimaryClimateDevicesInSpace.mockResolvedValue([device]);
				climateStateService.getClimateState.mockResolvedValue(
					createMockClimateState({
						minSetpoint: 15,
						maxSetpoint: 30,
					}),
				);

				const intent: ClimateIntentDto = {
					type: ClimateIntentType.SETPOINT_SET,
					heatingSetpoint: 50.0, // Beyond max
				};

				const result = await service.executeClimateIntent(mockSpaceId, intent);

				expect(result).not.toBeNull();
				expect(result?.heatingSetpoint).toBe(30); // Clamped to max
			});
		});

		describe('CLIMATE_SET intent', () => {
			it('should preserve existing mode when only setpoint provided', async () => {
				const existingMode = ClimateMode.HEAT;
				climateStateService.getClimateState.mockResolvedValue(
					createMockClimateState({
						mode: existingMode,
						heatingSetpoint: 22.0,
					}),
				);
				const device = createMockPrimaryClimateDevice();
				climateStateService.getPrimaryClimateDevicesInSpace.mockResolvedValue([device]);

				const intent: ClimateIntentDto = {
					type: ClimateIntentType.CLIMATE_SET,
					heatingSetpoint: 24.0,
					// mode not provided
				};

				const result = await service.executeClimateIntent(mockSpaceId, intent);

				expect(result).not.toBeNull();
				expect(result?.mode).toBe(existingMode);
			});
		});
	});

	describe('undo snapshot', () => {
		const climateSnapshot = () => ({
			spaceId: mockSpaceId,
			climate: {
				devices: [
					{
						deviceId: 'device',
						properties: [
							{ kind: 'on', channelId: 'heater', propertyId: 'heater-on', value: true },
							{ kind: 'target', channelId: 'heater', propertyId: 'heating', value: 21 },
						],
					},
				],
			},
		});

		it.each([
			[
				'a mode change keeps only on states',
				{ type: ClimateIntentType.SET_MODE, mode: ClimateMode.OFF },
				['heater-on'],
			],
			[
				'a temperature change keeps only targets',
				{ type: ClimateIntentType.SETPOINT_SET, heatingSetpoint: 23 },
				['heating'],
			],
			[
				'a delta keeps only targets',
				{ type: ClimateIntentType.SETPOINT_DELTA, delta: SetpointDelta.SMALL, increase: true },
				['heating'],
			],
			[
				'a combined change keeps both',
				{ type: ClimateIntentType.CLIMATE_SET, mode: ClimateMode.HEAT, heatingSetpoint: 23 },
				['heater-on', 'heating'],
			],
			[
				'a combined mode-only change keeps on states',
				{ type: ClimateIntentType.CLIMATE_SET, mode: ClimateMode.HEAT },
				['heater-on'],
			],
		])('%s, from the devices the action changes', async (_label, intent, kept) => {
			const devices = [createMockPrimaryClimateDevice()];
			const snapshots = module.get(SpaceContextSnapshotService);
			const undo = module.get(SpaceUndoHistoryService);

			climateStateService.getPrimaryClimateDevicesInSpace.mockResolvedValue(devices);
			(snapshots.captureSnapshot as jest.Mock).mockResolvedValue(climateSnapshot());

			await service.executeClimateIntent(mockSpaceId, intent as ClimateIntentDto);

			expect(snapshots.captureSnapshot).toHaveBeenCalledWith(mockSpaceId, devices);
			const pushed = jest.mocked(undo.pushSnapshot).mock.calls[0][0];
			expect(
				pushed.climate.devices.flatMap((device) => device.properties.map((property) => property.propertyId)),
			).toEqual(kept);
		});
	});

	describe('offline device handling', () => {
		it('skips offline devices and reports them in result', async () => {
			const onlineDevice = createMockPrimaryClimateDevice({
				device: {
					id: 'online-device',
					name: 'Online Thermostat',
					category: DeviceCategory.THERMOSTAT,
					type: 'test-device',
					status: { online: true, status: ConnectionState.CONNECTED },
				} as DeviceEntity,
			});
			const offlineDevice = createMockPrimaryClimateDevice({
				device: {
					id: 'offline-device',
					name: 'Offline Thermostat',
					category: DeviceCategory.THERMOSTAT,
					type: 'test-device',
					status: { online: false, status: ConnectionState.DISCONNECTED },
				} as DeviceEntity,
			});

			climateStateService.getPrimaryClimateDevicesInSpace.mockResolvedValue([onlineDevice, offlineDevice]);

			const intent: ClimateIntentDto = {
				type: ClimateIntentType.SET_MODE,
				mode: ClimateMode.HEAT,
			};

			const result = await service.executeClimateIntent(mockSpaceId, intent);

			expect(result?.success).toBe(true);
			expect(result?.skippedOfflineDevices).toBe(1);
			expect(result?.offlineDeviceIds).toContain('offline-device');
		});

		it('returns early when all devices are offline', async () => {
			const offlineDevice = createMockPrimaryClimateDevice({
				device: {
					id: 'offline-device',
					name: 'Offline Thermostat',
					category: DeviceCategory.THERMOSTAT,
					type: 'test-device',
					status: { online: false, status: ConnectionState.DISCONNECTED },
				} as DeviceEntity,
			});

			climateStateService.getPrimaryClimateDevicesInSpace.mockResolvedValue([offlineDevice]);

			const intent: ClimateIntentDto = {
				type: ClimateIntentType.SET_MODE,
				mode: ClimateMode.HEAT,
			};

			const result = await service.executeClimateIntent(mockSpaceId, intent);

			expect(result?.success).toBe(false);
			expect(result?.affectedDevices).toBe(0);
			expect(result?.skippedOfflineDevices).toBe(1);
			expect(result?.offlineDeviceIds).toContain('offline-device');
		});

		it('treats UNKNOWN status as offline', async () => {
			const unknownStatusDevice = createMockPrimaryClimateDevice({
				device: {
					id: 'unknown-device',
					name: 'Unknown Status Thermostat',
					category: DeviceCategory.THERMOSTAT,
					type: 'test-device',
					status: { online: false, status: ConnectionState.UNKNOWN },
				} as DeviceEntity,
			});

			climateStateService.getPrimaryClimateDevicesInSpace.mockResolvedValue([unknownStatusDevice]);

			const intent: ClimateIntentDto = {
				type: ClimateIntentType.SET_MODE,
				mode: ClimateMode.HEAT,
			};

			const result = await service.executeClimateIntent(mockSpaceId, intent);

			// Device with UNKNOWN status should be treated as offline and skipped
			expect(result?.success).toBe(false);
			expect(result?.affectedDevices).toBe(0);
			expect(result?.skippedOfflineDevices).toBe(1);
			expect(result?.offlineDeviceIds).toContain('unknown-device');
		});

		it('deduplicates offline device IDs for multi-channel devices', async () => {
			// Simulate a device appearing multiple times (e.g., multi-channel)
			const deviceId = 'multi-channel-device';
			const offlineDevice1 = createMockPrimaryClimateDevice({
				device: {
					id: deviceId,
					name: 'Multi-Channel Thermostat',
					category: DeviceCategory.THERMOSTAT,
					type: 'test-device',
					status: { online: false, status: ConnectionState.DISCONNECTED },
				} as DeviceEntity,
			});
			const offlineDevice2 = createMockPrimaryClimateDevice({
				device: {
					id: deviceId,
					name: 'Multi-Channel Thermostat',
					category: DeviceCategory.THERMOSTAT,
					type: 'test-device',
					status: { online: false, status: ConnectionState.DISCONNECTED },
				} as DeviceEntity,
			});

			climateStateService.getPrimaryClimateDevicesInSpace.mockResolvedValue([offlineDevice1, offlineDevice2]);

			const intent: ClimateIntentDto = {
				type: ClimateIntentType.SET_MODE,
				mode: ClimateMode.HEAT,
			};

			const result = await service.executeClimateIntent(mockSpaceId, intent);

			// Should only count the device once, not twice
			expect(result?.skippedOfflineDevices).toBe(1);
			expect(result?.offlineDeviceIds).toHaveLength(1);
			expect(result?.offlineDeviceIds).toContain(deviceId);
		});
	});

	afterEach(async () => {
		const moduleToClose = module;
		module = undefined;
		await moduleToClose?.close();
	});
});
