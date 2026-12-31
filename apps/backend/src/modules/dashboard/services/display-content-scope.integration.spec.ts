import { DataSource, QueryRunner } from 'typeorm';

import { TestingModule } from '@nestjs/testing';

import { buildDisplayHome } from '../../../../test/fixtures/display-scope/home';
import { createDisplayScopeFixture } from '../../../../test/fixtures/display-scope/sqlite';
import { DataSourcesDeviceChannelPlugin } from '../../../plugins/data-sources-device-channel/data-sources-device-channel.plugin';
import { DeviceChannelDataSourceEntity } from '../../../plugins/data-sources-device-channel/entities/data-sources-device-channel.entity';
import { DataSourcesWeatherPlugin } from '../../../plugins/data-sources-weather/data-sources-weather.plugin';
import {
	CurrentWeatherDataSourceEntity,
	ForecastDayDataSourceEntity,
} from '../../../plugins/data-sources-weather/entities/data-sources-weather.entity';
import {
	VirtualDeviceEntity,
	VirtualDeviceMode,
} from '../../../plugins/devices-virtual/entities/devices-virtual.entity';
import { CardEntity, CardsPageEntity } from '../../../plugins/pages-cards/entities/pages-cards.entity';
import { PAGES_CARDS_PLUGIN_NAME } from '../../../plugins/pages-cards/pages-cards.constants';
import { PagesCardsPlugin } from '../../../plugins/pages-cards/pages-cards.plugin';
import { PagesDeviceDetailPlugin } from '../../../plugins/pages-device-detail/pages-device-detail.plugin';
import { TilesPageEntity } from '../../../plugins/pages-tiles/entities/pages-tiles.entity';
import { PagesTilesPlugin } from '../../../plugins/pages-tiles/pages-tiles.plugin';
import { LocalSceneActionEntity } from '../../../plugins/scenes-local/entities/scenes-local.entity';
import { RoomSpaceEntity } from '../../../plugins/spaces-home-control/entities/room-space.entity';
import { ZoneSpaceEntity } from '../../../plugins/spaces-home-control/entities/zone-space.entity';
import { SignageInfoPanelSpaceEntity } from '../../../plugins/spaces-signage-info-panel/entities/signage-info-panel-space.entity';
import { EntrySpaceEntity } from '../../../plugins/spaces-synthetic-entry/entities/entry-space.entity';
import { MasterSpaceEntity } from '../../../plugins/spaces-synthetic-master/entities/master-space.entity';
import { DevicePreviewTileEntity } from '../../../plugins/tiles-device-preview/entities/tiles-device-preview.entity';
import {
	TILES_DEVICE_PREVIEW_PLUGIN_NAME,
	TILES_DEVICE_PREVIEW_TYPE,
} from '../../../plugins/tiles-device-preview/tiles-device-preview.constants';
import { TilesDevicePreviewPlugin } from '../../../plugins/tiles-device-preview/tiles-device-preview.plugin';
import { SceneTileEntity } from '../../../plugins/tiles-scene/entities/tiles-scene.entity';
import { TilesScenePlugin } from '../../../plugins/tiles-scene/tiles-scene.plugin';
import { TimeTileEntity } from '../../../plugins/tiles-time/entities/tiles-time.entity';
import { TilesTimePlugin } from '../../../plugins/tiles-time/tiles-time.plugin';
import {
	DayWeatherTileEntity,
	ForecastWeatherTileEntity,
} from '../../../plugins/tiles-weather/entities/tiles-weather.entity';
import { TilesWeatherPlugin } from '../../../plugins/tiles-weather/tiles-weather.plugin';
import {
	AUTOMATIONS_MODULE_NAME,
	AutomationRunStatus,
	AutomationStatus,
} from '../../automations/automations.constants';
import { AutomationEntity } from '../../automations/entities/automations.entity';
import { AutomationsService } from '../../automations/services/automations.service';
import { PermissionType } from '../../devices/devices.constants';
import { ChannelPropertyEntity, DeviceEntity } from '../../devices/entities/devices.entity';
import { HomeMode } from '../../displays/displays.constants';
import { DisplaysValidationException } from '../../displays/displays.exceptions';
import { DisplayEntity } from '../../displays/entities/displays.entity';
import { DisplaySpaceScopeService } from '../../displays/services/display-space-scope.service';
import { SpaceHomePageResolverRegistryService } from '../../displays/services/space-home-page-resolver-registry.service';
import { SceneActionEntity, SceneEntity } from '../../scenes/entities/scenes.entity';
import { SCENES_MODULE_NAME, SceneCategory } from '../../scenes/scenes.constants';
import { SpaceType, SpaceZoneCategory } from '../../spaces/spaces.constants';
import { WeatherLocationEntity } from '../../weather/entities/locations.entity';
import { DataSourceEntity, PageEntity, TileEntity } from '../entities/dashboard.entity';

import { DataSourcesTypeMapperService } from './data-source-type-mapper.service';
import { DisplayContentScopeService } from './display-content-scope.service';
import { PagesTypeMapperService } from './pages-type-mapper.service';
import { TilesTypeMapperService } from './tiles-type-mapper.service';

jest.mock('../../devices/utils/schema.utils', () => ({ channelsSchema: {}, devicesSchema: {} }));

describe('Display content scope with SQLite and registered dashboard plugins', () => {
	const home = buildDisplayHome();
	const { rooms, displays, scene } = home;
	const [source, kitchen, hall, outdoor, , porch, study] = home.devices;
	const [shared, privatePage] = home.pages;
	const panel = displays.kitchen.id;
	const other = displays.hall.id;
	const disabled = new Set<string>();
	let db: DataSource;
	let transaction: QueryRunner;
	let module: TestingModule;
	let service: DisplayContentScopeService;

	beforeAll(async () => {
		({ db, module } = await createDisplayScopeFixture(home, disabled, {
			entities: [
				AutomationEntity,
				SceneEntity,
				SceneActionEntity,
				LocalSceneActionEntity,
				WeatherLocationEntity,
				TilesPageEntity,
				CardsPageEntity,
				CardEntity,
				TileEntity,
				DevicePreviewTileEntity,
				SceneTileEntity,
				TimeTileEntity,
				DayWeatherTileEntity,
				ForecastWeatherTileEntity,
				DataSourceEntity,
				DeviceChannelDataSourceEntity,
				CurrentWeatherDataSourceEntity,
				ForecastDayDataSourceEntity,
			],
			providers: [
				AutomationsService,
				DisplayContentScopeService,
				PagesTypeMapperService,
				TilesTypeMapperService,
				DataSourcesTypeMapperService,
				PagesDeviceDetailPlugin,
				PagesCardsPlugin,
				PagesTilesPlugin,
				TilesDevicePreviewPlugin,
				TilesScenePlugin,
				TilesTimePlugin,
				TilesWeatherPlugin,
				DataSourcesDeviceChannelPlugin,
				DataSourcesWeatherPlugin,
			],
		}));
		service = module.get(DisplayContentScopeService);
		await db.getRepository(SceneEntity).insert({
			id: scene.id,
			name: scene.name,
			category: SceneCategory.LIGHTING,
			order: scene.order,
			primarySpaceId: scene.primary_space_id,
			editable: false,
		});
		await db.getRepository(LocalSceneActionEntity).insert(
			scene.actions.map((action) => ({
				id: action.id,
				scene: scene.id,
				order: action.order,
				deviceId: action.device_id,
				channelId: action.channel_id,
				propertyId: action.property_id,
				value: action.value,
			})),
		);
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

	const channelOf = (item: typeof outdoor) => ({
		device: item.id,
		channel: item.channels[0].id,
		property: item.channels[0].properties[0].id,
	});

	it('matches the complete DDS-1 partitions before and after the private page moves', async () => {
		for (const owner of ['kitchen', 'hall'] as const) {
			if (owner === 'hall') {
				await db
					.createQueryBuilder()
					.relation(PageEntity, 'displays')
					.of(privatePage.id)
					.addAndRemove([other], [panel]);
			}
			const { expected } = buildDisplayHome(false, owner);
			for (const name of ['kitchen', 'hall'] as const) {
				const scope = await service.resolve(displays[name].id);
				const { pageIds, home, scenes } = scope.content;
				expect([...scope.deviceIds, ...pageIds, ...scenes.map(({ id }) => id)].sort()).toEqual(
					expected[name].present.sort(),
				);
				expect(pageIds).toEqual(name === owner ? [shared.id, privatePage.id] : [shared.id]);
				expect(home.pageId).toBe(shared.id);
				expect(scope.unavailable).toEqual([]);
				for (const id of expected[name].absent) expect(JSON.stringify(scope)).not.toContain(id);
			}
		}
	});

	async function nested() {
		await db.getRepository(PageEntity).delete(shared.id);
		const page = await db.getRepository(CardsPageEntity).save({ title: 'Conditions' });
		const card = await db.getRepository(CardEntity).save({ title: 'Outside', page: page.id });
		const tile = await db.getRepository(TimeTileEntity).save({ parentType: 'card', parentId: card.id, row: 1, col: 1 });
		const reading = await db.getRepository(DeviceChannelDataSourceEntity).save({
			parentType: 'tile',
			parentId: tile.id,
			...channelOf(outdoor),
		});
		return { page, card, tile, reading };
	}

	it('grants a shared outdoor channel only through a visible card and tile, dropping it on hide or removal', async () => {
		const { page, card, tile, reading } = await nested();
		for (const id of [panel, other]) {
			const scope = await service.resolve(id);
			expect(scope.content).toMatchObject({
				cardIds: [card.id],
				tileIds: [tile.id],
				dataSourceIds: [reading.id],
				channels: [
					{
						kind: 'channel',
						deviceId: outdoor.id,
						channelId: outdoor.channels[0].id,
						propertyId: outdoor.channels[0].properties[0].id,
					},
				],
			});
			expect(scope.content.pageIds[0]).toBe(page.id);
			expect(scope.deviceIds).toContain(outdoor.id);
			expect(scope.deviceIds).not.toContain(study.id);
		}
		await db.getRepository(DeviceEntity).update(outdoor.id, { hidden: true });
		for (const id of [panel, other]) {
			const scope = await service.resolve(id);
			expect(scope.content.dataSourceIds).toEqual([]);
			expect(JSON.stringify(scope)).not.toContain(outdoor.id);
			expect(scope.unavailable).toEqual([{ kind: 'data-source', count: 1 }]);
		}
		await db.getRepository(DeviceEntity).update(outdoor.id, { hidden: false });
		expect((await service.resolve(panel)).deviceIds).toContain(outdoor.id);
		await db.getRepository(TileEntity).delete(tile.id);
		for (const id of [panel, other]) {
			const scope = await service.resolve(id);
			expect(scope.deviceIds).not.toContain(outdoor.id);
			expect(scope.content.tileIds).toEqual([]);
			expect(scope.content.dataSourceIds).toEqual([]);
		}
	});

	const assign = (spaceId: string | null) => db.getRepository(DisplayEntity).update(panel, { spaceId });

	it('rechecks candidate ownership before using a stale home or expanding the page', async () => {
		const { page } = await nested();
		await db.getRepository(DisplayEntity).update(panel, { homeMode: HomeMode.EXPLICIT, homePageId: page.id });
		const spaceScope = module.get(DisplaySpaceScopeService);
		const stale = await spaceScope.resolve(panel);
		expect(stale.content.home.pageId).toBe(page.id);
		await db.createQueryBuilder().relation(PageEntity, 'displays').of(page.id).add(other);
		jest.spyOn(spaceScope, 'resolve').mockResolvedValueOnce(stale);
		const scope = await service.resolve(panel);
		expect(scope.content.pageIds).toEqual([privatePage.id]);
		expect(scope.content.home.pageId).toBe(privatePage.id);
		expect(scope.content.cardIds).toEqual([]);
		expect(JSON.stringify(scope)).not.toContain(page.id);
		expect(scope.deviceIds).not.toContain(outdoor.id);
		expect((await service.resolve(other)).deviceIds).toContain(outdoor.id);
	});

	it('keeps explicit and auto-space home order and falls back when a page loses its visible target', async () => {
		const displays = db.getRepository(DisplayEntity);
		await displays.update(panel, { homeMode: HomeMode.EXPLICIT, homePageId: privatePage.id });
		expect((await service.resolve(panel)).content.home).toMatchObject({
			pageId: privatePage.id,
			resolutionMode: 'explicit',
		});
		await displays.update(other, { homeMode: HomeMode.EXPLICIT, homePageId: privatePage.id });
		const elsewhere = await service.resolve(other);
		expect(elsewhere.content.home).toMatchObject({ pageId: shared.id, resolutionMode: 'fallback' });
		expect(JSON.stringify(elsewhere)).not.toContain(privatePage.id);

		await displays.update(panel, { homeMode: HomeMode.AUTO_SPACE });
		const resolver = module.get(SpaceHomePageResolverRegistryService).getResolverFor(SpaceType.ROOM);
		jest.spyOn(resolver, 'resolve').mockReturnValue(privatePage.id);
		const auto = await service.resolve(panel);
		expect(auto.content.pageIds).toEqual([shared.id, privatePage.id]);
		expect(auto.content.home).toMatchObject({ pageId: privatePage.id, resolutionMode: 'auto_space' });
		await db.getRepository(DeviceEntity).update(porch.id, { enabled: false });
		const fallback = await service.resolve(panel);
		expect(fallback.content.home).toMatchObject({ pageId: shared.id, resolutionMode: 'fallback' });
		expect(fallback.content.pageIds).toEqual([shared.id]);
		expect(JSON.stringify(fallback)).not.toContain(porch.id);

		await db.getRepository(DeviceEntity).update(outdoor.id, { hidden: true });
		expect((await service.resolve(panel)).content.home.pageId).toBeNull();
	});

	it('rejects hidden previews, private descendants, spoofed parents, mismatched and write-only property paths', async () => {
		const { page, card, tile } = await nested();
		await db.createQueryBuilder().relation(PageEntity, 'displays').of(page.id).add(panel);
		const previews = db.getRepository(DevicePreviewTileEntity);
		const parent = { parentType: 'card', parentId: card.id, row: 1, col: 2 };
		const allowed = await previews.save({ ...parent, device: hall.id });
		const hidden = await previews.save({ ...parent, device: source.id });
		await previews.insert([
			{ ...parent, device: study.id, hidden: true },
			{ ...parent, device: study.id, parentType: 'page' },
			{ ...parent, device: study.id, parentType: 'page', parentId: page.id },
		]);
		const sources = db.getRepository(DeviceChannelDataSourceEntity);
		const reading = { parentType: 'tile', parentId: tile.id, ...channelOf(study) };
		await sources.insert([
			{ ...reading, ...channelOf(source) },
			{ ...reading, parentId: hidden.id },
			{ ...reading, channel: outdoor.channels[0].id },
			{ ...reading, device: outdoor.id },
			{ ...reading, property: kitchen.channels[0].properties[0].id },
			{ ...reading, parentType: 'card', parentId: page.id },
		]);
		const scope = await service.resolve(panel);
		expect(scope.content.tileIds).toEqual([tile.id, allowed.id]);
		expect(scope.deviceIds).toContain(hall.id);
		expect(scope.content.dataSourceIds).toHaveLength(1);
		for (const item of [source, study]) expect(JSON.stringify(scope)).not.toContain(item.id);
		const otherScope = await service.resolve(other);
		for (const item of [page, card, tile, outdoor, allowed]) expect(JSON.stringify(otherScope)).not.toContain(item.id);
		await db
			.getRepository(ChannelPropertyEntity)
			.update(outdoor.channels[0].properties[0].id, { permissions: [PermissionType.WRITE_ONLY] });
		expect((await service.resolve(panel)).deviceIds).not.toContain(outdoor.id);
		disabled.add(TILES_DEVICE_PREVIEW_PLUGIN_NAME);
		expect((await service.resolve(panel)).deviceIds).not.toContain(hall.id);
		disabled.add(PAGES_CARDS_PLUGIN_NAME);
		expect((await service.resolve(panel)).content.cardIds).toEqual([]);
	});

	it('admits page and card sources and real weather plugins without dangling locations or duplicate dependencies', async () => {
		const { page, card } = await nested();
		const sources = db.getRepository(DeviceChannelDataSourceEntity);
		await sources.insert([
			{ parentType: 'card', parentId: card.id, ...channelOf(outdoor) },
			{ parentType: 'page', parentId: page.id, ...channelOf(outdoor) },
		]);
		const location = await db.getRepository(WeatherLocationEntity).save({ name: 'Local' });
		const parent = { parentType: 'card', parentId: card.id, row: 2, col: 1 };
		const day = await db.getRepository(DayWeatherTileEntity).save({ ...parent, locationId: location.id });
		await db.getRepository(ForecastWeatherTileEntity).insert({ ...parent, col: 2, locationId: study.id });
		await db
			.getRepository(CurrentWeatherDataSourceEntity)
			.insert({ parentType: 'tile', parentId: day.id, location: location.id });
		await db
			.getRepository(ForecastDayDataSourceEntity)
			.insert({ parentType: 'page', parentId: page.id, location: null });
		const scope = await service.resolve(panel);
		expect(scope.content.channels).toHaveLength(1);
		expect(scope.content.dataSourceIds).toHaveLength(5);
		expect(scope.content.tileIds).toHaveLength(2);
		expect(new Set(scope.content.weatherLocationIds)).toEqual(new Set([location.id, null]));
		expect(scope.unavailable).toEqual([{ kind: 'tile', count: 1 }]);
		expect(JSON.stringify(scope)).not.toContain(study.id);
	});

	it('keeps a cross-room scene only while referenced and runnable, without importing either target', async () => {
		const page = await db.getRepository(TilesPageEntity).save({ title: 'Evening', displays: [{ id: other }] });
		const tiles = db.getRepository(SceneTileEntity);
		const parent = { parentType: 'page', parentId: page.id, scene: scene.id, row: 1 };
		const tile = await tiles.save({ ...parent, col: 1 });
		await tiles.insert({ ...parent, col: 2 });
		const query = jest.spyOn(db.logger, 'logQuery');
		const scope = await service.resolve(other);
		expect(scope.content.scenes).toEqual([expect.objectContaining({ id: scene.id, requiresActionResults: false })]);
		expect(scope.content.scenes[0]).not.toHaveProperty('actions');
		const actionReads = query.mock.calls.filter(([sql]) => sql.includes('scenes_module_scene_actions'));
		expect(actionReads).toHaveLength(1);
		expect(actionReads[0][0].split(' FROM ')[0]).toBe('SELECT DISTINCT "scene"."id" AS "id"');
		expect(scope.content.tileIds).toHaveLength(2);
		expect(JSON.stringify(scope)).not.toContain(kitchen.id);
		expect((await service.resolve(panel)).deviceIds).not.toContain(hall.id);

		await db.getRepository(VirtualDeviceEntity).update(kitchen.id, { mode: VirtualDeviceMode.ACTUATOR_GROUP });
		for (const id of [panel, other]) {
			const resolved = await service.resolve(id);
			expect(resolved.content.scenes[0].requiresActionResults).toBe(true);
			expect(JSON.stringify(resolved)).not.toContain(id === panel ? hall.id : kitchen.id);
		}
		await db.getRepository(LocalSceneActionEntity).update(scene.actions[0].id, { enabled: false });
		expect((await service.resolve(other)).content.scenes[0].requiresActionResults).toBe(false);

		for (const change of [{ enabled: false }, { enabled: true, triggerable: false }]) {
			await db.getRepository(SceneEntity).update(scene.id, change);
			for (const id of [panel, other]) {
				const resolved = await service.resolve(id);
				expect(resolved.content.scenes).toEqual([]);
				expect(resolved.content.tileIds).toEqual([]);
				expect(JSON.stringify(resolved)).not.toContain(scene.id);
			}
		}
		await db.getRepository(SceneEntity).update(scene.id, { triggerable: true });
		await tiles.delete(tile.id);
		expect((await service.resolve(other)).content.scenes).toHaveLength(1);
		await tiles.delete({ parentId: page.id });
		expect((await service.resolve(other)).content.scenes).toEqual([]);
		expect((await service.resolve(panel)).content.scenes).toHaveLength(1);
	});

	it('deduplicates a room scene with a nested tile and permits neither action target on the shared setup page', async () => {
		const { card } = await nested();
		await db.getRepository(SceneTileEntity).insert({
			parentType: 'card',
			parentId: card.id,
			scene: scene.id,
			row: 1,
			col: 2,
		});
		expect((await service.resolve(panel)).content.scenes.map(({ id }) => id)).toEqual([scene.id]);
		await assign(null);
		const setup = await service.resolve(panel);
		expect(setup.content.scenes.map(({ id }) => id)).toEqual([scene.id]);
		for (const action of scene.actions) {
			for (const id of [action.device_id, action.channel_id, action.property_id, action.id]) {
				expect(JSON.stringify(setup)).not.toContain(id);
			}
		}
		await db.getRepository(LocalSceneActionEntity).update(scene.actions[0].id, { deviceId: source.id });
		const hidden = await service.resolve(panel);
		expect(hidden.content.scenes[0].requiresActionResults).toBe(true);
		expect(JSON.stringify(hidden)).not.toContain(source.id);
		await db.getRepository(LocalSceneActionEntity).update(scene.actions[0].id, { deviceId: 'missing' });
		expect((await service.resolve(panel)).content.scenes[0].requiresActionResults).toBe(true);
	});

	it('keeps the floor scene list independent from automation ownership', async () => {
		const floor = await db
			.getRepository(ZoneSpaceEntity)
			.save({ name: 'Upstairs', category: SpaceZoneCategory.FLOOR_FIRST });
		await db.getRepository(RoomSpaceEntity).update(rooms.kitchen, { parentId: floor.id });
		const floorScene = await db
			.getRepository(SceneEntity)
			.save({ name: 'All off', primarySpaceId: floor.id, order: 2 });
		await db.getRepository(SceneEntity).insert({ name: 'Other floor', primarySpaceId: rooms.hall });
		await db.getRepository(AutomationEntity).insert([
			{ name: 'Kitchen only', spaceId: rooms.kitchen },
			{ name: 'Entire floor', spaceId: floor.id },
		]);
		await assign(floor.id);
		const scope = await service.resolve(panel);
		expect(scope.content.scenes.map(({ id }) => id)).toEqual([scene.id, floorScene.id]);
		expect(scope.content.automations.map(({ spaceId }) => spaceId)).toEqual([floor.id]);
		expect(scope.deviceIds).not.toContain(hall.id);
	});

	it('selects only the five Entry modes, all triggerable Master scenes, and no navigation on signage', async () => {
		const modes = [
			SceneCategory.AWAY,
			SceneCategory.HOME,
			SceneCategory.NIGHT,
			SceneCategory.MOVIE,
			SceneCategory.PARTY,
		];
		await db
			.getRepository(SceneEntity)
			.insert([
				...modes.map((category, order) => ({ category, name: category, order: order + 2 })),
				{ name: 'Disabled', category: SceneCategory.HOME, enabled: false },
				{ name: 'Internal', category: SceneCategory.NIGHT, triggerable: false },
			]);
		const entry = await db.getRepository(EntrySpaceEntity).save({ name: 'Welcome' });
		const master = await db.getRepository(MasterSpaceEntity).save({ name: 'Overview' });
		const board = await db.getRepository(SignageInfoPanelSpaceEntity).save({ name: 'Board' });
		await assign(entry.id);
		expect((await service.resolve(panel)).content.scenes.map(({ category }) => category)).toEqual(modes);
		await assign(master.id);
		expect((await service.resolve(panel)).content.scenes.map(({ category }) => category)).toEqual([
			SceneCategory.LIGHTING,
			...modes,
		]);
		disabled.add(SCENES_MODULE_NAME);
		expect((await service.resolve(panel)).content.scenes).toEqual([]);
		disabled.clear();
		await assign(null);
		const setup = await service.resolve(panel);
		expect(setup.content.scenes).toEqual([]);
		expect(setup.content.pageIds).toEqual([shared.id, privatePage.id]);
		expect(setup.deviceIds).toEqual([home.bell.id, outdoor.id, porch.id].sort());
		await assign(board.id);
		const signage = await service.resolve(panel);
		expect(signage.content).toMatchObject({
			pageIds: [],
			home: null,
			scenes: [],
			automations: [],
			tileIds: [],
			dataSourceIds: [],
		});
		expect(signage.deviceIds).toEqual([home.bell.id]);
		expect(signage.board.spaceId).toBe(board.id);
	});

	it('selects disabled automations by current owner, never reading graphs, including Master drill-down', async () => {
		const repository = db.getRepository(AutomationEntity);
		const automation = await repository.save({
			name: 'Good night',
			spaceId: rooms.kitchen,
			enabled: false,
			lastRunStatus: AutomationRunStatus.FAILED,
			graph: {
				version: 1,
				nodes: [{ id: 'n1', type: 'device.set', position: { x: 0, y: 0 }, config: { device_id: study.id } }],
				edges: [],
			},
		});
		await repository.insert([
			{ name: 'Remote', spaceId: rooms.study, enabled: true },
			{ name: 'No owner', spaceId: null },
		]);
		const query = jest.spyOn(db.logger, 'logQuery');
		const scope = await service.resolve(panel);
		const reads = query.mock.calls.filter(([sql]) => sql.includes('automations_module_automations'));
		expect(reads.length).toBeGreaterThan(0);
		for (const [sql] of reads) expect(sql).not.toMatch(/graph|SELECT \*/i);
		expect(scope.content.automations).toEqual([
			expect.objectContaining({
				id: automation.id,
				status: AutomationStatus.OK,
				enabled: false,
				lastRunStatus: AutomationRunStatus.FAILED,
				revision: 1,
			}),
		]);
		expect(scope.content.automations[0]).not.toHaveProperty('graph');
		expect(JSON.stringify(scope)).not.toContain(study.id);
		expect((await service.resolve(other)).content.automations).toEqual([]);

		await repository.update(automation.id, { spaceId: rooms.hall, enabled: true, revision: 2 });
		expect((await service.resolve(panel)).content.automations).toEqual([]);
		const moved = await service.resolve(other);
		expect(moved.content.automations).toEqual([
			expect.objectContaining({ id: automation.id, enabled: true, revision: 2 }),
		]);
		const master = await db.getRepository(MasterSpaceEntity).save({ name: 'Master' });
		await assign(master.id);
		expect((await service.resolve(panel)).content.automations).toEqual([]);
		const detail = await service.resolve(panel, { masterRoomId: rooms.hall });
		expect(detail.content.automations).toEqual(moved.content.automations);
		await expect(service.resolve(panel, { masterRoomId: master.id })).rejects.toThrow(DisplaysValidationException);
		await assign(rooms.hall);
		await expect(service.resolve(panel, { masterRoomId: rooms.hall })).rejects.toThrow(DisplaysValidationException);
		expect((await service.resolve(panel)).content.automations).toEqual(moved.content.automations);
		disabled.add(AUTOMATIONS_MODULE_NAME);
		expect((await service.resolve(panel)).content.automations).toEqual([]);
	});

	it('bounds unknown types, broken contributors, cyclic links and descendants of hidden tiles', async () => {
		const { card, tile } = await nested();
		const tiles = db.getRepository(DevicePreviewTileEntity);
		const parent = { parentType: 'card', parentId: card.id, device: study.id, row: 1, col: 2 };
		const first = await tiles.save({ ...parent });
		const second = await tiles.save({ ...parent, col: 3 });
		await tiles.update(first.id, { parentType: 'tile', parentId: second.id });
		await tiles.update(second.id, { parentType: 'tile', parentId: first.id });
		await db.getRepository(TileEntity).update(tile.id, { hidden: true });
		const unknown = await tiles.save({ ...parent, col: 4 });
		await db.query('UPDATE dashboard_module_tiles SET type = ? WHERE id = ?', ['future', unknown.id]);
		const broken = await tiles.save({ ...parent, col: 5 });
		const registry = module.get(TilesTypeMapperService);
		const contributor = registry.getMapping(TILES_DEVICE_PREVIEW_TYPE).display;
		jest.spyOn(contributor, 'resolve').mockImplementation(() => {
			throw new Error('plugin failure');
		});
		const scope = await service.resolve(panel);
		expect(scope.content.tileIds).toEqual([]);
		expect(scope.content.dataSourceIds).toEqual([]);
		expect(scope.unavailable).toEqual([{ kind: 'tile', count: 2 }]);
		for (const item of [study, outdoor, tile, unknown, broken]) expect(JSON.stringify(scope)).not.toContain(item.id);
	});

	it('uses the same SQL count for one or many nested references and one more batch after 300 tiles', async () => {
		const { card } = await nested();
		const query = jest.spyOn(db.logger, 'logQuery');
		const resolve = async () => {
			query.mockClear();
			const scope = await service.resolve(panel);
			return { scope, count: query.mock.calls.length };
		};
		const add = async (count: number) => {
			const tiles = await db.getRepository(TimeTileEntity).insert(
				Array.from({ length: count }, (_, index) => ({
					row: index + 2,
					col: 1,
					parentType: 'card',
					parentId: card.id,
				})),
			);
			await db.getRepository(DeviceChannelDataSourceEntity).insert(
				tiles.identifiers.map(({ id }) => ({
					parentType: 'tile',
					parentId: id as string,
					...channelOf(outdoor),
				})),
			);
		};
		const small = await resolve();
		await add(49);
		const large = await resolve();
		expect(large.scope.content.tileIds).toHaveLength(50);
		expect(large.scope.content.dataSourceIds).toHaveLength(50);
		expect(large.scope.content.channels).toEqual(small.scope.content.channels);
		expect(large.scope.deviceIds).toEqual(small.scope.deviceIds);
		expect(large.count).toBe(small.count);
		for (let batch = 0; batch < 5; batch++) await add(50);
		await add(1);
		const chunked = await resolve();
		expect(chunked.scope.content.tileIds).toHaveLength(301);
		expect(chunked.scope.content.dataSourceIds).toHaveLength(301);
		expect(chunked.count).toBe(small.count + 1);
		expect(small.count).toBe(18);
	});
});
