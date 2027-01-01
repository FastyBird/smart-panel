/*
eslint-disable @typescript-eslint/unbound-method
*/
/*
Reason: The mocking and test setup requires dynamic assignment and
handling of Jest mocks, which ESLint rules flag unnecessarily.
*/
import { EntityManager, Repository } from 'typeorm';
import { v4 as uuid } from 'uuid';

import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';

import { toInstance } from '../../../common/utils/transform.utils';
import { TokenOwnerType } from '../../auth/auth.constants';
import { TokensService } from '../../auth/services/tokens.service';
import { ConnectionState, HomeMode } from '../displays.constants';
import { RegisterDisplayDto } from '../dto/register-display.dto';
import { DisplayEntity } from '../entities/displays.entity';

import { DisplayTokenService } from './display-token.service';
import { DisplaysService } from './displays.service';
import { RegistrationService } from './registration.service';

describe('RegistrationService', () => {
	let module: TestingModule | undefined;
	let service: RegistrationService;
	let displaysService: DisplaysService;
	let tokensService: TokensService;
	let displayTokenService: DisplayTokenService;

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
		updatedAt: null,
	};

	const mockToken = 'mock-jwt-token-for-display';

	beforeEach(async () => {
		const mockRepository = {
			manager: {
				update: jest.fn().mockResolvedValue({ affected: 1 }),
				transaction: jest.fn(function (this: EntityManager, work: (manager: EntityManager) => Promise<unknown>) {
					return work(this);
				}),
			},
		} as unknown as Repository<DisplayEntity>;

		module = await Test.createTestingModule({
			providers: [
				RegistrationService,
				{
					provide: DisplaysService,
					useValue: {
						reconcileDevice: jest.fn(),
						findByMacAddress: jest.fn(),
						create: jest.fn(),
						update: jest.fn(),
					},
				},
				{
					provide: TokensService,
					useValue: {
						revokeByOwnerId: jest.fn(),
					},
				},
				{
					provide: DisplayTokenService,
					useValue: {
						issue: jest.fn().mockResolvedValue({ accessToken: mockToken, tokenId: uuid(), expiresAt: new Date() }),
					},
				},
				{
					provide: getRepositoryToken(DisplayEntity),
					useValue: mockRepository,
				},
			],
		}).compile();

		service = module.get<RegistrationService>(RegistrationService);
		displaysService = module.get<DisplaysService>(DisplaysService);
		tokensService = module.get<TokensService>(TokensService);
		displayTokenService = module.get<DisplayTokenService>(DisplayTokenService);

		// Store module reference for later use in tests

		(service as { testModule?: TestingModule }).testModule = module;
	});

	afterEach(async () => {
		const moduleToClose = module;
		module = undefined;
		await moduleToClose?.close();
		jest.clearAllMocks();
	});

	it('should be defined', () => {
		expect(service).toBeDefined();
		expect(displaysService).toBeDefined();
		expect(tokensService).toBeDefined();
		expect(displayTokenService).toBeDefined();
	});

	describe('registerDisplay', () => {
		it('should create a new display and return token when display does not exist', async () => {
			const registerDto: RegisterDisplayDto = {
				mac_address: 'AA:BB:CC:DD:EE:FF',
				version: '1.0.0',
				build: '42',
				screen_width: 1920,
				screen_height: 1080,
				pixel_ratio: 1.5,
				unit_size: 8,
				rows: 12,
				cols: 24,
			};

			jest.spyOn(displaysService, 'findByMacAddress').mockResolvedValue(null);
			jest.spyOn(displaysService, 'create').mockResolvedValue(toInstance(DisplayEntity, mockDisplay));

			const result = await service.registerDisplay(registerDto, 'FlutterApp', '127.0.0.1');

			expect(result.display).toEqual(toInstance(DisplayEntity, { ...mockDisplay, registeredFromIp: '127.0.0.1' }));
			expect(result.accessToken).toBe(mockToken);
			expect(displaysService.findByMacAddress).toHaveBeenCalledWith(registerDto.mac_address);
			expect(displaysService.create).toHaveBeenCalledWith({
				macAddress: registerDto.mac_address,
				version: registerDto.version,
				build: registerDto.build,
				screenWidth: registerDto.screen_width,
				screenHeight: registerDto.screen_height,
				pixelRatio: registerDto.pixel_ratio,
				unitSize: registerDto.unit_size,
				rows: registerDto.rows,
				cols: registerDto.cols,
				audioOutputSupported: false,
				audioInputSupported: false,
				registeredFromIp: '127.0.0.1',
			});
			expect(displayTokenService.issue).toHaveBeenCalledWith(result.display);
		});

		it('should update existing display and revoke old tokens', async () => {
			const registerDto: RegisterDisplayDto = {
				mac_address: 'AA:BB:CC:DD:EE:FF',
				version: '2.0.0',
				build: '100',
				screen_width: 1920,
				screen_height: 1080,
				pixel_ratio: 1.5,
				unit_size: 8,
				rows: 12,
				cols: 24,
			};

			const updatedDisplay = { ...mockDisplay, version: '2.0.0', build: '100' };

			jest.spyOn(displaysService, 'findByMacAddress').mockResolvedValue(toInstance(DisplayEntity, mockDisplay));
			jest.spyOn(displaysService, 'update').mockResolvedValue(toInstance(DisplayEntity, updatedDisplay));
			jest.spyOn(tokensService, 'revokeByOwnerId').mockResolvedValue(undefined);

			const testModule = (service as { testModule?: TestingModule }).testModule;
			const mockRepository = testModule.get<Repository<DisplayEntity>>(getRepositoryToken(DisplayEntity));
			const result = await service.registerDisplay(registerDto, 'FlutterApp', '127.0.0.1');

			expect(result.display.version).toBe('2.0.0');
			expect(result.accessToken).toBe(mockToken);
			expect(displaysService.findByMacAddress).toHaveBeenCalledWith(registerDto.mac_address);
			expect(tokensService.revokeByOwnerId).toHaveBeenCalledWith(
				mockDisplay.id,
				TokenOwnerType.DISPLAY,
				mockRepository.manager,
			);
			expect(displaysService.update).toHaveBeenCalledWith(mockDisplay.id, {
				version: registerDto.version,
				build: registerDto.build,
				screen_width: registerDto.screen_width,
				screen_height: registerDto.screen_height,
				pixel_ratio: registerDto.pixel_ratio,
				unit_size: registerDto.unit_size,
				rows: registerDto.rows,
				cols: registerDto.cols,
			});
			expect(mockRepository.manager.update).toHaveBeenCalledWith(DisplayEntity, mockDisplay.id, {
				registeredFromIp: '127.0.0.1',
			});
		});

		it('should use default values when optional fields are not provided', async () => {
			const registerDto: RegisterDisplayDto = {
				mac_address: 'AA:BB:CC:DD:EE:FF',
				version: '1.0.0',
			};

			jest.spyOn(displaysService, 'findByMacAddress').mockResolvedValue(null);
			jest.spyOn(displaysService, 'create').mockResolvedValue(toInstance(DisplayEntity, mockDisplay));

			await service.registerDisplay(registerDto, 'FlutterApp', '192.168.1.100');

			expect(displaysService.create).toHaveBeenCalledWith({
				macAddress: registerDto.mac_address,
				version: registerDto.version,
				build: null,
				screenWidth: 0,
				screenHeight: 0,
				pixelRatio: 1,
				unitSize: 8,
				rows: 12,
				cols: 24,
				audioOutputSupported: false,
				audioInputSupported: false,
				registeredFromIp: '192.168.1.100',
			});
		});
	});
});
