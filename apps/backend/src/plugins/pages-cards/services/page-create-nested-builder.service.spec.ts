import { useContainer } from 'class-validator';
import { DataSource as OrmDataSource } from 'typeorm';
import { v4 as uuid } from 'uuid';

import { Test, TestingModule } from '@nestjs/testing';

import { CreatePageDto } from '../../../modules/dashboard/dto/create-page.dto';
import { ConnectionState, HomeMode } from '../../../modules/displays/displays.constants';
import { DisplayEntity } from '../../../modules/displays/entities/displays.entity';
import { DisplaysService } from '../../../modules/displays/services/displays.service';
import { DisplayExistsConstraint } from '../../../modules/displays/validators/display-exists-constraint.validator';
import { CreateCardsPageDto } from '../dto/create-page.dto';
import { CardEntity, CardsPageEntity } from '../entities/pages-cards.entity';
import { PAGES_CARDS_TYPE } from '../pages-cards.constants';
import { PagesCardsValidationException } from '../pages-cards.exceptions';

import { CardsPageNestedBuilderService } from './page-create-nested-builder.service';

describe('CardsPageNestedBuilderService', () => {
	let module: TestingModule | undefined;
	let service: CardsPageNestedBuilderService;
	let ormDataSource: OrmDataSource;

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

	beforeEach(async () => {
		const cardRepository = {
			create: jest.fn().mockImplementation((x): CardEntity => x),
		};

		module = await Test.createTestingModule({
			providers: [
				CardsPageNestedBuilderService,
				{
					provide: OrmDataSource,
					useValue: {
						getRepository: jest.fn((cls) => {
							if (cls === CardEntity) return cardRepository;
							return null;
						}),
					},
				},
				{
					provide: DisplaysService,
					useValue: {
						findOne: jest.fn().mockResolvedValue(mockDisplay),
					},
				},
				DisplayExistsConstraint,
			],
		}).compile();

		useContainer(module, { fallbackOnErrors: true });

		service = module.get(CardsPageNestedBuilderService);
		ormDataSource = module.get(OrmDataSource);
	});

	afterEach(async () => {
		const moduleToClose = module;
		module = undefined;
		await moduleToClose?.close();
		jest.clearAllMocks();
	});

	it('should be defined', () => {
		expect(service).toBeDefined();
		expect(ormDataSource).toBeDefined();
	});

	it('should support "cards" page type', () => {
		const result = service.supports({ type: PAGES_CARDS_TYPE } as CreateCardsPageDto);
		expect(result).toBe(true);
	});

	it('should not support other page types', () => {
		const result = service.supports({ type: 'tiles' } as unknown as CreatePageDto);
		expect(result).toBe(false);
	});

	const build = async (card: object): Promise<CardsPageEntity> => {
		const page = new CardsPageEntity();
		page.id = uuid().toString();

		const dto = { type: PAGES_CARDS_TYPE, title: 'Test Page', order: 1, displays: [], cards: [card] };

		await service.build(dto as CreateCardsPageDto, page);

		return page;
	};

	it('should build cards without tiles and data sources', async () => {
		const page = await build({ title: 'Card 1', order: 1 });

		expect(page.cards).toHaveLength(1);
		expect(page.cards[0]).toMatchObject({ title: 'Card 1', tiles: [], dataSource: [] });
	});

	it.each(['tiles', 'data_source'])('should refuse cards with %s', async (field) => {
		await expect(build({ title: 'Card 1', order: 1, [field]: [{ type: 'mock' }] })).rejects.toThrow(
			PagesCardsValidationException,
		);
	});

	it('should throw validation error if DTO is invalid', async () => {
		await expect(service['validateDto'](class {}, {})).rejects.toThrow(PagesCardsValidationException);
	});
});
