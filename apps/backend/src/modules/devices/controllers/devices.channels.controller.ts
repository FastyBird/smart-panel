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
	Req,
	Res,
	UnprocessableEntityException,
} from '@nestjs/common';
import { ApiBody, ApiNoContentResponse, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';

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
import { DEVICES_MODULE_API_TAG_NAME, DEVICES_MODULE_NAME, DEVICES_MODULE_PREFIX } from '../devices.constants';
import { DevicesException } from '../devices.exceptions';
import { CreateChannelDto } from '../dto/create-channel.dto';
import { ReqCreateDeviceChannelDto } from '../dto/create-device-channel.dto';
import { UpdateChannelDto } from '../dto/update-channel.dto';
import { ReqUpdateDeviceChannelDto } from '../dto/update-device-channel.dto';
import { ChannelEntity, DeviceEntity } from '../entities/devices.entity';
import { ChannelInputCapabilitiesResponseModel } from '../models/channel-input-capabilities.model';
import { DeviceChannelResponseModel, DeviceChannelsResponseModel } from '../models/devices-response.model';
import { ChannelInputOccurrencesService } from '../services/channel-input-occurrences.service';
import { ChannelTypeMapping, ChannelsTypeMapperService } from '../services/channels-type-mapper.service';
import { ChannelsService } from '../services/channels.service';
import { DevicesService } from '../services/devices.service';

@ApiTags(DEVICES_MODULE_API_TAG_NAME)
@Controller('devices/:deviceId/channels')
export class DevicesChannelsController {
	private readonly logger = createExtensionLogger(DEVICES_MODULE_NAME, 'DevicesChannelsController');

	constructor(
		private readonly devicesService: DevicesService,
		private readonly channelsService: ChannelsService,
		private readonly channelsMapperService: ChannelsTypeMapperService,
		private readonly channelInputOccurrencesService: ChannelInputOccurrencesService,
	) {}

	@ApiOperation({
		tags: [DEVICES_MODULE_API_TAG_NAME],
		summary: 'Retrieve a list of all available channels for a device',
		description:
			'Fetches a list of channels associated with a specific device. Each channel includes metadata (e.g., ID, name, category), associated controls, and properties.',
		operationId: 'get-devices-module-device-channels',
	})
	@ApiParam({ name: 'deviceId', type: 'string', format: 'uuid', description: 'Device ID' })
	@ApiSuccessResponse(
		DeviceChannelsResponseModel,
		'A list of channels successfully retrieved. Each channel includes its metadata (ID, name, category), associated controls, and properties.',
	)
	@ApiBadRequestResponse('Invalid UUID format')
	@ApiNotFoundResponse('Device not found')
	@ApiInternalServerErrorResponse('Internal server error')
	@Get()
	async findAll(
		@Param('deviceId', new ParseUUIDPipe({ version: '4' })) deviceId: string,
	): Promise<DeviceChannelsResponseModel> {
		this.logger.debug(`Fetching all channels for deviceId=${deviceId}`);

		const device = await this.getDeviceOrThrow(deviceId);

		const channels = await this.channelsService.findAll(device.id);

		this.logger.debug(`Retrieved ${channels.length} channels for deviceId=${device.id}`);

		const response = new DeviceChannelsResponseModel();

		response.data = channels;

		return response;
	}

	@ApiOperation({
		tags: [DEVICES_MODULE_API_TAG_NAME],
		summary: 'Retrieve details of a specific channel for a device',
		description:
			'Fetches detailed information about a specific channel associated with a device using its unique ID. The response includes metadata, category, associated controls, and properties for the channel.',
		operationId: 'get-devices-module-device-channel',
	})
	@ApiParam({ name: 'deviceId', type: 'string', format: 'uuid', description: 'Device ID' })
	@ApiParam({ name: 'id', type: 'string', format: 'uuid', description: 'Channel ID' })
	@ApiSuccessResponse(
		DeviceChannelResponseModel,
		"The channel details were successfully retrieved. The response includes the channel's metadata (ID, name, category), associated controls, and properties.",
	)
	@ApiBadRequestResponse('Invalid UUID format')
	@ApiNotFoundResponse('Device or channel not found')
	@ApiInternalServerErrorResponse('Internal server error')
	@Get(':id')
	async findOne(
		@Param('deviceId', new ParseUUIDPipe({ version: '4' })) deviceId: string,
		@Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
	): Promise<DeviceChannelResponseModel> {
		this.logger.debug(`Fetching device id=${id} for deviceId=${deviceId}`);

		const device = await this.getDeviceOrThrow(deviceId);

		const channel = await this.getOneOrThrow(id, device.id);

		this.logger.debug(`Found channel id=${channel.id} for deviceId=${device.id}`);

		const response = new DeviceChannelResponseModel();

		response.data = channel;

		return response;
	}

	@ApiOperation({
		tags: [DEVICES_MODULE_API_TAG_NAME],
		summary: "Retrieve input capabilities of a specific device's channel",
		description: 'Fetches input capabilities and supported event interactions for a device channel.',
		operationId: 'get-devices-module-device-channel-input-capabilities',
	})
	@ApiParam({ name: 'deviceId', type: 'string', format: 'uuid', description: 'Device ID' })
	@ApiParam({ name: 'id', type: 'string', format: 'uuid', description: 'Channel ID' })
	@ApiSuccessResponse(
		ChannelInputCapabilitiesResponseModel,
		'Input capabilities of the channel successfully retrieved.',
	)
	@ApiBadRequestResponse('Invalid UUID format')
	@ApiNotFoundResponse('Device or channel not found')
	@ApiInternalServerErrorResponse('Internal server error')
	@Get(':id/input-capabilities')
	async getInputCapabilities(
		@Param('deviceId', new ParseUUIDPipe({ version: '4' })) deviceId: string,
		@Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
	): Promise<ChannelInputCapabilitiesResponseModel> {
		this.logger.debug(`Fetching input capabilities for channel id=${id} deviceId=${deviceId}`);

		const device = await this.getDeviceOrThrow(deviceId);
		const channel = await this.getOneOrThrow(id, device.id);

		const capabilities = await this.channelInputOccurrencesService.getInputCapabilities(channel.id);

		if (!capabilities) {
			throw new NotFoundException(`Channel with ID ${id} was not found.`);
		}

		const response = new ChannelInputCapabilitiesResponseModel();

		response.data = capabilities;

		return response;
	}

	@ApiOperation({
		tags: [DEVICES_MODULE_API_TAG_NAME],
		summary: 'Create a new channel for a device',
		description:
			'Creates a new channel associated with a specific device. The channel can have attributes such as name, category, description, and optionally controls and properties.',
		operationId: 'create-devices-module-device-channel',
	})
	@ApiParam({ name: 'deviceId', type: 'string', format: 'uuid', description: 'Device ID' })
	@ApiBody({ type: ReqCreateDeviceChannelDto, description: 'The data required to create a new channel' })
	@ApiCreatedSuccessResponse(
		DeviceChannelResponseModel,
		'The channel was successfully created. The response includes the complete details of the newly created channel, such as its unique identifier, name, category, and timestamps.',
		'/api/v1/modules/devices/devices/123e4567-e89b-12d3-a456-426614174000/channels/223e4567-e89b-12d3-a456-426614174000',
	)
	@ApiBadRequestResponse('Invalid UUID format, invalid request data, or unsupported channel type')
	@ApiNotFoundResponse('Device not found')
	@ApiUnprocessableEntityResponse('Channel could not be created')
	@ApiInternalServerErrorResponse('Internal server error')
	@Post()
	async create(
		@Param('deviceId', new ParseUUIDPipe({ version: '4' })) deviceId: string,
		@Body() createDto: { data: object },
		@Res({ passthrough: true }) res: Response,
		@Req() req: Request,
	): Promise<DeviceChannelResponseModel> {
		this.logger.debug(`Incoming request to create a new channel for deviceId=${deviceId}`);

		const device = await this.getDeviceOrThrow(deviceId);

		const type: string | undefined =
			'type' in createDto.data && typeof createDto.data.type === 'string' ? createDto.data.type : undefined;

		if (!type) {
			this.logger.error(`Missing required field: type for deviceId=${device.id}`);

			throw new BadRequestException([JSON.stringify({ field: 'type', reason: 'Channel type attribute is required.' })]);
		}

		let mapping: ChannelTypeMapping<ChannelEntity, CreateChannelDto, UpdateChannelDto>;

		try {
			mapping = this.channelsMapperService.getMapping<ChannelEntity, CreateChannelDto, UpdateChannelDto>(type);
		} catch (error) {
			const err = error as Error;

			this.logger.error(`[ERROR] Unsupported channel type: ${type}`, { message: err.message, stack: err.stack });

			if (error instanceof DevicesException) {
				throw new BadRequestException([
					JSON.stringify({ field: 'type', reason: `Unsupported channel type: ${type} for deviceId=${device.id}` }),
				]);
			}

			throw error;
		}

		const dtoInstance = toInstance(
			mapping.createDto,
			{ ...createDto.data, device: device.id },
			{
				excludeExtraneousValues: false,
			},
		);

		const errors = await validate(dtoInstance, {
			whitelist: true,
			forbidNonWhitelisted: true,
			stopAtFirstError: false,
		});

		if (errors.length > 0) {
			this.logger.error(
				`[VALIDATION FAILED] Validation failed for channel creation error=${describeValidationErrors(errors)}`,
			);

			throw ValidationExceptionFactory.createException(errors);
		}

		try {
			const channel = await this.channelsService.create(dtoInstance);

			this.logger.debug(`Successfully created channel id=${channel.id} for deviceId=${device.id}`);

			setLocationHeader(req, res, DEVICES_MODULE_PREFIX, 'devices', device.id, 'channels', channel.id);

			const response = new DeviceChannelResponseModel();

			response.data = channel;

			return response;
		} catch (error) {
			if (error instanceof DevicesException) {
				throw new UnprocessableEntityException('Channel could not be created. Please try again later');
			}

			throw error;
		}
	}

	@ApiOperation({
		tags: [DEVICES_MODULE_API_TAG_NAME],
		summary: 'Update an existing channel for a device',
		description:
			"Partially updates the attributes of an existing channel associated with a device using its unique ID. The update can modify metadata such as the channel's name, category, or description, without requiring the full object.",
		operationId: 'update-devices-module-device-channel',
	})
	@ApiParam({ name: 'deviceId', type: 'string', format: 'uuid', description: 'Device ID' })
	@ApiParam({ name: 'id', type: 'string', format: 'uuid', description: 'Channel ID' })
	@ApiBody({ type: ReqUpdateDeviceChannelDto, description: 'The data required to update an existing channel' })
	@ApiSuccessResponse(
		DeviceChannelResponseModel,
		'The channel was successfully updated. The response includes the complete details of the updated channel, such as its unique identifier, name, category, and timestamps.',
	)
	@ApiBadRequestResponse('Invalid UUID format or unsupported channel type')
	@ApiNotFoundResponse('Device or channel not found')
	@ApiUnprocessableEntityResponse('Channel could not be updated')
	@ApiInternalServerErrorResponse('Internal server error')
	@Patch(':id')
	async update(
		@Param('deviceId', new ParseUUIDPipe({ version: '4' })) deviceId: string,
		@Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
		@Body() updateDto: { data: object },
	): Promise<DeviceChannelResponseModel> {
		this.logger.debug(`Incoming update request for channel id=${id} for deviceId=${deviceId}`);

		const device = await this.getDeviceOrThrow(deviceId);
		const channel = await this.getOneOrThrow(id, device.id);

		let mapping: ChannelTypeMapping<ChannelEntity, CreateChannelDto, UpdateChannelDto>;

		try {
			mapping = this.channelsMapperService.getMapping<ChannelEntity, CreateChannelDto, UpdateChannelDto>(channel.type);
		} catch (error) {
			const err = error as Error;

			this.logger.error(
				`[ERROR] Unsupported channel type for update: ${channel.type} id=${id} for deviceId=${deviceId}`,
				{
					message: err.message,
					stack: err.stack,
				},
			);

			if (error instanceof DevicesException) {
				throw new BadRequestException([
					JSON.stringify({ field: 'type', reason: `Unsupported channel type: ${channel.type}` }),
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
				`[VALIDATION FAILED] Validation failed for device modification error=${describeValidationErrors(errors)} id=${id} for deviceId=${deviceId}`,
			);

			throw ValidationExceptionFactory.createException(errors);
		}

		try {
			const updatedChannel = await this.channelsService.update(channel.id, dtoInstance);

			this.logger.debug(`Successfully updated channel id=${updatedChannel.id} for deviceId=${device.id}`);

			const response = new DeviceChannelResponseModel();

			response.data = updatedChannel;

			return response;
		} catch (error) {
			if (error instanceof DevicesException) {
				throw new UnprocessableEntityException('Channel could not be updated. Please try again later');
			}

			throw error;
		}
	}

	@ApiOperation({
		tags: [DEVICES_MODULE_API_TAG_NAME],
		summary: 'Delete a channel for a device',
		description:
			'Deletes a specific channel associated with a device using its unique ID. This action is irreversible and will remove the channel and its associated data from the system.',
		operationId: 'delete-devices-module-device-channel',
	})
	@ApiParam({ name: 'deviceId', type: 'string', format: 'uuid', description: 'Device ID' })
	@ApiParam({ name: 'id', type: 'string', format: 'uuid', description: 'Channel ID' })
	@ApiNoContentResponse({ description: 'Channel deleted successfully' })
	@ApiBadRequestResponse('Invalid UUID format')
	@ApiNotFoundResponse('Device or channel not found')
	@ApiInternalServerErrorResponse('Internal server error')
	@Delete(':id')
	@HttpCode(204)
	async remove(
		@Param('deviceId', new ParseUUIDPipe({ version: '4' })) deviceId: string,
		@Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
	): Promise<void> {
		this.logger.debug(`Incoming request to delete channel id=${id} for deviceId=${deviceId}`);

		const device = await this.getDeviceOrThrow(deviceId);
		const channel = await this.getOneOrThrow(id, device.id);

		await this.channelsService.remove(channel.id);

		this.logger.debug(`Successfully deleted channel id=${id} for deviceId=${device.id}`);
	}

	private async getOneOrThrow(id: string, deviceId: string): Promise<ChannelEntity> {
		this.logger.debug(`Checking existence of channel id=${id} for deviceId=${deviceId}`);

		const channel = await this.channelsService.findOne(id, deviceId);

		if (!channel) {
			this.logger.error(`[ERROR] Channel with id=${id} for deviceId=${deviceId} not found`);

			throw new NotFoundException('Requested channel control does not exist');
		}

		return channel;
	}

	private async getDeviceOrThrow(deviceId: string): Promise<DeviceEntity> {
		this.logger.debug(`Checking existence of device id=${deviceId}`);

		const device = await this.devicesService.findOne(deviceId);

		if (!device) {
			this.logger.error(`[ERROR] Device with id=${deviceId} not found`);

			throw new NotFoundException('Requested device does not exist');
		}

		return device;
	}
}
