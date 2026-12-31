/*
eslint-disable @typescript-eslint/unbound-method
*/
/*
Reason: The mocking and test setup requires dynamic assignment and
handling of Jest mocks, which ESLint rules flag unnecessarily.
*/
import { DataSource, Repository } from 'typeorm';
import { v4 as uuid } from 'uuid';

import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';

import { toInstance } from '../../../common/utils/transform.utils';
import { TokenOwnerType } from '../../auth/auth.constants';
import { TokensService } from '../../auth/services/tokens.service';
import { PageEntity } from '../../dashboard/entities/dashboard.entity';
import { SpaceEntity } from '../../spaces/entities/space.entity';
import { TemperatureUnitType } from '../../system/system.constants';
import { ConnectionState, EventType, HomeMode } from '../displays.constants';
import { DisplaysNotFoundException } from '../displays.exceptions';
import { DisplayEntity } from '../entities/displays.entity';

import { DisplaysService } from './displays.service';
import { SpaceSelectionValidatorRegistryService } from './space-selection-validator-registry.service';

describe('DisplaysService', () => {
	let module: TestingModule | undefined;
	let service: DisplaysService;
	let repository: Repository<DisplayEntity>;
	let spaceRepository: Repository<SpaceEntity>;
	let eventEmitter: EventEmitter2;

	const mockSpaceId = uuid().toString();

	const mockDisplay: DisplayEntity = {
		id: uuid().toString(),
		macAddress: 'AA:BB:CC:DD:EE:FF',
		name: 'Test Display',
		version: '1.0.0',
		build: '42',
		screenWidth: 1920,
		screenHeight: 1080,
		pixelRatio: 1.5,
		unitSize: 8,
		rows: 12,
		cols: 24,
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
		spaceId: mockSpaceId,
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
		updatedAt: null,
	};

	const mockDisplayTwo: DisplayEntity = {
		id: uuid().toString(),
		macAddress: '11:22:33:44:55:66',
		name: 'Second Display',
		version: '1.0.0',
		build: '42',
		screenWidth: 1280,
		screenHeight: 720,
		pixelRatio: 1,
		unitSize: 8,
		rows: 6,
		cols: 12,
		darkMode: true,
		brightness: 80,
		screenLockDuration: 60,
		screenSaver: false,
		screenPowerOff: false,
		doorbellOverlay: true,
		audioOutputSupported: true,
		audioInputSupported: true,
		speaker: true,
		speakerVolume: 75,
		microphone: true,
		microphoneVolume: 60,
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
		createdAt: new Date(Date.now() + 1000), // Created later
		updatedAt: null,
	};

	beforeEach(async () => {
		const mockRepository = () => ({
			find: jest.fn(),
			findOne: jest.fn(),
			create: jest.fn(),
			save: jest.fn(),
			update: jest.fn(),
			remove: jest.fn(),
		});

		const mockQueryBuilder = {
			delete: jest.fn().mockReturnThis(),
			from: jest.fn().mockReturnThis(),
			where: jest.fn().mockReturnThis(),
			execute: jest.fn().mockResolvedValue({ affected: 1 }),
		};

		const mockDataSource = {
			query: jest.fn().mockResolvedValue([]),
			transaction: jest.fn(),
			createQueryBuilder: jest.fn().mockReturnValue(mockQueryBuilder),
		};

		module = await Test.createTestingModule({
			providers: [
				DisplaysService,
				{ provide: getRepositoryToken(DisplayEntity), useFactory: mockRepository },
				{ provide: getRepositoryToken(SpaceEntity), useFactory: mockRepository },
				{ provide: getRepositoryToken(PageEntity), useFactory: mockRepository },
				{ provide: DataSource, useValue: mockDataSource },
				{
					provide: EventEmitter2,
					useValue: {
						emit: jest.fn(() => {}),
					},
				},
				SpaceSelectionValidatorRegistryService,
				{ provide: TokensService, useValue: { revokeByOwnerId: jest.fn() } },
			],
		}).compile();

		service = module.get<DisplaysService>(DisplaysService);
		repository = module.get<Repository<DisplayEntity>>(getRepositoryToken(DisplayEntity));
		spaceRepository = module.get<Repository<SpaceEntity>>(getRepositoryToken(SpaceEntity));
		eventEmitter = module.get<EventEmitter2>(EventEmitter2);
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
		expect(eventEmitter).toBeDefined();
	});

	describe('findAll', () => {
		it('should return all displays', async () => {
			const mockDisplays = [mockDisplay, mockDisplayTwo];

			jest.spyOn(repository, 'find').mockResolvedValue(mockDisplays.map((d) => toInstance(DisplayEntity, d)));

			const result = await service.findAll();

			expect(result).toHaveLength(2);
			expect(repository.find).toHaveBeenCalled();
		});

		it('should return empty array when no displays exist', async () => {
			jest.spyOn(repository, 'find').mockResolvedValue([]);

			const result = await service.findAll();

			expect(result).toHaveLength(0);
		});
	});

	describe('findOne', () => {
		it('should return a display by ID', async () => {
			jest.spyOn(repository, 'findOne').mockResolvedValue(toInstance(DisplayEntity, mockDisplay));

			const result = await service.findOne(mockDisplay.id);

			expect(result).toEqual(toInstance(DisplayEntity, mockDisplay));
			expect(repository.findOne).toHaveBeenCalledWith({ where: { id: mockDisplay.id } });
		});

		it('should return null if display not found', async () => {
			jest.spyOn(repository, 'findOne').mockResolvedValue(null);

			const result = await service.findOne('non-existent-id');

			expect(result).toBeNull();
		});
	});

	describe('findByMacAddress', () => {
		it('should return a display by MAC address', async () => {
			jest.spyOn(repository, 'findOne').mockResolvedValue(toInstance(DisplayEntity, mockDisplay));

			const result = await service.findByMacAddress(mockDisplay.macAddress);

			expect(result).toEqual(toInstance(DisplayEntity, mockDisplay));
			expect(repository.findOne).toHaveBeenCalledWith({ where: { macAddress: mockDisplay.macAddress } });
		});

		it('should return null if display not found by MAC', async () => {
			jest.spyOn(repository, 'findOne').mockResolvedValue(null);

			const result = await service.findByMacAddress('XX:XX:XX:XX:XX:XX');

			expect(result).toBeNull();
		});
	});

	describe('getOneOrThrow', () => {
		it('should return a display if found', async () => {
			jest.spyOn(repository, 'findOne').mockResolvedValue(toInstance(DisplayEntity, mockDisplay));

			const result = await service.getOneOrThrow(mockDisplay.id);

			expect(result).toEqual(toInstance(DisplayEntity, mockDisplay));
		});

		it('should throw DisplaysNotFoundException if display not found', async () => {
			jest.spyOn(repository, 'findOne').mockResolvedValue(null);

			await expect(service.getOneOrThrow('non-existent-id')).rejects.toThrow(DisplaysNotFoundException);
		});
	});

	describe('create', () => {
		it('should create and return a new display', async () => {
			const createData: Partial<DisplayEntity> = {
				macAddress: mockDisplay.macAddress,
				version: mockDisplay.version,
				build: mockDisplay.build,
				screenWidth: mockDisplay.screenWidth,
				screenHeight: mockDisplay.screenHeight,
			};

			jest.spyOn(repository, 'create').mockReturnValue(toInstance(DisplayEntity, mockDisplay));
			jest.spyOn(repository, 'save').mockResolvedValue(toInstance(DisplayEntity, mockDisplay));
			jest.spyOn(repository, 'findOne').mockResolvedValue(toInstance(DisplayEntity, mockDisplay));

			const result = await service.create(createData);

			expect(result).toEqual(toInstance(DisplayEntity, mockDisplay));
			expect(repository.create).toHaveBeenCalledWith(createData);
			expect(repository.save).toHaveBeenCalled();
			expect(eventEmitter.emit).toHaveBeenCalledWith(EventType.DISPLAY_CREATED, toInstance(DisplayEntity, mockDisplay));
		});
	});

	describe('update', () => {
		const stored = (changes: Partial<DisplayEntity> = {}): DisplayEntity =>
			Object.assign(new DisplayEntity(), mockDisplay, changes);

		beforeEach(() => {
			jest.spyOn(spaceRepository, 'findOne').mockResolvedValue({ id: mockSpaceId } as SpaceEntity);
		});

		it('should update and return the display', async () => {
			jest
				.spyOn(repository, 'findOne')
				.mockResolvedValueOnce(stored())
				.mockResolvedValueOnce(stored({ brightness: 80, darkMode: true }));

			const result = await service.update(mockDisplay.id, { brightness: 80 });

			// Dark mode was changed by someone else meanwhile
			expect(result).toMatchObject({ brightness: 80, darkMode: true });
			expect(eventEmitter.emit).toHaveBeenCalledWith(EventType.DISPLAY_UPDATED, result);
		});

		it('writes only the submitted fields, also on a display with other settings', async () => {
			const display = {
				temperatureUnit: TemperatureUnitType.FAHRENHEIT,
				weatherLocationId: uuid().toString(),
				online: true,
				status: ConnectionState.CONNECTED,
			};

			jest.spyOn(repository, 'findOne').mockImplementation(() => Promise.resolve(stored(display)));

			const result = await service.update(mockDisplay.id, { doorbell_overlay: false });

			expect(repository.update).toHaveBeenCalledTimes(1);
			expect(repository.update).toHaveBeenCalledWith(mockDisplay.id, { doorbellOverlay: false });
			expect(repository.save).not.toHaveBeenCalled();
			expect(result).toMatchObject(display);
		});

		it.each([
			[{ space_id: null }, { spaceId: null }],
			[{ name: null }, { name: null }],
			[{ temperature_unit: null }, { temperatureUnit: null }],
		])('clears a setting: %j', async (submitted, written) => {
			jest
				.spyOn(repository, 'findOne')
				.mockImplementation(() => Promise.resolve(stored({ temperatureUnit: TemperatureUnitType.FAHRENHEIT })));

			await service.update(mockDisplay.id, submitted);

			expect(repository.update).toHaveBeenCalledWith(mockDisplay.id, written);
		});

		it('stores a valid pair of home mode and home page when two updates arrive together', async () => {
			const pageId = uuid().toString();
			const nextPageId = uuid().toString();
			const display = stored({ homeMode: HomeMode.EXPLICIT, homePageId: pageId });

			jest.spyOn(repository, 'findOne').mockImplementation(() => Promise.resolve(stored(display)));
			jest.spyOn(repository, 'update').mockImplementation((_id, changes) => {
				Object.assign(display, changes);

				return Promise.resolve({ raw: [], generatedMaps: [] });
			});

			// The page of the first update is found only after the second one could have finished
			jest
				.spyOn(module.get<Repository<PageEntity>>(getRepositoryToken(PageEntity)), 'findOne')
				.mockImplementation(async () => {
					await new Promise((resolve) => setTimeout(resolve, 20));

					return { id: nextPageId } as PageEntity;
				});

			await Promise.all([
				service.update(mockDisplay.id, { home_mode: HomeMode.EXPLICIT, home_page_id: nextPageId }),
				service.update(mockDisplay.id, { home_mode: HomeMode.AUTO_SPACE, home_page_id: null }),
			]);

			expect(display).toMatchObject({ homeMode: HomeMode.AUTO_SPACE, homePageId: null });
		});

		it('goes on with the next update after one that failed', async () => {
			jest.spyOn(repository, 'findOne').mockImplementation(() => Promise.resolve(stored()));

			const [refused, accepted] = await Promise.allSettled([
				service.update(mockDisplay.id, { home_mode: HomeMode.EXPLICIT }),
				service.update(mockDisplay.id, { brightness: 80 }),
			]);

			expect(refused.status).toBe('rejected');
			expect(accepted.status).toBe('fulfilled');
			expect(repository.update).toHaveBeenCalledWith(mockDisplay.id, { brightness: 80 });
		});

		it('writes and reports nothing when nothing changes', async () => {
			jest.spyOn(repository, 'findOne').mockImplementation(() => Promise.resolve(stored({ online: true })));

			const result = await service.update(mockDisplay.id, {
				brightness: 100,
				name: 'Test Display',
				number_format: null,
			});

			expect(result.online).toBe(true);
			expect(repository.update).not.toHaveBeenCalled();
			expect(eventEmitter.emit).not.toHaveBeenCalled();
		});

		it('should throw DisplaysNotFoundException if display not found', async () => {
			jest.spyOn(repository, 'findOne').mockResolvedValue(null);

			await expect(service.update('non-existent-id', { brightness: 80 })).rejects.toThrow(DisplaysNotFoundException);
		});
	});

	describe('remove', () => {
		it('removes the display and revokes its tokens in one transaction', async () => {
			const queryBuilder = {
				delete: jest.fn().mockReturnThis(),
				from: jest.fn().mockReturnThis(),
				where: jest.fn().mockReturnThis(),
				execute: jest.fn().mockResolvedValue({ affected: 1 }),
			};
			const manager = {
				createQueryBuilder: jest.fn().mockReturnValue(queryBuilder),
				getRepository: jest.fn().mockReturnValue(repository),
			};
			const tokensService = module.get(TokensService);

			jest.spyOn(repository, 'findOne').mockResolvedValue(toInstance(DisplayEntity, mockDisplay));
			jest.spyOn(repository, 'remove').mockResolvedValue(undefined);
			(module.get(DataSource).transaction as jest.Mock).mockImplementation(
				(run: (m: typeof manager) => Promise<void>) => run(manager),
			);

			await service.remove(mockDisplay.id);

			expect(tokensService.revokeByOwnerId).toHaveBeenCalledWith(mockDisplay.id, TokenOwnerType.DISPLAY, manager);
			expect(queryBuilder.from).toHaveBeenCalledWith('dashboard_module_pages_displays');
			expect(queryBuilder.where).toHaveBeenCalledWith('displayId = :id', { id: mockDisplay.id });
			expect(queryBuilder.execute).toHaveBeenCalled();
			expect(manager.getRepository).toHaveBeenCalledWith(DisplayEntity);
			expect(repository.remove).toHaveBeenCalledWith(toInstance(DisplayEntity, mockDisplay));
			expect(eventEmitter.emit).toHaveBeenCalledWith(EventType.DISPLAY_DELETED, { id: mockDisplay.id });
		});

		it('does not report a committed removal as failed when the final notification throws', async () => {
			jest.spyOn(repository, 'findOne').mockResolvedValue(toInstance(DisplayEntity, mockDisplay));
			(module.get(DataSource).transaction as jest.Mock).mockResolvedValue(undefined);
			jest.spyOn(eventEmitter, 'emit').mockImplementationOnce(() => {
				throw new Error('listener failure');
			});

			await expect(service.remove(mockDisplay.id)).resolves.toBeUndefined();
			expect(eventEmitter.emit).toHaveBeenCalledWith(EventType.DISPLAY_DELETED, { id: mockDisplay.id });
		});

		it('reports nothing as deleted when the transaction fails', async () => {
			jest.spyOn(repository, 'findOne').mockResolvedValue(toInstance(DisplayEntity, mockDisplay));
			(module.get(DataSource).transaction as jest.Mock).mockRejectedValue(new Error('database is locked'));

			await expect(service.remove(mockDisplay.id)).rejects.toThrow('database is locked');
			expect(eventEmitter.emit).not.toHaveBeenCalled();
		});

		it('should throw DisplaysNotFoundException if display not found', async () => {
			jest.spyOn(repository, 'findOne').mockResolvedValue(null);

			await expect(service.remove('non-existent-id')).rejects.toThrow(DisplaysNotFoundException);
		});
	});
});
