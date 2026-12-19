/*
eslint-disable @typescript-eslint/unbound-method
*/
/*
Reason: The mocking and test setup requires dynamic assignment and
handling of Jest mocks, which ESLint rules flag unnecessarily.
*/
import { Expose, Transform } from 'class-transformer';
import { IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { FastifyRequest as Request, FastifyReply as Response } from 'fastify';
import { v4 as uuid } from 'uuid';

import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';

import { toInstance } from '../../../common/utils/transform.utils';
import { ConnectionState, HomeMode } from '../../displays/displays.constants';
import { DisplayEntity } from '../../displays/entities/displays.entity';
import { DASHBOARD_MODULE_PREFIX } from '../dashboard.constants';
import { DashboardNotFoundException, DashboardRevisionConflictException } from '../dashboard.exceptions';
import { CreatePageDto } from '../dto/create-page.dto';
import { UpdatePageDto } from '../dto/update-page.dto';
import { PageEntity } from '../entities/dashboard.entity';
import { DataSourcesTypeMapperService } from '../services/data-source-type-mapper.service';
import { PagesBulkService } from '../services/pages-bulk.service';
import { PagesTypeMapperService } from '../services/pages-type-mapper.service';
import { PagesService } from '../services/pages.service';
import { TilesTypeMapperService } from '../services/tiles-type-mapper.service';

import { PagesController } from './pages.controller';

class CreateMockPageDto extends CreatePageDto {
	@Expose({ name: 'mock_value' })
	@IsNotEmpty({ message: '[{"field":"title","reason":"Mock value must be a non-empty string."}]' })
	@IsString({ message: '[{"field":"title","reason":"Mock value must be a non-empty string."}]' })
	mockValue: string;
}

class UpdateMockPageDto extends UpdatePageDto {
	@Expose({ name: 'mock_value' })
	@IsOptional()
	@IsNotEmpty({ message: '[{"field":"title","reason":"Mock value must be a non-empty string."}]' })
	@IsString({ message: '[{"field":"title","reason":"Mock value must be a non-empty string."}]' })
	mockValue?: string;
}

class MockPageEntity extends PageEntity {
	@Expose({ name: 'mock_value' })
	@IsString()
	@Transform(({ obj }: { obj: { mock_value?: string; mockValue?: string } }) => obj.mock_value || obj.mockValue, {
		toClassOnly: true,
	})
	mockValue: string;

	@Expose()
	get type(): string {
		return 'mock';
	}
}

describe('PagesController', () => {
	let module: TestingModule | undefined;
	let controller: PagesController;
	let service: PagesService;
	let pageMapper: PagesTypeMapperService;
	let tileMapper: TilesTypeMapperService;
	let dataSourceMapper: DataSourcesTypeMapperService;

	const mockDisplay: DisplayEntity = {
		id: uuid().toString(),
		macAddress: 'AA:BB:CC:DD:EE:FF',
		name: 'Test Display',
		version: '1.0.0',
		build: 'test',
		screenWidth: 1280,
		screenHeight: 720,
		pixelRatio: 2,
		unitSize: 120,
		rows: 6,
		cols: 4,
		darkMode: false,
		brightness: 100,
		screenLockDuration: 30,
		screenSaver: true,
		screenPowerOff: false,
		doorbellOverlay: true,
		audioOutputSupported: false,
		audioInputSupported: false,
		speaker: false,
		speakerVolume: 50,
		microphone: false,
		microphoneVolume: 50,
		registeredFromIp: null,
		currentIpAddress: null,
		online: false,
		spaceId: null,
		numberFormat: null,
		temperatureUnit: null,
		windSpeedUnit: null,
		pressureUnit: null,
		precipitationUnit: null,
		distanceUnit: null,
		weatherLocationId: null,
		space: null,
		homeMode: HomeMode.AUTO_SPACE,
		homePageId: null,
		homePage: null,
		status: ConnectionState.UNKNOWN,
		createdAt: new Date(),
		updatedAt: undefined,
	};

	const mockPageOne: MockPageEntity = {
		id: uuid().toString(),
		type: 'mock',
		title: 'Mock page one',
		order: 0,
		revision: 1,
		showTopBar: false,
		dataSource: [],
		displays: [mockDisplay],
		createdAt: new Date(),
		updatedAt: new Date(),
		mockValue: 'Some mock value',
	};

	beforeEach(async () => {
		module = await Test.createTestingModule({
			controllers: [PagesController],
			providers: [
				{
					provide: PagesTypeMapperService,
					useValue: {
						registerMapping: jest.fn(() => {}),
						getMapping: jest.fn(() => {}),
					},
				},
				{
					provide: TilesTypeMapperService,
					useValue: {
						registerMapping: jest.fn(() => {}),
						getMapping: jest.fn(() => {}),
					},
				},
				{
					provide: DataSourcesTypeMapperService,
					useValue: {
						registerMapping: jest.fn(() => {}),
						getMapping: jest.fn(() => {}),
					},
				},
				{
					provide: PagesService,
					useValue: {
						findAll: jest.fn().mockResolvedValue([toInstance(MockPageEntity, mockPageOne)]),
						findOne: jest.fn().mockResolvedValue(toInstance(MockPageEntity, mockPageOne)),
						create: jest.fn().mockResolvedValue(toInstance(MockPageEntity, mockPageOne)),
						update: jest.fn().mockResolvedValue(toInstance(MockPageEntity, mockPageOne)),
						checkRevision: jest.fn().mockResolvedValue(undefined),
						reorder: jest.fn().mockResolvedValue([toInstance(MockPageEntity, mockPageOne)]),
						remove: jest.fn().mockResolvedValue(undefined),
					},
				},
				{
					provide: PagesBulkService,
					useValue: {
						remove: jest.fn().mockResolvedValue({ succeeded: [], failed: [] }),
					},
				},
			],
		}).compile();

		controller = module.get<PagesController>(PagesController);
		service = module.get<PagesService>(PagesService);
		pageMapper = module.get<PagesTypeMapperService>(PagesTypeMapperService);
		tileMapper = module.get<TilesTypeMapperService>(TilesTypeMapperService);
		dataSourceMapper = module.get<DataSourcesTypeMapperService>(DataSourcesTypeMapperService);
	});

	afterEach(async () => {
		const moduleToClose = module;
		module = undefined;
		await moduleToClose?.close();
		jest.clearAllMocks();
	});

	it('should be defined', () => {
		expect(controller).toBeDefined();
		expect(service).toBeDefined();
		expect(pageMapper).toBeDefined();
		expect(tileMapper).toBeDefined();
		expect(dataSourceMapper).toBeDefined();
	});

	describe('Pages', () => {
		it('should return all pages', async () => {
			const result = await controller.findAll();

			expect(result.data).toEqual([toInstance(MockPageEntity, mockPageOne)]);
			expect(service.findAll).toHaveBeenCalled();
		});

		it('should return a single page', async () => {
			const result = await controller.findOne(mockPageOne.id);

			expect(result.data).toEqual(toInstance(MockPageEntity, mockPageOne));
			expect(service.findOne).toHaveBeenCalledWith(mockPageOne.id);
		});

		it('should create a new page', async () => {
			const createDto: CreateMockPageDto = {
				type: 'tiles',
				title: 'New Page',
				order: 0,
				mockValue: 'New mock value',
			};

			jest.spyOn(pageMapper, 'getMapping').mockReturnValue({
				type: 'tiles',
				class: MockPageEntity,
				createDto: CreateMockPageDto,
				updateDto: UpdateMockPageDto,
			});

			const mockRequest = {
				url: '/api/v1/dashboard/pages',
				protocol: 'http',
				hostname: 'localhost',
				headers: { host: 'localhost:3000' },
				socket: { localPort: 3000 },
			} as unknown as Request;

			const mockResponse = {
				header: jest.fn().mockReturnThis(),
			} as unknown as Response;

			const result = await controller.create({ data: createDto }, mockResponse, mockRequest);

			expect(result.data).toEqual(toInstance(MockPageEntity, mockPageOne));
			expect(service.create).toHaveBeenCalledWith(createDto);
			expect(mockResponse.header).toHaveBeenCalledWith(
				'Location',
				expect.stringContaining(`/api/v1/${DASHBOARD_MODULE_PREFIX}/pages/${mockPageOne.id}`),
			);
		});

		it('should update a page', async () => {
			const updateDto: UpdateMockPageDto = {
				type: 'tiles',
				title: 'Updated Page',
			};

			jest.spyOn(pageMapper, 'getMapping').mockReturnValue({
				type: 'tiles',
				class: MockPageEntity,
				createDto: CreateMockPageDto,
				updateDto: UpdateMockPageDto,
			});

			const result = await controller.update(mockPageOne.id, { data: updateDto });

			expect(result.data).toEqual(toInstance(MockPageEntity, mockPageOne));
			expect(service.update).toHaveBeenCalledWith(mockPageOne.id, updateDto, { expectedRevision: undefined });
		});

		it('passes the If-Match revision to the update', async () => {
			jest.spyOn(pageMapper, 'getMapping').mockReturnValue({
				type: 'tiles',
				class: MockPageEntity,
				createDto: CreateMockPageDto,
				updateDto: UpdateMockPageDto,
			});

			await controller.update(mockPageOne.id, { data: { type: 'tiles', title: 'Updated Page' } }, {
				headers: { 'if-match': 'W/"4"' },
			} as unknown as Request);

			expect(service.update).toHaveBeenCalledWith(mockPageOne.id, expect.anything(), { expectedRevision: 4 });
		});

		it('rejects an If-Match that does not name one revision', async () => {
			await expect(
				controller.update(mockPageOne.id, { data: { type: 'tiles' } }, {
					headers: { 'if-match': '"1", "2"' },
				} as unknown as Request),
			).rejects.toBeInstanceOf(BadRequestException);

			expect(service.update).not.toHaveBeenCalled();
		});

		it('answers a stale update with 409', async () => {
			jest.spyOn(pageMapper, 'getMapping').mockReturnValue({
				type: 'tiles',
				class: MockPageEntity,
				createDto: CreateMockPageDto,
				updateDto: UpdateMockPageDto,
			});
			jest.spyOn(service, 'update').mockRejectedValueOnce(new DashboardRevisionConflictException('changed'));

			await expect(
				controller.update(mockPageOne.id, { data: { type: 'tiles', title: 'Updated Page' } }, {
					headers: { 'if-match': '"1"' },
				} as unknown as Request),
			).rejects.toBeInstanceOf(ConflictException);
		});

		it('reorders pages and answers a stale or missing page with 409 or 404', async () => {
			const items = [{ id: mockPageOne.id, order: 2, revision: 1 }];

			const result = await controller.reorder({ data: { items } });

			expect(service.reorder).toHaveBeenCalledWith(items);
			expect(result.data).toEqual([toInstance(MockPageEntity, mockPageOne)]);

			jest.spyOn(service, 'reorder').mockRejectedValueOnce(new DashboardRevisionConflictException('changed'));

			await expect(controller.reorder({ data: { items } })).rejects.toBeInstanceOf(ConflictException);

			jest.spyOn(service, 'reorder').mockRejectedValueOnce(new DashboardNotFoundException('missing'));

			await expect(controller.reorder({ data: { items } })).rejects.toBeInstanceOf(NotFoundException);
		});

		it('should delete a page', async () => {
			const result = await controller.remove(mockPageOne.id);

			expect(result).toBeUndefined();
			expect(service.remove).toHaveBeenCalledWith(mockPageOne.id);
		});
	});
});
