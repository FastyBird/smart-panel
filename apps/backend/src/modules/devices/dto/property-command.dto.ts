import { Expose, Type } from 'class-transformer';
import {
	ArrayMaxSize,
	IsArray,
	IsBoolean,
	IsIn,
	IsInt,
	IsNotEmpty,
	IsNumber,
	IsObject,
	IsOptional,
	IsString,
	IsUUID,
	Max,
	Min,
	ValidateIf,
	ValidateNested,
} from 'class-validator';

import { ApiProperty, ApiPropertyOptional, ApiSchema } from '@nestjs/swagger';

import { INTENT_CLIENT_ORIGINS, IntentOrigin } from '../../intents/intents.constants';
import { ValidatePropertyCommandTarget } from '../validators/property-command-target-constraint.validator';

@ApiSchema({ name: 'DevicesModulePropertyCommandContext' })
export class PropertyCommandContextDto {
	@ApiPropertyOptional({
		description: 'Origin of the command (where it was initiated from)',
		enum: INTENT_CLIENT_ORIGINS,
		example: 'admin',
	})
	@Expose()
	@IsOptional()
	@IsIn(INTENT_CLIENT_ORIGINS, {
		message: '[{"field":"origin","reason":"Origin must be a valid intent origin value."}]',
	})
	origin?: IntentOrigin;

	@ApiPropertyOptional({
		description: 'Display ID that initiated the command',
		type: 'string',
		format: 'uuid',
	})
	@Expose({ name: 'display_id' })
	@IsOptional()
	@IsUUID('4', { message: '[{"field":"display_id","reason":"Display ID must be a valid UUID (version 4)."}]' })
	display_id?: string;

	@ApiPropertyOptional({
		description: 'Space ID (room or zone) context',
		type: 'string',
		format: 'uuid',
	})
	@Expose({ name: 'space_id' })
	@IsOptional()
	@IsUUID('4', { message: '[{"field":"space_id","reason":"Space ID must be a valid UUID (version 4)."}]' })
	space_id?: string;

	@ApiPropertyOptional({
		description: 'Domain hint (e.g. lighting role key: "main", "ambient", ...)',
		type: 'string',
		example: 'main',
	})
	@Expose({ name: 'role_key' })
	@IsOptional()
	@IsString({ message: '[{"field":"role_key","reason":"Role key must be a string."}]' })
	role_key?: string;

	@ApiPropertyOptional({
		description: 'Additional context data for future use',
		type: 'object',
		additionalProperties: true,
	})
	@Expose()
	@IsOptional()
	@IsObject({ message: '[{"field":"extra","reason":"Extra must be an object."}]' })
	extra?: Record<string, unknown>;
}

@ApiSchema({ name: 'DevicesModulePropertyCommandValue' })
export class PropertyCommandValueDto {
	@ApiProperty({ type: 'string', format: 'uuid' })
	@Expose()
	@IsUUID('4', { message: '[{"field":"device","reason":"Device must be a valid UUID (version 4)."}]' })
	device: string;

	@ApiProperty({ type: 'string', format: 'uuid' })
	@Expose()
	@IsUUID('4', { message: '[{"field":"channel","reason":"Channel must be a valid UUID (version 4)."}]' })
	channel: string;

	@ApiProperty({ type: 'string', format: 'uuid' })
	@Expose()
	@IsUUID('4', { message: '[{"field":"property","reason":"Property must be a valid UUID (version 4)."}]' })
	@ValidatePropertyCommandTarget()
	property: string;

	@ApiProperty({
		description: 'Property value (string, boolean, or number)',
		oneOf: [{ type: 'string' }, { type: 'boolean' }, { type: 'number' }],
		example: 'on',
	})
	@Expose()
	@ValidateIf((o: { value: unknown }) => typeof o.value === 'string')
	@IsString()
	@IsNotEmpty({ message: '[{"field":"value","reason":"String value cannot be empty."}]' })
	@ValidateIf((o: { value: unknown }) => typeof o.value === 'boolean')
	@IsBoolean({ message: '[{"field":"value","reason":"Value must be a boolean."}]' })
	@ValidateIf((o: { value: unknown }) => typeof o.value === 'number')
	@IsNumber({}, { message: '[{"field":"value","reason":"Value must be a number."}]' })
	value: string | boolean | number;
}

@ApiSchema({ name: 'DevicesModulePropertyCommandOrder' })
export class PropertyCommandOrderDto {
	@ApiProperty({
		description:
			'Random ID the client picks when it starts and uses for all its commands. Only commands of one session are compared.',
		type: 'string',
		format: 'uuid',
		example: '0b5ad3a4-6c3b-4a55-9d3c-5f1f0a6f2f11',
	})
	@Expose()
	@IsUUID('4', { message: '[{"field":"session","reason":"Session must be a valid UUID (version 4)."}]' })
	session: string;

	@ApiProperty({
		description: 'Number of the command within the session. A newer command has a higher number.',
		type: 'integer',
		minimum: 1,
		maximum: Number.MAX_SAFE_INTEGER,
		example: 12,
	})
	@Expose()
	@IsInt({ message: '[{"field":"sequence","reason":"Sequence must be a whole number."}]' })
	@Min(1, { message: '[{"field":"sequence","reason":"Sequence must be at least 1."}]' })
	@Max(Number.MAX_SAFE_INTEGER, { message: '[{"field":"sequence","reason":"Sequence is too high."}]' })
	sequence: number;
}

@ApiSchema({ name: 'DevicesModulePropertyCommand' })
export class PropertyCommandDto {
	@ApiProperty({
		description: 'Request ID for tracking command responses',
		type: 'string',
		format: 'uuid',
		example: 'b686bca7-2b5a-42b5-8fb2-94427764d087',
	})
	@Expose()
	@IsUUID('4', { message: '[{"field":"request_id","reason":"Request ID must be a valid UUID (version 4)."}]' })
	request_id: string;

	@ApiPropertyOptional({
		description: 'Context information about the command origin and scope',
		type: PropertyCommandContextDto,
	})
	@Expose()
	@IsOptional()
	@ValidateNested()
	@Type(() => PropertyCommandContextDto)
	context?: PropertyCommandContextDto;

	@ApiPropertyOptional({
		description:
			'Order of the command among the commands of one client. A property that got a newer command of the same session before this one was sent to its device is left out and reported as superseded.',
		type: PropertyCommandOrderDto,
	})
	@Expose()
	@IsOptional()
	@IsObject({ message: '[{"field":"order","reason":"Order must be an object."}]' })
	@ValidateNested()
	@Type(() => PropertyCommandOrderDto)
	order?: PropertyCommandOrderDto;

	@ApiProperty({ type: [PropertyCommandValueDto], maxItems: 256 })
	@Expose()
	@IsArray()
	@ArrayMaxSize(256)
	@ValidateNested({ each: true })
	@Type(() => PropertyCommandValueDto)
	properties: PropertyCommandValueDto[];
}
