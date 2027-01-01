import { Expose, Type } from 'class-transformer';

import { ApiProperty, ApiSchema } from '@nestjs/swagger';

import { BaseSuccessResponseModel } from '../../api/models/api-response.model';
import { AutomationSummaryModel } from '../../automations/models/automations.model';
import { DevicesValidationModel } from '../../devices/models/device-validation.model';
import { LocationWeatherModel } from '../../weather/models/weather.model';

import { SnapshotHomeModel, SnapshotPageModel, SnapshotSceneModel } from './snapshot-content.model';
import { SnapshotDeviceModel } from './snapshot-device.model';
import {
	SnapshotBoardModel,
	SnapshotDomainsModel,
	SnapshotEnergyModel,
	SnapshotMasterModel,
	SnapshotSecurityModel,
	SnapshotSpaceModel,
} from './snapshot-system.model';

@ApiSchema({ name: 'DisplaysModuleDataSnapshotUnavailable' })
class SnapshotUnavailableModel {
	@ApiProperty({ description: 'Kind of excluded dependency. No private target identity is returned.' })
	@Expose()
	kind: string;

	@ApiProperty({ type: 'integer' })
	@Expose()
	count: number;
}

@ApiSchema({ name: 'DisplaysModuleDataSnapshot' })
export class SnapshotModel {
	@ApiProperty({ type: String, example: '1' })
	@Expose()
	protocol: string;

	@ApiProperty({ type: String, example: 'complete' })
	@Expose()
	result: string;

	@ApiProperty({ name: 'display_id', format: 'uuid' })
	@Expose({ name: 'display_id' })
	displayId: string;

	@ApiProperty({ description: 'Opaque identity and configuration revision, independent of live property readings.' })
	@Expose()
	revision: string;

	@ApiProperty({ name: 'space_id', type: String, nullable: true })
	@Expose({ name: 'space_id' })
	spaceId: string | null;

	@ApiProperty({ name: 'setup_room_ids', type: [String], nullable: true })
	@Expose({ name: 'setup_room_ids' })
	setupRoomIds: string[] | null;

	@ApiProperty({ type: [String] })
	@Expose()
	views: string[];

	@ApiProperty({ type: [SnapshotSpaceModel] })
	@Expose()
	@Type(() => SnapshotSpaceModel)
	spaces: SnapshotSpaceModel[];

	@ApiProperty({ type: SnapshotDomainsModel, nullable: true })
	@Expose()
	@Type(() => SnapshotDomainsModel)
	domains: SnapshotDomainsModel | null;

	@ApiProperty({ type: SnapshotMasterModel, nullable: true })
	@Expose()
	@Type(() => SnapshotMasterModel)
	master: SnapshotMasterModel | null;

	@ApiProperty({ type: SnapshotBoardModel, nullable: true })
	@Expose()
	@Type(() => SnapshotBoardModel)
	board: SnapshotBoardModel | null;

	@ApiProperty({ type: SnapshotHomeModel, nullable: true })
	@Expose()
	@Type(() => SnapshotHomeModel)
	home: SnapshotHomeModel | null;

	@ApiProperty({ type: [SnapshotPageModel] })
	@Expose()
	@Type(() => SnapshotPageModel)
	pages: SnapshotPageModel[];

	@ApiProperty({ type: [SnapshotDeviceModel] })
	@Expose()
	@Type(() => SnapshotDeviceModel)
	devices: SnapshotDeviceModel[];

	@ApiProperty({ type: DevicesValidationModel })
	@Expose()
	@Type(() => DevicesValidationModel)
	validation: DevicesValidationModel;

	@ApiProperty({ type: [SnapshotSceneModel] })
	@Expose()
	@Type(() => SnapshotSceneModel)
	scenes: SnapshotSceneModel[];

	@ApiProperty({ type: [AutomationSummaryModel] })
	@Expose()
	@Type(() => AutomationSummaryModel)
	automations: AutomationSummaryModel[];

	@ApiProperty({ name: 'doorbell_device_ids', type: [String], nullable: true })
	@Expose({ name: 'doorbell_device_ids' })
	doorbellDeviceIds: string[] | null;

	@ApiProperty({ type: SnapshotSecurityModel, nullable: true })
	@Expose()
	@Type(() => SnapshotSecurityModel)
	security: SnapshotSecurityModel | null;

	@ApiProperty({ type: [SnapshotEnergyModel] })
	@Expose()
	@Type(() => SnapshotEnergyModel)
	energy: SnapshotEnergyModel[];

	@ApiProperty({ name: 'default_weather_location_id', type: String, nullable: true })
	@Expose({ name: 'default_weather_location_id' })
	defaultWeatherLocationId: string | null;

	@ApiProperty({ type: [LocationWeatherModel] })
	@Expose()
	@Type(() => LocationWeatherModel)
	weather: LocationWeatherModel[];

	@ApiProperty({ type: [SnapshotUnavailableModel] })
	@Expose()
	@Type(() => SnapshotUnavailableModel)
	unavailable: SnapshotUnavailableModel[];
}

@ApiSchema({ name: 'DisplaysModuleResSnapshot' })
export class SnapshotResponseModel extends BaseSuccessResponseModel<SnapshotModel> {
	@ApiProperty({ type: SnapshotModel })
	@Expose()
	@Type(() => SnapshotModel)
	declare data: SnapshotModel;
}
