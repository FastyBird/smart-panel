import { Expose, Type } from 'class-transformer';

import { ApiProperty, ApiSchema } from '@nestjs/swagger';

import { BaseSuccessResponseModel } from '../../../modules/api/models/api-response.model';
import { ChannelCategory, PermissionType, PropertyCategory } from '../../../modules/devices/devices.constants';
import { DisplayEvidence, evidence } from '../display-capability-report';
import { DisplayCommandStatus, outcomes } from '../display-command';

const states = ['connected', 'offline', 'unavailable', 'revoked', 'legacy'] as const;

@ApiSchema({ name: 'DevicesDisplayPluginDataFunction' })
export class DisplayFunctionModel {
	@ApiProperty({ enum: ChannelCategory })
	@Expose()
	channel: ChannelCategory;

	@ApiProperty({ enum: PropertyCategory })
	@Expose()
	property: PropertyCategory;

	@ApiProperty({ name: 'channel_id', type: String, format: 'uuid', nullable: true })
	@Expose({ name: 'channel_id' })
	channelId: string | null;

	@ApiProperty({ name: 'property_id', type: String, format: 'uuid', nullable: true })
	@Expose({ name: 'property_id' })
	propertyId: string | null;

	@ApiProperty({
		type: 'array',
		items: { type: 'string', enum: Object.values(PermissionType) },
		description: 'One current mode, or none when the grant is missing.',
	})
	@Expose()
	permissions: PermissionType[];

	@ApiProperty({ enum: [...evidence] })
	@Expose()
	read: DisplayEvidence;

	@ApiProperty({ enum: [...evidence] })
	@Expose()
	write: DisplayEvidence;

	@ApiProperty({ enum: [...evidence] })
	@Expose()
	event: DisplayEvidence;

	@ApiProperty({ enum: ['window', 'backlight'], nullable: true })
	@Expose()
	brightness: 'window' | 'backlight' | null;

	@ApiProperty({ type: [String] })
	@Expose()
	choices: string[];

	@ApiProperty({ oneOf: [{ type: 'string' }, { type: 'number' }, { type: 'boolean' }], nullable: true })
	@Expose()
	value: string | number | boolean | null;

	@ApiProperty({ name: 'observed_at', type: Number, nullable: true })
	@Expose({ name: 'observed_at' })
	observedAt: number | null;

	@ApiProperty({ name: 'fresh_until', type: Number, nullable: true })
	@Expose({ name: 'fresh_until' })
	freshUntil: number | null;

	@ApiProperty({ enum: ['pending', ...outcomes], nullable: true })
	@Expose()
	result: 'pending' | DisplayCommandStatus | null;

	@ApiProperty({ oneOf: [{ type: 'string' }, { type: 'number' }, { type: 'boolean' }], nullable: true })
	@Expose()
	requested: string | number | boolean | null;
}

@ApiSchema({ name: 'DevicesDisplayPluginDataHardware' })
export class DisplayHardwareModel {
	@ApiProperty({ name: 'device_id', type: String, format: 'uuid' })
	@Expose({ name: 'device_id' })
	deviceId: string;

	@ApiProperty({ enum: [...states] })
	@Expose()
	state: (typeof states)[number];

	@ApiProperty({ type: Boolean, description: 'Current command session ready for execution.' })
	@Expose()
	ready: boolean;

	@ApiProperty({
		name: 'server_time',
		type: Number,
		description: 'Server clock in Unix milliseconds for freshness comparisons.',
	})
	@Expose({ name: 'server_time' })
	serverTime: number;

	@ApiProperty({ name: 'last_report', type: Number, nullable: true })
	@Expose({ name: 'last_report' })
	lastReport: number | null;

	@ApiProperty({ type: () => [DisplayFunctionModel] })
	@Type(() => DisplayFunctionModel)
	@Expose()
	functions: DisplayFunctionModel[];
}

@ApiSchema({ name: 'DevicesDisplayPluginResHardware' })
export class DisplayHardwareResponseModel extends BaseSuccessResponseModel<DisplayHardwareModel> {
	@ApiProperty({ type: () => DisplayHardwareModel })
	@Type(() => DisplayHardwareModel)
	@Expose()
	declare data: DisplayHardwareModel;
}
