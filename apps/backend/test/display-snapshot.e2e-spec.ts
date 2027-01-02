import { useContainer } from 'class-validator';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DataSource } from 'typeorm';

import { ValidationPipe } from '@nestjs/common';
import { ConfigService as NestConfigService } from '@nestjs/config';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';

import { AppModule } from '../src/app.module';
import { createGlobalExceptionFilters } from '../src/common/filters/global-filters';
import { DisplayAwareThrottlerGuard } from '../src/modules/auth/guards/display-aware-throttler.guard';
import { TokensService } from '../src/modules/auth/services/tokens.service';
import { AutomationEntity } from '../src/modules/automations/entities/automations.entity';
import { AutomationsService } from '../src/modules/automations/services/automations.service';
import { ConfigService } from '../src/modules/config/services/config.service';
import { PageEntity } from '../src/modules/dashboard/entities/dashboard.entity';
import { DisplayContentScopeService } from '../src/modules/dashboard/services/display-content-scope.service';
import {
	ConnectionState,
	DataTypeType,
	DeviceCategory,
	PermissionType,
} from '../src/modules/devices/devices.constants';
import { DeviceZoneEntity } from '../src/modules/devices/entities/device-zone.entity';
import { DeviceConnectionStateService } from '../src/modules/devices/services/device-connection-state.service';
import { DisplayDevicesService } from '../src/modules/devices/services/display-devices.service';
import { PropertyValueService } from '../src/modules/devices/services/property-value.service';
import { DisplayEntity } from '../src/modules/displays/entities/displays.entity';
import { DisplayTokenService, IssuedDisplayToken } from '../src/modules/displays/services/display-token.service';
import { SceneEntity } from '../src/modules/scenes/entities/scenes.entity';
import { SceneCategory } from '../src/modules/scenes/scenes.constants';
import { SecurityAlertType, Severity } from '../src/modules/security/security.constants';
import { SecurityService } from '../src/modules/security/services/security.service';
import { UserEntity } from '../src/modules/users/entities/users.entity';
import { UserRole } from '../src/modules/users/users.constants';
import { DeviceChannelDataSourceEntity } from '../src/plugins/data-sources-device-channel/entities/data-sources-device-channel.entity';
import { HomeAssistantDeviceEntity } from '../src/plugins/devices-home-assistant/entities/devices-home-assistant.entity';
import { ThirdPartyDeviceEntity } from '../src/plugins/devices-third-party/entities/devices-third-party.entity';
import { CardEntity, CardsPageEntity } from '../src/plugins/pages-cards/entities/pages-cards.entity';
import { DeviceDetailPageEntity } from '../src/plugins/pages-device-detail/entities/pages-device-detail.entity';
import { LocalScenePlatform } from '../src/plugins/scenes-local/platforms/local-scene.platform';
import { SimulatorDeviceEntity } from '../src/plugins/simulator/entities/simulator.entity';
import { ZoneSpaceEntity } from '../src/plugins/spaces-home-control/entities/zone-space.entity';
import { SignageAnnouncementEntity } from '../src/plugins/spaces-signage-info-panel/entities/signage-announcement.entity';
import { SignageInfoPanelSpaceEntity } from '../src/plugins/spaces-signage-info-panel/entities/signage-info-panel-space.entity';
import { EntrySpaceEntity } from '../src/plugins/spaces-synthetic-entry/entities/entry-space.entity';
import { MasterSpaceEntity } from '../src/plugins/spaces-synthetic-master/entities/master-space.entity';
import { TimeTileEntity } from '../src/plugins/tiles-time/entities/tiles-time.entity';

import { Panel, buildDisplayHome } from './fixtures/display-scope/home';
import { fixedHomeConfig, seedDisplayHome } from './fixtures/display-scope/seed';

const me = '/modules/displays/displays/me';
const snapshot = me + '/snapshot';
const automations = '/modules/automations/automations';
const home = buildDisplayHome();
const { displays, rooms } = home;
const [hidden, kitchen, hall, outdoor] = home.devices;

interface SnapshotBody {
	data: {
		revision: string;
		devices: { id: string; channels: { id: string }[] }[];
		pages: { id: string }[];
		scenes: { id: string }[];
		automations: { id: string }[];
	};
}

// Only synthetic success envelopes and the scene trigger body, never request headers.
function capture(name: string, body: { data: unknown }) {
	const dir = process.env.FB_DDS_SNAPSHOT_FIXTURE_DIR;
	if (dir) writeFileSync(join(dir, name + '.json'), JSON.stringify(body));
}

describe('Authenticated display snapshot (Fastify, real token guard and SQLite)', () => {
	let app: NestFastifyApplication;
	let db: DataSource;
	let admin: string;
	let routine: AutomationEntity;
	let master: MasterSpaceEntity;
	const previousConfig = process.env.FB_CONFIG_PATH;
	let configDir: string;
	const tokens = {} as Record<Panel, IssuedDisplayToken>;
	const request = (url: string, token?: string) =>
		app.inject({ method: 'GET', url, headers: token ? { authorization: 'Bearer ' + token } : {} });
	const read = (panel: Panel = 'kitchen', extra = '') =>
		request(snapshot + '?protocol=1' + extra, tokens[panel].accessToken);
	const complete = async (panel: Panel = 'kitchen', extra = '') => {
		const response = await read(panel, extra);
		expect(response.statusCode).toBe(200);
		expect(response.headers['cache-control']).toContain('no-store');
		return response.json<SnapshotBody>();
	};
	const assign = (spaceId: string | null, doorbellOverlay = true) =>
		db
			.createQueryBuilder()
			.update(DisplayEntity)
			.set({ spaceId, doorbellOverlay })
			.where('id = :id', { id: displays.kitchen.id })
			.callListeners(false)
			.execute();

	beforeAll(async () => {
		configDir = mkdtempSync(join(tmpdir(), 'display-snapshot-'));
		process.env.FB_CONFIG_PATH = configDir;
		writeFileSync(join(configDir, 'config.yaml'), fixedHomeConfig);
		const module = await Test.createTestingModule({
			imports: [AppModule.register({ moduleExtensions: [], pluginExtensions: [] })],
		}).compile();
		app = module.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
		app.useGlobalFilters(...createGlobalExceptionFilters(app.get(NestConfigService)));
		app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
		useContainer(module, { fallbackOnErrors: true });
		await app.init();
		db = app.get(DataSource);
		const account = { username: 'snapshotadmin', password: 'synthetic-Pass12!' };
		const register = await app.inject({
			method: 'POST',
			url: '/modules/auth/auth/register',
			payload: { data: { ...account, email: 'snapshot@example.com' } },
		});
		expect(register.statusCode).toBe(204);
		await db.getRepository(UserEntity).update({ username: account.username }, { role: UserRole.ADMIN });
		const login = await app.inject({ method: 'POST', url: '/modules/auth/auth/login', payload: { data: account } });
		admin = login.json<{ data: { access_token: string } }>().data.access_token;

		const config = app.get(ConfigService).getConfig();
		for (const plugin of config.plugins) {
			if (['simulator-plugin', 'devices-home-assistant-plugin', 'devices-third-party-plugin'].includes(plugin.type))
				plugin.enabled = true;
		}
		master = await db.getRepository(MasterSpaceEntity).save({ name: 'Master' });
		Object.assign(tokens, await seedDisplayHome(app, home));
		routine = await db.getRepository(AutomationEntity).save({
			name: 'Disabled routine',
			spaceId: rooms.kitchen,
			enabled: false,
			graph: {
				version: 1,
				nodes: [{ id: 'start', type: 'manual.start', position: { x: 0, y: 0 }, config: {} }],
				edges: [],
			},
		});
	}, 120000);

	beforeEach(() => {
		jest
			.spyOn(DisplayAwareThrottlerGuard.prototype as unknown as { shouldSkip: () => Promise<boolean> }, 'shouldSkip')
			.mockResolvedValue(true);
		// Isolate only time-series IO. Membership, plugin registrations, hydration, validation and serialization are real.
		jest
			.spyOn(app.get(DeviceConnectionStateService), 'readLatestManyStrict')
			.mockImplementation((devices) =>
				Promise.resolve(
					new Map(
						devices.map(({ id }) => [id, { online: true, status: ConnectionState.CONNECTED, lastChanged: new Date() }]),
					),
				),
			);
		jest.spyOn(app.get(PropertyValueService), 'readLatestManyStrict').mockImplementation((properties) =>
			Promise.resolve(
				new Map(
					properties.map(({ id, dataType }) => [
						id,
						{
							value: dataType === DataTypeType.BOOL ? true : 18.5,
							lastUpdated: new Date().toISOString(),
							trend: 'stable' as const,
						},
					]),
				),
			),
		);
	});

	afterAll(async () => {
		jest.restoreAllMocks();
		await app?.close();
		if (previousConfig === undefined) delete process.env.FB_CONFIG_PATH;
		else process.env.FB_CONFIG_PATH = previousConfig;
		if (configDir) rmSync(configDir, { recursive: true, force: true });
	});

	afterEach(() => {
		jest.restoreAllMocks();
	});

	it('matches the DDS-1 partitions and decouples revision from live values', async () => {
		for (const panel of ['kitchen', 'hall'] as const) {
			const body = await complete(panel);
			const { data } = body;
			expect(data).toMatchObject({
				protocol: '1',
				result: 'complete',
				display_id: displays[panel].id,
				space_id: rooms[panel],
				home: { page_id: home.pages[0].id },
				doorbell_device_ids: [home.bell.id],
				unavailable: [],
			});
			expect([...data.devices, ...data.pages, ...data.scenes].map(({ id }) => id).sort()).toEqual(
				[...home.expected[panel].present].sort(),
			);
			expect(data.automations.map(({ id }) => id)).toEqual(panel === 'kitchen' ? [routine.id] : []);
			for (const id of home.expected[panel].absent) expect(JSON.stringify(data)).not.toContain(id);
			expect(JSON.stringify(data)).not.toMatch(
				/"(graph|actions|displays|source_property|service_address|ha_device_id|mac_address)"/,
			);
			const device = panel === 'kitchen' ? kitchen : hall;
			const selected = data.devices.find(({ id }) => id === device.id);
			expect(selected).toMatchObject({ type: device.type, controls: [{ id: device.controls[0].id }] });
			expect(selected.channels.find(({ id }) => id === device.channels[0].id)).toMatchObject({
				controls: [{ name: 'refresh' }],
			});
			expect((await complete(panel, '&revision=' + data.revision)).data.revision).toBe(data.revision);
			capture(panel, body);
		}
	});

	it('requires the protocol and rejects other identities, additional IDs and invalid Master requests', async () => {
		const token = tokens.kitchen.accessToken;
		expect((await request(snapshot + '?protocol=1')).statusCode).toBe(401);
		expect((await request(snapshot + '?protocol=1', admin)).statusCode).toBe(403);
		for (const query of [
			'',
			'?protocol=2',
			'?protocol=1&protocol=1',
			'?protocol=1&revision=bad',
			'?protocol=1&display_id=' + displays.hall.id,
			'?protocol=1&device_ids=' + hall.id,
			'?protocol=1&space_id=' + rooms.study,
			'?protocol=1&page=2',
		]) {
			expect((await request(snapshot + query, token)).statusCode).toBe(400);
		}
		expect((await read('kitchen', '&master_room_id=' + rooms.study)).statusCode).toBe(422);
		const { data } = await complete('hall');
		expect((await read('kitchen', '&revision=' + data.revision)).statusCode).toBe(409);
	});

	it('keeps the existing me, list, detail, control and admin checks independent', async () => {
		const token = tokens.kitchen.accessToken;
		const legacy = await request(me, token);
		expect(legacy.headers['x-display-snapshot-protocols']).toBe('1');
		expect(legacy.json()).toMatchObject({ data: { id: displays.kitchen.id } });
		const catalogue = await request('/modules/devices/devices', token);
		const ids = catalogue.json<{ data: { id: string }[] }>().data.map(({ id }) => id);
		expect(ids).toContain(hall.id);
		expect(ids).not.toContain(hidden.id);
		expect((await request('/modules/devices/devices/' + hall.id, token)).statusCode).toBe(200);
		expect((await request('/modules/devices/devices/' + hall.id + '/controls', token)).statusCode).toBe(200);
		expect((await request('/modules/devices/devices/' + hall.id + '/controls')).statusCode).toBe(401);
		const list = await request(automations, token);
		expect(list.statusCode).toBe(200);
		expect(list.body).not.toContain('"graph"');
		const detail = automations + '/' + routine.id;
		expect((await request(detail, token)).statusCode).toBe(403);
		expect((await request(detail, admin)).body).toContain('"graph"');
		expect(
			(await app.inject({ method: 'DELETE', url: detail, headers: { authorization: 'Bearer ' + token } })).statusCode,
		).toBe(403);
	});

	it('invalidates a reassignment during hydration and rejects the old revision thereafter', async () => {
		const old = (await complete()).data.revision;
		const devices = app.get(DisplayDevicesService);
		const hydrate = devices.read.bind(devices) as DisplayDevicesService['read'];
		jest.spyOn(devices, 'read').mockImplementationOnce(async (ids) => {
			const batch = await hydrate(ids);
			await assign(rooms.hall);
			return batch;
		});
		try {
			const result = await read();
			expect(result.statusCode).toBe(409);
			expect(result.json()).toMatchObject({ error: { details: { code: 'invalidated' } } });
			expect(result.body).not.toContain(kitchen.id);
			expect((await read('kitchen', '&revision=' + old)).statusCode).toBe(409);
			const fresh = await complete();
			expect(fresh.data.devices.map(({ id }) => id)).toContain(hall.id);
			expect(JSON.stringify(fresh)).not.toContain(kitchen.id);
		} finally {
			await assign(rooms.kitchen);
		}
	});

	it('rejects a revoked token during and after a read', async () => {
		const display = await db.getRepository(DisplayEntity).findOneByOrFail({ id: displays.hall.id });
		const token = await app.get(DisplayTokenService).issue(display);
		const service = app.get(DisplayContentScopeService);
		const resolve = service.resolve.bind(service) as DisplayContentScopeService['resolve'];
		jest.spyOn(service, 'resolve').mockImplementationOnce(async (id, opts) => {
			const scope = await resolve(id, opts);
			await app.get(TokensService).revoke(token.tokenId);
			return scope;
		});
		for (let i = 0; i < 2; i++)
			expect((await request(snapshot + '?protocol=1', token.accessToken)).statusCode).toBe(401);
	});

	it('detects an assignment that changes and changes back, even with no revision precondition', async () => {
		const devices = app.get(DisplayDevicesService);
		const hydrate = devices.read.bind(devices) as DisplayDevicesService['read'];
		jest.spyOn(devices, 'read').mockImplementationOnce(async (ids) => {
			await assign(rooms.study);
			const batch = await hydrate(ids);
			await assign(rooms.kitchen);
			return batch;
		});
		expect((await read()).statusCode).toBe(409);
	});

	it('excludes a broken page branch without revealing its target or dropping its sibling', async () => {
		const page = await db.getRepository(DeviceDetailPageEntity).save({ title: 'Private source', device: hidden.id });
		try {
			const body = await complete();
			expect(body.data).toMatchObject({ unavailable: [{ kind: 'page', count: 1 }] });
			capture('broken', body);
			expect(body.data.pages).toHaveLength(2);
			expect(JSON.stringify(body)).not.toContain(page.id);
			expect(JSON.stringify(body)).not.toContain(hidden.id);
		} finally {
			await db.getRepository(PageEntity).delete(page.id);
		}
	});

	it('never publishes a missing batch, failed query, truncated shared state or widened retry', async () => {
		const devices = app.get(DisplayDevicesService);
		const hydrate = devices.read.bind(devices) as DisplayDevicesService['read'];
		const spy = jest.spyOn(devices, 'read').mockClear();
		spy.mockImplementationOnce(async (ids) => ({ ...(await hydrate(ids)), unavailableCount: 1 }));
		spy.mockRejectedValueOnce(new Error('private storage diagnostic'));
		spy.mockImplementationOnce(async (ids) => {
			const batch = await hydrate(ids);
			delete batch.devices[0].channels[0].controls;
			return batch;
		});
		for (let i = 0; i < 3; i++) {
			const failed = await read();
			expect(failed.statusCode).toBe(503);
			expect(failed.json()).toMatchObject({ error: { details: { code: 'unavailable' } } });
			expect(failed.body).not.toMatch(/"data"|private storage diagnostic/);
		}
		expect(spy).toHaveBeenCalledTimes(3);
		const security = app.get(SecurityService);
		const get = security.getBoundedStatus.bind(security) as SecurityService['getBoundedStatus'];
		jest
			.spyOn(security, 'getBoundedStatus')
			.mockImplementationOnce(async (...args) => ({ ...(await get(...args)), devicesTruncated: true }))
			.mockImplementationOnce(async (...args) => ({ ...(await get(...args)), providerErrors: 1 }));
		expect((await read()).statusCode).toBe(503);
		expect((await read()).statusCode).toBe(503);
		jest.spyOn(app.get(AutomationsService), 'findSummaryPage').mockResolvedValueOnce({ automations: [], total: 1 });
		expect((await read()).statusCode).toBe(503);
	});

	it('admits only selected children and rechecks the exact readable property', async () => {
		const page = await db.getRepository(CardsPageEntity).save({ title: 'Conditions' });
		try {
			const card = await db.getRepository(CardEntity).save({ title: 'Temperature', page: page.id });
			const tile = await db
				.getRepository(TimeTileEntity)
				.save({ parentType: 'card', parentId: card.id, row: 1, col: 1 });
			const other = await db
				.getRepository(TimeTileEntity)
				.save({ parentType: 'card', parentId: card.id, row: 2, col: 1, hidden: true });
			const channel = outdoor.channels[0];
			const source = await db.getRepository(DeviceChannelDataSourceEntity).save({
				parentType: 'tile',
				parentId: tile.id,
				device: outdoor.id,
				channel: channel.id,
				property: channel.properties[0].id,
			});
			const body = await complete();
			expect(body.data.pages.find(({ id }) => id === page.id)).toMatchObject({
				cards: [
					{
						id: card.id,
						tiles: [{ id: tile.id, data_source: [{ id: source.id, property: channel.properties[0].id }] }],
					},
				],
			});
			capture('nested', body);
			expect(JSON.stringify(body)).not.toContain(other.id);
			const devices = app.get(DisplayDevicesService);
			const hydrate = devices.read.bind(devices) as DisplayDevicesService['read'];
			jest.spyOn(devices, 'read').mockImplementationOnce(async (ids) => {
				const batch = await hydrate(ids);
				batch.devices
					.find(({ id }) => id === outdoor.id)
					.channels.find(({ id }) => id === channel.id).properties[0].permissions = [PermissionType.WRITE_ONLY];
				return batch;
			});
			expect((await read()).statusCode).toBe(503);
			await db.getRepository(TimeTileEntity).update(tile.id, { col: 3 });
			expect((await read('kitchen', '&revision=' + body.data.revision)).statusCode).toBe(409);
		} finally {
			await db.getRepository(PageEntity).delete(page.id);
		}
	});

	it('serves Master counts with server-validated room details and no implicit device catalogue', async () => {
		await assign(master.id);
		try {
			const overview = await complete();
			expect(overview.data).toMatchObject({ master: { open_room_id: null, total_devices: 6, online_devices: 6 } });
			expect(JSON.stringify(overview)).not.toContain(hidden.id);
			expect(JSON.stringify(overview)).not.toContain(home.devices[6].id);
			capture('master', overview);
			capture('master-kitchen', await complete('kitchen', '&master_room_id=' + rooms.kitchen));
			expect((await read('kitchen', '&master_room_id=' + hidden.id)).statusCode).toBe(422);
			const detail = await complete('kitchen', '&master_room_id=' + rooms.study);
			expect(detail.data.devices.map(({ id }) => id)).toContain(home.devices[6].id);
			expect(detail.data.revision).not.toBe(overview.data.revision);
			const resolver = app.get(DisplayContentScopeService);
			const missing = await resolver.resolve(displays.kitchen.id);
			missing.unavailable.push({ kind: 'master-room' });
			jest.spyOn(resolver, 'resolve').mockResolvedValueOnce(missing);
			expect((await read('kitchen', '&master_room_id=' + rooms.study)).statusCode).toBe(503);
		} finally {
			await assign(rooms.kitchen);
		}
	});

	it('projects common HA and Third Party fields without integration settings', async () => {
		const ha = await db
			.getRepository(HomeAssistantDeviceEntity)
			.save({ name: 'HA', haDeviceId: 'private-ha-id', roomId: rooms.kitchen });
		const third = await db
			.getRepository(ThirdPartyDeviceEntity)
			.save({ name: 'Third Party', serviceAddress: 'https://private.example.com', roomId: rooms.kitchen });
		try {
			const body = await complete();
			expect(body.data.devices.map(({ id }) => id)).toEqual(expect.arrayContaining([ha.id, third.id]));
			expect(JSON.stringify(body)).not.toMatch(/ha_device_id|service_address|private-ha-id|private.example.com/);
			capture('integrations', body);
		} finally {
			await db.getRepository(HomeAssistantDeviceEntity).delete(ha.id);
			await db.getRepository(ThirdPartyDeviceEntity).delete(third.id);
		}
	});

	it('limits signage to active content and source-free alerts and fails a missing weather dependency', async () => {
		const boards = db.getRepository(SignageInfoPanelSpaceEntity);
		const board = await boards.save({
			name: 'Board',
			showWeather: false,
			showAnnouncements: true,
			showFeed: true,
			feedUrl: 'https://private.example.com',
		});
		await db.getRepository(SignageAnnouncementEntity).insert([
			{ spaceId: board.id, title: 'Active' },
			{ spaceId: board.id, title: 'Expired', activeUntil: new Date(0) },
		]);
		await assign(board.id, false);
		try {
			const security = app.get(SecurityService);
			const result = await security.getBoundedStatus(500, 100, 100);
			result.status.activeAlerts = [
				{
					id: 'sensor:' + hidden.id,
					sourceDeviceId: hidden.id,
					type: SecurityAlertType.SMOKE,
					severity: Severity.CRITICAL,
					acknowledged: false,
					timestamp: new Date().toISOString(),
				},
			];
			result.status.activeAlertsCount = 1;
			result.status.highestSeverity = Severity.CRITICAL;
			result.status.hasCriticalAlert = true;
			jest.spyOn(security, 'getBoundedStatus').mockResolvedValueOnce(result);
			const body = await complete();
			expect(body.data).toMatchObject({
				views: ['signage'],
				pages: [],
				devices: [],
				board: { announcements: [{ title: 'Active' }] },
				security: { active_alerts: [{ type: 'smoke' }] },
			});
			expect(JSON.stringify(body)).not.toContain(hidden.id);
			expect(JSON.stringify(body)).not.toMatch(/Expired|armed_state|feed_url|private.example.com/);
			capture('signage', body);
			await boards.update(board.id, { showWeather: true, weatherLocationId: rooms.study });
			expect((await read()).statusCode).toBe(503);
		} finally {
			await assign(rooms.kitchen);
			await boards.delete(board.id);
		}
	});

	it('keeps only explicit zone members and shared inputs, then replaces them on Entry and setup', async () => {
		const zone = await db.getRepository(ZoneSpaceEntity).save({ name: 'Downstairs' });
		const entry = await db.getRepository(EntrySpaceEntity).save({ name: 'Entrance' });
		const lock = await db
			.getRepository(SimulatorDeviceEntity)
			.save({ name: 'Study lock', roomId: rooms.study, category: DeviceCategory.LOCK });
		const away = await db.getRepository(SceneEntity).save({ name: 'Away', category: SceneCategory.AWAY });
		const common = [outdoor.id, home.bell.id, home.pages[1].device];
		try {
			await db
				.getRepository(DeviceZoneEntity)
				.insert([kitchen, hall, outdoor, hidden].map((d) => ({ deviceId: d.id, zoneId: zone.id })));
			await assign(zone.id);
			const area = await complete();
			expect(area.data).toMatchObject({
				views: ['security', 'energy'],
				domains: { member_device_ids: [kitchen.id, hall.id, outdoor.id] },
				scenes: [],
				automations: [],
				energy: [{ space_id: null, range: 'today' }],
			});
			expect(area.data.devices.map((d) => d.id).sort()).toEqual([...common, kitchen.id, hall.id].sort());
			capture('zone', area);

			await assign(entry.id);
			const entrance = await complete();
			expect(entrance.data).toMatchObject({
				views: ['entry', 'security', 'energy'],
				domains: null,
				scenes: [{ id: away.id }],
				automations: [],
				energy: [{ space_id: null, range: 'today' }],
			});
			expect(entrance.data.devices.map((d) => d.id).sort()).toEqual([...common, lock.id].sort());
			capture('entry', entrance);

			await assign(null);
			const setup = await complete();
			expect(setup.data).toMatchObject({
				space_id: null,
				views: [],
				scenes: [],
				automations: [],
				energy: [],
				doorbell_device_ids: [home.bell.id],
			});
			expect(setup.data.devices.map((d) => d.id).sort()).toEqual(common.sort());
			capture('setup', setup);
			for (const { data } of [area, entrance, setup]) {
				expect(data.pages.map((p) => p.id)).toEqual(home.pages.map((p) => p.id));
				for (const id of [hidden.id, home.devices[6].id]) expect(JSON.stringify(data)).not.toContain(id);
			}
		} finally {
			await assign(rooms.kitchen);
			await db.getRepository(SceneEntity).delete(away.id);
			await db.getRepository(SimulatorDeviceEntity).delete(lock.id);
			await db.getRepository(EntrySpaceEntity).delete(entry.id);
			await db.getRepository(ZoneSpaceEntity).delete(zone.id);
		}
	});

	it('answers display toggles and a partially executed cross-room scene through the real routes', async () => {
		const headers = { authorization: 'Bearer ' + tokens.kitchen.accessToken };
		for (const enabled of [true, false]) {
			const changed = await app.inject({
				method: 'PATCH',
				url: automations + '/' + routine.id + '/enabled',
				headers,
				payload: { data: { enabled } },
			});
			expect(changed.statusCode).toBe(200);
			expect(changed.json()).toMatchObject({ data: { id: routine.id, enabled } });
			expect(changed.body).not.toContain('"graph"');
			expect((await complete()).data.automations).toMatchObject([{ id: routine.id, enabled }]);
			expect((await complete('hall')).data.automations).toEqual([]);
			capture(enabled ? 'enabled' : 'disabled', changed.json<{ data: unknown }>());
		}
		// Stop at the platform boundary. The executor, response serialization and counts remain real.
		const platform = app.get(LocalScenePlatform);
		const execute = jest.spyOn(platform, 'execute').mockImplementation((_, actions) =>
			Promise.resolve(
				actions.map((action) => ({
					actionId: action.id,
					success: action.id === home.scene.actions[0].id,
					error: null,
					executionTimeMs: 1,
				})),
			),
		);
		const triggerBody = { data: { source: 'panel' } };
		const trigger = await app.inject({
			method: 'POST',
			url: '/modules/scenes/scenes/' + home.scene.id + '/trigger',
			headers,
			payload: triggerBody,
		});
		expect(trigger.statusCode).toBe(201);
		expect(execute).toHaveBeenCalledTimes(1);
		expect(trigger.json()).toMatchObject({
			data: { status: 'partially_completed', successful_actions: 1, failed_actions: 1 },
		});
		capture('trigger-request', triggerBody);
		capture('partial', trigger.json<{ data: unknown }>());
	});

	it('reassigns the authenticated kitchen display without transferring its private page', async () => {
		const before = await complete();
		try {
			const assignment = await app.inject({
				method: 'PATCH',
				url: me,
				headers: { authorization: 'Bearer ' + tokens.kitchen.accessToken },
				payload: { data: { space_id: rooms.hall } },
			});
			expect(assignment.statusCode).toBe(200);
			expect(assignment.json()).toMatchObject({ data: { id: displays.kitchen.id, space_id: rooms.hall } });
			capture('assignment', assignment.json<{ data: unknown }>());
			expect((await read('kitchen', '&revision=' + before.data.revision)).statusCode).toBe(409);
			const moved = await complete();
			expect(moved.data).toMatchObject({ space_id: rooms.hall, scenes: [], automations: [] });
			expect(moved.data.devices.map((d) => d.id).sort()).toEqual(
				[hall.id, outdoor.id, home.bell.id, home.pages[1].device].sort(),
			);
			expect(moved.data.pages.map((p) => p.id)).toEqual(home.pages.map((p) => p.id));
			expect(JSON.stringify(moved)).not.toContain(kitchen.id);
			expect((await complete('hall')).data.pages.map((p) => p.id)).toEqual([home.pages[0].id]);
			capture('reassigned', moved);
		} finally {
			await assign(rooms.kitchen);
		}
	});

	it('distinguishes a complete empty setup from an unavailable read', async () => {
		await assign(null, false);
		await db.getRepository(PageEntity).delete(home.pages[0].id);
		await db.getRepository(PageEntity).delete(home.pages[1].id);
		const body = await complete();
		expect(body.data).toMatchObject({
			result: 'complete',
			space_id: null,
			devices: [],
			pages: [],
			scenes: [],
			automations: [],
			validation: { devices: [], summary: { total_devices: 0 } },
			setup_room_ids: [rooms.hall, rooms.kitchen, rooms.outside, rooms.study],
		});
		capture('empty', body);
	});
});
