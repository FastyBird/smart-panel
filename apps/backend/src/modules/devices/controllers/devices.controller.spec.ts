/*
eslint-disable @typescript-eslint/unbound-method
*/
/*
Reason: The mocking and test setup requires dynamic assignment and
handling of Jest mocks, which ESLint rules flag unnecessarily.
*/
import { FastifyRequest as Request, FastifyReply as Response } from 'fastify';
import { v4 as uuid } from 'uuid';

import { UnprocessableEntityException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';

import { toInstance } from '../../../common/utils/transform.utils';
import { DEVICES_MODULE_PREFIX } from '../devices.constants';
import { ConnectionState, DeviceCategory, DeviceHiddenFilter } from '../devices.constants';
import { DevicesNotAllowedException, DevicesValidationException } from '../devices.exceptions';
import { CreateDeviceDto } from '../dto/create-device.dto';
import { UpdateDeviceDto } from '../dto/update-device.dto';
import { DeviceEntity } from '../entities/devices.entity';
import { DeviceValidationService } from '../services/device-validation.service';
import { DeviceZonesService } from '../services/device-zones.service';
import { DevicesBulkService } from '../services/devices-bulk.service';
import { DevicesTypeMapperService } from '../services/devices-type-mapper.service';
import { DevicesService } from '../services/devices.service';

import { DevicesController } from './devices.controller';

describe('DevicesController', () => {
	let module: TestingModule | undefined;
	let controller: DevicesController;
	let service: DevicesService;
	let deviceZonesService: DeviceZonesService;
	let bulkService: DevicesBulkService;
	let mapper: DevicesTypeMapperService;

	const mockDevice = {
		id: uuid().toString(),
		type: 'mock',
		category: DeviceCategory.GENERIC,
		identifier: null,
		name: 'Test Device',
		description: null,
		enabled: true,
		hidden: false,
		roomId: null,
		room: null,
		deviceZones: [],
		status: {
			online: false,
			status: ConnectionState.UNKNOWN,
		},
		createdAt: new Date(),
		updatedAt: new Date(),
		controls: [],
		channels: [],
	};

	beforeEach(async () => {
		module = await Test.createTestingModule({
			controllers: [DevicesController],
			providers: [
				{
					provide: DevicesTypeMapperService,
					useValue: {
						registerMapping: jest.fn(() => {}),
						getMapping: jest.fn(() => {}),
					},
				},
				{
					provide: DevicesService,
					useValue: {
						findAll: jest.fn().mockResolvedValue([toInstance(DeviceEntity, mockDevice)]),
						findOne: jest.fn().mockResolvedValue(toInstance(DeviceEntity, mockDevice)),
						create: jest.fn().mockResolvedValue(toInstance(DeviceEntity, mockDevice)),
						update: jest.fn().mockResolvedValue(toInstance(DeviceEntity, mockDevice)),
						remove: jest.fn().mockResolvedValue(undefined),
					},
				},
				{
					provide: DeviceValidationService,
					useValue: {
						validateAllDevices: jest.fn().mockResolvedValue({
							summary: {
								totalDevices: 0,
								validDevices: 0,
								invalidDevices: 0,
								totalIssues: 0,
								errorCount: 0,
								warningCount: 0,
							},
							devices: [],
						}),
						validateDeviceById: jest.fn().mockResolvedValue(null),
					},
				},
				{
					provide: DeviceZonesService,
					useValue: {
						addDeviceToZone: jest.fn().mockResolvedValue({}),
						removeDeviceFromZone: jest.fn().mockResolvedValue(undefined),
						getDeviceZones: jest.fn().mockResolvedValue([]),
					},
				},
				{
					provide: DevicesBulkService,
					useValue: {
						remove: jest.fn().mockResolvedValue({ succeeded: [], failed: [] }),
						setEnabled: jest.fn().mockResolvedValue({ succeeded: [], failed: [] }),
					},
				},
			],
		}).compile();

		controller = module.get<DevicesController>(DevicesController);
		service = module.get<DevicesService>(DevicesService);
		deviceZonesService = module.get<DeviceZonesService>(DeviceZonesService);
		bulkService = module.get<DevicesBulkService>(DevicesBulkService);
		mapper = module.get<DevicesTypeMapperService>(DevicesTypeMapperService);
	});

	it('should be defined', () => {
		expect(controller).toBeDefined();
		expect(service).toBeDefined();
		expect(mapper).toBeDefined();
	});

	describe('Devices', () => {
		// An omitted filter means "what a user should see". A client that predates the flag — the panel
		// sends no query at all — would otherwise be handed the physical sources a virtual device has
		// replaced, and render them next to their replacements.
		it('should return only visible devices when no filter is given', async () => {
			const result = await controller.findAll({});

			expect(result.data).toEqual([toInstance(DeviceEntity, mockDevice)]);
			expect(service.findAll).toHaveBeenCalledWith(undefined, DeviceHiddenFilter.FALSE);
		});

		it('should forward the hidden filter to the service', async () => {
			const result = await controller.findAll({ hidden: DeviceHiddenFilter.FALSE });

			expect(result.data).toEqual([toInstance(DeviceEntity, mockDevice)]);
			expect(service.findAll).toHaveBeenCalledWith(undefined, DeviceHiddenFilter.FALSE);
		});

		it('should return every device only when `all` is asked for explicitly', async () => {
			const result = await controller.findAll({ hidden: DeviceHiddenFilter.ALL });

			expect(result.data).toEqual([toInstance(DeviceEntity, mockDevice)]);
			expect(service.findAll).toHaveBeenCalledWith(undefined, DeviceHiddenFilter.ALL);
		});

		it('should return a single device', async () => {
			const result = await controller.findOne(mockDevice.id);

			expect(result.data).toEqual(toInstance(DeviceEntity, mockDevice));
			expect(service.findOne).toHaveBeenCalledWith(mockDevice.id);
		});

		it('should create a new device', async () => {
			const createDto: CreateDeviceDto = {
				type: 'mock',
				category: DeviceCategory.GENERIC,
				name: 'New Device',
			};

			jest.spyOn(mapper, 'getMapping').mockReturnValue({
				type: 'mock',
				class: DeviceEntity,
				createDto: CreateDeviceDto,
				updateDto: UpdateDeviceDto,
			});

			const mockRequest = {
				url: '/api/v1/devices',
				protocol: 'http',
				hostname: 'localhost',
				headers: { host: 'localhost:3000' },
				socket: { localPort: 3000 },
			} as unknown as Request;

			const mockResponse = {
				header: jest.fn().mockReturnThis(),
			} as unknown as Response;

			const result = await controller.create({ data: createDto }, mockResponse, mockRequest);

			expect(result.data).toEqual(toInstance(DeviceEntity, mockDevice));
			expect(service.create).toHaveBeenCalledWith(createDto);
			expect(mockResponse.header).toHaveBeenCalledWith(
				'Location',
				expect.stringContaining(`/api/v1/${DEVICES_MODULE_PREFIX}/devices/${mockDevice.id}`),
			);
		});

		it('should update a device', async () => {
			const updateDto: UpdateDeviceDto = {
				type: 'mock',
				name: 'Updated Device',
			};

			jest.spyOn(mapper, 'getMapping').mockReturnValue({
				type: 'mock',
				class: DeviceEntity,
				createDto: CreateDeviceDto,
				updateDto: UpdateDeviceDto,
			});

			const result = await controller.update(mockDevice.id, { data: updateDto });

			expect(result.data).toEqual(toInstance(DeviceEntity, mockDevice));
			expect(service.update).toHaveBeenCalledWith(mockDevice.id, updateDto);
		});

		// The service refuses a room/zone change on a hidden device (see assertPlacementChangeAllowed in
		// DevicesService). That refusal is a policy decision, not a transient failure — it has to reach
		// the client with its reason rather than collapsing into this endpoint's generic
		// "Please try again later" 422, which would invite a retry that can never succeed.
		it('surfaces a refused placement change with its reason', async () => {
			jest.spyOn(mapper, 'getMapping').mockReturnValue({
				type: 'mock',
				class: DeviceEntity,
				createDto: CreateDeviceDto,
				updateDto: UpdateDeviceDto,
			});

			jest
				.spyOn(service, 'update')
				.mockRejectedValue(new DevicesNotAllowedException('Device is hidden and its room can not be changed.'));

			const result = controller.update(mockDevice.id, { data: { type: 'mock', room_id: uuid().toString() } });

			await expect(result).rejects.toBeInstanceOf(UnprocessableEntityException);
			await expect(result).rejects.toThrow('Device is hidden and its room can not be changed.');
		});

		// Same refusal, reached through the zone-membership endpoints instead of a PATCH. Pinned per
		// endpoint because they map errors separately: `addDeviceToZone` has its own catch that knew
		// nothing about this exception, and `removeDeviceFromZone` had no catch at all — in both cases
		// the refusal would have escaped as a 500 rather than a 422 anyone could act on.
		it('surfaces a refused zone addition with its reason', async () => {
			jest
				.spyOn(deviceZonesService, 'addDeviceToZone')
				.mockRejectedValue(new DevicesNotAllowedException('Device is hidden and its zones can not be changed.'));

			const result = controller.addDeviceToZone(mockDevice.id, uuid().toString());

			await expect(result).rejects.toBeInstanceOf(UnprocessableEntityException);
			await expect(result).rejects.toThrow('Device is hidden and its zones can not be changed.');
		});

		it('surfaces a refused zone removal with its reason', async () => {
			jest
				.spyOn(deviceZonesService, 'removeDeviceFromZone')
				.mockRejectedValue(new DevicesNotAllowedException('Device is hidden and its zones can not be changed.'));

			const result = controller.removeDeviceFromZone(mockDevice.id, uuid().toString());

			await expect(result).rejects.toBeInstanceOf(UnprocessableEntityException);
			await expect(result).rejects.toThrow('Device is hidden and its zones can not be changed.');
		});

		it('should delete a device', async () => {
			const result = await controller.remove(mockDevice.id);

			expect(result).toBeUndefined();
			expect(service.remove).toHaveBeenCalledWith(mockDevice.id);
		});

		// A thermostat that still reserves actuators is refused by a persistence guard; the refusal
		// must reach the admin as a 422 with its reason rather than a generic 500.
		it('surfaces a refused deletion with its reason', async () => {
			jest
				.spyOn(service, 'remove')
				.mockRejectedValue(new DevicesValidationException('Thermostat actuator is reserved: request release.'));

			const result = controller.remove(mockDevice.id);

			await expect(result).rejects.toBeInstanceOf(UnprocessableEntityException);
			await expect(result).rejects.toThrow('Thermostat actuator is reserved: request release.');
		});

		it('rethrows an unexpected deletion failure unchanged', async () => {
			const failure = new Error('disk full');

			jest.spyOn(service, 'remove').mockRejectedValue(failure);

			await expect(controller.remove(mockDevice.id)).rejects.toBe(failure);
		});
	});

	describe('Bulk', () => {
		it('hands the whole selection to the bulk service in one call', async () => {
			const ids = [uuid().toString(), uuid().toString(), uuid().toString()];

			jest.spyOn(bulkService, 'remove').mockResolvedValue({ succeeded: ids, failed: [] });

			const result = await controller.bulkRemove({ data: { ids } });

			expect(bulkService.remove).toHaveBeenCalledTimes(1);
			expect(bulkService.remove).toHaveBeenCalledWith(ids);
			expect(result.data.succeeded).toEqual(ids);
		});

		// A device the backend refused belongs in the response, not in an
		// exception: the rest of the selection went through and the caller has to
		// be able to say so.
		it('reports refusals in the response rather than throwing', async () => {
			const ids = [uuid().toString(), uuid().toString()];

			jest.spyOn(bulkService, 'remove').mockResolvedValue({
				succeeded: [ids[0]],
				failed: [{ id: ids[1], reason: 'Device is hidden' }],
			});

			const result = await controller.bulkRemove({ data: { ids } });

			expect(result.data.succeeded).toEqual([ids[0]]);
			expect(result.data.failed).toEqual([{ id: ids[1], reason: 'Device is hidden' }]);
		});

		it('passes the requested enabled state through', async () => {
			const ids = [uuid().toString()];

			jest.spyOn(bulkService, 'setEnabled').mockResolvedValue({ succeeded: ids, failed: [] });

			await controller.bulkUpdate({ data: { ids, enabled: false } });

			expect(bulkService.setEnabled).toHaveBeenCalledWith(ids, false);
		});
	});

	afterEach(async () => {
		const moduleToClose = module;
		module = undefined;
		await moduleToClose?.close();
	});
});
