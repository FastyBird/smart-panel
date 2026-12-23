import { performance } from 'node:perf_hooks';
import { v4 as uuid } from 'uuid';

import { Test, TestingModule } from '@nestjs/testing';

import { ConfigService } from '../../../modules/config/services/config.service';
import { PropertyCategory } from '../../../modules/devices/devices.constants';
import { PropertyValueState } from '../../../modules/devices/models/property-value-state.model';
import { HTTP_COMMAND_TIMEOUT_MS } from '../../../modules/devices/platforms/http-device.platform';
import {
	HomeAssistantChannelEntity,
	HomeAssistantChannelPropertyEntity,
	HomeAssistantDeviceEntity,
} from '../entities/devices-home-assistant.entity';
import { MapperService } from '../mappers/mapper.service';
import { HomeAssistantConfigModel } from '../models/config.model';
import { HaSupervisorService } from '../services/ha-supervisor.service';

import { HomeAssistantDevicePlatform } from './home-assistant.device.platform';

describe('HomeAssistantDevicePlatform', () => {
	let module: TestingModule | undefined;
	let platform: HomeAssistantDevicePlatform;
	let mapperService: MapperService;
	let sendCommandMock: jest.SpiedFunction<any>;

	beforeEach(async () => {
		module = await Test.createTestingModule({
			providers: [
				HomeAssistantDevicePlatform,
				{
					provide: MapperService,
					useValue: {
						mapToHA: jest.fn((device: HomeAssistantDeviceEntity, values: Map<string, unknown>) => {
							return [
								{
									domain: 'light',
									state: 'on',
									service: 'turn_on',
									entityId: 'light.kitchen_led',
									properties: Array.from(values.keys(), (id) => ({ id })),
								},
							];
						}),
					},
				},
				{
					provide: ConfigService,
					useValue: {
						getPluginConfig: jest.fn(() => {
							return { hostname: 'localhost' } as HomeAssistantConfigModel;
						}),
					},
				},
				{
					provide: HaSupervisorService,
					useValue: {
						isInSupervisorMode: () => false,
						getSupervisorToken: () => null,
						getSupervisorApiUrl: () => '',
						getSupervisorWsUrl: () => '',
					},
				},
			],
		}).compile();

		platform = module.get(HomeAssistantDevicePlatform);
		mapperService = module.get<MapperService>(MapperService);

		// Mock the sendCommand method
		sendCommandMock = jest.spyOn(platform as any, 'sendCommand').mockResolvedValue({});
	});

	afterEach(async () => {
		const moduleToClose = module;
		module = undefined;
		await moduleToClose?.close();
		jest.clearAllMocks();
	});

	it('should be defined', () => {
		expect(platform).toBeDefined();
		expect(mapperService).toBeDefined();
	});

	it('should return true on successful update', async () => {
		const device = new HomeAssistantDeviceEntity();
		device.id = uuid().toString();

		const channel = new HomeAssistantChannelEntity();
		channel.id = uuid().toString();
		channel.properties = [];

		const property = new HomeAssistantChannelPropertyEntity();
		property.id = uuid().toString();
		property.category = PropertyCategory.BRIGHTNESS;
		property.haEntityId = 'light.kitchen_led';
		property.haAttribute = 'brightness';
		property.value = new PropertyValueState(100);

		channel.properties.push(property);

		const result = await platform.process({ device, channel, property, value: 75 });

		expect(result).toBe(true);
		expect(sendCommandMock).toHaveBeenCalled();
	});

	it('should return false for invalid device', async () => {
		const result = await platform.process({
			device: {} as HomeAssistantDeviceEntity,
			channel: {} as HomeAssistantChannelEntity,
			property: {} as HomeAssistantChannelPropertyEntity,
			value: true,
		});

		expect(result).toBe(false);
	});

	it('should handle failure in sendCommand', async () => {
		sendCommandMock.mockResolvedValueOnce(false);

		const device = new HomeAssistantDeviceEntity();
		device.id = uuid().toString();

		const channel = new HomeAssistantChannelEntity();
		channel.id = uuid().toString();
		channel.properties = [];

		const property = new HomeAssistantChannelPropertyEntity();
		property.id = uuid().toString();
		property.category = PropertyCategory.ON;
		property.haEntityId = 'light.kitchen_led';
		property.haAttribute = 'on';
		property.value = new PropertyValueState(true);

		channel.properties.push(property);

		jest.spyOn(mapperService, 'mapToHA').mockResolvedValue([]);

		const result = await platform.process({ device, channel, property, value: false });

		expect(result).toBe(false);
	});

	describe('batches', () => {
		const device = Object.assign(new HomeAssistantDeviceEntity(), { id: uuid().toString() });
		const channel = Object.assign(new HomeAssistantChannelEntity(), { id: uuid().toString() });
		const first = Object.assign(new HomeAssistantChannelPropertyEntity(), { id: uuid().toString() });
		const second = Object.assign(new HomeAssistantChannelPropertyEntity(), { id: uuid().toString() });
		const updates = [
			{ device, channel, property: first, value: true },
			{ device, channel, property: second, value: 50 },
		];
		const serviceCall = (property: HomeAssistantChannelPropertyEntity) => ({
			domain: 'light',
			state: 'on',
			service: 'turn_on',
			entityId: 'light.kitchen_led',
			properties: [property],
		});

		it('should report failure when a property has no Home Assistant form and was not sent', async () => {
			jest.spyOn(mapperService, 'mapToHA').mockResolvedValue([serviceCall(first)]);

			await expect(platform.processBatch(updates)).resolves.toBe(false);

			expect(sendCommandMock).toHaveBeenCalledTimes(1);
		});

		it('should not start another service call after the time of one command is used up', async () => {
			jest.spyOn(mapperService, 'mapToHA').mockResolvedValue([serviceCall(first), serviceCall(second)]);

			const now = jest.spyOn(performance, 'now');
			const startedAt = performance.now();

			sendCommandMock.mockImplementation(() => {
				now.mockReturnValue(startedAt + HTTP_COMMAND_TIMEOUT_MS + 1_000);

				return Promise.resolve(false);
			});

			try {
				await expect(platform.processBatch(updates)).resolves.toBe(false);
			} finally {
				now.mockRestore();
			}

			expect(sendCommandMock).toHaveBeenCalledTimes(1);
		});
	});
});
