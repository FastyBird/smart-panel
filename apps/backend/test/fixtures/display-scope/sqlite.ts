import { DataSource } from 'typeorm';

import { Provider } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';

import { ConfigService } from '../../../src/modules/config/services/config.service';
import { PageEntity } from '../../../src/modules/dashboard/entities/dashboard.entity';
import {
	ChannelCategory,
	DataTypeType,
	DeviceCategory,
	PermissionType,
	PropertyCategory,
} from '../../../src/modules/devices/devices.constants';
import { DeviceZoneEntity } from '../../../src/modules/devices/entities/device-zone.entity';
import {
	ChannelControlEntity,
	ChannelEntity,
	ChannelPropertyEntity,
	DeviceControlEntity,
	DeviceEntity,
} from '../../../src/modules/devices/entities/devices.entity';
import { DisplayEntity } from '../../../src/modules/displays/entities/displays.entity';
import { DisplaySpaceScopeRegistryService } from '../../../src/modules/displays/services/display-space-scope-registry.service';
import { DisplaySpaceScopeService } from '../../../src/modules/displays/services/display-space-scope.service';
import { HomeResolutionService } from '../../../src/modules/displays/services/home-resolution.service';
import { SpaceHomePageResolverRegistryService } from '../../../src/modules/displays/services/space-home-page-resolver-registry.service';
import { SpaceRoleEntity } from '../../../src/modules/spaces/entities/space-role.entity';
import { SpaceEntity } from '../../../src/modules/spaces/entities/space.entity';
import { SpacesService } from '../../../src/modules/spaces/services/spaces.service';
import {
	VirtualChannelEntity,
	VirtualChannelPropertyEntity,
	VirtualDeviceEntity,
} from '../../../src/plugins/devices-virtual/entities/devices-virtual.entity';
import { DeviceDetailPageEntity } from '../../../src/plugins/pages-device-detail/entities/pages-device-detail.entity';
import {
	SimulatorChannelEntity,
	SimulatorChannelPropertyEntity,
	SimulatorDeviceEntity,
} from '../../../src/plugins/simulator/entities/simulator.entity';
import { RoomSpaceEntity } from '../../../src/plugins/spaces-home-control/entities/room-space.entity';
import { SpaceClimateRoleEntity } from '../../../src/plugins/spaces-home-control/entities/space-climate-role.entity';
import { SpaceCoversRoleEntity } from '../../../src/plugins/spaces-home-control/entities/space-covers-role.entity';
import { SpaceLightingRoleEntity } from '../../../src/plugins/spaces-home-control/entities/space-lighting-role.entity';
import { SpaceMediaActivityBindingEntity } from '../../../src/plugins/spaces-home-control/entities/space-media-activity-binding.entity';
import { SpaceSensorRoleEntity } from '../../../src/plugins/spaces-home-control/entities/space-sensor-role.entity';
import { ZoneSpaceEntity } from '../../../src/plugins/spaces-home-control/entities/zone-space.entity';
import { DerivedMediaEndpointService } from '../../../src/plugins/spaces-home-control/services/derived-media-endpoint.service';
import { HomeControlDisplayScopeService } from '../../../src/plugins/spaces-home-control/services/home-control-display-scope.service';
import { HomeControlHomePageResolver } from '../../../src/plugins/spaces-home-control/services/home-control-home-page.resolver';
import { MediaCapabilityService } from '../../../src/plugins/spaces-home-control/services/media-capability.service';
import { SpacesHomeControlPlugin } from '../../../src/plugins/spaces-home-control/spaces-home-control.plugin';
import { SignageInfoPanelSpaceEntity } from '../../../src/plugins/spaces-signage-info-panel/entities/signage-info-panel-space.entity';
import { SpacesSignageInfoPanelPlugin } from '../../../src/plugins/spaces-signage-info-panel/spaces-signage-info-panel.plugin';
import { EntrySpaceEntity } from '../../../src/plugins/spaces-synthetic-entry/entities/entry-space.entity';
import { SpacesSyntheticEntryPlugin } from '../../../src/plugins/spaces-synthetic-entry/spaces-synthetic-entry.plugin';
import { MasterSpaceEntity } from '../../../src/plugins/spaces-synthetic-master/entities/master-space.entity';
import { SpacesSyntheticMasterPlugin } from '../../../src/plugins/spaces-synthetic-master/spaces-synthetic-master.plugin';

import { DisplayHome } from './home';

export async function addDevices(db: DataSource, devices: DisplayHome['devices']) {
	for (const item of devices) {
		const virtual = item.type === 'virtual';
		await db.getRepository(virtual ? VirtualDeviceEntity : SimulatorDeviceEntity).insert({
			id: item.id,
			name: item.name,
			roomId: item.room_id,
			category: item.category as DeviceCategory,
			hidden: item.hidden,
		});
		await db
			.getRepository(DeviceControlEntity)
			.insert(item.controls.map(({ id, device, name }) => ({ id, device, name })));
		for (const channel of item.channels) {
			await db.getRepository(virtual ? VirtualChannelEntity : SimulatorChannelEntity).insert({
				id: channel.id,
				device: item.id,
				name: channel.name,
				category: channel.category as ChannelCategory,
			});
			await db
				.getRepository(ChannelControlEntity)
				.insert(channel.controls.map(({ id, channel, name }) => ({ id, channel, name })));
			for (const property of channel.properties) {
				await db.getRepository(virtual ? VirtualChannelPropertyEntity : SimulatorChannelPropertyEntity).insert({
					id: property.id,
					channel: channel.id,
					category: property.category as PropertyCategory,
					permissions: property.permissions as PermissionType[],
					dataType: property.data_type as DataTypeType,
					...(virtual && { sourcePropertyId: property.source_property }),
				});
			}
		}
	}
}

/** The DDS-1 home on real SQLite tables with the DDS-2 space owners and optional content plugins. */
export async function createDisplayScopeFixture(
	home: DisplayHome,
	disabled: Set<string>,
	extra: {
		entities: (abstract new () => object)[];
		providers: Provider[];
	} = { entities: [], providers: [] },
) {
	const enabled = (name: string) => ({ enabled: !disabled.has(name) });
	const db = await new DataSource({
		type: 'sqlite',
		database: ':memory:',
		synchronize: true,
		entities: [
			SpaceEntity,
			RoomSpaceEntity,
			ZoneSpaceEntity,
			EntrySpaceEntity,
			MasterSpaceEntity,
			SignageInfoPanelSpaceEntity,
			SpaceRoleEntity,
			SpaceLightingRoleEntity,
			SpaceClimateRoleEntity,
			SpaceCoversRoleEntity,
			SpaceSensorRoleEntity,
			SpaceMediaActivityBindingEntity,
			DeviceEntity,
			ChannelEntity,
			ChannelPropertyEntity,
			DeviceControlEntity,
			ChannelControlEntity,
			DeviceZoneEntity,
			SimulatorDeviceEntity,
			SimulatorChannelEntity,
			SimulatorChannelPropertyEntity,
			VirtualDeviceEntity,
			VirtualChannelEntity,
			VirtualChannelPropertyEntity,
			DisplayEntity,
			PageEntity,
			DeviceDetailPageEntity,
			...extra.entities,
		],
	}).initialize();
	const module = await Test.createTestingModule({
		providers: [
			{ provide: DataSource, useValue: db },
			{
				provide: ConfigService,
				useValue: { getPluginConfig: enabled, getModuleConfig: enabled },
			},
			...[SpaceEntity, PageEntity, DeviceEntity, DisplayEntity, ...extra.entities].map((entity) => ({
				provide: getRepositoryToken(entity),
				useValue: db.getRepository(entity),
			})),
			SpacesService,
			HomeResolutionService,
			SpaceHomePageResolverRegistryService,
			HomeControlHomePageResolver,
			MediaCapabilityService,
			DerivedMediaEndpointService,
			HomeControlDisplayScopeService,
			DisplaySpaceScopeRegistryService,
			DisplaySpaceScopeService,
			SpacesHomeControlPlugin,
			SpacesSyntheticEntryPlugin,
			SpacesSyntheticMasterPlugin,
			SpacesSignageInfoPanelPlugin,
			...extra.providers,
		],
	})
		.useMocker(() => ({
			register: jest.fn(),
			registerMapping: jest.fn(),
			registerChildEvents: jest.fn(),
			registerPluginMetadata: jest.fn(),
			create: () => [],
		}))
		.compile();
	await module.init();

	for (const [name, id] of Object.entries(home.rooms)) await db.getRepository(RoomSpaceEntity).insert({ id, name });
	await addDevices(db, home.devices);
	for (const d of Object.values(home.displays)) {
		await db.getRepository(DisplayEntity).insert({
			id: d.id,
			spaceId: d.space_id,
			macAddress: d.mac_address,
			doorbellOverlay: d.doorbell_overlay,
		});
	}
	for (const page of home.pages) {
		await db.getRepository(DeviceDetailPageEntity).save({
			id: page.id,
			title: page.title,
			order: page.order,
			device: page.device,
			displays: page.displays.map((id) => ({ id })),
		});
	}

	return { db, module };
}
