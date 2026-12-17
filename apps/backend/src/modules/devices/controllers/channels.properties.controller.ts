import { validate } from 'class-validator';
import { FastifyRequest as Request, FastifyReply as Response } from 'fastify';

import {
	BadRequestException,
	Body,
	Controller,
	Delete,
	Get,
	HttpCode,
	NotFoundException,
	Param,
	ParseUUIDPipe,
	Patch,
	Post,
	Query,
	Req,
	Res,
	UnprocessableEntityException,
	UseInterceptors,
} from '@nestjs/common';
import { ApiBody, ApiNoContentResponse, ApiOperation, ApiParam, ApiQuery, ApiTags } from '@nestjs/swagger';

import { createExtensionLogger } from '../../../common/logger/extension-logger.service';
import { toInstance } from '../../../common/utils/transform.utils';
import { describeValidationErrors } from '../../../common/validation/validation-errors.utils';
import { ValidationExceptionFactory } from '../../../common/validation/validation-exception-factory';
import { setLocationHeader } from '../../api/utils/location-header.utils';
import {
	ApiBadRequestResponse,
	ApiCreatedSuccessResponse,
	ApiInternalServerErrorResponse,
	ApiNotFoundResponse,
	ApiSuccessResponse,
	ApiUnprocessableEntityResponse,
} from '../../swagger/decorators/api-documentation.decorator';
import {
	DEVICES_MODULE_API_TAG_NAME,
	DEVICES_MODULE_NAME,
	DEVICES_MODULE_PREFIX,
	PermissionType,
} from '../devices.constants';
import { DevicesException } from '../devices.exceptions';
import { CreateChannelPropertyDto, ReqCreateChannelPropertyDto } from '../dto/create-channel-property.dto';
import { QueryPropertyTimeseriesDto } from '../dto/query-property-timeseries.dto';
import { ReqUpdateChannelPropertyDto, UpdateChannelPropertyDto } from '../dto/update-channel-property.dto';
import { ChannelEntity, ChannelPropertyEntity } from '../entities/devices.entity';
import {
	PropertyCommandEntryInterceptor,
	readPropertyCommandEntry,
} from '../interceptors/property-command-entry.interceptor';
import {
	ChannelPropertiesResponseModel,
	ChannelPropertyResponseModel,
	PropertyTimeseriesResponseModel,
} from '../models/devices-response.model';
import {
	ChannelPropertyTypeMapping,
	ChannelsPropertiesTypeMapperService,
} from '../services/channels.properties-type-mapper.service';
import { ChannelsPropertiesService } from '../services/channels.properties.service';
import { ChannelsService } from '../services/channels.service';
import { PropertyCommandService } from '../services/property-command.service';
import { PropertyTimeseriesService, TIMESERIES_BUCKETS } from '../services/property-timeseries.service';

@ApiTags(DEVICES_MODULE_API_TAG_NAME)
@Controller('channels/:channelId/properties')
export class ChannelsPropertiesController {
	private readonly logger = createExtensionLogger(DEVICES_MODULE_NAME, 'ChannelsPropertiesController');

	constructor(
		private readonly channelsService: ChannelsService,
		private readonly channelsPropertiesService: ChannelsPropertiesService,
		private readonly channelsPropertiesMapperService: ChannelsPropertiesTypeMapperService,
		private readonly propertyTimeseriesService: PropertyTimeseriesService,
		private readonly propertyCommandService: PropertyCommandService,
	) {}

	@ApiOperation({
		tags: [DEVICES_MODULE_API_TAG_NAME],
		summary: 'Retrieve a list of all available channel properties',
		description:
			"Fetches all properties associated with a specific channel. The response includes metadata for each property, such as category, name, permissions, data type, unit, and current value, along with the associated channel's unique identifier.",
		operationId: 'get-devices-module-channel-properties',
	})
	@ApiParam({ name: 'channelId', type: 'string', format: 'uuid', description: 'Channel ID' })
	@ApiSuccessResponse(
		ChannelPropertiesResponseModel,
		'A list of properties successfully retrieved. Each property includes its metadata (ID, name, category, data type, unit, and value), associated channel, and timestamps.',
	)
	@ApiBadRequestResponse('Invalid UUID format')
	@ApiNotFoundResponse('Channel not found')
	@ApiInternalServerErrorResponse('Internal server error')
	@Get()
	async findAll(
		@Param('channelId', new ParseUUIDPipe({ version: '4' })) channelId: string,
	): Promise<ChannelPropertiesResponseModel> {
		this.logger.debug(`Fetching all properties for channelId=${channelId}`);

		const channel = await this.getChannelOrThrow(channelId);

		const properties = await this.channelsPropertiesService.findAll(channel.id);

		this.logger.debug(`Retrieved ${properties.length} properties for channelId=${channel.id}`);

		const response = new ChannelPropertiesResponseModel();

		response.data = properties;

		return response;
	}

	@ApiOperation({
		tags: [DEVICES_MODULE_API_TAG_NAME],
		summary: 'Retrieve details of a specific property for a channel',
		description:
			"Fetches detailed information about a specific property associated with a channel. The response includes metadata such as the property's name, category, value, and associated channel.",
		operationId: 'get-devices-module-channel-property',
	})
	@ApiParam({ name: 'channelId', type: 'string', format: 'uuid', description: 'Channel ID' })
	@ApiParam({ name: 'id', type: 'string', format: 'uuid', description: 'Property ID' })
	@ApiSuccessResponse(
		ChannelPropertyResponseModel,
		"The property details were successfully retrieved. The response includes the property's metadata (ID, name, category, data type, unit, and value), associated channel, and timestamps.",
	)
	@ApiBadRequestResponse('Invalid UUID format')
	@ApiNotFoundResponse('Channel or property not found')
	@ApiInternalServerErrorResponse('Internal server error')
	@Get(':id')
	async findOne(
		@Param('channelId', new ParseUUIDPipe({ version: '4' })) channelId: string,
		@Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
	): Promise<ChannelPropertyResponseModel> {
		this.logger.debug(`Fetching channel id=${id} for channelId=${channelId}`);

		const channel = await this.getChannelOrThrow(channelId);

		const property = await this.getOneOrThrow(id, channel.id);

		this.logger.debug(`Found property id=${property.id} for channelId=${channel.id}`);

		const response = new ChannelPropertyResponseModel();

		response.data = property;

		return response;
	}

	@ApiOperation({
		tags: [DEVICES_MODULE_API_TAG_NAME],
		summary: 'Get timeseries data for a specific property.',
		description:
			'Retrieves historical timeseries data for a property within a specified time range. Supports optional downsampling via bucket parameter. Returns empty array if no data exists, and an error if the storage cannot be read.',
		operationId: 'get-devices-module-channel-property-timeseries',
	})
	@ApiParam({ name: 'channelId', type: 'string', format: 'uuid', description: 'Channel ID' })
	@ApiParam({ name: 'id', type: 'string', format: 'uuid', description: 'Property ID' })
	@ApiQuery({ name: 'from', type: 'string', required: false, description: 'Start date (ISO 8601 format)' })
	@ApiQuery({ name: 'to', type: 'string', required: false, description: 'End date (ISO 8601 format)' })
	@ApiQuery({
		name: 'bucket',
		enum: TIMESERIES_BUCKETS,
		required: false,
		description: 'Time bucket for aggregation, or `raw` for every stored point',
	})
	@ApiQuery({
		name: 'include_previous',
		type: 'boolean',
		required: false,
		description: 'Also return the last value stored before the range',
	})
	@ApiSuccessResponse(
		PropertyTimeseriesResponseModel,
		'The timeseries data was successfully retrieved. The response includes the timeseries data for the property, including the timestamp, value, and metadata.',
	)
	@ApiBadRequestResponse('Invalid UUID format or invalid date format')
	@ApiNotFoundResponse('Channel or property not found')
	@ApiInternalServerErrorResponse('Internal server error')
	@Get(':id/timeseries')
	async getTimeseries(
		@Param('channelId', new ParseUUIDPipe({ version: '4' })) channelId: string,
		@Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
		@Query() query: QueryPropertyTimeseriesDto,
	): Promise<PropertyTimeseriesResponseModel> {
		this.logger.debug(
			`[TIMESERIES] Fetching timeseries for property id=${id} channelId=${channelId} from=${query.from ?? 'default'} to=${query.to ?? 'default'} bucket=${query.bucket ?? 'auto'}`,
		);

		const channel = await this.getChannelOrThrow(channelId);
		const property = await this.getOneOrThrow(id, channel.id);

		// Determine time range: use query params or default to last 24 hours
		const to = query.to ? new Date(query.to) : new Date();
		const from = query.from ? new Date(query.from) : new Date(to.getTime() - 24 * 60 * 60 * 1000);

		if (isNaN(from.getTime())) {
			throw new BadRequestException([JSON.stringify({ field: 'from', reason: 'Invalid date format.' })]);
		}

		if (isNaN(to.getTime())) {
			throw new BadRequestException([JSON.stringify({ field: 'to', reason: 'Invalid date format.' })]);
		}

		const result = await this.propertyTimeseriesService.queryTimeseries(
			property,
			from,
			to,
			query.bucket,
			query.include_previous,
		);

		this.logger.debug(
			`[TIMESERIES] Retrieved ${result.points.length} points for property id=${property.id} channelId=${channel.id}`,
		);

		const response = new PropertyTimeseriesResponseModel();

		response.data = result;

		return response;
	}

	@ApiOperation({
		tags: [DEVICES_MODULE_API_TAG_NAME],
		summary: 'Create a new property for a channel',
		description:
			'Creates a new property for a channel, such as thermostat mode or brightness level. The property includes metadata like category, permissions, data type, unit, and initial value. The response provides the full representation of the created property along with a Location header containing the URI for the new property resource.',
		operationId: 'create-devices-module-channel-property',
	})
	@ApiParam({ name: 'channelId', type: 'string', format: 'uuid', description: 'Channel ID' })
	@ApiBody({ type: ReqCreateChannelPropertyDto, description: 'The data required to create a new property' })
	@ApiCreatedSuccessResponse(
		ChannelPropertyResponseModel,
		'The property was successfully created. The response includes the complete details of the newly created property, such as its unique identifier, name, category, data type, unit, and value, associated channel, and timestamps.',
		'/api/v1/modules/devices/channels/123e4567-e89b-12d3-a456-426614174000/properties/223e4567-e89b-12d3-a456-426614174000',
	)
	@ApiBadRequestResponse('Invalid UUID format, invalid request data, or unsupported property type')
	@ApiNotFoundResponse('Channel not found')
	@ApiUnprocessableEntityResponse('Channel property could not be created')
	@ApiInternalServerErrorResponse('Internal server error')
	@Post()
	async create(
		@Param('channelId', new ParseUUIDPipe({ version: '4' })) channelId: string,
		@Body() createDto: { data: object },
		@Res({ passthrough: true }) res: Response,
		@Req() req: Request,
	): Promise<ChannelPropertyResponseModel> {
		this.logger.debug(`Incoming request to create a new property for channelId=${channelId}`);

		const channel = await this.getChannelOrThrow(channelId);

		const type: string | undefined =
			'type' in createDto.data && typeof createDto.data.type === 'string' ? createDto.data.type : undefined;

		if (!type) {
			this.logger.error(`Missing required field: type for channelId=${channel.id}`);

			throw new BadRequestException([
				JSON.stringify({ field: 'type', reason: 'Channel property type attribute is required.' }),
			]);
		}

		let mapping: ChannelPropertyTypeMapping<ChannelPropertyEntity, CreateChannelPropertyDto, UpdateChannelPropertyDto>;

		try {
			mapping = this.channelsPropertiesMapperService.getMapping<
				ChannelPropertyEntity,
				CreateChannelPropertyDto,
				UpdateChannelPropertyDto
			>(type);
		} catch (error) {
			const err = error as Error;

			this.logger.error(`[ERROR] Unsupported channel property type: ${type} for channelId=${channel.id}`, {
				message: err.message,
				stack: err.stack,
			});

			if (error instanceof DevicesException) {
				throw new BadRequestException([
					JSON.stringify({ field: 'type', reason: `Unsupported channel property type: ${type}` }),
				]);
			}

			throw error;
		}

		const dtoInstance = toInstance(mapping.createDto, createDto.data, {
			excludeExtraneousValues: false,
		});

		const errors = await validate(dtoInstance, {
			whitelist: true,
			forbidNonWhitelisted: true,
			stopAtFirstError: false,
		});

		if (errors.length > 0) {
			this.logger.error(
				`[VALIDATION FAILED] Validation failed for channel creation error=${describeValidationErrors(errors)} for channelId=${channel.id}`,
			);

			throw ValidationExceptionFactory.createException(errors);
		}

		try {
			const property = await this.channelsPropertiesService.create(channel.id, dtoInstance);

			this.logger.debug(`Successfully created property id=${property.id} for channelId=${channel.id}`);

			setLocationHeader(req, res, DEVICES_MODULE_PREFIX, 'channels', channel.id, 'properties', property.id);

			const response = new ChannelPropertyResponseModel();

			response.data = property;

			return response;
		} catch (error) {
			if (error instanceof DevicesException) {
				throw new UnprocessableEntityException('Channel property could not be created. Please try again later');
			}

			throw error;
		}
	}

	@ApiOperation({
		tags: [DEVICES_MODULE_API_TAG_NAME],
		summary: 'Update an existing property for a specific channel',
		description:
			"Partially updates the details of a specific property associated with a channel. This operation allows modifications to attributes such as the property's name, value, or metadata, while preserving its unique identifier and association with the channel.",
		operationId: 'update-devices-module-channel-property',
	})
	@ApiParam({ name: 'channelId', type: 'string', format: 'uuid', description: 'Channel ID' })
	@ApiParam({ name: 'id', type: 'string', format: 'uuid', description: 'Property ID' })
	@ApiBody({ type: ReqUpdateChannelPropertyDto, description: 'The data required to update an existing property' })
	@ApiSuccessResponse(
		ChannelPropertyResponseModel,
		'The property was successfully updated. The response includes the complete details of the updated property, such as its unique identifier, name, category, data type, unit, and value, associated channel, and timestamps.',
	)
	@ApiBadRequestResponse('Invalid UUID format or unsupported property type')
	@ApiNotFoundResponse('Channel or property not found')
	@ApiUnprocessableEntityResponse('Channel property could not be updated')
	@ApiInternalServerErrorResponse('Internal server error')
	@UseInterceptors(PropertyCommandEntryInterceptor)
	@Patch(':id')
	async update(
		@Param('channelId', new ParseUUIDPipe({ version: '4' })) channelId: string,
		@Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
		@Body() updateDto: { data: UpdateChannelPropertyDto },
		@Req() req?: Request,
	): Promise<ChannelPropertyResponseModel> {
		this.logger.debug(`Incoming update request for property id=${id} for channelId=${channelId}`);

		const channel = await this.getChannelOrThrow(channelId);
		const property = await this.getOneOrThrow(id, channel.id);

		let mapping: ChannelPropertyTypeMapping<ChannelPropertyEntity, CreateChannelPropertyDto, UpdateChannelPropertyDto>;

		try {
			mapping = this.channelsPropertiesMapperService.getMapping<
				ChannelPropertyEntity,
				CreateChannelPropertyDto,
				UpdateChannelPropertyDto
			>(property.type);
		} catch (error) {
			const err = error as Error;

			this.logger.error(
				`[ERROR] Unsupported channel property type for update: ${channel.type} id=${id} for channelId=${channelId}`,
				{
					message: err.message,
					stack: err.stack,
				},
			);

			if (error instanceof DevicesException) {
				throw new BadRequestException([
					JSON.stringify({ field: 'type', reason: `Unsupported channel property type: ${channel.type}` }),
				]);
			}

			throw error;
		}

		const dtoInstance = toInstance(mapping.updateDto, updateDto.data, {
			excludeExtraneousValues: false,
		});

		const errors = await validate(dtoInstance, {
			whitelist: true,
			forbidNonWhitelisted: true,
			stopAtFirstError: false,
		});

		if (errors.length > 0) {
			this.logger.error(
				`[VALIDATION FAILED] Validation failed for device modification error=${describeValidationErrors(errors)} id=${id} for channelId=${channelId}`,
			);

			throw ValidationExceptionFactory.createException(errors);
		}

		const commandValue = dtoInstance.value;
		const effectivePropertyUpdate = { ...dtoInstance };
		let commandReceipt: Awaited<ReturnType<PropertyCommandService['prepareApiPropertyCommand']>> = null;

		if (typeof commandValue !== 'undefined' && commandValue !== null) {
			if (
				!this.propertyCommandService.canExecuteCompositeProperty?.(property) &&
				!property.permissions.some((permission) =>
					[PermissionType.READ_WRITE, PermissionType.WRITE_ONLY].includes(permission),
				)
			) {
				throw new BadRequestException([JSON.stringify({ field: 'value', reason: 'Property is not writable.' })]);
			}
		}

		if (
			typeof commandValue !== 'undefined' &&
			commandValue !== null &&
			(await this.propertyCommandService.usesAuthoritativePropertyReadback(
				channel.device,
				property,
				effectivePropertyUpdate,
			))
		) {
			dtoInstance.value = undefined;
		} else if (typeof commandValue !== 'undefined' && commandValue !== null) {
			commandReceipt = await this.propertyCommandService.prepareApiPropertyCommand(
				channel.device,
				channel,
				property,
				commandValue,
			);

			if (!commandReceipt?.optimisticEligible || commandReceipt.baseline === null) {
				dtoInstance.value = undefined;
			}
		}

		try {
			const updateOptions =
				commandReceipt?.optimisticEligible && commandReceipt.baseline !== null
					? { commandOrigin: { handle: commandReceipt.handle, baseline: commandReceipt.baseline } }
					: undefined;
			const updatedProperty = await this.channelsPropertiesService.update(property.id, dtoInstance, updateOptions);

			this.logger.debug(`Successfully updated property id=${updatedProperty.id} for channelId=${channel.id}`);

			// If value was provided, send command to the physical device (fire-and-forget)
			if (typeof commandValue !== 'undefined' && commandValue !== null) {
				const deviceId = typeof channel.device === 'string' ? channel.device : channel.device.id;

				const entry = readPropertyCommandEntry(req);
				const command = entry
					? this.propertyCommandService.processApiPropertyCommand(
							deviceId,
							channel.id,
							updatedProperty.id,
							commandValue,
							commandReceipt ?? undefined,
							entry,
						)
					: this.propertyCommandService.processApiPropertyCommand(
							deviceId,
							channel.id,
							updatedProperty.id,
							commandValue,
							commandReceipt ?? undefined,
						);

				command.catch((err: Error) => {
					this.logger.error(`Failed to send device command for property id=${updatedProperty.id}: ${err.message}`);
				});
			}

			const response = new ChannelPropertyResponseModel();

			response.data = updatedProperty;

			return response;
		} catch (error) {
			if (commandReceipt !== null) {
				this.propertyCommandService.failApiPropertyCommandReceipt(commandReceipt);
			}

			if (error instanceof DevicesException) {
				throw new UnprocessableEntityException('Channel property could not be updated. Please try again later');
			}

			throw error;
		}
	}

	@ApiOperation({
		tags: [DEVICES_MODULE_API_TAG_NAME],
		summary: 'Delete a property for a channel',
		description:
			'Deletes a specific property associated with a channel using its unique ID. This operation is irreversible and permanently removes the property from the system.',
		operationId: 'delete-devices-module-channel-property',
	})
	@ApiParam({ name: 'channelId', type: 'string', format: 'uuid', description: 'Channel ID' })
	@ApiParam({ name: 'id', type: 'string', format: 'uuid', description: 'Property ID' })
	@ApiNoContentResponse({ description: 'Property deleted successfully' })
	@ApiBadRequestResponse('Invalid UUID format')
	@ApiNotFoundResponse('Channel or property not found')
	@ApiInternalServerErrorResponse('Internal server error')
	@Delete(':id')
	@HttpCode(204)
	async remove(
		@Param('channelId', new ParseUUIDPipe({ version: '4' })) channelId: string,
		@Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
	): Promise<void> {
		this.logger.debug(`Incoming request to delete property id=${id} for channelId=${channelId}`);

		const channel = await this.getChannelOrThrow(channelId);

		await this.channelsPropertiesService.remove(id);

		this.logger.debug(`Successfully deleted property id=${id} for channelId=${channel.id}`);
	}

	private async getOneOrThrow(id: string, channelId: string): Promise<ChannelPropertyEntity> {
		this.logger.debug(`Checking existence of property id=${id} for channelId=${channelId}`);

		const property = await this.channelsPropertiesService.findOne(id, channelId);

		if (!property) {
			this.logger.error(`[ERROR] Property with id=${id} for channelId=${channelId} not found`);

			throw new NotFoundException('Requested channel property does not exist');
		}

		return property;
	}

	private async getChannelOrThrow(channelId: string): Promise<ChannelEntity> {
		this.logger.debug(`Checking existence of channel id=${channelId}`);

		const channel = await this.channelsService.findOne(channelId);

		if (!channel) {
			this.logger.error(`[ERROR] Channel with id=${channelId} not found`);

			throw new NotFoundException('Requested channel does not exist');
		}

		return channel;
	}
}
