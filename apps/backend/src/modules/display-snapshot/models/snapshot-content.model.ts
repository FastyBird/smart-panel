import { Expose, Type } from 'class-transformer';

import { ApiProperty, ApiPropertyOptional, ApiSchema, PickType } from '@nestjs/swagger';

import { CardEntity } from '../../../plugins/pages-cards/entities/pages-cards.entity';
import { DataSourceEntity, PageEntity, TileEntity } from '../../dashboard/entities/dashboard.entity';
import { SceneEntity } from '../../scenes/entities/scenes.entity';

const identity = ['id', 'createdAt', 'updatedAt'] as const;

@ApiSchema({ name: 'DisplaysModuleDataSnapshotHome' })
export class SnapshotHomeModel {
	@ApiProperty({ name: 'page_id', type: String, nullable: true })
	@Expose({ name: 'page_id' })
	pageId: string | null;

	@ApiProperty({ name: 'resolution_mode', type: String })
	@Expose({ name: 'resolution_mode' })
	resolutionMode: string;
}

@ApiSchema({ name: 'DisplaysModuleDataSnapshotScene' })
export class SnapshotSceneModel extends PickType(SceneEntity, [
	...identity,
	'name',
	'description',
	'icon',
	'category',
	'primarySpaceId',
	'order',
	'enabled',
	'triggerable',
	'lastTriggeredAt',
]) {
	@ApiProperty({
		name: 'requires_action_results',
		description: 'An acknowledgement alone cannot confirm a composite scene.',
	})
	@Expose({ name: 'requires_action_results' })
	requiresActionResults: boolean;
}

@ApiSchema({ name: 'DisplaysModuleDataSnapshotSource' })
export class SnapshotSourceModel extends PickType(DataSourceEntity as new () => DataSourceEntity, [
	...identity,
	'type',
]) {
	@ApiPropertyOptional({ type: String, nullable: true })
	@Expose()
	icon?: string | null;

	@ApiPropertyOptional()
	@Expose()
	device?: string;

	@ApiPropertyOptional()
	@Expose()
	channel?: string;

	@ApiPropertyOptional()
	@Expose()
	property?: string;

	@ApiPropertyOptional({ name: 'location_id', type: String, nullable: true })
	@Expose({ name: 'location_id' })
	locationId?: string | null;

	@ApiPropertyOptional()
	@Expose()
	field?: string;

	@ApiPropertyOptional({ type: String, nullable: true })
	@Expose()
	unit?: string | null;

	@ApiPropertyOptional({ name: 'day_offset', type: 'integer' })
	@Expose({ name: 'day_offset' })
	dayOffset?: number;
}

@ApiSchema({ name: 'DisplaysModuleDataSnapshotTile' })
export class SnapshotTileModel extends PickType(TileEntity as new () => TileEntity, [
	...identity,
	'type',
	'row',
	'col',
	'rowSpan',
	'colSpan',
	'hidden',
]) {
	@ApiPropertyOptional({ type: String, nullable: true })
	@Expose()
	icon?: string | null;

	@ApiPropertyOptional()
	@Expose()
	device?: string;

	@ApiPropertyOptional()
	@Expose()
	scene?: string;

	@ApiPropertyOptional({ name: 'location_id', type: String, nullable: true })
	@Expose({ name: 'location_id' })
	locationId?: string | null;

	@ApiProperty({ name: 'data_source', type: [SnapshotSourceModel] })
	@Expose({ name: 'data_source' })
	@Type(() => SnapshotSourceModel)
	dataSource: SnapshotSourceModel[];
}

@ApiSchema({ name: 'DisplaysModuleDataSnapshotCard' })
export class SnapshotCardModel extends PickType(CardEntity, [...identity, 'title', 'icon', 'order', 'rows', 'cols']) {
	@ApiProperty({ type: [SnapshotTileModel] })
	@Expose()
	@Type(() => SnapshotTileModel)
	tiles: SnapshotTileModel[];

	@ApiProperty({ name: 'data_source', type: [SnapshotSourceModel] })
	@Expose({ name: 'data_source' })
	@Type(() => SnapshotSourceModel)
	dataSource: SnapshotSourceModel[];
}

@ApiSchema({ name: 'DisplaysModuleDataSnapshotPage' })
export class SnapshotPageModel extends PickType(PageEntity as new () => PageEntity, [
	...identity,
	'type',
	'title',
	'icon',
	'order',
	'revision',
	'showTopBar',
]) {
	@ApiPropertyOptional()
	@Expose()
	device?: string;

	@ApiPropertyOptional({ name: 'tile_size', type: Number, nullable: true })
	@Expose({ name: 'tile_size' })
	tileSize?: number | null;

	@ApiPropertyOptional({ type: Number, nullable: true })
	@Expose()
	rows?: number | null;

	@ApiPropertyOptional({ type: Number, nullable: true })
	@Expose()
	cols?: number | null;

	@ApiProperty({ type: [SnapshotCardModel] })
	@Expose()
	@Type(() => SnapshotCardModel)
	cards: SnapshotCardModel[];

	@ApiProperty({ type: [SnapshotTileModel] })
	@Expose()
	@Type(() => SnapshotTileModel)
	tiles: SnapshotTileModel[];

	@ApiProperty({ name: 'data_source', type: [SnapshotSourceModel] })
	@Expose({ name: 'data_source' })
	@Type(() => SnapshotSourceModel)
	dataSource: SnapshotSourceModel[];
}
