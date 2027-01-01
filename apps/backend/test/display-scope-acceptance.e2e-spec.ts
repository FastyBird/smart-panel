import { useContainer } from 'class-validator';
import { AsyncLocalStorage } from 'node:async_hooks';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DataSource } from 'typeorm';

import { ValidationPipe } from '@nestjs/common';
import { ConfigService as NestConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';

import { AppModule } from '../src/app.module';
import * as sqlite from '../src/common/database/sqlite-data-source';
import { createGlobalExceptionFilters } from '../src/common/filters/global-filters';
import { DisplayAwareThrottlerGuard } from '../src/modules/auth/guards/display-aware-throttler.guard';
import { ConfigService } from '../src/modules/config/services/config.service';
import { ConnectionState, EventType as Devices } from '../src/modules/devices/devices.constants';
import { DeviceConnectionStateService } from '../src/modules/devices/services/device-connection-state.service';
import { DisplayDevicesService } from '../src/modules/devices/services/display-devices.service';
import { PropertyValueService } from '../src/modules/devices/services/property-value.service';
import { EventType as Displays, HomeMode } from '../src/modules/displays/displays.constants';
import { DisplayEntity } from '../src/modules/displays/entities/displays.entity';
import { EventType as Scenes } from '../src/modules/scenes/scenes.constants';
import { EventType as Security } from '../src/modules/security/security.constants';
import { UserEntity } from '../src/modules/users/entities/users.entity';
import { UserRole } from '../src/modules/users/users.constants';
import { WebsocketGateway } from '../src/modules/websocket/gateway/websocket.gateway';
import { VirtualDeviceInformationListener } from '../src/plugins/devices-virtual/listeners/virtual-device-information.listener';
import { VirtualStatusListener } from '../src/plugins/devices-virtual/listeners/virtual-status.listener';
import { VirtualPropertyIndexService } from '../src/plugins/devices-virtual/services/virtual-property-index.service';

import { Client } from './fixtures/display-scope/client';
import { Panel, buildDisplayHome, timestamp } from './fixtures/display-scope/home';
import { fixedHomeConfig, seedDisplayHome } from './fixtures/display-scope/seed';

const home = buildDisplayHome(true);
const panels = ['kitchen', 'hall'] as const;
const { bell, scene, pages, expected } = home;
const visible = home.devices.filter((d) => !d.hidden);
const [hidden, , , , , , study] = home.devices;
const me = '/modules/displays/displays/me';
const snapshot = me + '/snapshot?protocol=1';
const inventory = '/modules/devices/devices';
const weather = '/modules/config/config/module/weather-module';
const report = Devices.CHANNEL_PROPERTY_VALUE_SET;
const ring = Devices.CHANNEL_INPUT_OCCURRENCE;
const alarm = Security.SECURITY_STATUS;
const outcome = Scenes.SCENE_EXECUTION_FAILED;
const property = (device: typeof study) => device.channels[1].properties[0];

type Item = { id: string };
type Selection = {
	display_id: string;
	revision: string;
	devices: (Item & { channels: Item[] })[];
	pages: Item[];
	scenes: Item[];
	validation: { devices: { device_id: string }[] };
};

// The application also writes token usage on a timer through this same SQLite connection.
async function measureQueries<T>(db: DataSource, read: () => Promise<T>) {
	const scope = new AsyncLocalStorage<boolean>();
	const logQuery = db.logger.logQuery.bind(db.logger) as DataSource['logger']['logQuery'];
	let count = 0;
	const sql = jest.spyOn(db.logger, 'logQuery').mockImplementation((...args) => {
		if (scope.getStore()) count++;
		logQuery(...args);
	});
	try {
		const result = await scope.run(true, read);
		return { result, count };
	} finally {
		sql.mockRestore();
		scope.disable();
	}
}

function assertPartition(panel: Panel, data: Selection) {
	const { present, absent } = expected[panel];
	expect(data.display_id).toBe(home.displays[panel].id);
	expect([...data.devices, ...data.pages, ...data.scenes].map((d) => d.id).sort()).toEqual([...present].sort());
	const selected = visible.filter((d) => present.includes(d.id));
	expect(data.validation.devices.map((row) => row.device_id).sort()).toEqual(selected.map((d) => d.id).sort());
	expect(data.devices.flatMap((d) => d.channels.map((c) => c.id)).sort()).toEqual(
		selected.flatMap((d) => d.channels.map((c) => c.id)).sort(),
	);
	const encoded = JSON.stringify(data);
	for (const id of absent) expect(encoded).not.toContain(id);
}

describe('DDS-9 scaled home with legacy, protocol 1 and admin connections', () => {
	const directory = mkdtempSync(join(tmpdir(), 'display-acceptance-'));
	const clients: Client[] = [];
	const previousConfig = process.env.FB_CONFIG_PATH;
	const previousSecret = process.env.FB_TOKEN_SECRET;
	let app: NestFastifyApplication;
	let db: DataSource;

	async function boot() {
		const module = await Test.createTestingModule({
			imports: [AppModule.register({ moduleExtensions: [], pluginExtensions: [] })],
		}).compile();
		app = module.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
		app.useGlobalFilters(...createGlobalExceptionFilters(app.get(NestConfigService)));
		app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
		useContainer(module, { fallbackOnErrors: true });
		await app.listen(0, '127.0.0.1');
		db = app.get(DataSource);
		expect(db.options.database).toBe(join(directory, 'fixture.sqlite'));
		app.get(WebsocketGateway).enable();
		app
			.get(ConfigService)
			.getConfig()
			.plugins.find((p) => p.type === 'simulator-plugin').enabled = true;

		// Supply identical time-series observations to the legacy subscribers and the strict bulk reader.
		const state = { online: true, status: ConnectionState.CONNECTED, lastChanged: new Date(timestamp) };
		const values = new Map(
			home.devices.flatMap((d) =>
				d.channels.map((c) => {
					const p = c.properties[0];
					return [
						p.id,
						'value' in p ? { ...p.value, lastUpdated: timestamp, trend: 'stable' as const } : null,
					] as const;
				}),
			),
		);
		const connections = app.get(DeviceConnectionStateService);
		const properties = app.get(PropertyValueService);
		jest.spyOn(connections, 'readLatest').mockResolvedValue(state);
		jest
			.spyOn(connections, 'readLatestManyStrict')
			.mockImplementation((rows) => Promise.resolve(new Map(rows.map((d) => [d.id, state]))));
		jest.spyOn(properties, 'readLatest').mockImplementation((p) => Promise.resolve(values.get(p.id) ?? null));
		jest
			.spyOn(properties, 'readLatestManyStrict')
			.mockImplementation((rows) => Promise.resolve(new Map(rows.map((p) => [p.id, values.get(p.id) ?? null]))));
	}

	beforeAll(async () => {
		process.env.FB_CONFIG_PATH = directory;
		process.env.FB_TOKEN_SECRET = 'fixture-acceptance-secret';
		writeFileSync(join(directory, 'config.yaml'), fixedHomeConfig);
		jest
			.spyOn(DisplayAwareThrottlerGuard.prototype as unknown as { shouldSkip: () => Promise<boolean> }, 'shouldSkip')
			.mockResolvedValue(true);
		// The production backfill adds a fourth channel to the synthetic virtual lamp at restart.
		// Hold DDS-1 at exactly 50 visible devices / 150 channels on both sides.
		jest.spyOn(VirtualDeviceInformationListener.prototype, 'onApplicationBootstrap').mockResolvedValue(undefined);
		jest.spyOn(VirtualStatusListener.prototype, 'recompute').mockResolvedValue(undefined);
		// Keep the test database across two real Nest instances. Never use an installation's DB.
		const create = sqlite.createSqliteDataSource;
		jest.spyOn(sqlite, 'createSqliteDataSource').mockImplementation((options) => {
			if (options.type !== 'sqlite' || options.database !== ':memory:') throw new Error('Expected the Jest database');
			return create({ ...options, database: join(directory, 'fixture.sqlite') });
		});
		await boot();
	}, 120000);

	async function stop() {
		for (const client of clients.splice(0)) {
			client.close();
			await client.closed;
		}
		await app?.close();
	}
	afterAll(async () => {
		await stop();
		jest.restoreAllMocks();
		if (previousConfig === undefined) delete process.env.FB_CONFIG_PATH;
		else process.env.FB_CONFIG_PATH = previousConfig;
		if (previousSecret === undefined) delete process.env.FB_TOKEN_SECRET;
		else process.env.FB_TOKEN_SECRET = previousSecret;
		rmSync(directory, { recursive: true, force: true });
	});

	async function connect(token: string, scoped = false) {
		const client = new Client(new URL(await app.getUrl()).port, token, scoped ? { display_scope: '1' } : {});
		clients.push(client);
		expect(await client.admitted()).toBe(true);
		return client;
	}
	const request = (token: string, url: string, ticket?: string) =>
		app.inject({
			method: 'GET',
			url,
			headers: { authorization: 'Bearer ' + token, ...(ticket && { 'x-display-stream': ticket }) },
		});

	async function legacyBodies(token: string, panel: Panel) {
		const urls = [inventory, inventory + '/validation', '/modules/scenes/scenes', '/modules/dashboard/pages'];
		for (const device of visible) {
			urls.push(inventory + '/' + device.id + '/controls');
			for (const channel of device.channels) urls.push('/modules/devices/channels/' + channel.id + '/controls');
		}
		for (const page of pages.filter((p) => expected[panel].present.includes(p.id))) {
			urls.push('/plugins/pages-cards/cards?page=' + page.id);
			for (const child of ['tiles', 'data-source'])
				urls.push('/modules/dashboard/' + child + '?parent_type=page&parent_id=' + page.id);
		}
		const bodies: Record<string, string> = {};
		for (const url of urls) {
			const response = await request(token, url);
			expect([url, response.statusCode]).toEqual([url, 200]);
			bodies[url] = response.body;
		}
		expect(Object.keys(bodies)).toHaveLength(panel === 'kitchen' ? 210 : 207);
		const catalogue = JSON.parse(bodies[inventory]) as { data: Selection['devices'] };
		expect(catalogue.data.map((d) => d.id).sort()).toEqual(visible.map((d) => d.id).sort());
		expect(catalogue.data.flatMap((d) => d.channels).length).toBe(150);
		return bodies;
	}

	async function activate(panel: Panel, client: Client, revision?: string) {
		const ticket = await client.start();
		const path = snapshot + (revision ? '&revision=' + revision : '');
		const devices = app.get(DisplayDevicesService);
		const read = devices.read.bind(devices) as DisplayDevicesService['read'];
		const batches = jest.spyOn(devices, 'read').mockImplementation(async (...args) => {
			const { result, count } = await measureQueries(db, () => read(...args));
			expect(count).toBe(4);
			return result;
		});
		let response: Awaited<ReturnType<typeof request>>;
		try {
			response = await request(client.token, path, ticket);
			expect(batches).toHaveBeenCalledTimes(1);
		} finally {
			batches.mockRestore();
		}
		expect(response.statusCode).toBe(200);
		const { data } = response.json<{ data: Selection }>();
		assertPartition(panel, data);
		if (!revision && panel === 'kitchen') {
			const poisoned = structuredClone(data);
			// Preserve the row count. The check must reject a foreign owner even in a nested section.
			poisoned.validation.devices[0].device_id = study.id;
			expect(() => assertPartition(panel, poisoned)).toThrow();
		}
		expect(await client.status()).toEqual({ stream_id: ticket, sequence: 0 });
		const ready = client.messages.filter((m) => m.stream_id === ticket);
		expect(ready).toEqual([{ kind: 'ready', stream_id: ticket, revision: data.revision, sequence: 0 }]);
		return { ticket, path, body: response.body, ready: ready[0], revision: data.revision };
	}

	function publish(phase: string) {
		const bus = app.get(EventEmitter2);
		for (const d of visible) bus.emit(report, { ...property(d), value: { value: 73, last_updated: timestamp } });
		bus.emit(ring, {
			id: 'ring-' + phase,
			deviceId: bell.id,
			channelId: bell.channels[0].id,
			propertyId: bell.channels[0].properties[0].id,
			channelCategory: 'doorbell',
			event: 'single_press',
			timestamp,
		});
		for (const active of [true, false])
			bus.emit(alarm, {
				armedState: 'armed_home',
				alarmState: active ? 'triggered' : 'idle',
				highestSeverity: active ? 'critical' : 'info',
				hasCriticalAlert: active,
				activeAlertsCount: active ? 1 : 0,
				activeAlerts: active
					? [{ type: 'smoke', severity: 'critical', acknowledged: false, timestamp, sourceDeviceId: hidden.id }]
					: [],
			});
		bus.emit(outcome, {
			sceneId: scene.id,
			status: 'partially_completed',
			successfulActions: 1,
			failedActions: 1,
			totalActions: 2,
			triggeredAt: timestamp,
			actionResults: scene.actions.map((action, index) => ({ actionId: action.id, success: index === 0 })),
		});
	}

	it('excludes unrelated queries on the same connection during a scoped read', async () => {
		// Schedule the outside query before entering the reader and run it while the spy is installed.
		const background = Promise.resolve().then(() => db.query('SELECT 1'));
		const { count } = await measureQueries(db, async () => {
			await background;
			await db.query('SELECT 2');
		});
		expect(count).toBe(1);
	});

	it('measures a cold read, safety refresh and fresh tickets after a backend restart', async () => {
		const account = { username: 'acceptanceadmin', password: 'synthetic-Pass12!' };
		const registered = await app.inject({
			method: 'POST',
			url: '/modules/auth/auth/register',
			payload: { data: { ...account, email: 'acceptance@example.com' } },
		});
		expect(registered.statusCode).toBe(204);
		await db.getRepository(UserEntity).update({ username: account.username }, { role: UserRole.ADMIN });
		const login = await app.inject({ method: 'POST', url: '/modules/auth/auth/login', payload: { data: account } });
		const adminToken = login.json<{ data: { access_token: string } }>().data.access_token;
		const tokens = await seedDisplayHome(app, home);
		// Pin the same first usable view for the legacy and the protocol 1 deck.
		await db.getRepository(DisplayEntity).update(
			panels.map((panel) => home.displays[panel].id),
			{
				homeMode: HomeMode.EXPLICIT,
				homePageId: pages[0].id,
			},
		);
		await app.get(VirtualPropertyIndexService).rebuild();
		const all = await request(adminToken, inventory + '?hidden=all');
		expect(
			all
				.json<{ data: Item[] }>()
				.data.map((d) => d.id)
				.sort(),
		).toEqual(home.devices.map((d) => d.id).sort());
		const legacy = {} as Record<Panel, Client>;
		const scoped = {} as Record<Panel, Client>;
		const previous = {} as Record<Panel, Awaited<ReturnType<typeof activate>>>;
		const bodies = {} as Record<Panel, Record<string, string>>;
		let admin: Client;
		for (const phase of ['cold', 'refresh', 'reconnect']) {
			if (phase === 'reconnect') {
				await stop();
				await boot();
				await app.get(VirtualPropertyIndexService).rebuild();
			}
			for (const panel of panels) bodies[panel] = await legacyBodies(tokens[panel].accessToken, panel);
			if (phase !== 'refresh') {
				admin = await connect(adminToken);
				expect(await admin.call('subscribe-exchange')).toBe(true);
				for (const panel of panels) {
					const token = tokens[panel].accessToken;
					const profile = await request(token, me);
					expect(profile.headers['x-display-snapshot-protocols']).toBe('1');
					expect(profile.headers['x-display-stream-protocols']).toBe('1');
					bodies[panel][me] = profile.body;
					const config = await request(token, weather);
					expect(config.statusCode).toBe(200);
					bodies[panel][weather] = config.body;
					legacy[panel] = await connect(token);
					scoped[panel] = await connect(token, true);
					await scoped[panel].waitFor(() => scoped[panel].events(Displays.DISPLAY_UPDATED).length > 0);
					if (phase === 'reconnect')
						expect((await request(token, snapshot, previous[panel].ticket)).statusCode).toBe(409);
				}
			}
			for (const panel of panels) {
				previous[panel] = await activate(
					panel,
					scoped[panel],
					phase === 'refresh' ? previous[panel].revision : undefined,
				);
			}
			for (const client of clients) client.messages.length = 0;
			publish(phase);
			await Promise.all([
				...Object.values(scoped).map((c) => c.status()),
				...Object.values(legacy).map((c) => c.call('subscribe-exchange')),
				admin.call('subscribe-exchange'),
			]);
			expect(admin.events(report).map((m) => m.payload.id)).toEqual(visible.map((d) => property(d).id));
			for (const panel of panels) {
				const before = legacy[panel];
				const after = scoped[panel];
				const selected = visible.filter((d) => expected[panel].present.includes(d.id));
				expect(before.events(report).map((m) => m.payload.id)).toEqual(visible.map((d) => property(d).id));
				expect(after.events(report).map((m) => m.payload.id)).toEqual(selected.map((d) => property(d).id));
				for (const client of [before, after]) {
					expect(client.events(ring).map((m) => m.payload.id)).toEqual(['ring-' + phase]);
					expect(client.events(alarm)).toHaveLength(2);
				}
				expect(after.events(alarm).map((m) => m.payload.alarm_state)).toEqual(['triggered', 'idle']);
				expect(after.events(outcome)).toHaveLength(panel === 'kitchen' ? 1 : 0);
				if (panel === 'kitchen')
					expect(after.events(outcome)[0].payload).toMatchObject({
						sceneId: scene.id,
						status: 'partially_completed',
						successfulActions: 1,
						failedActions: 1,
					});
				expect(before.events(outcome)).toHaveLength(1);
				expect(after.messages).toHaveLength(selected.length + 3 + after.events(outcome).length);
				expect(before.messages).toHaveLength(54);
				expect(JSON.stringify(after.messages)).not.toMatch(
					/sourceDeviceId|source_device_id|source_property|actionResults|action_results/,
				);
				for (const id of expected[panel].absent) expect(JSON.stringify(after.messages)).not.toContain(id);
				const status = await after.status();
				expect(status).toEqual({
					stream_id: previous[panel].ticket,
					sequence: selected.length + after.events(outcome).length,
				});
				const dir = process.env.FB_DDS_ACCEPTANCE_DIR;
				if (dir)
					writeFileSync(
						join(dir, panel + '-' + phase + '.json'),
						JSON.stringify({
							home,
							bodies: bodies[panel],
							...previous[panel],
							status,
							before: before.messages,
							after: after.messages,
						}),
						{ flag: 'wx' },
					);
			}
		}
	}, 120000);
});
