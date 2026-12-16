/*
eslint-disable @typescript-eslint/unbound-method, @typescript-eslint/no-unsafe-member-access,
@typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-return
*/
/*
Reason: The mocking and test setup requires dynamic assignment and
handling of Jest mocks, which ESLint rules flag unnecessarily.
*/
import { Expose, Transform } from 'class-transformer';
import { IsNotEmpty, IsOptional, IsString, useContainer } from 'class-validator';
import { EntityManager, DataSource as OrmDataSource, Repository } from 'typeorm';
import { v4 as uuid } from 'uuid';

import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';

import { toInstance } from '../../../common/utils/transform.utils';
import { ConnectionState, HomeMode } from '../../displays/displays.constants';
import { DisplayEntity } from '../../displays/entities/displays.entity';
import { DisplaysService } from '../../displays/services/displays.service';
import { DisplayExistsConstraint } from '../../displays/validators/display-exists-constraint.validator';
import { EventType } from '../dashboard.constants';
import {
	DashboardException,
	DashboardNotFoundException,
	DashboardRevisionConflictException,
} from '../dashboard.exceptions';
import { CreatePageDto } from '../dto/create-page.dto';
import { UpdatePageDto } from '../dto/update-page.dto';
import { PageEntity } from '../entities/dashboard.entity';

import { DataSourcesTypeMapperService } from './data-source-type-mapper.service';
import { DataSourcesService } from './data-sources.service';
import { PageCreateBuilderRegistryService } from './page-create-builder-registry.service';
import { PageRelationsLoaderRegistryService } from './page-relations-loader-registry.service';
import { PagesTypeMapperService } from './pages-type-mapper.service';
import { PagesService } from './pages.service';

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

describe('PagesService', () => {
	let module: TestingModule | undefined;
	let service: PagesService;
	let repository: Repository<PageEntity>;
	let mapper: PagesTypeMapperService;
	let eventEmitter: EventEmitter2;
	let dataSource: OrmDataSource;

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
		displays: [toInstance(DisplayEntity, mockDisplay)],
		createdAt: new Date(),
		updatedAt: new Date(),
		mockValue: 'Some mock value',
	};

	const mockPageTwo: MockPageEntity = {
		id: uuid().toString(),
		type: 'mock',
		title: 'Mock page two',
		order: 0,
		revision: 1,
		showTopBar: false,
		dataSource: [],
		displays: [toInstance(DisplayEntity, mockDisplay)],
		createdAt: new Date(),
		updatedAt: new Date(),
		mockValue: 'Other mock value',
	};

	const mockDisplaysService = {
		findAll: jest.fn().mockResolvedValue([toInstance(DisplayEntity, mockDisplay)]),
		findOne: jest.fn().mockResolvedValue(toInstance(DisplayEntity, mockDisplay)),
		findByMacAddress: jest.fn().mockResolvedValue(toInstance(DisplayEntity, mockDisplay)),
		getOneOrThrow: jest.fn().mockResolvedValue(toInstance(DisplayEntity, mockDisplay)),
	};

	const mockManager: jest.Mocked<Partial<EntityManager>> = {
		findOneOrFail: jest.fn(),
		findOne: jest.fn(),
		find: jest.fn(),
		remove: jest.fn(),
		update: jest.fn(),
		getRepository: jest.fn(),
	};

	beforeEach(async () => {
		const mockRepository = () => ({
			find: jest.fn(),
			findOne: jest.fn(),
			create: jest.fn(),
			save: jest.fn(),
			remove: jest.fn(),
			delete: jest.fn(),
			createQueryBuilder: jest.fn(() => ({
				where: jest.fn().mockReturnThis(),
				andWhere: jest.fn().mockReturnThis(),
				getMany: jest.fn(),
				getOne: jest.fn(),
			})),
		});

		module = await Test.createTestingModule({
			providers: [
				PagesService,
				DisplayExistsConstraint,
				{ provide: getRepositoryToken(PageEntity), useFactory: mockRepository },
				{
					provide: DataSourcesService,
					useValue: {
						findAll: jest.fn().mockResolvedValue([]),
					},
				},
				{
					provide: PagesTypeMapperService,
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
					provide: PageRelationsLoaderRegistryService,
					useValue: {
						getLoaders: jest.fn().mockReturnValue([]),
					},
				},
				{
					provide: PageCreateBuilderRegistryService,
					useValue: {
						getBuilders: jest.fn().mockReturnValue([]),
					},
				},
				{
					provide: DisplaysService,
					useValue: mockDisplaysService,
				},
				{
					provide: EventEmitter2,
					useValue: {
						emit: jest.fn(() => {}),
					},
				},
				{
					provide: OrmDataSource,
					useValue: {
						getRepository: jest.fn(() => {}),
						manager: mockManager,
						transaction: jest.fn(async (cb: (m: any) => any) => await cb(mockManager)),
					},
				},
			],
		}).compile();

		useContainer(module, { fallbackOnErrors: true });

		service = module.get<PagesService>(PagesService);
		repository = module.get<Repository<PageEntity>>(getRepositoryToken(PageEntity));
		mapper = module.get<PagesTypeMapperService>(PagesTypeMapperService);
		eventEmitter = module.get<EventEmitter2>(EventEmitter2);
		dataSource = module.get<OrmDataSource>(OrmDataSource);
	});

	afterEach(async () => {
		const moduleToClose = module;
		module = undefined;
		await moduleToClose?.close();
		jest.clearAllMocks();
	});

	it('should be defined', () => {
		expect(service).toBeDefined();
		expect(repository).toBeDefined();
		expect(mapper).toBeDefined();
		expect(eventEmitter).toBeDefined();
		expect(dataSource).toBeDefined();
	});

	describe('findAll', () => {
		it('should return all pages', async () => {
			const mockPages: PageEntity[] = [mockPageOne];

			jest.spyOn(repository, 'find').mockResolvedValue(mockPages.map((entity) => toInstance(MockPageEntity, entity)));

			const result = await service.findAll();

			expect(result).toEqual(mockPages.map((entity) => toInstance(MockPageEntity, entity)));
			expect(repository.find).toHaveBeenCalled();
		});
	});

	describe('findOne', () => {
		it('should return a page by ID', async () => {
			const queryBuilderMock: any = {
				leftJoinAndSelect: jest.fn().mockReturnThis(),
				where: jest.fn().mockReturnThis(),
				getOne: jest
					.fn()
					.mockResolvedValue(
						toInstance(MockPageEntity, { ...mockPageOne, displays: [toInstance(DisplayEntity, mockDisplay)] }),
					),
			};

			jest.spyOn(repository, 'createQueryBuilder').mockReturnValue(queryBuilderMock);

			const result = await service.findOne(mockPageOne.id);

			expect(result).toEqual(toInstance(MockPageEntity, mockPageOne));
			expect(queryBuilderMock.where).toHaveBeenCalledWith('page.id = :id', { id: mockPageOne.id });
		});

		it('should return null if page not found', async () => {
			const id = uuid().toString();

			const queryBuilderMock: any = {
				leftJoinAndSelect: jest.fn().mockReturnThis(),
				where: jest.fn().mockReturnThis(),
				getOne: jest.fn().mockResolvedValue(null),
			};

			jest.spyOn(repository, 'createQueryBuilder').mockReturnValue(queryBuilderMock);

			const result = await service.findOne(id);

			expect(result).toBeNull();
		});
	});

	describe('create', () => {
		it('should create and return a new page', async () => {
			const createDto: CreateMockPageDto = {
				type: 'tiles',
				title: 'New Page',
				order: 1,
				mockValue: 'New mock value',
				show_top_bar: true,
			};
			const mockCratePage: Partial<MockPageEntity> = {
				type: createDto.type,
				title: createDto.title,
				order: createDto.order,
				showTopBar: createDto.show_top_bar,
				displays: [],
				mockValue: createDto.mockValue,
			};
			const mockCratedPage: MockPageEntity = {
				id: uuid().toString(),
				type: mockCratePage.type,
				title: mockCratePage.title,
				icon: null,
				order: mockCratePage.order,
				revision: 1,
				showTopBar: mockCratePage.showTopBar,
				displays: [],
				createdAt: new Date(),
				dataSource: [],
				updatedAt: null,
				mockValue: mockCratePage.mockValue,
			};

			jest.spyOn(mapper, 'getMapping').mockReturnValue({
				type: 'tiles',
				class: MockPageEntity,
				createDto: CreateMockPageDto,
				updateDto: UpdateMockPageDto,
			});

			jest.spyOn(dataSource, 'getRepository').mockReturnValue(repository);
			jest.spyOn(mockManager, 'getRepository').mockReturnValue(repository);

			jest.spyOn(repository, 'save').mockResolvedValue(toInstance(MockPageEntity, mockCratedPage));
			jest.spyOn(repository, 'create').mockReturnValue(toInstance(MockPageEntity, mockCratedPage));

			const queryBuilderMock: any = {
				leftJoinAndSelect: jest.fn().mockReturnThis(),
				where: jest.fn().mockReturnThis(),
				getOne: jest.fn().mockResolvedValue(toInstance(MockPageEntity, { ...mockCratedPage, displays: [] })),
			};

			jest.spyOn(repository, 'createQueryBuilder').mockReturnValue(queryBuilderMock);

			const result = await service.create(createDto);

			expect(result).toEqual(toInstance(MockPageEntity, mockCratedPage));
			expect(repository.create).toHaveBeenCalledWith(toInstance(MockPageEntity, mockCratePage));
			expect(repository.save).toHaveBeenCalledWith(toInstance(MockPageEntity, mockCratedPage));
			expect(queryBuilderMock.where).toHaveBeenCalledWith('page.id = :id', { id: mockCratedPage.id });
			expect(eventEmitter.emit).toHaveBeenCalledWith(
				EventType.PAGE_CREATED,
				toInstance(MockPageEntity, mockCratedPage),
			);
		});

		it('answers and announces a created page removed while an earlier announcement still loads', async () => {
			const createdPage = toInstance(MockPageEntity, {
				...mockPageTwo,
				id: uuid().toString(),
				title: 'Created',
				displays: [],
			});

			jest.spyOn(mapper, 'getMapping').mockReturnValue({
				type: 'tiles',
				class: MockPageEntity,
				createDto: CreateMockPageDto,
				updateDto: UpdateMockPageDto,
			});
			jest.spyOn(dataSource, 'getRepository').mockReturnValue(repository);
			jest.spyOn(mockManager, 'getRepository').mockReturnValue(repository);
			jest.spyOn(repository, 'create').mockReturnValue(createdPage);
			jest.spyOn(repository, 'save').mockResolvedValue(createdPage);
			jest.spyOn(repository, 'createQueryBuilder').mockReturnValue({
				leftJoinAndSelect: jest.fn().mockReturnThis(),
				where: jest.fn().mockReturnThis(),
				getOne: jest.fn().mockResolvedValue(createdPage),
			} as any);
			jest.spyOn(mockManager, 'update').mockResolvedValue({ affected: 1, raw: [], generatedMaps: [] });
			jest.spyOn(mockManager, 'findOneOrFail').mockResolvedValue(createdPage);
			jest.spyOn(mockManager, 'find').mockResolvedValue([]);

			// The removal reads the page before its transaction; once it commits, no read finds the page any more
			let removed = false;

			jest.spyOn(service, 'getOneOrThrow').mockImplementation(() => {
				if (removed) {
					return Promise.reject(new DashboardNotFoundException('Requested page does not exist'));
				}

				return Promise.resolve(createdPage as never);
			});
			(mockManager.remove as jest.Mock).mockImplementation(() => {
				removed = true;

				return Promise.resolve(createdPage);
			});

			const dataSources = module.get<DataSourcesService>(DataSourcesService);

			// An earlier announcement (a reorder of another page) is still loading relations
			let relationsLoaded!: () => void;
			let loadingStarted!: () => void;
			const loading = new Promise<void>((resolve) => {
				loadingStarted = resolve;
			});

			// The reorder reads the page with its relations before the write, then loads them again after it
			jest
				.spyOn(dataSources, 'findAll')
				.mockResolvedValueOnce([])
				.mockImplementationOnce(() => {
					loadingStarted();

					return new Promise((resolve) => {
						relationsLoaded = () => resolve([]);
					});
				});
			(mockManager.find as jest.Mock)
				.mockResolvedValueOnce([Object.assign(toInstance(MockPageEntity, mockPageOne), { revision: 1 })])
				.mockResolvedValueOnce([Object.assign(toInstance(MockPageEntity, mockPageOne), { revision: 1 })]);

			const reordering = service.reorder([{ id: mockPageOne.id, order: 5, revision: 1 }]);

			await loading;

			const creating = service.create({
				type: 'tiles',
				title: 'Created',
				order: 1,
				mockValue: 'New mock value',
				show_top_bar: true,
			} as CreateMockPageDto);

			// Let the creation commit and queue its announcement
			for (let i = 0; i < 20; i++) {
				await Promise.resolve();
			}

			const removing = service.remove(createdPage.id);

			// Let the removal commit while the earlier announcement still loads
			for (let i = 0; i < 20; i++) {
				await Promise.resolve();
			}

			expect(removed).toBe(true);

			relationsLoaded();

			const [, result] = await Promise.all([reordering, creating, removing]);

			expect(result.id).toBe(createdPage.id);

			const emitted = (eventEmitter.emit as jest.Mock).mock.calls.map((call: [string]) => call[0]);

			expect(emitted).toEqual([EventType.PAGE_UPDATED, EventType.PAGE_CREATED, EventType.PAGE_DELETED]);
		});

		it('should throw validation exception for invalid data', async () => {
			const createDto: Partial<CreateMockPageDto> = {
				title: 'New page',
			};

			await expect(service.create(createDto as CreateMockPageDto)).rejects.toThrow(DashboardException);
		});
	});

	describe('update', () => {
		it('should update a page', async () => {
			const updateDto: UpdateMockPageDto = {
				type: 'tiles',
				title: 'Updated title',
				mockValue: 'Updated mock value',
			};
			// When displays is not provided in updateDto, the service should preserve existing displays
			// The page entity returned by getOneOrThrow will have displays loaded
			const pageWithDisplays = toInstance(MockPageEntity, mockPageTwo);
			const mockUpdatePage: MockPageEntity = {
				id: pageWithDisplays.id,
				type: pageWithDisplays.type,
				title: updateDto.title,
				order: pageWithDisplays.order,
				revision: 1,
				showTopBar: pageWithDisplays.showTopBar,
				dataSource: pageWithDisplays.dataSource,
				displays: pageWithDisplays.displays, // Preserve existing displays when not provided in DTO
				createdAt: pageWithDisplays.createdAt,
				updatedAt: pageWithDisplays.updatedAt,
				mockValue: updateDto.mockValue,
			};
			const mockUpdatedPage: MockPageEntity = {
				id: mockUpdatePage.id,
				type: mockUpdatePage.type,
				title: mockUpdatePage.title,
				order: mockUpdatePage.order,
				revision: 2,
				showTopBar: mockUpdatePage.showTopBar,
				dataSource: mockUpdatePage.dataSource,
				displays: mockUpdatePage.displays,
				createdAt: mockUpdatePage.createdAt,
				updatedAt: new Date(),
				mockValue: mockUpdatePage.mockValue,
			};

			jest.spyOn(mapper, 'getMapping').mockReturnValue({
				type: 'mock',
				class: MockPageEntity,
				createDto: CreateMockPageDto,
				updateDto: UpdateMockPageDto,
			});

			jest.spyOn(dataSource, 'getRepository').mockReturnValue(repository);

			const queryBuilderMock: any = {
				innerJoinAndSelect: jest.fn().mockReturnThis(),
				leftJoinAndSelect: jest.fn().mockReturnThis(),
				where: jest.fn().mockReturnThis(),
				getOne: jest
					.fn()
					// The page read first, then again inside the transaction, then once saved
					.mockResolvedValueOnce(toInstance(MockPageEntity, mockPageTwo))
					.mockResolvedValueOnce(toInstance(MockPageEntity, mockPageTwo))
					.mockResolvedValueOnce(toInstance(MockPageEntity, mockUpdatedPage)),
			};

			jest.spyOn(repository, 'createQueryBuilder').mockReturnValue(queryBuilderMock);
			jest.spyOn(repository, 'save').mockResolvedValue(toInstance(MockPageEntity, mockUpdatedPage));
			jest.spyOn(mockManager, 'getRepository').mockReturnValue(repository);
			jest.spyOn(mockManager, 'findOne').mockResolvedValue(toInstance(MockPageEntity, mockPageTwo));
			jest.spyOn(mockManager, 'update').mockResolvedValue({ affected: 1, raw: [], generatedMaps: [] });

			const result = await service.update(mockPageTwo.id, updateDto, { expectedRevision: 1 });

			expect(result).toEqual(toInstance(MockPageEntity, mockUpdatedPage));
			expect(mockManager.update).toHaveBeenCalledWith(
				PageEntity,
				{ id: mockPageTwo.id, revision: 1 },
				expect.objectContaining({ revision: 2 }),
			);
			// The page is saved with the new update time the revision bump wrote, not the one it was read with
			expect(repository.save).toHaveBeenCalledWith(
				expect.objectContaining({
					...toInstance(MockPageEntity, { ...mockUpdatePage, revision: 2 }),
					updatedAt: ((mockManager.update as jest.Mock).mock.calls[0][2] as { updatedAt: Date }).updatedAt,
				}),
			);
			expect(queryBuilderMock.where).toHaveBeenCalledWith('page.id = :id', { id: mockPageTwo.id });
			expect(eventEmitter.emit).toHaveBeenCalledWith(
				EventType.PAGE_UPDATED,
				toInstance(MockPageEntity, mockUpdatedPage),
			);
		});
	});

	describe('update revision', () => {
		// The page the update reads first, and the page the transaction reads again (the stored one by default)
		const prepare = (revision: number, current?: Partial<MockPageEntity>): void => {
			jest.spyOn(mapper, 'getMapping').mockReturnValue({
				type: 'mock',
				class: MockPageEntity,
				createDto: CreateMockPageDto,
				updateDto: UpdateMockPageDto,
			});
			jest
				.spyOn(service, 'getOneOrThrow')
				.mockResolvedValue(Object.assign(toInstance(MockPageEntity, mockPageTwo), { revision }));
			jest.spyOn(mockManager, 'getRepository').mockReturnValue(repository);
			jest.spyOn(repository, 'createQueryBuilder').mockReturnValue({
				leftJoinAndSelect: jest.fn().mockReturnThis(),
				where: jest.fn().mockReturnThis(),
				getOne: jest
					.fn()
					.mockResolvedValue(Object.assign(toInstance(MockPageEntity, mockPageTwo), { revision }, current ?? {})),
			} as any);
		};

		it('refuses a stale If-Match revision and writes nothing', async () => {
			prepare(3);

			await expect(
				service.update(mockPageTwo.id, { type: 'tiles', title: 'Changed' } as UpdateMockPageDto, {
					expectedRevision: 2,
				}),
			).rejects.toThrow(DashboardRevisionConflictException);

			expect(mockManager.update).not.toHaveBeenCalled();
			expect(repository.save).not.toHaveBeenCalled();
			expect(eventEmitter.emit).not.toHaveBeenCalled();
		});

		it('refuses a stale If-Match revision when the page changed after it was first read', async () => {
			prepare(2, { revision: 3 });

			await expect(
				service.update(mockPageTwo.id, { type: 'tiles', title: 'Changed' } as UpdateMockPageDto, {
					expectedRevision: 2,
				}),
			).rejects.toThrow(DashboardRevisionConflictException);

			expect(repository.save).not.toHaveBeenCalled();
		});

		it('refuses the update when the revision moves before the conditional write', async () => {
			prepare(2);
			jest.spyOn(mockManager, 'update').mockResolvedValue({ affected: 0, raw: [], generatedMaps: [] });

			await expect(
				service.update(mockPageTwo.id, { type: 'tiles', title: 'Changed' } as UpdateMockPageDto),
			).rejects.toThrow(DashboardRevisionConflictException);

			expect(repository.save).not.toHaveBeenCalled();
			expect(eventEmitter.emit).not.toHaveBeenCalled();
		});

		it('applies only the requested fields to the page as stored now', async () => {
			// A reorder moved the page after the update first read it
			prepare(2, { order: 7, revision: 3 });
			jest.spyOn(mockManager, 'update').mockResolvedValue({ affected: 1, raw: [], generatedMaps: [] });

			await service.update(mockPageTwo.id, { type: 'tiles', title: 'Changed' } as UpdateMockPageDto);

			expect(mockManager.update).toHaveBeenCalledWith(
				PageEntity,
				{ id: mockPageTwo.id, revision: 3 },
				expect.objectContaining({ revision: 4 }),
			);
			expect(repository.save).toHaveBeenCalledWith(
				expect.objectContaining({ title: 'Changed', order: 7, revision: 4 }),
			);
		});

		it('writes nothing when nothing changes', async () => {
			prepare(4);

			await service.update(mockPageTwo.id, { type: 'tiles', title: mockPageTwo.title } as UpdateMockPageDto, {
				expectedRevision: 4,
			});

			expect(mockManager.update).not.toHaveBeenCalled();
			expect(repository.save).not.toHaveBeenCalled();
			expect(eventEmitter.emit).not.toHaveBeenCalled();
		});

		it('answers and announces a saved update even when the page is removed right after the commit', async () => {
			prepare(2);
			jest.spyOn(mockManager, 'update').mockResolvedValue({ affected: 1, raw: [], generatedMaps: [] });
			// A read after the commit would no longer find the page
			jest
				.spyOn(service, 'getOneOrThrow')
				.mockResolvedValueOnce(Object.assign(toInstance(MockPageEntity, mockPageTwo), { revision: 2 }))
				.mockRejectedValue(new DashboardNotFoundException('Requested page does not exist'));

			const result = await service.update(mockPageTwo.id, { type: 'tiles', title: 'Changed' } as UpdateMockPageDto, {
				expectedRevision: 2,
			});

			expect(result.id).toBe(mockPageTwo.id);
			expect(service.getOneOrThrow).toHaveBeenCalledTimes(1);
			expect(eventEmitter.emit).toHaveBeenCalledWith(
				EventType.PAGE_UPDATED,
				expect.objectContaining({ id: mockPageTwo.id }),
			);
		});

		it('answers a saved update with the earlier relations when they cannot be loaded after it', async () => {
			prepare(2);
			jest.spyOn(mockManager, 'update').mockResolvedValue({ affected: 1, raw: [], generatedMaps: [] });

			const earlier = [{ id: 'earlier-source' }];
			const read = Object.assign(toInstance(MockPageEntity, mockPageTwo), {
				revision: 2,
				dataSource: earlier,
				pluginRelation: 'earlier',
			});

			jest.spyOn(service, 'getOneOrThrow').mockResolvedValue(read as never);
			jest
				.spyOn(module.get<DataSourcesService>(DataSourcesService), 'findAll')
				.mockRejectedValueOnce(new Error('Timed out waiting for SQLite connection ownership'));

			const result = await service.update(mockPageTwo.id, { type: 'tiles', title: 'Changed' } as UpdateMockPageDto);

			expect(result).toMatchObject({ dataSource: earlier, pluginRelation: 'earlier', title: 'Changed' });
			// Those relations may be out of date, so nothing is announced with them
			expect(eventEmitter.emit).not.toHaveBeenCalled();
		});

		it('announces a saved page once its relations load, and not when it was removed meanwhile', async () => {
			jest.useFakeTimers();

			try {
				prepare(2);
				jest.spyOn(mockManager, 'update').mockResolvedValue({ affected: 1, raw: [], generatedMaps: [] });

				const findAll = jest
					.spyOn(module.get<DataSourcesService>(DataSourcesService), 'findAll')
					.mockRejectedValueOnce(new Error('Timed out waiting for SQLite connection ownership'));
				const fresh = toInstance(MockPageEntity, mockPageTwo);
				const findOne = jest
					.spyOn(service, 'findOne')
					.mockRejectedValueOnce(new Error('Timed out waiting for SQLite connection ownership'))
					.mockResolvedValueOnce(fresh);

				await service.update(mockPageTwo.id, { type: 'tiles', title: 'Changed' } as UpdateMockPageDto);

				await jest.advanceTimersByTimeAsync(1_000);

				expect(findOne).toHaveBeenCalledTimes(1);
				expect(eventEmitter.emit).not.toHaveBeenCalled();

				await jest.advanceTimersByTimeAsync(2_000);

				expect(eventEmitter.emit).toHaveBeenCalledTimes(1);
				expect(eventEmitter.emit).toHaveBeenCalledWith(EventType.PAGE_UPDATED, fresh);

				prepare(2);
				findAll.mockRejectedValueOnce(new Error('Timed out waiting for SQLite connection ownership'));
				findOne.mockResolvedValueOnce(null);

				await service.update(mockPageTwo.id, { type: 'tiles', title: 'Changed' } as UpdateMockPageDto);
				await jest.advanceTimersByTimeAsync(120_000);

				expect(findOne).toHaveBeenCalledTimes(3);
				expect(eventEmitter.emit).toHaveBeenCalledTimes(1);
			} finally {
				jest.useRealTimers();
			}
		});

		it('answers with the data sources read after the write when only a plugin relation cannot be loaded', async () => {
			prepare(2);
			jest.spyOn(mockManager, 'update').mockResolvedValue({ affected: 1, raw: [], generatedMaps: [] });
			jest.spyOn(service, 'getOneOrThrow').mockResolvedValue(
				Object.assign(toInstance(MockPageEntity, mockPageTwo), {
					revision: 2,
					dataSource: [{ id: 'removed-source' }],
					pluginRelation: 'earlier',
				}) as never,
			);
			jest.spyOn(module.get<DataSourcesService>(DataSourcesService), 'findAll').mockResolvedValueOnce([]);
			jest
				.spyOn(module.get<PageRelationsLoaderRegistryService>(PageRelationsLoaderRegistryService), 'getLoaders')
				.mockReturnValueOnce([
					{ supports: () => true, loadRelations: () => Promise.reject(new Error('Timed out')) } as never,
				]);

			const result = await service.update(mockPageTwo.id, { type: 'tiles', title: 'Changed' } as UpdateMockPageDto);

			expect(result).toMatchObject({ dataSource: [], pluginRelation: 'earlier', title: 'Changed' });
			expect(eventEmitter.emit).not.toHaveBeenCalled();
		});

		it('announces a creation not announced yet with the next complete write, and only once', async () => {
			jest.useFakeTimers();

			try {
				prepare(1);
				jest.spyOn(dataSource, 'getRepository').mockReturnValue(repository);
				jest.spyOn(repository, 'create').mockReturnValue(toInstance(MockPageEntity, mockPageTwo));
				jest.spyOn(mockManager, 'update').mockResolvedValue({ affected: 1, raw: [], generatedMaps: [] });
				jest
					.spyOn(module.get<DataSourcesService>(DataSourcesService), 'findAll')
					.mockRejectedValueOnce(new Error('Timed out waiting for SQLite connection ownership'));

				await service.create({
					type: 'tiles',
					title: 'Created',
					order: 1,
					mockValue: 'value',
					show_top_bar: true,
				} as CreateMockPageDto);

				expect(eventEmitter.emit).not.toHaveBeenCalled();

				const updated = await service.update(mockPageTwo.id, { type: 'tiles', title: 'Changed' } as UpdateMockPageDto);

				await jest.advanceTimersByTimeAsync(120_000);

				expect((eventEmitter.emit as jest.Mock).mock.calls).toEqual([[EventType.PAGE_CREATED, updated]]);
			} finally {
				jest.useRealTimers();
			}
		});

		it('keeps trying to announce a saved page until its relations load', async () => {
			jest.useFakeTimers();

			try {
				prepare(1);
				jest.spyOn(mockManager, 'update').mockResolvedValue({ affected: 1, raw: [], generatedMaps: [] });
				jest
					.spyOn(module.get<DataSourcesService>(DataSourcesService), 'findAll')
					.mockRejectedValueOnce(new Error('Timed out waiting for SQLite connection ownership'));

				const fresh = Object.assign(toInstance(MockPageEntity, mockPageTwo), { revision: 2 });
				const findOne = jest.spyOn(service, 'findOne').mockRejectedValue(new Error('Timed out'));

				await service.update(mockPageTwo.id, { type: 'tiles', title: 'Changed' } as UpdateMockPageDto);
				await jest.advanceTimersByTimeAsync(60 * 60_000);

				expect(findOne.mock.calls.length).toBeGreaterThan(15);
				expect(findOne.mock.calls.length).toBeLessThan(25);
				expect(eventEmitter.emit).not.toHaveBeenCalled();

				findOne.mockResolvedValue(fresh);
				await jest.advanceTimersByTimeAsync(5 * 60_000);

				expect((eventEmitter.emit as jest.Mock).mock.calls).toEqual([[EventType.PAGE_UPDATED, fresh]]);
			} finally {
				jest.useRealTimers();
			}
		});

		it('announces no older revision after a late announcement read a newer one', async () => {
			jest.useFakeTimers();

			try {
				prepare(1);
				jest.spyOn(mockManager, 'update').mockResolvedValue({ affected: 1, raw: [], generatedMaps: [] });

				const findAll = jest
					.spyOn(module.get<DataSourcesService>(DataSourcesService), 'findAll')
					.mockRejectedValueOnce(new Error('Timed out waiting for SQLite connection ownership'));
				const newest = Object.assign(toInstance(MockPageEntity, mockPageTwo), { revision: 4 });

				jest.spyOn(service, 'findOne').mockResolvedValue(newest);

				await service.update(mockPageTwo.id, { type: 'tiles', title: 'First' } as UpdateMockPageDto);
				await jest.advanceTimersByTimeAsync(1_000);

				expect((eventEmitter.emit as jest.Mock).mock.calls).toEqual([[EventType.PAGE_UPDATED, newest]]);

				// The announcement of the write to revision 3 was queued behind the late one, which already read revision 4
				prepare(2);
				findAll.mockResolvedValueOnce([]);

				await service.update(mockPageTwo.id, { type: 'tiles', title: 'Second' } as UpdateMockPageDto);

				expect(eventEmitter.emit).toHaveBeenCalledTimes(1);
			} finally {
				jest.useRealTimers();
			}
		});

		it('saves the page with the update time the revision bump wrote', async () => {
			const previous = new Date('2026-01-01T00:00:00Z');

			prepare(2, { updatedAt: previous });
			jest.spyOn(mockManager, 'update').mockResolvedValue({ affected: 1, raw: [], generatedMaps: [] });

			await service.update(mockPageTwo.id, { type: 'tiles', title: 'Changed' } as UpdateMockPageDto);

			const bumped = (mockManager.update as jest.Mock).mock.calls[0][2] as { updatedAt: Date };
			const saved = (repository.save as jest.Mock).mock.calls[0][0] as { updatedAt: Date };

			expect(bumped.updatedAt).toBeInstanceOf(Date);
			expect(bumped.updatedAt.getTime()).toBeGreaterThan(previous.getTime());
			// Saving the time read before the bump would write the old time back over the new one
			expect(saved.updatedAt).toBe(bumped.updatedAt);
		});

		it('announces an update before the removal of the page that committed after it', async () => {
			prepare(2);
			jest.spyOn(mockManager, 'update').mockResolvedValue({ affected: 1, raw: [], generatedMaps: [] });
			jest.spyOn(mockManager, 'findOneOrFail').mockResolvedValue(toInstance(MockPageEntity, mockPageTwo));
			jest.spyOn(mockManager, 'find').mockResolvedValue([]);

			const dataSources = module.get<DataSourcesService>(DataSourcesService);

			// The update's relations are still loading when the removal commits
			let relationsLoaded!: () => void;
			let loadingStarted!: () => void;
			const loading = new Promise<void>((resolve) => {
				loadingStarted = resolve;
			});

			jest.spyOn(dataSources, 'findAll').mockImplementationOnce(() => {
				loadingStarted();

				return new Promise((resolve) => {
					relationsLoaded = () => resolve([]);
				});
			});

			const updating = service.update(mockPageTwo.id, { type: 'tiles', title: 'Changed' } as UpdateMockPageDto);

			await loading;

			const removing = service.remove(mockPageTwo.id);

			// Let the removal run as far as it can while the update's relations load
			for (let i = 0; i < 20; i++) {
				await Promise.resolve();
			}

			relationsLoaded();

			await Promise.all([updating, removing]);

			const emitted = (eventEmitter.emit as jest.Mock).mock.calls.map((call: [string]) => call[0]);

			expect(emitted).toEqual([EventType.PAGE_UPDATED, EventType.PAGE_DELETED]);
		});

		it('writes nothing when the page already holds the requested values after a concurrent change', async () => {
			// The first read is stale; the stored page was changed meanwhile and already holds the requested title
			prepare(4, { title: 'Changed', order: 9 });

			await service.update(mockPageTwo.id, { type: 'tiles', title: 'Changed' } as UpdateMockPageDto, {
				expectedRevision: 4,
			});

			expect(mockManager.update).not.toHaveBeenCalled();
			expect(repository.save).not.toHaveBeenCalled();
		});
	});

	describe('reorder', () => {
		const pageOneId = mockPageOne.id;
		const pageTwoId = mockPageTwo.id;

		beforeEach(() => {
			jest
				.spyOn(service, 'getOneOrThrow')
				.mockImplementation((id: string) =>
					Promise.resolve(toInstance(MockPageEntity, id === pageOneId ? mockPageOne : mockPageTwo)),
				);
		});

		const stored = (pages: Record<string, { order: number; revision: number }>): void => {
			jest
				.spyOn(mockManager, 'find')
				.mockImplementation((_entity: unknown, options: { where: { id: { value: string[] } } }) =>
					Promise.resolve(
						options.where.id.value.filter((id) => pages[id] !== undefined).map((id) => ({ id, ...pages[id] })) as never,
					),
				);
		};

		it('saves every changed page in one transaction and announces it', async () => {
			stored({ [pageOneId]: { order: 1, revision: 2 }, [pageTwoId]: { order: 2, revision: 5 } });
			jest.spyOn(mockManager, 'update').mockResolvedValue({ affected: 1, raw: [], generatedMaps: [] });

			const result = await service.reorder([
				{ id: pageOneId, order: 2, revision: 2 },
				{ id: pageTwoId, order: 1, revision: 5 },
			]);

			expect(dataSource.transaction).toHaveBeenCalledTimes(1);
			expect(mockManager.update).toHaveBeenCalledWith(
				PageEntity,
				{ id: pageOneId, revision: 2 },
				expect.objectContaining({ order: 2, revision: 3 }),
			);
			expect(mockManager.update).toHaveBeenCalledWith(
				PageEntity,
				{ id: pageTwoId, revision: 5 },
				expect.objectContaining({ order: 1, revision: 6 }),
			);
			expect(result.map((page) => page.id)).toEqual([pageOneId, pageTwoId]);
			expect(eventEmitter.emit).toHaveBeenCalledTimes(2);
		});

		it('checks but does not write a page already at its order', async () => {
			stored({ [pageOneId]: { order: 1, revision: 2 }, [pageTwoId]: { order: 2, revision: 5 } });
			jest.spyOn(mockManager, 'update').mockResolvedValue({ affected: 1, raw: [], generatedMaps: [] });

			await service.reorder([
				{ id: pageOneId, order: 1, revision: 2 },
				{ id: pageTwoId, order: 3, revision: 5 },
			]);

			expect(mockManager.update).toHaveBeenCalledTimes(1);
			expect(eventEmitter.emit).toHaveBeenCalledTimes(1);
			expect(eventEmitter.emit).toHaveBeenCalledWith(
				EventType.PAGE_UPDATED,
				expect.objectContaining({ id: pageTwoId }),
			);
		});

		it('refuses the whole reorder when one page is stale', async () => {
			stored({ [pageOneId]: { order: 1, revision: 2 }, [pageTwoId]: { order: 2, revision: 6 } });
			jest.spyOn(mockManager, 'update').mockResolvedValue({ affected: 1, raw: [], generatedMaps: [] });

			await expect(
				service.reorder([
					{ id: pageOneId, order: 2, revision: 2 },
					{ id: pageTwoId, order: 1, revision: 5 },
				]),
			).rejects.toThrow(DashboardRevisionConflictException);

			expect(eventEmitter.emit).not.toHaveBeenCalled();
		});

		it('refuses the whole reorder when a page it leaves unchanged is stale', async () => {
			stored({ [pageOneId]: { order: 1, revision: 3 }, [pageTwoId]: { order: 2, revision: 5 } });
			jest.spyOn(mockManager, 'update').mockResolvedValue({ affected: 1, raw: [], generatedMaps: [] });

			await expect(
				service.reorder([
					{ id: pageTwoId, order: 3, revision: 5 },
					{ id: pageOneId, order: 1, revision: 2 },
				]),
			).rejects.toThrow(DashboardRevisionConflictException);

			// Every page is checked before any is written
			expect(mockManager.update).not.toHaveBeenCalled();
			expect(eventEmitter.emit).not.toHaveBeenCalled();
		});

		it('writes the pages in a stable id order whatever order they are listed in', async () => {
			stored({ [pageOneId]: { order: 1, revision: 2 }, [pageTwoId]: { order: 2, revision: 5 } });
			jest.spyOn(mockManager, 'update').mockResolvedValue({ affected: 1, raw: [], generatedMaps: [] });

			const listed = [
				{ id: pageOneId, order: 2, revision: 2 },
				{ id: pageTwoId, order: 1, revision: 5 },
			];

			await service.reorder([...listed].reverse());

			const writtenIds = (mockManager.update as jest.Mock).mock.calls.map(
				(call: [unknown, { id: string }]) => call[1].id,
			);

			expect(writtenIds).toEqual([pageOneId, pageTwoId].sort());
		});

		it('answers and announces a saved reorder even when a page is removed right after the commit', async () => {
			stored({ [pageOneId]: { order: 1, revision: 2 }, [pageTwoId]: { order: 2, revision: 5 } });
			jest.spyOn(mockManager, 'update').mockResolvedValue({ affected: 1, raw: [], generatedMaps: [] });
			// A read after the commit would no longer find the pages
			jest
				.spyOn(service, 'getOneOrThrow')
				.mockRejectedValue(new DashboardNotFoundException('Requested page does not exist'));

			const result = await service.reorder([
				{ id: pageOneId, order: 2, revision: 2 },
				{ id: pageTwoId, order: 1, revision: 5 },
			]);

			expect(result.map((page) => [page.id, page.order, page.revision])).toEqual([
				[pageOneId, 2, 3],
				[pageTwoId, 1, 6],
			]);
			expect(eventEmitter.emit).toHaveBeenCalledTimes(2);
			expect(eventEmitter.emit).toHaveBeenCalledWith(
				EventType.PAGE_UPDATED,
				expect.objectContaining({ id: pageOneId, order: 2, revision: 3 }),
			);
		});

		it('answers a saved reorder with the earlier relations when they cannot be loaded after it', async () => {
			stored({ [pageOneId]: { order: 1, revision: 2 }, [pageTwoId]: { order: 2, revision: 5 } });
			jest.spyOn(mockManager, 'update').mockResolvedValue({ affected: 1, raw: [], generatedMaps: [] });

			const dataSources = module.get<DataSourcesService>(DataSourcesService);
			const findAll = jest
				.spyOn(dataSources, 'findAll')
				.mockImplementation((parent: { parentId: string }) =>
					(mockManager.update as jest.Mock).mock.calls.length > 0
						? Promise.reject(new Error('Timed out waiting for SQLite connection ownership'))
						: Promise.resolve([{ id: `source-of-${parent.parentId}` }] as never),
				);

			const result = await service.reorder([
				{ id: pageOneId, order: 2, revision: 2 },
				{ id: pageTwoId, order: 1, revision: 5 },
			]);

			expect(result.map((page) => [page.id, page.order, page.dataSource])).toEqual([
				[pageOneId, 2, [{ id: `source-of-${pageOneId}` }]],
				[pageTwoId, 1, [{ id: `source-of-${pageTwoId}` }]],
			]);
			// Announced later, once read again with their current relations
			expect(eventEmitter.emit).not.toHaveBeenCalled();

			// Both before the write, then one failed try: the second page does not wait for another
			expect(findAll).toHaveBeenCalledTimes(3);
		});

		it('saves nothing when the relations cannot be loaded before the reorder', async () => {
			stored({ [pageOneId]: { order: 1, revision: 2 } });
			jest
				.spyOn(module.get<DataSourcesService>(DataSourcesService), 'findAll')
				.mockRejectedValueOnce(new Error('Timed out waiting for SQLite connection ownership'));

			await expect(service.reorder([{ id: pageOneId, order: 2, revision: 2 }])).rejects.toThrow('Timed out');

			expect(dataSource.transaction).not.toHaveBeenCalled();
			expect(eventEmitter.emit).not.toHaveBeenCalled();
		});

		it('reports a missing or stale page also when the relations of the others cannot be loaded', async () => {
			stored({ [pageOneId]: { order: 1, revision: 2 } });
			const findAll = jest
				.spyOn(module.get<DataSourcesService>(DataSourcesService), 'findAll')
				.mockRejectedValue(new Error('Timed out waiting for SQLite connection ownership'));

			await expect(
				service.reorder([
					{ id: pageOneId, order: 2, revision: 2 },
					{ id: pageTwoId, order: 1, revision: 5 },
				]),
			).rejects.toThrow(DashboardNotFoundException);
			await expect(service.reorder([{ id: pageOneId, order: 2, revision: 1 }])).rejects.toThrow(
				DashboardRevisionConflictException,
			);

			expect(findAll).not.toHaveBeenCalled();
		});

		it('refuses the reorder when a page does not exist', async () => {
			stored({ [pageOneId]: { order: 1, revision: 2 } });

			await expect(
				service.reorder([
					{ id: pageOneId, order: 2, revision: 2 },
					{ id: pageTwoId, order: 1, revision: 5 },
				]),
			).rejects.toThrow(DashboardNotFoundException);

			expect(eventEmitter.emit).not.toHaveBeenCalled();
		});
	});

	describe('remove', () => {
		it('should delete a page', async () => {
			jest.spyOn(service, 'findOne').mockResolvedValue(toInstance(MockPageEntity, mockPageOne));

			jest.spyOn(mockManager, 'findOneOrFail').mockResolvedValue(toInstance(MockPageEntity, mockPageOne));
			jest.spyOn(mockManager, 'find').mockResolvedValue([]);

			jest.spyOn(mockManager, 'remove');

			await service.remove(mockPageOne.id);

			expect(mockManager.remove).toHaveBeenCalledWith(toInstance(MockPageEntity, mockPageOne));
			expect(eventEmitter.emit).toHaveBeenCalledWith(EventType.PAGE_DELETED, toInstance(MockPageEntity, mockPageOne));
		});

		it('should throw an exception if page is not found', async () => {
			const id = uuid().toString();

			jest.spyOn(service, 'getOneOrThrow').mockRejectedValue(new DashboardNotFoundException('Page not found'));

			await expect(service.remove(id)).rejects.toThrow(DashboardNotFoundException);
		});
	});
});
