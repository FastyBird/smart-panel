import { Expose, Type } from 'class-transformer';

import { ApiProperty, ApiPropertyOptional, ApiSchema, PickType } from '@nestjs/swagger';

import {
	ChannelControlEntity,
	ChannelEntity,
	ChannelPropertyEntity,
	DeviceControlEntity,
	DeviceEntity,
} from '../../devices/entities/devices.entity';

const identity = ['id', 'createdAt', 'updatedAt'] as const;
const description = [...identity, 'name', 'identifier', 'category', 'type'] as const;

// Pick from the base contracts only. An integration discriminator is data here, never a request
// to deserialize an admin/plugin entity (in particular HA and Third Party require private fields).
@ApiSchema({ name: 'DisplaysModuleDataSnapshotDeviceControl' })
class SnapshotDeviceControlModel extends PickType(DeviceControlEntity, [...identity, 'name', 'device']) {}

@ApiSchema({ name: 'DisplaysModuleDataSnapshotChannelControl' })
class SnapshotChannelControlModel extends PickType(ChannelControlEntity, [...identity, 'name', 'channel']) {}

@ApiSchema({ name: 'DisplaysModuleDataSnapshotProperty' })
class SnapshotPropertyModel extends PickType(ChannelPropertyEntity, [
	...description,
	'channel',
	'permissions',
	'dataType',
	'unit',
	'format',
	'invalid',
	'step',
	'value',
]) {
	@ApiPropertyOptional({ name: 'value_origin', type: String })
	@Expose({ name: 'value_origin' })
	valueOrigin?: string;

	@ApiPropertyOptional({ name: 'is_linked', type: Boolean })
	@Expose({ name: 'is_linked' })
	isLinked?: boolean;

	@ApiPropertyOptional({ name: 'measurement_quantity', type: String })
	@Expose({ name: 'measurement_quantity' })
	measurementQuantity?: string;
}

@ApiSchema({ name: 'DisplaysModuleDataSnapshotChannel' })
class SnapshotChannelModel extends PickType(ChannelEntity, [...description, 'description', 'device']) {
	@ApiProperty({ type: String, format: 'uuid', nullable: true })
	@Expose()
	parent: string | null;

	@ApiProperty({ type: [SnapshotChannelControlModel] })
	@Expose()
	@Type(() => SnapshotChannelControlModel)
	controls: SnapshotChannelControlModel[];

	@ApiProperty({ type: [SnapshotPropertyModel] })
	@Expose()
	@Type(() => SnapshotPropertyModel)
	properties: SnapshotPropertyModel[];
}

@ApiSchema({ name: 'DisplaysModuleDataSnapshotDevice' })
export class SnapshotDeviceModel extends PickType(DeviceEntity, [
	...description,
	'description',
	'enabled',
	'hidden',
	'roomId',
	'zoneIds',
	'status',
]) {
	@ApiPropertyOptional({ type: String })
	@Expose()
	mode?: string;

	@ApiProperty({ type: [SnapshotDeviceControlModel] })
	@Expose()
	@Type(() => SnapshotDeviceControlModel)
	controls: SnapshotDeviceControlModel[];

	@ApiProperty({ type: [SnapshotChannelModel] })
	@Expose()
	@Type(() => SnapshotChannelModel)
	channels: SnapshotChannelModel[];
}
