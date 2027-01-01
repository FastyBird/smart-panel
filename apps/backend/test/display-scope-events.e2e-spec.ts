import { useContainer } from 'class-validator';
import { once } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DataSource } from 'typeorm';
import { WebSocket } from 'ws';

import { ValidationPipe } from '@nestjs/common';
import { ConfigService as NestConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';

import { AppModule } from '../src/app.module';
import { createGlobalExceptionFilters } from '../src/common/filters/global-filters';
import { TokenOwnerType } from '../src/modules/auth/auth.constants';
import { DisplayAwareThrottlerGuard } from '../src/modules/auth/guards/display-aware-throttler.guard';
import { EventType as Automations } from '../src/modules/automations/automations.constants';
import { AutomationEntity } from '../src/modules/automations/entities/automations.entity';
import { EventType as Buddy } from '../src/modules/buddy/buddy.constants';
import { ConfigService } from '../src/modules/config/services/config.service';
import { EventType as Dashboard } from '../src/modules/dashboard/dashboard.constants';
import { DisplayContentScopeService } from '../src/modules/dashboard/services/display-content-scope.service';
import { ConnectionState, EventType as Devices, PermissionType } from '../src/modules/devices/devices.constants';
import { ChannelPropertyEntity, DeviceEntity } from '../src/modules/devices/entities/devices.entity';
import { DeviceConnectionStateService } from '../src/modules/devices/services/device-connection-state.service';
import { DisplayDevicesService } from '../src/modules/devices/services/display-devices.service';
import { PropertyCommandDispatchService } from '../src/modules/devices/services/property-command-dispatch.service';
import { PropertyValueService } from '../src/modules/devices/services/property-value.service';
import { DisplaySnapshotModule } from '../src/modules/display-snapshot/display-snapshot.module';
import { DisplayLiveService } from '../src/modules/display-snapshot/services/display-live.service';
import { DisplaySnapshotService } from '../src/modules/display-snapshot/services/display-snapshot.service';
import { DeploymentMode, EventType as Displays } from '../src/modules/displays/displays.constants';
import { DisplayEntity } from '../src/modules/displays/entities/displays.entity';
import { WebsocketExchangeListener } from '../src/modules/displays/listeners/websocket-exchange.listener';
import { DisplayTokenService } from '../src/modules/displays/services/display-token.service';
import { DisplaysService } from '../src/modules/displays/services/displays.service';
import { PermitJoinService } from '../src/modules/displays/services/permit-join.service';
import { ManagedServiceManagerService } from '../src/modules/extensions/services/managed-service-manager.service';
import { IntentEventType, IntentTargetStatus, IntentType } from '../src/modules/intents/intents.constants';
import { IntentsService } from '../src/modules/intents/services/intents.service';
import { EventType as Security } from '../src/modules/security/security.constants';
import { DisplayCommandService } from '../src/modules/system/services/display-command.service';
import { FactoryResetRegistryService } from '../src/modules/system/services/factory-reset-registry.service';
import { SystemCommandService } from '../src/modules/system/services/system-command.service';
import { EventType as System } from '../src/modules/system/system.constants';
import { UserEntity } from '../src/modules/users/entities/users.entity';
import { UserRole } from '../src/modules/users/users.constants';
import { WebsocketGateway } from '../src/modules/websocket/gateway/websocket.gateway';
import { CommandEventRegistryService } from '../src/modules/websocket/services/command-event-registry.service';
import { DISPLAY_INTERNAL_ROOM } from '../src/modules/websocket/websocket.constants';
import { VirtualPropertyIndexService } from '../src/plugins/devices-virtual/services/virtual-property-index.service';
import { DeviceDetailPageEntity } from '../src/plugins/pages-device-detail/entities/pages-device-detail.entity';
import { RoomSpaceEntity } from '../src/plugins/spaces-home-control/entities/room-space.entity';
import { EventType as Spaces } from '../src/plugins/spaces-home-control/spaces-home-control.constants';

import { buildDisplayHome, displays, rooms } from './fixtures/display-scope/home';
import { addDevices } from './fixtures/display-scope/sqlite';

const home = buildDisplayHome();
const [hidden, kitchen, hall, shared, bell, porch, study] = home.devices;
// Exercise ordinary button occurrences separately from both property values and doorbell overlays.
for (const device of [hidden, kitchen, hall]) Object.assign(device.channels[1], { name: 'button', category: 'button' });
const sample = (device: typeof kitchen, value = 42) => ({
	...device.channels[0].properties[0],
	value: { value },
});
const occurrence = (device: typeof kitchen, channel = device.channels[device === bell ? 0 : 1]) => ({
	id: 'input',
	deviceId: device.id,
	channelId: channel.id,
	propertyId: channel.properties[0].id,
	channelCategory: channel.category,
	event: 'single_press',
	sourceOccurrenceId: 'private',
});
type Frame = {
	kind?: string;
	event?: string;
	payload?: Record<string, unknown>;
	stream_id?: string;
	sequence?: number;
	revision?: string;
};

// Exercise Engine.IO and Socket.IO over loopback, including the actual handshake, ACKs and disconnects.
class Client {
	readonly messages: Frame[] = [];
	readonly closed: Promise<unknown>;
	id: string;
	private readonly socket: WebSocket;
	private ack = 0;
	private readonly callbacks = new Map<number, (reply: unknown) => void>();

	constructor(
		port: string,
		readonly token: string,
		auth: object,
	) {
		this.socket = new WebSocket('ws://127.0.0.1:' + port + '/socket.io/?EIO=4&transport=websocket');
		this.closed = once(this.socket, 'close');
		this.socket.on('message', (bytes: Buffer) => {
			const packet = bytes.toString();
			if (packet.startsWith('0')) this.socket.send('40' + JSON.stringify({ token, ...auth }));
			else if (packet === '2') this.socket.send('3');
			else if (packet.startsWith('40')) {
				this.id = (JSON.parse(packet.slice(2)) as { sid: string }).sid;
				this.socket.emit('admission', true);
			} else if (packet.startsWith('44')) this.socket.emit('admission', false);
			else if (packet.startsWith('42')) {
				const [channel, message] = JSON.parse(packet.slice(2)) as [string, Frame];
				if (channel === 'event' || channel === 'display-scope') this.messages.push(message);
			} else if (packet.startsWith('43')) {
				const start = packet.indexOf('[');
				const id = Number(packet.slice(2, start));
				const [reply] = JSON.parse(packet.slice(start)) as unknown[];
				this.callbacks.get(id)?.(reply);
				this.callbacks.delete(id);
			}
		});
	}

	async admitted() {
		const [ok] = (await once(this.socket, 'admission')) as [boolean];
		return ok;
	}

	close() {
		this.socket.terminate();
	}

	call<T = unknown>(event: string, payload: object = {}): Promise<T> {
		const id = ++this.ack;
		return new Promise((resolve, reject) => {
			const timer = setTimeout(() => reject(new Error('Missing ACK for ' + event)), 5000);
			this.callbacks.set(id, (reply) => {
				clearTimeout(timer);
				resolve(reply as T);
			});
			this.socket.send('42' + id + JSON.stringify([event, payload]));
		});
	}

	status() {
		return this.call<Frame | false>('display-scope-status');
	}

	async start() {
		const ticket = await this.call<Frame>('display-scope-start');
		expect(ticket).toEqual({ protocol: '1', stream_id: expect.any(String) as unknown });
		return ticket.stream_id;
	}

	events(event: string) {
		return this.messages.filter((frame) => frame.event === event);
	}

	async waitFor(ready: () => boolean) {
		const deadline = Date.now() + 5000;
		while (!ready()) {
			if (Date.now() >= deadline)
				throw new Error('Missing delivery. Received ' + this.messages.map((m) => m.event ?? m.kind).join(', '));
			await new Promise((resolve) => setTimeout(resolve, 10));
		}
	}
}

describe('DDS-6 authenticated scoped sockets', () => {
	let app: NestFastifyApplication;
	let db: DataSource;
	let bus: EventEmitter2;
	let gateway: WebsocketGateway;
	let a: Client;
	let b: Client;
	let admin: Client;
	let routine: AutomationEntity;
	let port: string;
	const clients: Client[] = [];
	const directory = mkdtempSync(join(tmpdir(), 'display-live-'));
	const previousConfig = process.env.FB_CONFIG_PATH;
	const previousSecret = process.env.FB_TOKEN_SECRET;
	const connect = async (token: string, auth: object = { display_scope: '1' }, expected = true) => {
		const client = new Client(port, token, auth);
		clients.push(client);
		expect(await client.admitted()).toBe(expected);
		return client;
	};
	const snapshot = (client: Client, ticket: string) =>
		app.inject({
			method: 'GET',
			url: '/modules/displays/displays/me/snapshot?protocol=1',
			headers: { authorization: 'Bearer ' + client.token, 'x-display-stream': ticket },
		});
	const activate = async (client: Client) => {
		const ticket = await client.start();
		const response = await snapshot(client, ticket);
		expect(response.statusCode).toBe(200);
		const { data } = response.json<{
			data: { revision: string; devices: { id: string }[]; automations: { id: string }[] };
		}>();
		await client.status();
		expect(client.messages).toContainEqual({ kind: 'ready', sequence: 0, stream_id: ticket, revision: data.revision });
		return data;
	};
	const flush = async () => {
		await Promise.all([a.status(), b.status(), admin.call('subscribe-exchange')]);
	};
	const reset = () => {
		for (const client of clients) client.messages.length = 0;
	};

	beforeAll(async () => {
		process.env.FB_CONFIG_PATH = directory;
		process.env.FB_TOKEN_SECRET = 'synthetic-scope-events-secret';
		writeFileSync(
			join(directory, 'config.yaml'),
			JSON.stringify({ plugins: { 'influx-v1-plugin': { enabled: false } }, modules: {} }),
		);
		jest
			.spyOn(DisplayAwareThrottlerGuard.prototype as unknown as { shouldSkip: () => Promise<boolean> }, 'shouldSkip')
			.mockResolvedValue(true);
		const module = await Test.createTestingModule({
			imports: [AppModule.register({ moduleExtensions: [], pluginExtensions: [] })],
		}).compile();
		app = module.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
		app.useGlobalFilters(...createGlobalExceptionFilters(app.get(NestConfigService)));
		app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
		useContainer(module, { fallbackOnErrors: true });
		await app.listen(0, '127.0.0.1');
		port = new URL(await app.getUrl()).port;
		db = app.get(DataSource);
		bus = app.get(EventEmitter2);
		gateway = app.get(WebsocketGateway);
		gateway.enable();
		jest
			.spyOn(app.get(DeviceConnectionStateService), 'readLatestManyStrict')
			.mockImplementation((devices) =>
				Promise.resolve(
					new Map(
						devices.map(({ id }) => [id, { online: true, status: ConnectionState.CONNECTED, lastChanged: new Date() }]),
					),
				),
			);
		jest
			.spyOn(app.get(PropertyValueService), 'readLatestManyStrict')
			.mockImplementation((properties) =>
				Promise.resolve(new Map<string, null>(properties.map(({ id }) => [id, null]))),
			);
		const account = { username: 'liveadmin', password: 'synthetic-Pass12!' };
		const registration = await app.inject({
			method: 'POST',
			url: '/modules/auth/auth/register',
			payload: { data: { ...account, email: 'live@example.com' } },
		});
		expect(registration.statusCode).toBe(204);
		await db.getRepository(UserEntity).update({ username: account.username }, { role: UserRole.ADMIN });
		const login = await app.inject({ method: 'POST', url: '/modules/auth/auth/login', payload: { data: account } });
		const token = login.json<{ data: { access_token: string } }>().data.access_token;
		await connect(token, { display_scope: '1' }, false);
		admin = await connect(token, {});
		expect(await admin.call('subscribe-exchange')).toBe(true);
		app
			.get(ConfigService)
			.getConfig()
			.plugins.find((plugin) => plugin.type === 'simulator-plugin').enabled = true;
		for (const [name, id] of Object.entries(rooms)) await db.getRepository(RoomSpaceEntity).insert({ id, name });
		await addDevices(db, home.devices);
		// The fixture inserts rows directly. Project the hidden source once, exactly as a running home does.
		await app.get(VirtualPropertyIndexService).rebuild();
		routine = await db
			.getRepository(AutomationEntity)
			.save({ name: 'Routine', spaceId: rooms.kitchen, enabled: false });
		const connected = jest.spyOn(app.get(WebsocketExchangeListener), 'handleClientConnected');
		for (const name of ['kitchen', 'hall'] as const) {
			const row = displays[name];
			// Let installed display integrations finish provisioning before starting a live read.
			const display = await app.get(DisplaysService).create({
				id: row.id,
				spaceId: row.space_id,
				macAddress: row.mac_address,
				doorbellOverlay: name === 'kitchen',
			});
			const issued = await app.get(DisplayTokenService).issue(display);
			const client = await connect(issued.accessToken);
			await client.waitFor(() => client.events(Displays.DISPLAY_UPDATED).length > 0);
			if (name === 'kitchen') a = client;
			else b = client;
		}
		// DISPLAY_UPDATED precedes the hardware connection events. Finish both before measuring sequence numbers.
		expect(connected).toHaveBeenCalledTimes(2);
		await Promise.all(connected.mock.results.map((result) => result.value as Promise<void>));
		connected.mockRestore();
		for (const page of home.pages) {
			await db.getRepository(DeviceDetailPageEntity).save({
				id: page.id,
				title: page.title,
				order: page.order,
				device: page.device,
				displays: page.displays.map((id) => ({ id })),
			});
		}
	}, 120000);

	afterAll(async () => {
		for (const client of clients) client.close();
		jest.restoreAllMocks();
		await app?.close();
		if (previousConfig === undefined) delete process.env.FB_CONFIG_PATH;
		else process.env.FB_CONFIG_PATH = previousConfig;
		if (previousSecret === undefined) delete process.env.FB_TOKEN_SECRET;
		else process.env.FB_TOKEN_SECRET = previousSecret;
		rmSync(directory, { recursive: true, force: true });
	});

	it('advertises the single-use header as optional for the generated snapshot client', () => {
		const spec = SwaggerModule.createDocument(app, new DocumentBuilder().build(), { include: [DisplaySnapshotModule] });
		const operation = Object.values(spec.paths).find(
			(path) => path.get?.operationId === 'get-displays-module-snapshot',
		)?.get;
		expect(operation?.parameters).toContainEqual(
			expect.objectContaining({
				in: 'header',
				name: 'X-Display-Stream',
				required: false,
				schema: expect.objectContaining({ type: 'string' }) as unknown,
			}),
		);
	});

	it('rejects selectors, binds single-use tickets, orders the handover and isolates the bus and direct publishers', async () => {
		const me = await app.inject({
			method: 'GET',
			url: '/modules/displays/displays/me',
			headers: { authorization: 'Bearer ' + a.token },
		});
		expect(me.headers['x-display-stream-protocols']).toBe('1');
		const invalid = await a.start();
		for (const header of ['', 'bad', invalid + ', ' + invalid])
			expect((await snapshot(a, header)).statusCode).toBe(400);
		app.get(CommandEventRegistryService).register('fixture.join', 'join', async (_user, _payload, client) => {
			await client.join(DISPLAY_INTERNAL_ROOM);
			return { success: true };
		});
		expect(await a.call('command', { event: 'fixture.join', payload: {} })).toMatchObject({
			results: [{ success: false }],
		});
		await connect(a.token, { display_scope: '2' }, false);
		await connect(a.token, { display_scope: '1', display_id: displays.hall.id }, false);
		expect(await a.call('display-scope-start', { topics: [hall.id] })).toBe(false);
		expect(await a.call('subscribe-exchange')).toBe(false);
		const ticket = await a.start();
		expect((await snapshot(a, invalid)).statusCode).toBe(409);
		expect((await snapshot(b, ticket)).statusCode).toBe(409);
		const devices = app.get(DisplayDevicesService);
		const read = devices.read.bind(devices) as DisplayDevicesService['read'];
		jest.spyOn(devices, 'read').mockImplementationOnce(async (...args) => {
			const batch = await read(...args);
			bus.emit(Devices.CHANNEL_PROPERTY_VALUE_SET, sample(hidden));
			return batch;
		});
		reset();
		expect((await snapshot(a, ticket)).statusCode).toBe(200);
		expect((await snapshot(a, ticket)).statusCode).toBe(409);
		expect(await a.status()).toEqual({ stream_id: ticket, sequence: 1 });
		expect(a.messages.filter((m) => m.stream_id === ticket).map((m) => m.kind)).toEqual(['ready', 'event']);
		expect(a.events(Devices.CHANNEL_PROPERTY_VALUE_SET)[0].payload).toEqual({
			id: sample(kitchen).id,
			channel: sample(kitchen).channel,
			value: { value: 42, last_updated: null, trend: null },
		});
		expect(JSON.stringify(a.messages)).not.toContain(hidden.id);
		await activate(b);
		reset();
		for (const device of [hidden, hall, shared, porch, study])
			bus.emit(Devices.CHANNEL_PROPERTY_VALUE_SET, sample(device));
		gateway.sendToRoom(DISPLAY_INTERNAL_ROOM, Devices.CHANNEL_PROPERTY_VALUE_SET, sample(shared, 43));
		gateway.sendMessage(Devices.CHANNEL_PROPERTY_VALUE_SET, sample(kitchen, 44));
		gateway.sendToRoom(a.id, Devices.CHANNEL_PROPERTY_VALUE_SET, sample(hidden));
		gateway.sendToRoom(b.id, 'DisplaysModule.DisplayCommand.Execute', { command_id: 'hardware' });
		gateway.sendToRoom(a.id, 'DisplaysModule.DisplayCapabilities.Refresh', { version: 1 });
		for (const device of [hidden, hall, bell]) bus.emit(Devices.CHANNEL_INPUT_OCCURRENCE, occurrence(device));
		gateway.sendToRoom(DISPLAY_INTERNAL_ROOM, Devices.CHANNEL_INPUT_OCCURRENCE, occurrence(hall));
		gateway.sendToRoom(a.id, Devices.CHANNEL_INPUT_OCCURRENCE, occurrence(hidden));
		const property = sample(hidden);
		bus.emit(Devices.CHANNEL_PROPERTY_SAMPLE_ACCEPTED, {
			propertyId: property.id,
			property,
			sample: {
				propertyId: property.id,
				value: 42,
				sampledAt: new Date(),
				receivedAt: new Date(),
				provenance: 'live',
				quality: 'good',
				reasons: ['private'],
			},
		});
		bus.emit(Security.SECURITY_STATUS, {
			hasCriticalAlert: true,
			activeAlerts: [{ type: 'smoke', severity: 'critical', id: hidden.id, sourceDeviceId: hidden.id }],
		});
		bus.emit(System.DISPLAY_REBOOT_SET, { display_id: displays.hall.id });
		await flush();
		const ids = (client: Client) => client.events(Devices.CHANNEL_PROPERTY_VALUE_SET).map((m) => m.payload.id);
		expect(ids(a)).toEqual([kitchen, shared, porch, shared, kitchen].map((device) => sample(device).id));
		expect(ids(b)).toEqual([hall, shared, shared].map((device) => sample(device).id));
		expect(ids(admin)).toContain(sample(hidden).id);
		expect(a.events(Devices.CHANNEL_INPUT_OCCURRENCE).map((m) => m.payload.deviceId)).toEqual([kitchen.id, bell.id]);
		expect(b.events(Devices.CHANNEL_INPUT_OCCURRENCE).map((m) => m.payload.deviceId)).toEqual([hall.id, hall.id]);
		expect(a.events('DisplaysModule.DisplayCommand.Execute')).toHaveLength(0);
		expect(b.events('DisplaysModule.DisplayCommand.Execute')).toHaveLength(1);
		expect(a.events('DisplaysModule.DisplayCapabilities.Refresh')).toHaveLength(1);
		expect(b.events('DisplaysModule.DisplayCapabilities.Refresh')).toHaveLength(0);
		expect(a.events(System.DISPLAY_REBOOT_SET)).toHaveLength(0);
		expect(b.events(System.DISPLAY_REBOOT_SET)).toHaveLength(1);
		for (const client of [a, b]) {
			expect(client.events(Security.SECURITY_STATUS)).toContainEqual(
				expect.objectContaining({ payload: expect.objectContaining({ has_critical_alert: true }) as unknown }),
			);
			expect(JSON.stringify(client.messages)).not.toMatch(/private|source_property|sourceDeviceId|sourceOccurrenceId/);
		}
		// Drop the penultimate frame at the consumer, then lose the tail too. Both gaps are detectable.
		const watermark = await a.status();
		const received = a.messages.filter((m) => m.sequence && watermark && m.sequence <= watermark.sequence);
		const lost = received.splice(1, 1)[0];
		expect(received[1].sequence).toBe(lost.sequence + 1);
		received.pop();
		expect(watermark).toEqual({ stream_id: ticket, sequence: received.at(-1).sequence + 1 });
		await activate(a);
	});

	it('withholds occurrences through a write-only projection while retaining the admin event', async () => {
		const properties = db.getRepository(ChannelPropertyEntity);
		const id = kitchen.channels[1].properties[0].id;
		try {
			await properties.update(id, { permissions: [PermissionType.WRITE_ONLY] });
			await activate(a);
			reset();
			bus.emit(Devices.CHANNEL_INPUT_OCCURRENCE, occurrence(hidden));
			await flush();
			expect(admin.events(Devices.CHANNEL_INPUT_OCCURRENCE).some((m) => m.payload.propertyId === id)).toBe(true);
			expect(a.events(Devices.CHANNEL_INPUT_OCCURRENCE)).toHaveLength(0);
		} finally {
			await properties.update(id, { permissions: [PermissionType.READ_ONLY] });
		}
	});

	it('excludes suggestions and private conversation messages even for the selected space', async () => {
		await activate(a);
		await activate(b);
		reset();
		const events = [Spaces.SUGGESTION_CREATED, Buddy.SUGGESTION_CREATED, Buddy.CONVERSATION_MESSAGE_RECEIVED];
		for (const event of events) bus.emit(event, { space_id: rooms.kitchen, content: 'private' });
		await flush();
		for (const event of events) {
			expect(admin.events(event)).toHaveLength(1);
			expect(a.events(event)).toHaveLength(0);
			expect(b.events(event)).toHaveLength(0);
		}
	});

	it('queues the replacement GET on the same socket and activates only its stream', async () => {
		const snapshots = app.get(DisplaySnapshotService);
		const load = snapshots.read.bind(snapshots) as DisplaySnapshotService['read'];
		const requests = jest.spyOn(app.get(DisplayLiveService), 'read');
		let resume: () => void;
		const blocked = new Promise<void>((done) => {
			resume = done;
		});
		const reads = jest.spyOn(snapshots, 'read').mockImplementationOnce(async (...args) => {
			await blocked;
			return load(...args);
		});
		const first = await a.start();
		const old = Promise.resolve(snapshot(a, first));
		await a.waitFor(() => reads.mock.calls.length === 1);
		const next = await a.start();
		const replacement = Promise.resolve(snapshot(a, next));
		try {
			await a.waitFor(() => requests.mock.calls.some(([id]) => id === next));
			expect(reads).toHaveBeenCalledTimes(1);
			expect((await snapshot(a, next)).statusCode).toBe(409);
		} finally {
			resume();
		}
		expect((await old).statusCode).toBe(409);
		expect((await replacement).statusCode).toBe(200);
		expect(reads).toHaveBeenCalledTimes(2);
		expect(await a.status()).toMatchObject({ stream_id: next });
		expect(a.messages.some((frame) => frame.stream_id === first && frame.kind === 'ready')).toBe(false);
		expect(a.messages.filter((frame) => frame.stream_id === next && frame.kind === 'ready')).toHaveLength(1);
		requests.mockRestore();
		reads.mockRestore();
	});

	it('rejects a retired or overflowing stream while hydration is in progress', async () => {
		const devices = app.get(DisplayDevicesService);
		const read = devices.read.bind(devices) as DisplayDevicesService['read'];
		for (const overflow of [false, true]) {
			const ticket = await a.start();
			jest.spyOn(devices, 'read').mockImplementationOnce(async (...args) => {
				const batch = await read(...args);
				if (overflow) {
					for (let i = 0; i < 129; i++)
						gateway.sendToRoom(DISPLAY_INTERNAL_ROOM, Devices.CHANNEL_PROPERTY_VALUE_SET, sample(kitchen, i));
				} else await a.start();
				return batch;
			});
			expect((await snapshot(a, ticket)).statusCode).toBe(409);
			expect(await a.status()).toBe(false);
			expect(a.messages.some((frame) => frame.stream_id === ticket && frame.kind === 'ready')).toBe(false);
		}
		await activate(a);
	});

	it('invalidates an alias on source disablement without ever subscribing to the physical source', async () => {
		await activate(a);
		await activate(b);
		reset();
		const repo = db.getRepository(DeviceEntity);
		await repo.update(hidden.id, { enabled: false });
		try {
			gateway.sendToRoom(DISPLAY_INTERNAL_ROOM, Devices.DEVICE_UPDATED, { ...hidden, enabled: false });
			bus.emit(Devices.CHANNEL_PROPERTY_VALUE_SET, sample(kitchen));
			await flush();
			expect(await a.status()).toBe(false);
			expect(a.events(Devices.CHANNEL_PROPERTY_VALUE_SET)).toHaveLength(0);
			expect(JSON.stringify(a.messages)).not.toContain(hidden.id);
			await activate(a);
			bus.emit(Devices.CHANNEL_PROPERTY_VALUE_SET, sample(kitchen));
			await flush();
			expect(a.events(Devices.CHANNEL_PROPERTY_VALUE_SET)).toHaveLength(0);
			expect(b.messages.some((m) => m.kind === 'invalidated')).toBe(false);
		} finally {
			await repo.update(hidden.id, { enabled: true });
			gateway.sendToRoom(DISPLAY_INTERNAL_ROOM, Devices.DEVICE_UPDATED, hidden);
		}
	});

	it('checks one unrelated burst, queues relevant events and does not wake the panels for the unrelated device', async () => {
		await activate(a);
		await activate(b);
		reset();
		const resolve = jest.spyOn(app.get(DisplayContentScopeService), 'resolve');
		resolve.mockClear();
		for (let i = 0; i < 100; i++) gateway.sendToRoom(DISPLAY_INTERNAL_ROOM, Devices.DEVICE_UPDATED, study);
		bus.emit(Devices.CHANNEL_PROPERTY_VALUE_SET, sample(study));
		bus.emit(Devices.CHANNEL_PROPERTY_VALUE_SET, sample(shared));
		for (const client of [a, b]) {
			await client.waitFor(() => client.events(Devices.CHANNEL_PROPERTY_VALUE_SET).length === 1);
			expect(client.messages.filter((m) => m.kind === 'invalidated')).toHaveLength(0);
			expect(JSON.stringify(client.messages)).not.toContain(study.id);
			expect(client.events(Devices.CHANNEL_PROPERTY_VALUE_SET)).toHaveLength(1);
			expect(client.events(Devices.CHANNEL_PROPERTY_VALUE_SET)[0].payload.id).toBe(sample(shared).id);
		}
		expect(resolve).toHaveBeenCalledTimes(2);
		resolve.mockRestore();
	});

	it('routes one automation summary, then freezes both memberships for a move and collapses a burst', async () => {
		await activate(a);
		await activate(b);
		reset();
		const row = await db.getRepository(AutomationEntity).findOneByOrFail({ id: routine.id });
		bus.emit(Automations.AUTOMATION_UPDATED, row);
		await flush();
		expect(a.events(Automations.AUTOMATION_UPDATED)).toHaveLength(1);
		expect(a.events(Automations.AUTOMATION_UPDATED)[0].payload).not.toHaveProperty('graph');
		expect(b.events(Automations.AUTOMATION_UPDATED)).toHaveLength(0);
		expect(admin.events(Automations.AUTOMATION_UPDATED)[0].payload).toHaveProperty('graph');
		row.spaceId = rooms.hall;
		await db.getRepository(AutomationEntity).save(row);
		reset();
		const resolve = jest.spyOn(app.get(DisplayContentScopeService), 'resolve');
		resolve.mockClear();
		for (let i = 0; i < 200; i++) bus.emit(Automations.AUTOMATION_UPDATED, row);
		await flush();
		for (const client of [a, b]) {
			await client.waitFor(() => client.messages.some((m) => m.kind === 'invalidated'));
			expect(client.messages.filter((m) => m.kind === 'invalidated')).toHaveLength(1);
			expect(client.events(Automations.AUTOMATION_UPDATED)).toHaveLength(0);
		}
		expect(resolve.mock.calls.length).toBeLessThanOrEqual(1);
		resolve.mockRestore();
		expect((await activate(a)).automations).toHaveLength(0);
		expect((await activate(b)).automations.map((item) => item.id)).toEqual([row.id]);
		reset();
		bus.emit(Automations.AUTOMATION_UPDATED, row);
		await flush();
		expect(a.events(Automations.AUTOMATION_UPDATED)).toHaveLength(0);
		expect(b.events(Automations.AUTOMATION_UPDATED)).toHaveLength(1);
	});

	it('moves a private page and drops its old dependencies before admitting the new snapshot', async () => {
		await activate(a);
		await activate(b);
		const pages = db.getRepository(DeviceDetailPageEntity);
		const page = await pages.findOneByOrFail({ id: home.pages[1].id });
		page.displays = [await db.getRepository(DisplayEntity).findOneByOrFail({ id: displays.hall.id })];
		await pages.save(page);
		reset();
		bus.emit(Dashboard.PAGE_UPDATED, page);
		bus.emit(Devices.CHANNEL_PROPERTY_VALUE_SET, sample(porch));
		for (const client of [a, b]) {
			await client.waitFor(() => client.messages.some((m) => m.kind === 'invalidated'));
			expect(client.events(Devices.CHANNEL_PROPERTY_VALUE_SET)).toHaveLength(0);
			expect(JSON.stringify(client.messages)).not.toContain(page.id);
		}
		expect((await activate(a)).devices.map((item) => item.id)).not.toContain(porch.id);
		expect((await activate(b)).devices.map((item) => item.id)).toContain(porch.id);
	});

	it('routes HTTP command outcomes by authenticated caller even when the admin supplies a display context', async () => {
		const dispatch = jest.spyOn(app.get(PropertyCommandDispatchService), 'dispatchBatch').mockResolvedValue({
			success: false,
			reason: 'private hardware detail',
		});
		try {
			for (const caller of [b, admin]) {
				reset();
				const response = await app.inject({
					method: 'POST',
					url: '/modules/devices/property-commands',
					headers: { authorization: 'Bearer ' + caller.token },
					payload: {
						request_id: hall.id,
						context: { display_id: displays.kitchen.id },
						properties: [{ device: hall.id, channel: hall.channels[0].id, property: sample(hall).id, value: true }],
					},
				});
				expect(response.statusCode).toBe(200);
				await flush();
				expect(a.events(IntentEventType.COMPLETED)).toHaveLength(0);
				expect(b.events(IntentEventType.COMPLETED)).toHaveLength(caller === b ? 1 : 0);
				expect(admin.events(IntentEventType.COMPLETED)).toHaveLength(1);
				if (caller === b) {
					const result = b.events(IntentEventType.COMPLETED)[0].payload;
					expect(result).toMatchObject({ request_id: hall.id, results: [{ status: 'failed' }] });
					expect(JSON.stringify(result)).not.toContain('private hardware detail');
				}
			}
			expect(dispatch).toHaveBeenCalledTimes(2);
		} finally {
			dispatch.mockRestore();
		}
	});

	it('keeps command results private across reassignment even when the caller supplied a false display ID', async () => {
		await activate(a);
		await activate(b);
		reset();
		const intents = app.get(IntentsService);
		let release: () => void;
		const ready = new Promise<void>((done) => {
			release = done;
		});
		app.get(CommandEventRegistryService).register('fixture.command', 'fixture', async () => {
			const intent = intents.createIntent({
				type: IntentType.DEVICE_SET_PROPERTY,
				targets: [{ deviceId: kitchen.id }],
				value: true,
				context: { displayId: displays.hall.id },
			});
			await ready;
			intents.completeIntent(intent.id, [{ deviceId: kitchen.id, status: IntentTargetStatus.FAILED }]);
			return { success: false, reason: 'fixture failure' };
		});
		const answer = a.call('command', { event: 'fixture.command', payload: {} });
		await a.waitFor(() => a.events(IntentEventType.CREATED).length === 1);
		await app.get(DisplaysService).update(displays.kitchen.id, { space_id: rooms.hall });
		bus.emit(Devices.CHANNEL_PROPERTY_VALUE_SET, sample(kitchen));
		release();
		expect(await answer).toMatchObject({ results: [{ success: false, reason: 'fixture failure' }] });
		await flush();
		expect(a.events(Devices.CHANNEL_PROPERTY_VALUE_SET)).toHaveLength(0);
		expect(a.events(IntentEventType.COMPLETED)).toHaveLength(1);
		expect(b.events(IntentEventType.COMPLETED)).toHaveLength(0);
		expect(await a.status()).toBe(false);
		const current = (await activate(a)).devices.map((device) => device.id);
		expect(current).toContain(hall.id);
		expect(current).not.toContain(kitchen.id);
	});

	it('rejects an old socket and its in-flight read, closes on rotation, reconnects and revokes', async () => {
		await activate(b);
		const old = a;
		const ticket = await a.start();
		const loading = app.get(DisplayDevicesService);
		const read = loading.read.bind(loading) as DisplayDevicesService['read'];
		let resume: () => void;
		let entered: () => void;
		const paused = new Promise<void>((done) => {
			entered = done;
		});
		const blocked = new Promise<void>((done) => {
			resume = done;
		});
		jest.spyOn(loading, 'read').mockImplementationOnce(async (...args) => {
			entered();
			await blocked;
			return read(...args);
		});
		const request = Promise.resolve(snapshot(old, ticket));
		await paused;
		a = await connect(old.token);
		await old.closed;
		resume();
		expect((await request).statusCode).toBe(409);
		await a.waitFor(() => a.events(Displays.DISPLAY_UPDATED).length > 0);
		expect((await snapshot(a, ticket)).statusCode).toBe(409);
		await activate(a);
		const before = a;
		const refresh = await app.inject({
			method: 'POST',
			url: '/modules/displays/displays/me/refresh-token',
			headers: { authorization: 'Bearer ' + before.token },
			payload: {},
		});
		expect(refresh.statusCode).toBe(201);
		await before.closed;
		await connect(before.token, { display_scope: '1' }, false);
		a = await connect(refresh.json<{ data: { access_token: string } }>().data.access_token);
		await a.waitFor(() => a.events(Displays.DISPLAY_UPDATED).length > 0);
		await activate(a);
		const revoke = await app.inject({
			method: 'POST',
			url: '/modules/displays/displays/' + displays.kitchen.id + '/revoke-token',
			headers: { authorization: 'Bearer ' + admin.token },
			payload: {},
		});
		expect(revoke.statusCode).toBe(204);
		await a.closed;
		expect(a.events(Displays.DISPLAY_TOKEN_REVOKED)).toHaveLength(1);
		expect(await b.status()).toBeTruthy();
	});

	it('removes a display during hydration and rejects its old token before ready', async () => {
		const ticket = await b.start();
		const devices = app.get(DisplayDevicesService);
		const read = devices.read.bind(devices) as DisplayDevicesService['read'];
		let removed: number;
		jest.spyOn(devices, 'read').mockImplementationOnce(async (...args) => {
			const batch = await read(...args);
			removed = (
				await app.inject({
					method: 'DELETE',
					url: '/modules/displays/displays/' + displays.hall.id,
					headers: { authorization: 'Bearer ' + admin.token },
				})
			).statusCode;
			return batch;
		});
		expect((await snapshot(b, ticket)).statusCode).toBe(401);
		expect(removed).toBe(204);
		await b.closed;
		expect(b.events(Displays.DISPLAY_DELETED)).toHaveLength(1);
		expect(b.messages.some((frame) => frame.stream_id === ticket && frame.kind === 'ready')).toBe(false);
		await connect(b.token, { display_scope: '1' }, false);
	});

	it.each(['display', 'gateway'])(
		'disconnects revoked sockets even when a %s reset fails after revocation',
		async (mode) => {
			const service = app.get(DisplaysService);
			const display = await service.getOneOrThrow(displays.kitchen.id);
			const { accessToken } = await app.get(DisplayTokenService).issue(display);
			const client = await connect(accessToken);
			await client.waitFor(() => client.events(Displays.DISPLAY_UPDATED).length > 0);
			await activate(client);
			if (mode === 'display') {
				jest.spyOn(service, 'remove').mockRejectedValueOnce(new Error('fixture removal failed'));
				const result = await app.get(DisplayCommandService).displayFactoryReset({
					id: display.id,
					type: 'token',
					ownerType: TokenOwnerType.DISPLAY,
					role: UserRole.USER,
				});
				expect(result.success).toBe(false);
			} else {
				jest.spyOn(app.get(PermitJoinService), 'getDeploymentMode').mockReturnValueOnce(DeploymentMode.STANDALONE);
				jest.spyOn(app.get(ManagedServiceManagerService), 'stopAllServices').mockResolvedValueOnce(undefined);
				jest.spyOn(app.get(FactoryResetRegistryService), 'get').mockReturnValueOnce([
					{
						name: 'fixture',
						priority: 1,
						handler: () => Promise.resolve({ success: false, reason: 'fixture reset failed' }),
					},
				]);
				const result = await app.get(SystemCommandService).factoryReset({ id: 'admin', role: UserRole.ADMIN });
				expect(result).toMatchObject({ success: false, reason: 'fixture reset failed' });
			}
			await client.closed;
			expect(client.events(System.DISPLAY_FACTORY_RESET)[0].payload.status).toBe('processing');
			expect(await service.findOne(display.id)).toBeTruthy();
			await connect(accessToken, { display_scope: '1' }, false);
		},
	);
});
