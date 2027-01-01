import { Expose, Type } from 'class-transformer';

import { ApiProperty, ApiPropertyOptional, ApiSchema, PickType } from '@nestjs/swagger';

import { SignageAnnouncementEntity } from '../../../plugins/spaces-signage-info-panel/entities/signage-announcement.entity';
import { SignageInfoPanelSpaceEntity } from '../../../plugins/spaces-signage-info-panel/entities/signage-info-panel-space.entity';
import { EnergySpaceSummaryModel } from '../../energy/models/energy-space-summary.model';
import { SecurityAlertModel, SecurityStatusModel } from '../../security/models/security-status.model';
import { SpaceEntity } from '../../spaces/entities/space.entity';

@ApiSchema({ name: 'DisplaysModuleDataSnapshotSpace' })
export class SnapshotSpaceModel extends PickType(SpaceEntity as new () => SpaceEntity, [
	'id',
	'type',
	'name',
	'description',
	'icon',
	'parentId',
	'displayOrder',
	'createdAt',
	'updatedAt',
]) {
	@ApiProperty({ type: String, nullable: true })
	@Expose()
	category: string | null;
}

@ApiSchema({ name: 'DisplaysModuleDataSnapshotRole' })
class SnapshotRoleModel {
	@ApiProperty()
	@Expose()
	id: string;

	@ApiProperty()
	@Expose()
	value: string;

	@ApiProperty()
	@Expose()
	priority: number;
}

@ApiSchema({ name: 'DisplaysModuleDataSnapshotTarget' })
class SnapshotTargetModel {
	@ApiProperty()
	@Expose()
	domain: string;

	@ApiProperty({ name: 'device_id' })
	@Expose({ name: 'device_id' })
	deviceId: string;

	@ApiProperty({ name: 'channel_id', type: String, nullable: true })
	@Expose({ name: 'channel_id' })
	channelId: string | null;

	@ApiProperty({ type: SnapshotRoleModel, nullable: true })
	@Expose()
	@Type(() => SnapshotRoleModel)
	role: SnapshotRoleModel | null;
}

@ApiSchema({ name: 'DisplaysModuleDataSnapshotMediaBinding' })
class SnapshotMediaBindingModel {
	@ApiProperty()
	@Expose()
	id: string;

	@ApiProperty({ name: 'activity_key' })
	@Expose({ name: 'activity_key' })
	activityKey: string;

	@ApiProperty({ name: 'endpoint_ids', type: [String] })
	@Expose({ name: 'endpoint_ids' })
	endpointIds: string[];
}

@ApiSchema({ name: 'DisplaysModuleDataSnapshotDomains' })
export class SnapshotDomainsModel {
	@ApiProperty({ name: 'space_id' })
	@Expose({ name: 'space_id' })
	spaceId: string;

	@ApiProperty({ name: 'member_device_ids', type: [String] })
	@Expose({ name: 'member_device_ids' })
	memberDeviceIds: string[];

	@ApiProperty({ name: 'energy_widget_range', type: String, nullable: true })
	@Expose({ name: 'energy_widget_range' })
	energyWidgetRange: string | null;

	@ApiProperty({ type: [String] })
	@Expose()
	views: string[];

	@ApiProperty({ type: [SnapshotTargetModel] })
	@Expose()
	@Type(() => SnapshotTargetModel)
	targets: SnapshotTargetModel[];

	@ApiProperty({ name: 'media_bindings', type: [SnapshotMediaBindingModel] })
	@Expose({ name: 'media_bindings' })
	@Type(() => SnapshotMediaBindingModel)
	mediaBindings: SnapshotMediaBindingModel[];
}

@ApiSchema({ name: 'DisplaysModuleDataSnapshotAnnouncement' })
class SnapshotAnnouncementModel extends PickType(SignageAnnouncementEntity, [
	'id',
	'title',
	'body',
	'icon',
	'order',
	'priority',
	'activeFrom',
	'activeUntil',
]) {}

@ApiSchema({ name: 'DisplaysModuleDataSnapshotBoard' })
export class SnapshotBoardModel extends PickType(SignageInfoPanelSpaceEntity, [
	'id',
	'layout',
	'showClock',
	'showWeather',
	'showAnnouncements',
	'showFeed',
]) {
	@ApiProperty({ type: [SnapshotAnnouncementModel] })
	@Expose()
	@Type(() => SnapshotAnnouncementModel)
	announcements: SnapshotAnnouncementModel[];
}

@ApiSchema({ name: 'DisplaysModuleDataSnapshotRoomSummary' })
export class SnapshotRoomSummaryModel {
	@ApiProperty({ name: 'space_id' })
	@Expose({ name: 'space_id' })
	spaceId: string;

	@ApiProperty({ name: 'total_devices', type: 'integer' })
	@Expose({ name: 'total_devices' })
	totalDevices: number;

	@ApiProperty({ name: 'online_devices', type: 'integer' })
	@Expose({ name: 'online_devices' })
	onlineDevices: number;

	@ApiProperty({ type: Number, nullable: true })
	@Expose()
	temperature: number | null;
}

@ApiSchema({ name: 'DisplaysModuleDataSnapshotMaster' })
export class SnapshotMasterModel {
	@ApiProperty({ name: 'open_room_id', type: String, nullable: true })
	@Expose({ name: 'open_room_id' })
	openRoomId: string | null;

	@ApiProperty({ name: 'total_devices', type: 'integer' })
	@Expose({ name: 'total_devices' })
	totalDevices: number;

	@ApiProperty({ name: 'online_devices', type: 'integer' })
	@Expose({ name: 'online_devices' })
	onlineDevices: number;

	@ApiProperty({ type: [SnapshotRoomSummaryModel] })
	@Expose()
	@Type(() => SnapshotRoomSummaryModel)
	rooms: SnapshotRoomSummaryModel[];
}

@ApiSchema({ name: 'DisplaysModuleDataSnapshotEnergy' })
export class SnapshotEnergyModel extends PickType(EnergySpaceSummaryModel, [
	'range',
	'totalConsumptionKwh',
	'totalProductionKwh',
	'totalGridImportKwh',
	'totalGridExportKwh',
	'netKwh',
	'netGridKwh',
	'hasGridMetrics',
	'lastUpdatedAt',
]) {
	@ApiProperty({ name: 'space_id', type: String, nullable: true, description: 'Null denotes a home aggregate.' })
	@Expose({ name: 'space_id' })
	spaceId: string | null;
}

// Alert IDs can contain source identifiers. Keep those, messages and last-event details off this surface.
@ApiSchema({ name: 'DisplaysModuleDataSnapshotAlert' })
class SnapshotAlertModel extends PickType(SecurityAlertModel, ['type', 'severity', 'timestamp', 'acknowledged']) {}

@ApiSchema({ name: 'DisplaysModuleDataSnapshotSecurity' })
export class SnapshotSecurityModel extends PickType(SecurityStatusModel, [
	'highestSeverity',
	'activeAlertsCount',
	'hasCriticalAlert',
]) {
	@ApiPropertyOptional({ name: 'armed_state', type: String, nullable: true })
	@Expose({ name: 'armed_state' })
	armedState?: string | null;

	@ApiPropertyOptional({ name: 'alarm_state', type: String, nullable: true })
	@Expose({ name: 'alarm_state' })
	alarmState?: string | null;

	@ApiProperty({ name: 'active_alerts', type: [SnapshotAlertModel] })
	@Expose({ name: 'active_alerts' })
	@Type(() => SnapshotAlertModel)
	activeAlerts: SnapshotAlertModel[];
}
