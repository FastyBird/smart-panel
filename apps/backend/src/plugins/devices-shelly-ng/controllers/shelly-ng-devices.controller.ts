import { validate } from 'class-validator';

import { Body, Controller, Get, NotFoundException, Param, Post, UnprocessableEntityException } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';

import { ExtensionLoggerService, createExtensionLogger } from '../../../common/logger';
import { toInstance } from '../../../common/utils/transform.utils';
import { describeValidationErrors } from '../../../common/validation/validation-errors.utils';
import {
	ApiBadRequestResponse,
	ApiInternalServerErrorResponse,
	ApiNotFoundResponse,
	ApiSuccessResponse,
	ApiUnprocessableEntityResponse,
} from '../../../modules/swagger/decorators/api-documentation.decorator';
import {
	DESCRIPTORS,
	DEVICES_SHELLY_NG_PLUGIN_API_TAG_NAME,
	DEVICES_SHELLY_NG_PLUGIN_NAME,
} from '../devices-shelly-ng.constants';
import { DevicesShellyNgException } from '../devices-shelly-ng.exceptions';
import { ReqAdoptDevicesDto } from '../dto/adopt-devices.dto';
import { DevicesShellyNgPluginReqGetInfo } from '../dto/shelly-ng-get-info.dto';
import { MappingLoaderService } from '../mappings';
import {
	ShellyNgAdoptionResponseModel,
	ShellyNgDeviceInfoResponseModel,
	ShellyNgDiscoverySessionResponseModel,
	ShellyNgMappingReloadResponseModel,
	ShellyNgSupportedDevicesResponseModel,
} from '../models/shelly-ng-response.model';
import { ShellyNgDeviceInfoModel, ShellyNgSupportedDeviceModel } from '../models/shelly-ng.model';
import { DeviceManagerService } from '../services/device-manager.service';
import { ShellyNgAdoptionService } from '../services/shelly-ng-adoption.service';
import { ShellyNgDiscoveryService } from '../services/shelly-ng-discovery.service';

@ApiTags(DEVICES_SHELLY_NG_PLUGIN_API_TAG_NAME)
@Controller('devices')
export class ShellyNgDevicesController {
	private readonly logger: ExtensionLoggerService = createExtensionLogger(
		DEVICES_SHELLY_NG_PLUGIN_NAME,
		'ShellyNgDevicesController',
	);

	constructor(
		private readonly deviceManagerService: DeviceManagerService,
		private readonly mappingLoaderService: MappingLoaderService,
		private readonly discoveryService: ShellyNgDiscoveryService,
		private readonly adoptionService: ShellyNgAdoptionService,
	) {}

	@ApiOperation({
		tags: [DEVICES_SHELLY_NG_PLUGIN_API_TAG_NAME],
		summary: 'Start Shelly NG discovery wizard scan',
		description:
			'Starts a short-lived mDNS discovery session for Shelly Next-Generation devices. The session can be polled by the admin wizard and enriched with manual host lookups.',
		operationId: 'create-devices-shelly-ng-plugin-discovery',
	})
	@ApiSuccessResponse(
		ShellyNgDiscoverySessionResponseModel,
		'Shelly NG discovery session was started. The response includes session timing and discovered device candidates.',
	)
	@ApiInternalServerErrorResponse('Internal server error')
	@Post('discovery')
	async startDiscovery(): Promise<ShellyNgDiscoverySessionResponseModel> {
		const response = new ShellyNgDiscoverySessionResponseModel();
		response.data = await this.discoveryService.start({ duration: 30 });

		return response;
	}

	@ApiOperation({
		tags: [DEVICES_SHELLY_NG_PLUGIN_API_TAG_NAME],
		summary: 'Get Shelly NG discovery wizard scan',
		description:
			'Returns the current state of a Shelly NG discovery session, including remaining scan time and discovered device candidates.',
		operationId: 'get-devices-shelly-ng-plugin-discovery',
	})
	@ApiSuccessResponse(ShellyNgDiscoverySessionResponseModel, 'Shelly NG discovery session was successfully retrieved.')
	@ApiNotFoundResponse('Discovery session could not be found')
	@ApiInternalServerErrorResponse('Internal server error')
	// The wizard polls this route once per second for the duration of a scan, so
	// the default 30 req/60s budget is spent before the scan finishes and every
	// later request — including adopting the discovered devices — gets a 429.
	// Reading a discovery session is an in-memory lookup with no I/O, so a higher
	// ceiling costs nothing while still bounding abuse.
	@Throttle({ default: { limit: 240, ttl: 60000 } })
	@Get('discovery/:id')
	getDiscovery(@Param('id') id: string): ShellyNgDiscoverySessionResponseModel {
		const session = this.discoveryService.get(id);

		if (session === null) {
			throw new NotFoundException('Discovery session could not be found');
		}

		const response = new ShellyNgDiscoverySessionResponseModel();
		response.data = session;

		return response;
	}

	@ApiOperation({
		tags: [DEVICES_SHELLY_NG_PLUGIN_API_TAG_NAME],
		summary: 'Add a manual Shelly NG discovery wizard lookup',
		description:
			'Adds a manually entered hostname or IP address to an existing Shelly NG discovery session. Password-protected devices can be verified by providing their password.',
		operationId: 'create-devices-shelly-ng-plugin-discovery-manual',
	})
	@ApiBody({
		type: DevicesShellyNgPluginReqGetInfo,
		description: 'Manual Shelly NG discovery lookup data',
	})
	@ApiSuccessResponse(
		ShellyNgDiscoverySessionResponseModel,
		'Manual lookup was added to the Shelly NG discovery session.',
	)
	@ApiBadRequestResponse('Invalid request data')
	@ApiNotFoundResponse('Discovery session could not be found')
	@ApiInternalServerErrorResponse('Internal server error')
	@Post('discovery/:id/manual')
	async addManualDiscoveryDevice(
		@Param('id') id: string,
		@Body() createDto: DevicesShellyNgPluginReqGetInfo,
	): Promise<ShellyNgDiscoverySessionResponseModel> {
		const session = await this.discoveryService.manual(id, {
			hostname: createDto.data.hostname,
			password: createDto.data.password,
		});

		if (session === null) {
			throw new NotFoundException('Discovery session could not be found');
		}

		const response = new ShellyNgDiscoverySessionResponseModel();
		response.data = session;

		return response;
	}

	@ApiOperation({
		tags: [DEVICES_SHELLY_NG_PLUGIN_API_TAG_NAME],
		summary: 'Fetch information about a Shelly NG device',
		description:
			'Retrieves detailed information about a Shelly Next-Generation device by connecting to it using the provided hostname or IP address. The response includes device identification, firmware version, authentication settings, and available components.',
		operationId: 'create-devices-shelly-ng-plugin-device-info',
	})
	@ApiBody({
		type: DevicesShellyNgPluginReqGetInfo,
		description: 'The data required to fetch device information',
	})
	@ApiSuccessResponse(
		ShellyNgDeviceInfoResponseModel,
		'Device information was successfully retrieved. The response includes device identification, firmware version, authentication settings, and available components.',
	)
	@ApiBadRequestResponse('Invalid request data')
	@ApiNotFoundResponse('Device info could not be fetched')
	@ApiUnprocessableEntityResponse('Device info model could not be created')
	@ApiInternalServerErrorResponse('Internal server error')
	@Post('info')
	async getInfo(@Body() createDto: DevicesShellyNgPluginReqGetInfo): Promise<ShellyNgDeviceInfoResponseModel> {
		let deviceInfo: Awaited<ReturnType<typeof this.deviceManagerService.getDeviceInfo>>;

		try {
			deviceInfo = await this.deviceManagerService.getDeviceInfo(createDto.data.hostname, createDto.data.password);
		} catch (error) {
			if (error instanceof DevicesShellyNgException) {
				throw new NotFoundException('Device info could not be fetched. Please try again later');
			}

			throw error;
		}

		const shellyDeviceInfo = toInstance(ShellyNgDeviceInfoModel, {
			...deviceInfo,
			firmware: deviceInfo.ver,
			authentication: {
				domain: deviceInfo.auth_domain,
				enabled: deviceInfo.auth_en,
			},
		});

		const errors = await validate(shellyDeviceInfo, {
			whitelist: true,
			forbidNonWhitelisted: true,
			stopAtFirstError: false,
		});

		if (errors.length > 0) {
			this.logger.error(`Validation failed: ${describeValidationErrors(errors)}`);

			throw new UnprocessableEntityException('Device info model could not be created');
		}

		const response = new ShellyNgDeviceInfoResponseModel();
		response.data = shellyDeviceInfo;

		return response;
	}

	@ApiOperation({
		tags: [DEVICES_SHELLY_NG_PLUGIN_API_TAG_NAME],
		summary: 'Get list of supported Shelly NG devices',
		description:
			'Retrieves a comprehensive list of all Shelly Next-Generation device models that are supported by this plugin. Each entry includes device specifications, available components, and supported categories.',
		operationId: 'get-devices-shelly-ng-plugin-supported',
	})
	@ApiSuccessResponse(
		ShellyNgSupportedDevicesResponseModel,
		'A list of supported Shelly NG devices was successfully retrieved. Each entry includes device specifications, available components, and supported categories.',
	)
	@ApiBadRequestResponse('Invalid request parameters')
	@ApiNotFoundResponse('Supported devices list could not be retrieved')
	@ApiInternalServerErrorResponse('Internal server error')
	@Get('supported')
	async getSupported(): Promise<ShellyNgSupportedDevicesResponseModel> {
		const devices: ShellyNgSupportedDeviceModel[] = [];

		for (const [group, spec] of Object.entries(DESCRIPTORS)) {
			const deviceSpec = toInstance(ShellyNgSupportedDeviceModel, {
				...spec,
				group,
			});

			const errors = await validate(deviceSpec, {
				whitelist: true,
				forbidNonWhitelisted: true,
				stopAtFirstError: false,
			});

			if (errors.length > 0) {
				this.logger.error(`Validation failed: ${describeValidationErrors(errors)}`);

				continue;
			}

			devices.push(deviceSpec);
		}

		const response = new ShellyNgSupportedDevicesResponseModel();
		response.data = devices;

		return response;
	}

	@ApiOperation({
		tags: [DEVICES_SHELLY_NG_PLUGIN_API_TAG_NAME],
		summary: 'Reload YAML mapping configurations',
		description:
			'Reloads all YAML mapping configuration files from built-in and user directories. This is useful after modifying custom mapping files without restarting the application. The cache is cleared before reloading. Returns validation results including any errors or warnings encountered during reload.',
		operationId: 'post-devices-shelly-ng-plugin-reload-mappings',
	})
	@ApiSuccessResponse(
		ShellyNgMappingReloadResponseModel,
		'Mapping configurations reload operation completed. Returns statistics about loaded mappings, cache status, and any validation errors or warnings.',
	)
	@ApiInternalServerErrorResponse('Internal server error during mapping reload')
	@Post('mappings/reload')
	reloadMappings(): ShellyNgMappingReloadResponseModel {
		try {
			const reloadResult = this.mappingLoaderService.reload();
			const cacheStats = this.mappingLoaderService.getCacheStats();
			const loadResults = this.mappingLoaderService.getLoadResults();

			// Collect all errors and warnings for detailed reporting
			const allErrors: string[] = [];
			const allWarnings: string[] = [];

			for (const result of loadResults) {
				if (result.errors) {
					allErrors.push(...result.errors.map((e) => `${result.source}: ${e}`));
				}
				if (result.warnings) {
					allWarnings.push(...result.warnings.map((w) => `${result.source}: ${w}`));
				}
			}

			if (reloadResult.success) {
				this.logger.log('Mapping configurations reloaded successfully', {
					mappingsLoaded: reloadResult.mappingsLoaded,
					filesLoaded: reloadResult.filesLoaded,
					warnings: reloadResult.warnings,
					cacheSize: cacheStats.size,
				});
			} else {
				this.logger.warn('Mapping configurations reloaded with errors', {
					mappingsLoaded: reloadResult.mappingsLoaded,
					filesLoaded: reloadResult.filesLoaded,
					filesFailed: reloadResult.filesFailed,
					errors: reloadResult.errors,
					warnings: reloadResult.warnings,
					errorDetails: allErrors.slice(0, 10), // Limit to first 10 errors in log
				});
			}

			const response = new ShellyNgMappingReloadResponseModel();
			response.data = {
				success: reloadResult.success,
				cacheStats,
				reloadStats: {
					mappingsLoaded: reloadResult.mappingsLoaded,
					filesLoaded: reloadResult.filesLoaded,
					filesFailed: reloadResult.filesFailed,
					errors: reloadResult.errors,
					warnings: reloadResult.warnings,
					errorDetails: allErrors.length > 0 ? allErrors : undefined,
					warningDetails: allWarnings.length > 0 ? allWarnings : undefined,
				},
			};

			return response;
		} catch (error) {
			this.logger.error('Failed to reload mapping configurations', {
				error: error instanceof Error ? error.message : String(error),
				stack: error instanceof Error ? error.stack : undefined,
			});

			throw new UnprocessableEntityException('Failed to reload mapping configurations');
		}
	}

	@ApiOperation({
		tags: [DEVICES_SHELLY_NG_PLUGIN_API_TAG_NAME],
		summary: 'Adopt discovered Shelly NG devices',
		description:
			'Adopts a selection of discovered devices in a single request. Each device is adopted independently and its outcome reported separately, so one device that can not be adopted does not discard the rest of the selection. A device the connector has already registered on its own is updated rather than reported as a conflict.',
		operationId: 'create-devices-shelly-ng-plugin-adopt',
	})
	@ApiBody({ type: ReqAdoptDevicesDto, description: 'The devices to adopt' })
	@ApiSuccessResponse(ShellyNgAdoptionResponseModel, 'Returns the outcome for each device in the selection')
	@ApiBadRequestResponse('Invalid request data')
	@ApiInternalServerErrorResponse('Internal server error')
	@Post('adopt')
	async adopt(@Body() body: ReqAdoptDevicesDto): Promise<ShellyNgAdoptionResponseModel> {
		this.logger.debug(`Incoming request to adopt ${body.data.devices.length} device(s)`);

		const response = new ShellyNgAdoptionResponseModel();

		response.data = await this.adoptionService.adopt(body.data.devices);

		return response;
	}
}
