import { DataSource, QueryRunner } from 'typeorm';

import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';

import { buildDisplayHome } from '../../../../test/fixtures/display-scope/home';
import {
	VirtualChannelEntity,
	VirtualChannelPropertyEntity,
	VirtualDeviceEntity,
} from '../../../plugins/devices-virtual/entities/devices-virtual.entity';
import { DeviceDetailPageEntity } from '../../../plugins/pages-device-detail/entities/pages-device-detail.entity';
import {
	SimulatorChannelEntity,
	SimulatorChannelPropertyEntity,
	SimulatorDeviceEntity,
} from '../../../plugins/simulator/entities/simulator.entity';
import { RoomSpaceEntity } from '../../../plugins/spaces-home-control/entities/room-space.entity';
import { SpaceClimateRoleEntity } from '../../../plugins/spaces-home-control/entities/space-climate-role.entity';
import { SpaceCoversRoleEntity } from '../../../plugins/spaces-home-control/entities/space-covers-role.entity';
import { SpaceLightingRoleEntity } from '../../../plugins/spaces-home-control/entities/space-lighting-role.entity';
import { SpaceMediaActivityBindingEntity } from '../../../plugins/spaces-home-control/entities/space-media-activity-binding.entity';
import { SpaceSensorRoleEntity } from '../../../plugins/spaces-home-control/entities/space-sensor-role.entity';
import { ZoneSpaceEntity } from '../../../plugins/spaces-home-control/entities/zone-space.entity';
import { DerivedMediaEndpointService } from '../../../plugins/spaces-home-control/services/derived-media-endpoint.service';
import { HomeControlDisplayScopeService } from '../../../plugins/spaces-home-control/services/home-control-display-scope.service';
import { HomeControlHomePageResolver } from '../../../plugins/spaces-home-control/services/home-control-home-page.resolver';
import { MediaCapabilityService } from '../../../plugins/spaces-home-control/services/media-capability.service';
import {
	ClimateRole,
	LightingRole,
	MediaActivityKey,
	SPACES_HOME_CONTROL_PLUGIN_NAME,
	SensorRole,
} from '../../../plugins/spaces-home-control/spaces-home-control.constants';
import { SpacesHomeControlPlugin } from '../../../plugins/spaces-home-control/spaces-home-control.plugin';
import { SignageInfoPanelSpaceEntity } from '../../../plugins/spaces-signage-info-panel/entities/signage-info-panel-space.entity';
import { SpacesSignageInfoPanelPlugin } from '../../../plugins/spaces-signage-info-panel/spaces-signage-info-panel.plugin';
import { EntrySpaceEntity } from '../../../plugins/spaces-synthetic-entry/entities/entry-space.entity';
import { SpacesSyntheticEntryPlugin } from '../../../plugins/spaces-synthetic-entry/spaces-synthetic-entry.plugin';
import { MasterSpaceEntity } from '../../../plugins/spaces-synthetic-master/entities/master-space.entity';
import { SpacesSyntheticMasterPlugin } from '../../../plugins/spaces-synthetic-master/spaces-synthetic-master.plugin';
import { ConfigService } from '../../config/services/config.service';
import { PageEntity } from '../../dashboard/entities/dashboard.entity';
import { ChannelCategory, DeviceCategory, PropertyCategory } from '../../devices/devices.constants';
import { DeviceZoneEntity } from '../../devices/entities/device-zone.entity';
import {
	ChannelControlEntity,
	ChannelEntity,
	ChannelPropertyEntity,
	DeviceControlEntity,
	DeviceEntity,
} from '../../devices/entities/devices.entity';
import { SpaceRoleEntity } from '../../spaces/entities/space-role.entity';
import { SpaceEntity } from '../../spaces/entities/space.entity';
import { SpacesService } from '../../spaces/services/spaces.service';
import { SpaceRoleType, SpaceType, SpaceZoneCategory } from '../../spaces/spaces.constants';
import { HomeMode } from '../displays.constants';
import { DisplaysNotFoundException, DisplaysValidationException } from '../displays.exceptions';
import { DisplayEntity } from '../entities/displays.entity';

import { DisplaySpaceScopeRegistryService } from './display-space-scope-registry.service';
import { DisplaySpaceScopeService } from './display-space-scope.service';
import { HomeResolutionService } from './home-resolution.service';
import { SpaceHomePageResolverRegistryService } from './space-home-page-resolver-registry.service';

jest.mock('../../devices/utils/schema.utils', () => ({ channelsSchema: {}, devicesSchema: {} }));

describe('Display system scope with SQLite and the registered space plugins', () => {
	const home = buildDisplayHome();
	const { rooms, displays, bell } = home;
	const [source, kitchen, hall, outdoor, , porch, study] = home.devices;
	const [shared, privatePage] = home.pages;
	const panel = displays.kitchen.id;
	const disabled = new Set<string>();
	let db: DataSource;
	let transaction: QueryRunner;
	let module: TestingModule;
	let service: DisplaySpaceScopeService;

	async function addDevices(devices: typeof home.devices) {
		for (const item of devices) {
			const virtual = item.type === 'virtual';
			await db.getRepository(virtual ? VirtualDeviceEntity : SimulatorDeviceEntity).insert({
				id: item.id,
				name: item.name,
				roomId: item.room_id,
				category: item.category as DeviceCategory,
				hidden: item.hidden,
			});
			for (const channel of item.channels) {
				await db.getRepository(virtual ? VirtualChannelEntity : SimulatorChannelEntity).insert({
					id: channel.id,
					device: item.id,
					name: channel.name,
					category: channel.category as ChannelCategory,
				});
				for (const property of channel.properties) {
					await db.getRepository(virtual ? VirtualChannelPropertyEntity : SimulatorChannelPropertyEntity).insert({
						id: property.id,
						channel: channel.id,
						category: property.category as PropertyCategory,
						...(virtual && { sourcePropertyId: property.source_property }),
					});
				}
			}
		}
	}

	beforeAll(async () => {
		db = await new DataSource({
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
			],
		}).initialize();
		module = await Test.createTestingModule({
			providers: [
				{ provide: DataSource, useValue: db },
				{
					provide: ConfigService,
					useValue: { getPluginConfig: (plugin: string) => ({ enabled: !disabled.has(plugin) }) },
				},
				...[SpaceEntity, PageEntity, DeviceEntity, DisplayEntity].map((entity) => ({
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
			],
		})
			.useMocker(() => ({
				register: jest.fn(),
				registerMapping: jest.fn(),
				registerPluginMetadata: jest.fn(),
				create: () => [],
			}))
			.compile();
		await module.init();
		service = module.get(DisplaySpaceScopeService);
		for (const [name, id] of Object.entries(rooms)) await db.getRepository(RoomSpaceEntity).insert({ id, name });
		await addDevices(home.devices);
		for (const d of Object.values(displays)) {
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
	});

	beforeEach(async () => {
		transaction = db.createQueryRunner();
		await transaction.startTransaction();
	});

	afterEach(async () => {
		jest.restoreAllMocks();
		disabled.clear();
		if (transaction?.isTransactionActive) await transaction.rollbackTransaction();
		await transaction?.release();
	});

	afterAll(async () => {
		await module?.close();
		if (db?.isInitialized) await db.destroy();
	});

	const assign = (spaceId: string | null) => db.getRepository(DisplayEntity).update(panel, { spaceId });

	it.each(['kitchen', 'hall'] as const)('selects only the system and navigation inputs of %s', async (name) => {
		const scope = await service.resolve(displays[name].id);
		const member = name === 'kitchen' ? kitchen : hall;
		expect(scope.spaceIds).toEqual([rooms[name]]);
		expect(scope.deviceIds).toEqual([member.id, bell.id].sort());
		expect(scope.views).toEqual(['room', 'lights', 'security', 'energy']);
		expect(scope.content.scenes).toEqual({ kind: 'space', spaceIds: [rooms[name]] });
		expect(scope.content.automationSpaceIds).toEqual([rooms[name]]);
		expect(scope.content.pageIds).toEqual(name === 'kitchen' ? [shared.id, privatePage.id] : [shared.id]);
		expect(scope.content.home?.pageId).toBe(shared.id);
		expect(scope.doorbellDeviceIds).toEqual([bell.id]);
		expect(scope.unavailable).toEqual([]);
		const selection = [...scope.deviceIds, ...scope.content.pageIds];
		const deferred = [outdoor.id, porch.id, home.scene.id];
		expect(selection.sort()).toEqual(home.expected[name].present.filter((id) => !deferred.includes(id)).sort());
		for (const absent of home.expected[name].absent) expect(JSON.stringify(scope)).not.toContain(absent);
	});

	it('reads reassignment again and preserves explicit, auto-space and fallback home precedence', async () => {
		await db.getRepository(DisplayEntity).update(panel, { homeMode: HomeMode.EXPLICIT, homePageId: privatePage.id });
		expect((await service.resolve(panel)).content.home).toMatchObject({
			pageId: privatePage.id,
			resolutionMode: 'explicit',
		});
		await assign(rooms.hall);
		expect((await service.resolve(panel)).deviceIds).toEqual([hall.id, bell.id]);
		await db
			.getRepository(DisplayEntity)
			.update(displays.hall.id, { homeMode: HomeMode.EXPLICIT, homePageId: privatePage.id });
		const fallback = await service.resolve(displays.hall.id);
		expect(fallback.content.home).toMatchObject({ pageId: shared.id, resolutionMode: 'fallback' });
		expect(fallback.unavailable).toEqual([{ kind: 'home' }]);
		expect(JSON.stringify(fallback)).not.toContain(privatePage.id);
		await db.getRepository(DisplayEntity).update(panel, { homeMode: HomeMode.AUTO_SPACE });
		const resolver = module.get(SpaceHomePageResolverRegistryService).getResolverFor(SpaceType.ROOM);
		jest.spyOn(resolver, 'resolve').mockReturnValue(privatePage.id);
		expect((await service.resolve(panel)).content.home).toMatchObject({
			pageId: privatePage.id,
			resolutionMode: 'auto_space',
		});
	});

	it.each<[string, (new () => SpaceEntity) | null, string[]]>([
		['room', RoomSpaceEntity, ['room', 'security', 'energy']],
		['zone', ZoneSpaceEntity, ['security', 'energy']],
		['master', MasterSpaceEntity, ['master', 'security', 'energy']],
		['entry', EntrySpaceEntity, ['entry', 'security', 'energy']],
		['board', SignageInfoPanelSpaceEntity, ['signage']],
		['setup', null, []],
	])('drops prior room data on reassignment to %s', async (_, entity, views) => {
		expect((await service.resolve(panel)).deviceIds).toContain(kitchen.id);
		const next = entity ? await db.getRepository<SpaceEntity>(entity).save({ name: 'Kitchen' }) : null;
		await assign(next?.id ?? null);
		const scope = await service.resolve(panel);
		expect(scope.views).toEqual(views);
		expect(scope.deviceIds).toEqual([bell.id]);
		expect(scope.content.pageIds).toEqual(entity === SignageInfoPanelSpaceEntity ? [] : [shared.id, privatePage.id]);
		expect(scope.domains?.targets ?? []).toEqual([]);
	});

	it('provides room picker metadata and applicable pages without importing devices for setup', async () => {
		await assign(null);
		const scope = await service.resolve(panel);
		expect(scope.assignment).toBeNull();
		expect(scope.setupRoomIds.sort()).toEqual(Object.values(rooms).sort());
		expect(scope.spaceIds).toEqual([]);
		expect(scope.views).toEqual([]);
		expect(scope.deviceIds).toEqual([bell.id]);
		expect(scope.content).toMatchObject({
			pageIds: [shared.id, privatePage.id],
			scenes: { kind: 'none' },
			automationSpaceIds: [],
		});
		await expect(service.resolve('removed')).rejects.toThrow(DisplaysNotFoundException);
	});

	it('keeps an empty room empty and does not infer a surface from its name', async () => {
		const empty = await db.getRepository(RoomSpaceEntity).save({
			name: 'Master',
			statusWidgets: [{ type: 'energy', settings: { range: 'week' } }],
		});
		await assign(empty.id);
		const scope = await service.resolve(panel);
		expect(scope.setupRoomIds).toBeNull();
		expect(scope.deviceIds).toEqual([bell.id]);
		expect(scope.views).toEqual(['room', 'security', 'energy']);
		expect(scope.domains.memberDeviceIds).toEqual([]);
		expect(scope.domains.energyWidgetRange).toBe('week');
		expect(scope.summaries.energy).toBe('home');
		expect(scope.summaries.master).toBeNull();
	});

	it.each(['disabled', 'unknown'])('limits the %s plugin case to permitted overlays', async (state) => {
		if (state === 'disabled') disabled.add(SPACES_HOME_CONTROL_PLUGIN_NAME);
		else await db.query('UPDATE spaces_module_spaces SET type = ? WHERE id = ?', ['future', rooms.kitchen]);
		const scope = await service.resolve(panel);
		expect(scope.unavailable).toEqual([{ kind: 'space' }]);
		expect(scope.deviceIds).toEqual([bell.id]);
		expect(scope.spaceIds).toEqual([]);
		expect(scope.views).toEqual([]);
		expect(scope.content.pageIds).toEqual([]);
		expect(scope.domains).toBeNull();
	});

	it('uses the floor hierarchy or explicit zone links without expanding another zone or the whole member room', async () => {
		const floor = await db
			.getRepository(ZoneSpaceEntity)
			.save({ name: 'Floor', category: SpaceZoneCategory.FLOOR_FIRST });
		const zone = await db.getRepository(ZoneSpaceEntity).save({ name: 'Zone' });
		const other = await db.getRepository(ZoneSpaceEntity).save({ name: 'Other' });
		await db.getRepository(RoomSpaceEntity).update(rooms.kitchen, { parentId: floor.id });
		await db.getRepository(DeviceZoneEntity).insert([
			{ deviceId: kitchen.id, zoneId: zone.id },
			{ deviceId: kitchen.id, zoneId: other.id },
			{ deviceId: hall.id, zoneId: zone.id },
			{ deviceId: study.id, zoneId: other.id },
			{ deviceId: source.id, zoneId: zone.id },
		]);
		await db.getRepository(SpaceLightingRoleEntity).insert({
			spaceId: zone.id,
			deviceId: kitchen.id,
			channelId: kitchen.channels[0].id,
			role: LightingRole.MAIN,
		});
		await assign(zone.id);
		const logical = await service.resolve(panel);
		expect(logical.views).toEqual(['security', 'energy']);
		expect(logical.spaceIds).toEqual([zone.id]);
		expect(logical.domains.memberDeviceIds).toEqual([kitchen.id, hall.id]);
		expect(logical.deviceIds).toEqual([kitchen.id, hall.id, bell.id]);
		await assign(floor.id);
		const physical = await service.resolve(panel);
		expect(physical.spaceIds).toEqual([floor.id, rooms.kitchen]);
		expect(physical.deviceIds).toEqual([kitchen.id, bell.id]);
		expect(physical.content.scenes).toEqual({ kind: 'space', spaceIds: [floor.id, rooms.kitchen] });
	});

	it('carries only real cross-room targets and redacts unavailable, hidden or mismatched references', async () => {
		const lighting = db.getRepository(SpaceLightingRoleEntity);
		const role = await lighting.save({
			spaceId: rooms.kitchen,
			deviceId: hall.id,
			channelId: hall.channels[0].id,
			role: LightingRole.TASK,
		});
		const hidden = await lighting.save({
			spaceId: rooms.kitchen,
			deviceId: source.id,
			channelId: source.channels[0].id,
			role: LightingRole.MAIN,
		});
		const wrong = await db.getRepository(SpaceSensorRoleEntity).save({
			spaceId: rooms.kitchen,
			deviceId: study.id,
			channelId: porch.channels[0].id,
			role: SensorRole.ENVIRONMENT,
		});
		await db.getRepository(SpaceSensorRoleEntity).insert({
			spaceId: rooms.kitchen,
			deviceId: outdoor.id,
			channelId: outdoor.channels[0].id,
			role: SensorRole.ENVIRONMENT,
		});
		await db.getRepository(SpaceClimateRoleEntity).insert({
			spaceId: rooms.kitchen,
			deviceId: outdoor.id,
			channelId: outdoor.channels[0].id,
			role: ClimateRole.SENSOR,
		});
		const scope = await service.resolve(panel);
		expect(scope.deviceIds).toEqual([kitchen.id, hall.id, outdoor.id, bell.id]);
		expect(scope.domains.memberDeviceIds).toEqual([kitchen.id]);
		expect(scope.domains.targets.filter((t) => t.deviceId === outdoor.id).map((t) => t.domain)).toEqual([
			SpaceRoleType.CLIMATE,
			SpaceRoleType.SENSOR,
		]);
		expect(scope.domains.targets.filter((t) => t.deviceId === hall.id)).toEqual([
			expect.objectContaining({
				channelId: hall.channels[0].id,
				role: { id: role.id, value: LightingRole.TASK, priority: 0 },
			}),
		]);
		expect(scope.views).toEqual(['room', 'lights', 'sensors', 'security', 'energy']);
		expect(scope.unavailable).toEqual(
			expect.arrayContaining([
				{ kind: 'role', id: hidden.id },
				{ kind: 'role', id: wrong.id },
			]),
		);
		for (const item of [source, study, porch]) expect(JSON.stringify(scope)).not.toContain(item.id);
		await db.getRepository(DeviceEntity).update(hall.id, { enabled: false });
		const changed = await service.resolve(panel);
		expect(changed.deviceIds).not.toContain(hall.id);
		expect(changed.unavailable).toContainEqual({ kind: 'role', id: role.id });
	});

	it('resolves Master summaries first, then only a server-listed room with a fresh Master assignment', async () => {
		const master = await db.getRepository(MasterSpaceEntity).save({ name: 'Home' });
		await assign(master.id);
		const overview = await service.resolve(panel);
		expect(overview.summaries.master.roomIds.sort()).toEqual(Object.values(rooms).sort());
		expect(overview.summaries.master.openRoomId).toBeNull();
		expect(overview.content.scenes).toEqual({ kind: 'triggerable' });
		expect(overview.domains).toBeNull();
		expect(overview.deviceIds).toEqual([bell.id]);
		expect(overview.views).toEqual(['master', 'security', 'energy']);
		const detail = await service.resolve(panel, { masterRoomId: rooms.kitchen });
		expect(detail.summaries.master.openRoomId).toBe(rooms.kitchen);
		expect(detail.domains.views).toEqual(['lights']);
		expect(detail.deviceIds).toEqual([kitchen.id, bell.id]);
		expect(detail.content.automationSpaceIds).toEqual([rooms.kitchen]);
		expect(detail.views).toEqual(overview.views);
		for (const masterRoomId of [master.id, 'missing']) {
			await expect(service.resolve(panel, { masterRoomId })).rejects.toThrow(DisplaysValidationException);
		}
		disabled.add(SPACES_HOME_CONTROL_PLUGIN_NAME);
		await expect(service.resolve(panel, { masterRoomId: rooms.kitchen })).rejects.toThrow(DisplaysValidationException);
		disabled.clear();
		await assign(rooms.hall);
		await expect(service.resolve(panel, { masterRoomId: rooms.kitchen })).rejects.toThrow(DisplaysValidationException);
	});

	it('includes home cameras and contacts for security, but standalone locks and house modes only for Entry', async () => {
		const devices = db.getRepository(SimulatorDeviceEntity);
		const lock = await devices.save({ name: 'Lock', category: DeviceCategory.LOCK, roomId: rooms.study });
		const camera = await devices.save({ name: 'Camera', category: DeviceCategory.CAMERA, roomId: rooms.hall });
		await devices.save({ name: 'Private', category: DeviceCategory.CAMERA, hidden: true });
		await db
			.getRepository(SimulatorChannelEntity)
			.insert({ name: 'Contact', category: ChannelCategory.CONTACT, device: porch.id });
		const regular = await service.resolve(panel);
		expect(regular.deviceIds).toEqual([kitchen.id, bell.id, porch.id, camera.id].sort());
		expect(regular.summaries.security).toBe('overview-and-alerts');
		const entry = await db.getRepository(EntrySpaceEntity).save({ name: 'Welcome' });
		await assign(entry.id);
		const scope = await service.resolve(panel);
		expect(scope.deviceIds).toEqual([bell.id, porch.id, lock.id, camera.id].sort());
		expect(scope.views).toEqual(['entry', 'security', 'energy']);
		expect(scope.content.scenes).toEqual({ kind: 'house-modes' });
		expect(scope.content.automationSpaceIds).toEqual([]);
	});

	it('pins signage to its assigned board with permitted alerts and rings only', async () => {
		const board = await db.getRepository(SignageInfoPanelSpaceEntity).save({
			name: 'Board',
			showWeather: true,
			weatherLocationId: 'local',
			showFeed: true,
			feedUrl: 'https://feed.invalid',
			showAnnouncements: false,
		});
		await db
			.getRepository(DisplayEntity)
			.update(panel, { spaceId: board.id, homeMode: HomeMode.EXPLICIT, homePageId: privatePage.id });
		const scope = await service.resolve(panel);
		expect(scope.views).toEqual(['signage']);
		expect(scope.spaceIds).toEqual([board.id]);
		expect(scope.board).toEqual({
			spaceId: board.id,
			weather: { locationId: 'local' },
			feed: true,
			announcements: false,
		});
		expect(scope.content).toEqual({ pageIds: [], home: null, scenes: { kind: 'none' }, automationSpaceIds: [] });
		expect(scope.summaries).toEqual({ security: 'alerts', master: null, energy: null });
		expect(scope.deviceIds).toEqual([bell.id]);
		await db.getRepository(DisplayEntity).update(panel, { doorbellOverlay: false });
		expect((await service.resolve(panel)).deviceIds).toEqual([]);
	});

	it('keeps ring eligibility separate from local membership and the shared camera view', async () => {
		await db.getRepository(DisplayEntity).update([panel, displays.hall.id], { doorbellOverlay: false });
		expect((await service.resolve(panel)).deviceIds).toEqual([kitchen.id]);
		const local = await service.resolve(displays.hall.id);
		expect(local.deviceIds).toEqual([hall.id, bell.id]);
		expect(local.doorbellDeviceIds).toBeNull();
		await db
			.getRepository(SimulatorChannelEntity)
			.insert({ device: bell.id, name: 'Camera', category: ChannelCategory.CAMERA });
		const camera = await service.resolve(panel);
		expect(camera.deviceIds).toEqual([kitchen.id, bell.id]);
		expect(camera.doorbellDeviceIds).toBeNull();
		await db.getRepository(DisplayEntity).update(panel, { doorbellOverlay: true });
		await db.getRepository(DeviceEntity).update(bell.id, { hidden: true });
		expect((await service.resolve(panel)).doorbellDeviceIds).toEqual([]);
	});

	it('selects one energy view and resolves climate, covers and media from bounded member metadata', async () => {
		const add = async (category: DeviceCategory, channel: ChannelCategory, property: PropertyCategory) => {
			const d = await db.getRepository(SimulatorDeviceEntity).save({ name: category, category, roomId: rooms.kitchen });
			const ch = await db
				.getRepository(SimulatorChannelEntity)
				.save({ device: d.id, name: channel, category: channel });
			await db.getRepository(SimulatorChannelPropertyEntity).insert({ channel: ch.id, category: property });
			return d.id;
		};
		const tv = await add(DeviceCategory.TELEVISION, ChannelCategory.TELEVISION, PropertyCategory.ON);
		const thermostat = await add(DeviceCategory.THERMOSTAT, ChannelCategory.TEMPERATURE, PropertyCategory.TEMPERATURE);
		const cover = await add(DeviceCategory.WINDOW_COVERING, ChannelCategory.WINDOW_COVERING, PropertyCategory.POSITION);
		await db
			.getRepository(SimulatorChannelEntity)
			.insert({ device: thermostat, name: 'Power', category: ChannelCategory.ELECTRICAL_POWER });
		const displayEndpointId = `${rooms.kitchen}:display:${tv}`;
		const binding = await db.getRepository(SpaceMediaActivityBindingEntity).save({
			spaceId: rooms.kitchen,
			activityKey: MediaActivityKey.WATCH,
			displayEndpointId,
			audioEndpointId: `${rooms.study}:audio_output:${study.id}`,
		});
		const scope = await service.resolve(panel);
		expect(scope.views).toEqual(['room', 'lights', 'climate', 'shading', 'media', 'room-energy', 'security']);
		expect(scope.summaries.energy).toBe('room');
		expect(scope.deviceIds).toEqual([tv, thermostat, cover, kitchen.id, bell.id].sort());
		expect(scope.domains.mediaBindings).toEqual([
			{ id: binding.id, activityKey: 'watch', endpointIds: [displayEndpointId] },
		]);
		expect(scope.unavailable).toEqual([{ kind: 'media-binding', id: binding.id }]);
		expect(JSON.stringify(scope)).not.toContain(study.id);
		await db.getRepository(DeviceEntity).update(tv, { roomId: rooms.study });
		expect((await service.resolve(panel)).views).not.toContain('media');
		const elsewhere = await service.resolve(displays.hall.id);
		expect(elsewhere.summaries.energy).toBe('home');
		expect(elsewhere.deviceIds).not.toContain(thermostat);
	});

	it('keeps SQL counts fixed for DDS-1 scale and additional selected devices within the same batch', async () => {
		const query = jest.spyOn(db.logger, 'logQuery');
		const resolve = async () => {
			query.mockClear();
			const scope = await service.resolve(panel);
			return { scope, queries: query.mock.calls.length };
		};
		const small = await resolve();
		expect(small.queries).toBe(7);
		const more = buildDisplayHome(true).devices.slice(home.devices.length);
		await addDevices(more);
		expect(await resolve()).toEqual(small);
		await db.getRepository(DeviceEntity).update(
			more.map((device) => device.id),
			{ roomId: rooms.kitchen },
		);
		const larger = await resolve();
		expect(larger.queries).toBe(small.queries);
		expect(larger.scope.deviceIds).toHaveLength(2 + more.length);
		for (let batch = 0; batch < 6; batch++) {
			await db
				.getRepository(SimulatorDeviceEntity)
				.insert(Array.from({ length: 50 }, (_, i) => ({ roomId: rooms.kitchen, name: `Meter ${batch}-${i}` })));
		}
		const chunked = await resolve();
		expect(chunked.scope.deviceIds).toHaveLength(302 + more.length);
		expect(chunked.queries).toBe(small.queries + 1);
	});
});
