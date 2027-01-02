import { instanceToPlain } from 'class-transformer';
import { useContainer } from 'class-validator';
import { randomUUID } from 'node:crypto';
import { Socket } from 'socket.io';
import { DataSource } from 'typeorm';

import { EventEmitter2, EventEmitterModule } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';

import { SqliteDataSource } from '../../../common/database/sqlite-data-source';
import { EventType as AuthEvent, TokenOwnerType } from '../../../modules/auth/auth.constants';
import { LongLiveTokenEntity } from '../../../modules/auth/entities/auth.entity';
import { AutomationStateTrackerService } from '../../../modules/automations/services/state-tracker.service';
import { PluginsTypeMapperService } from '../../../modules/config/services/plugins-type-mapper.service';
import { DataTypeType, EventType, PermissionType, PropertyCategory } from '../../../modules/devices/devices.constants';
import { DeviceZoneEntity } from '../../../modules/devices/entities/device-zone.entity';
import { ChannelEntity, ChannelPropertyEntity, DeviceEntity } from '../../../modules/devices/entities/devices.entity';
import { ChannelInputDeduplicationService } from '../../../modules/devices/services/channel-input-deduplication.service';
import { ChannelInputOccurrencesService } from '../../../modules/devices/services/channel-input-occurrences.service';
import { ChannelsTypeMapperService } from '../../../modules/devices/services/channels-type-mapper.service';
import { ChannelsPropertiesTypeMapperService } from '../../../modules/devices/services/channels.properties-type-mapper.service';
import { ChannelsPropertiesService } from '../../../modules/devices/services/channels.properties.service';
import { ChannelsService } from '../../../modules/devices/services/channels.service';
import { ClimateAutomationLedgerService } from '../../../modules/devices/services/climate-automation-ledger.service';
import { ClimateAutomationRegistryService } from '../../../modules/devices/services/climate-automation.registry.service';
import { DeviceConnectionStateService } from '../../../modules/devices/services/device-connection-state.service';
import { DeviceConnectivityService } from '../../../modules/devices/services/device-connectivity.service';
import { DeviceStructureLockService } from '../../../modules/devices/services/device-structure-lock.service';
import { DeviceZonesService } from '../../../modules/devices/services/device-zones.service';
import { DevicesTypeMapperService } from '../../../modules/devices/services/devices-type-mapper.service';
import { DevicesService } from '../../../modules/devices/services/devices.service';
import { PropertyCommandWindowService } from '../../../modules/devices/services/property-command-window.service';
import { PropertyStateCoordinatorService } from '../../../modules/devices/services/property-state-coordinator.service';
import { PropertyValueLockService } from '../../../modules/devices/services/property-value-lock.service';
import { PropertyValueSourceRegistryService } from '../../../modules/devices/services/property-value-source.registry.service';
import { PropertyValueService } from '../../../modules/devices/services/property-value.service';
import { ChannelPropertyEntitySubscriber } from '../../../modules/devices/subscribers/channel-property-entity.subscriber';
import { DeviceEntitySubscriber } from '../../../modules/devices/subscribers/device-entity.subscriber';
import { DeviceExistsConstraintValidator } from '../../../modules/devices/validators/device-exists-constraint.validator';
import { ConnectionState as DisplayState } from '../../../modules/displays/displays.constants';
import { DisplayEntity } from '../../../modules/displays/entities/displays.entity';
import { DisplayConnectionStateService } from '../../../modules/displays/services/display-connection-state.service';
import { DisplayEntitySubscriber } from '../../../modules/displays/subscribers/display-entity.subscriber';
import { SpaceEntity } from '../../../modules/spaces/entities/space.entity';
import { StorageService } from '../../../modules/storage/services/storage.service';
import { UserRole } from '../../../modules/users/users.constants';
import { WebsocketGateway } from '../../../modules/websocket/gateway/websocket.gateway';
import { CommandEventRegistryService } from '../../../modules/websocket/services/command-event-registry.service';
import { WsEventType } from '../../../modules/websocket/websocket.constants';
import { DisplayHardwareController } from '../controllers/display-hardware.controller';
import { DevicesDisplayPlugin } from '../devices-display.plugin';
import { REPORT_EVENT } from '../display-capability-report';
import { TELEMETRY_EVENT } from '../display-telemetry-report';
import { DisplayDeviceEntity } from '../entities/devices-display.entity';

import { DisplayCapabilitiesService } from './display-capabilities.service';
import { DisplayDeviceLifecycleService } from './display-device-lifecycle.service';
import { DisplayHardwareService } from './display-hardware.service';
import { DisplayTelemetryFreshnessService } from './display-telemetry-freshness.service';
import { DisplayTelemetryService } from './display-telemetry.service';

jest.setTimeout(60000);

async function fixture() {
	const db = await new SqliteDataSource({
		type: 'sqlite',
		database: ':memory:',
		entities: [__dirname + '/../../../**/*.entity.ts'],
		migrations: [__dirname + '/../../../migrations/*.ts'],
		migrationsRun: true,
		migrationsTransactionMode: 'each',
	}).initialize();
	const events = new EventEmitter2();
	const storage = {
		isConnected: () => false,
		dropMeasurement: jest.fn(),
		queryStrict: jest.fn(),
		enqueueWritePoint: jest.fn(),
	};
	const lock = new DeviceStructureLockService();
	const source = new PropertyValueSourceRegistryService();
	const values = new PropertyValueService(
		storage as unknown as StorageService,
		source,
		new PropertyValueLockService(db),
		undefined,
		events,
	);
	const deviceStates = new DeviceConnectionStateService(storage as unknown as StorageService);
	const connections = new DisplayConnectionStateService(storage as unknown as StorageService);
	new DeviceEntitySubscriber(deviceStates, db);
	new ChannelPropertyEntitySubscriber(values, deviceStates, db);
	new DisplayEntitySubscriber(connections, db);
	const deviceMapper = new DevicesTypeMapperService();
	const channelMapper = new ChannelsTypeMapperService();
	const propertyMapper = new ChannelsPropertiesTypeMapperService();
	const properties = new ChannelsPropertiesService(
		db.getRepository(ChannelPropertyEntity),
		propertyMapper,
		values,
		source,
		lock,
		new PropertyStateCoordinatorService(),
		new PropertyCommandWindowService(),
		db,
		events,
	);
	const channels = new ChannelsService(
		db.getRepository(ChannelEntity),
		channelMapper,
		properties,
		{} as never,
		lock,
		db,
		events,
	);
	const zones = new DeviceZonesService(
		db.getRepository(DeviceZoneEntity),
		db.getRepository(DeviceEntity),
		db.getRepository(SpaceEntity),
		events,
	);
	const ledger = new ClimateAutomationLedgerService(db, lock, new ClimateAutomationRegistryService());
	const devices = new DevicesService(
		db.getRepository(DeviceEntity),
		db.getRepository(SpaceEntity),
		deviceMapper,
		channels,
		properties,
		{} as never,
		zones,
		lock,
		db,
		events,
		ledger,
	);
	const connectivity = new DeviceConnectivityService(devices, channels, properties, deviceStates, events);

	useContainer({
		get: <T>(type: new () => T): T => {
			if (type === (DeviceExistsConstraintValidator as never)) return new DeviceExistsConstraintValidator(devices) as T;
			return new type();
		},
	});
	const lifecycle = new DisplayDeviceLifecycleService(
		db,
		lock,
		devices,
		channels,
		properties,
		connectivity,
		connections,
		events,
		{ sendToRoom: jest.fn() } as never,
	);
	new DevicesDisplayPlugin(
		new PluginsTypeMapperService(),
		deviceMapper,
		channelMapper,
		propertyMapper,
		{ registerPluginMetadata: jest.fn() } as never,
		{ register: jest.fn() } as never,
		{ registerDeviceLifecycle: jest.fn() } as never,
		lifecycle,
	).onModuleInit();
	const registry = new CommandEventRegistryService();
	const module = await Test.createTestingModule({
		imports: [EventEmitterModule.forRoot()],
		providers: [
			DisplayCapabilitiesService,
			DisplayTelemetryService,
			DisplayTelemetryFreshnessService,
			ChannelInputOccurrencesService,
			ChannelInputDeduplicationService,
			AutomationStateTrackerService,
			{ provide: DataSource, useValue: db },
			{ provide: CommandEventRegistryService, useValue: registry },
			{ provide: DeviceStructureLockService, useValue: lock },
			{ provide: PropertyValueSourceRegistryService, useValue: source },
			{ provide: PropertyValueService, useValue: values },
			{ provide: ChannelsPropertiesService, useValue: properties },
			{ provide: ChannelsService, useValue: channels },
			{ provide: DevicesService, useValue: devices },
			{ provide: DeviceConnectionStateService, useValue: deviceStates },
			{ provide: DisplayConnectionStateService, useValue: connections },
			{ provide: DisplayDeviceLifecycleService, useValue: lifecycle },
		],
	})
		.overrideProvider(EventEmitter2)
		.useValue(events)
		.compile();
	await module.init();
	await lifecycle.start();

	const tracker = module.get(AutomationStateTrackerService);
	const gateway = new WebsocketGateway(registry, events, {} as never, {} as never, {} as never, {} as never);
	const hardware = new DisplayHardwareService(
		db,
		module.get(DisplayCapabilitiesService),
		{ session: () => undefined, feedback: () => undefined } as never,
		module.get(DisplayTelemetryFreshnessService),
	);
	const close = async () => {
		useContainer(undefined);
		await module.close();
		if (db.isInitialized) await db.destroy();
	};
	let index = 0;
	const panel = async () => {
		const id = randomUUID();
		const tokenId = randomUUID();
		await db
			.getRepository(DisplayEntity)
			.insert({ id, macAddress: 'aa:bb:cc:dd:ee:' + String(++index).padStart(2, '0') });
		await db.getRepository(LongLiveTokenEntity).insert({
			id: tokenId,
			ownerType: TokenOwnerType.DISPLAY,
			tokenOwnerId: id,
			name: 'fixture',
			hashedToken: randomUUID(),
			revoked: false,
			expiresAt: new Date(Date.now() + 3600000),
		});
		const user = { id, tokenId, type: 'token' as const, ownerType: TokenOwnerType.DISPLAY, role: UserRole.USER };
		const connect = async () => {
			const socketId = randomUUID();
			connections.transition(id, socketId, DisplayState.CONNECTED);
			events.emit(WsEventType.CLIENT_CONNECTED, { user, socketId });
			await lifecycle.reconcile(id);
			const client = { id: socketId, data: { user }, join: jest.fn(), leave: jest.fn() };
			const base = { version: 1, display_id: id, session_id: socketId };
			let revision = 0;
			let sequence = 0;
			const declare = async (channels: object[]) => {
				const response = await gateway.handleCommand(
					{
						event: REPORT_EVENT,
						payload: { ...base, complete: true, channels, sequence: ++revision },
					},
					client as unknown as Socket,
				);
				expect(response.results).toMatchObject([
					{
						handler: 'devices-display',
						success: true,
						data: { accepted_at: Date.now(), received_at: Date.now(), sent_at: Date.now() },
					},
				]);
				sequence = 0;
			};
			const send = (sample: object) =>
				registry.get(TELEMETRY_EVENT)[0].handler(
					user,
					{
						...base,
						capability_sequence: revision,
						sequence: ++sequence,
						quality: 'good',
						observed_at: Date.now(),
						unit: null,
						...sample,
					},
					client,
				);
			const disconnect = async () => {
				connections.transition(id, socketId, DisplayState.DISCONNECTED);
				events.emit(WsEventType.CLIENT_DISCONNECTED, { user, socketId });
				await lifecycle.reconcile(id);
			};
			return { declare, send, disconnect, socketId };
		};
		const read = async (identifier: string, category: PropertyCategory) => {
			const graph = await db
				.getRepository(DisplayDeviceEntity)
				.findOneOrFail({ where: { identifier: id }, relations: ['channels', 'channels.properties'] });
			return graph.channels.find((c) => c.identifier === identifier).properties.find((p) => p.category === category);
		};
		const revoke = () => db.getRepository(LongLiveTokenEntity).update(tokenId, { revoked: true });
		return { id, tokenId, read, connect, revoke, hardware, ...(await connect()) };
	};
	return {
		panel,
		events,
		values,
		properties,
		tracker,
		storage,
		close,
		connections,
		telemetry: module.get(DisplayTelemetryService),
	};
}

const lux = { category: 'illuminance', properties: [{ category: 'illuminance', read: 'supported' }] };
const proximity = { category: 'proximity', properties: [{ category: 'detected', read: 'supported' }] };
const button = (identifier: string) => ({
	category: 'button',
	identifier,
	properties: [
		{ category: 'event', event: 'supported', values: ['press', 'up'] },
		{ category: 'detected', read: 'supported' },
	],
});
const light = (value: number) => ({ channel: 'illuminance', property: 'illuminance', value, unit: 'lx' });
const near = (value: boolean) => ({ channel: 'proximity', property: 'detected', value });
const press = (id: string, key = 'left') => ({
	channel: 'button:' + key,
	property: 'event',
	value: 'press',
	occurrence_id: id,
});
const timestamp: unknown = expect.any(Number);
const ok = { success: true, data: { received_at: timestamp, sent_at: timestamp } };
const denied = { success: false };

describe('authenticated display telemetry on migrated SQLite', () => {
	let app: Awaited<ReturnType<typeof fixture>>;
	beforeAll(async () => {
		app = await fixture();
		jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] });
	});
	afterEach(() => {
		jest.restoreAllMocks();
	});
	afterAll(async () => {
		await app?.close();
		jest.useRealTimers();
	});

	it('narrows event and command choices to the live grant while preserving references after permission loss', async () => {
		const panel = await app.panel();
		const entry = async (category: PropertyCategory) =>
			(await panel.hardware.inspect(panel.id)).functions.find((item) => item.property === category);
		await panel.declare([
			button('left'),
			{ category: 'screen', properties: [{ category: 'command', write: 'supported', values: ['wake'] }] },
		]);
		const event = await panel.read('button:left', PropertyCategory.EVENT);
		const command = await panel.read('screen', PropertyCategory.COMMAND);
		expect(await entry(PropertyCategory.EVENT)).toMatchObject({
			propertyId: event.id,
			permissions: ['ev'],
			event: 'supported',
			choices: ['press', 'up'],
			value: null,
		});
		expect(await entry(PropertyCategory.COMMAND)).toMatchObject({
			propertyId: command.id,
			permissions: ['wo'],
			write: 'supported',
			choices: ['wake'],
		});
		await panel.declare([
			{ category: 'button', identifier: 'left', properties: [{ category: 'event', event: 'permission_denied' }] },
			{ category: 'screen', properties: [{ category: 'command', write: 'permission_denied' }] },
		]);
		expect(await entry(PropertyCategory.EVENT)).toMatchObject({
			propertyId: event.id,
			permissions: [],
			choices: [],
			event: 'permission_denied',
		});
		expect(await entry(PropertyCategory.COMMAND)).toMatchObject({
			propertyId: command.id,
			permissions: [],
			choices: [],
			write: 'permission_denied',
		});
		expect(await panel.read('button:left', PropertyCategory.EVENT)).toMatchObject({
			id: event.id,
			permissions: ['ev'],
			format: ['press', 'up'],
		});
		expect(await panel.read('screen', PropertyCategory.COMMAND)).toMatchObject({
			id: command.id,
			permissions: ['wo'],
			format: ['wake'],
		});
	});

	it('exposes zero and false with their own leases, then stale, denied, revoked and offline diagnostics', async () => {
		const panel = await app.panel();
		const inspect = () => panel.hardware.inspect(panel.id);
		await panel.declare([lux, proximity]);
		const observedAt = Date.now();
		expect(await panel.send(light(0))).toMatchObject(ok);
		expect(await panel.send(near(false))).toMatchObject(ok);
		const endpoint = new DisplayHardwareController(panel.hardware);
		const wire = instanceToPlain(await endpoint.inspect(panel.id)) as { data: { functions: object[] } };
		expect(wire.data).toMatchObject({ last_report: observedAt, server_time: observedAt });
		expect(wire.data.functions).toContainEqual(
			expect.objectContaining({ value: 0, observed_at: observedAt, fresh_until: observedAt + 30000 }),
		);
		expect(JSON.stringify(wire.data)).not.toContain(panel.socketId);
		expect(JSON.stringify(wire.data)).not.toContain(panel.id);
		const snapshot = await inspect();
		expect(snapshot).toMatchObject({
			state: 'connected',
			ready: false,
			lastReport: observedAt,
		});
		expect(snapshot.functions).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					property: 'illuminance',
					permissions: ['ro'],
					value: 0,
					observedAt,
					freshUntil: observedAt + 30000,
				}),
				expect.objectContaining({ property: 'detected', value: false }),
			]),
		);
		jest.advanceTimersByTime(30000);
		expect((await inspect()).functions.find((item) => item.property === PropertyCategory.ILLUMINANCE)).toMatchObject({
			value: 0,
			observedAt,
			freshUntil: null,
		});
		await panel.declare([
			{ category: 'illuminance', properties: [{ category: 'illuminance', read: 'permission_denied' }] },
			{ category: 'screen', properties: [{ category: 'brightness', write: 'unsupported' }] },
		]);
		expect((await inspect()).functions).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					property: 'illuminance',
					read: 'permission_denied',
					permissions: [],
					freshUntil: null,
				}),
				expect.objectContaining({ property: 'brightness', write: 'unsupported', permissions: [], propertyId: null }),
			]),
		);
		await panel.revoke();
		expect(await inspect()).toMatchObject({ state: 'revoked', ready: false });
		await panel.disconnect();
		expect(await inspect()).toMatchObject({ state: 'offline', ready: false });
	});

	it('retains the last good edge across an invalid reading for ordinary unguarded sources', async () => {
		const property = Object.assign(new ChannelPropertyEntity(), {
			id: randomUUID(),
			category: PropertyCategory.DETECTED,
			dataType: DataTypeType.BOOL,
			permissions: [PermissionType.READ_ONLY],
			format: null,
			invalid: null,
		});
		const edges = jest.fn();
		const stop = app.tracker.watch({ propertyId: property.id, to: true }, edges);
		await app.tracker.settled();
		const publish = async (value: boolean) => {
			const result = await app.values.writeSampleWithState(property, value, {
				sampledAt: new Date(),
				receivedAt: new Date(),
				provenance: 'live',
			});
			expect(result.changed).toBe(true);
			expect((await app.values.readLatest(property)).value).toBe(value);
			app.events.emit(EventType.CHANNEL_PROPERTY_VALUE_SET, { ...property, value: result.state });
		};
		await publish(false);
		app.events.emit(EventType.CHANNEL_PROPERTY_VALUE_STATE_CHANGED, { ...property, value: null });
		await publish(true);
		expect(edges).toHaveBeenCalledTimes(1);
		stop();
	});

	it('separates scalar changes, current evidence and threshold crossings on two panels', async () => {
		const a = await app.panel();
		const b = await app.panel();
		await a.declare([lux, proximity]);
		await b.declare([{ category: 'speaker', properties: [{ category: 'active', read: 'supported' }] }]);
		const property = await a.read('illuminance', PropertyCategory.ILLUMINANCE);
		const crossed = jest.fn();
		const unsubscribe = app.tracker.watch({ propertyId: property.id, above: 20 }, crossed);
		await app.tracker.settled();
		const changes = jest.fn();
		const samples = jest.fn();
		app.events.on(EventType.CHANNEL_PROPERTY_VALUE_SET, changes);
		app.events.on(EventType.CHANNEL_PROPERTY_SAMPLE_ACCEPTED, samples);

		await expect(b.send(light(25))).resolves.toMatchObject(denied);
		await expect(b.send({ ...light(25), display_id: a.id })).resolves.toMatchObject(denied);
		await expect(a.send({ ...light(25), session_id: b.socketId })).resolves.toMatchObject(denied);
		await expect(a.send(light(15))).resolves.toEqual(ok);
		const time = Date.now();
		jest.advanceTimersByTime(10000);
		await expect(a.send(light(15))).resolves.toEqual(ok);
		await expect(a.send({ ...light(90), sequence: 2 })).resolves.toMatchObject(denied);
		await expect(a.send({ ...light(90), observed_at: Date.now() - 1 })).resolves.toMatchObject(denied);
		expect(app.values.readQualifiedSample(property, 60000)?.sampledAt.getTime()).toBe(time + 10000);
		expect(changes).toHaveBeenCalledTimes(1);
		expect(samples).toHaveBeenCalledTimes(2);
		expect(JSON.stringify(changes.mock.calls[0])).not.toMatch(/baseline|revalidate|isCurrent|accepted_at/i);
		expect(crossed).not.toHaveBeenCalled();
		jest.advanceTimersByTime(1000);
		await expect(a.send(light(24))).resolves.toEqual(ok);
		expect(crossed).toHaveBeenCalledTimes(1);
		expect(changes).toHaveBeenCalledTimes(2);
		expect(samples).toHaveBeenCalledTimes(3);
		jest.advanceTimersByTime(30000);
		expect(app.values.readQualifiedSample(property, 60000)).toBeNull();
		expect((await app.values.readLatest(property)).value).toBeNull();
		expect(app.tracker.read(property.id).status).toBe('invalid');
		await expect(a.send(light(24))).resolves.toEqual(ok);
		expect(app.tracker.read(property.id)).toEqual({ status: 'ok', value: 24 });
		expect(crossed).toHaveBeenCalledTimes(1);
		expect(changes).toHaveBeenCalledTimes(2);
		unsubscribe();
		app.events.off(EventType.CHANNEL_PROPERTY_VALUE_SET, changes);
		app.events.off(EventType.CHANNEL_PROPERTY_SAMPLE_ACCEPTED, samples);
	});

	it('resumes level waits without replaying edges or offline time after reconnect and expiry', async () => {
		const a = await app.panel();
		await a.declare([proximity]);
		const property = await a.read('proximity', PropertyCategory.DETECTED);
		const propertyId = property.id;
		const edges = jest.fn();
		const levels = jest.fn();
		const duration = jest.fn();
		const stop = [
			app.tracker.watch({ propertyId, to: true }, edges),
			app.tracker.watch({ propertyId, to: true, forSeconds: 2 }, duration),
		];
		await app.tracker.settled();
		await expect(a.send(near(false))).resolves.toEqual(ok);
		await a.disconnect();
		expect(app.values.readQualifiedSample(property, 60000)).toBeNull();
		stop.push(app.tracker.watch({ propertyId, to: true, mode: 'level' }, levels));
		await app.tracker.settled();
		expect(levels).not.toHaveBeenCalled();
		await expect(a.send(near(true))).resolves.toMatchObject(denied);
		const resumed = await a.connect();
		await resumed.declare([proximity]);
		await expect(a.send(near(true))).resolves.toMatchObject(denied);
		await expect(resumed.send(near(true))).resolves.toEqual(ok);
		expect(edges).not.toHaveBeenCalled();
		expect(levels).toHaveBeenCalledTimes(1);
		jest.advanceTimersByTime(1);
		await expect(resumed.send(near(true))).resolves.toEqual(ok);
		expect(levels).toHaveBeenCalledTimes(1);
		await expect(resumed.send(near(false))).resolves.toEqual(ok);
		await expect(resumed.send(near(true))).resolves.toEqual(ok);
		expect(edges).toHaveBeenCalledTimes(1);
		expect(levels).toHaveBeenCalledTimes(2);
		await resumed.disconnect();
		jest.advanceTimersByTime(3000);
		expect(duration).not.toHaveBeenCalled();
		const current = await a.connect();
		await current.declare([proximity]);
		await expect(current.send(near(false))).resolves.toEqual(ok);
		jest.advanceTimersByTime(30000);
		await expect(current.send(near(true))).resolves.toEqual(ok);
		expect(edges).toHaveBeenCalledTimes(1);
		expect(levels).toHaveBeenCalledTimes(3);
		await current.declare([
			{ category: 'proximity', properties: [{ category: 'detected', read: 'permission_denied' }] },
		]);
		expect(app.tracker.read(propertyId).status).toBe('invalid');
		expect(app.values.readQualifiedSample(property, 60000)).toBeNull();
		await expect(current.send(near(false))).resolves.toMatchObject(denied);
		for (const unsubscribe of stop) unsubscribe();
	});

	it('preserves identical presses and per-key identities without persisting or replaying gestures', async () => {
		const a = await app.panel();
		const b = await app.panel();
		await a.declare([button('left'), button('right')]);
		await b.declare([button('left')]);
		const occurrences = jest.fn();
		app.events.on(EventType.CHANNEL_INPUT_OCCURRENCE, occurrences);
		await expect(a.send(press('1'))).resolves.toEqual(ok);
		await expect(a.send(press('1'))).resolves.toMatchObject(denied);
		await expect(a.send({ ...press('1'), value: 'up' })).resolves.toMatchObject(denied);
		await expect(a.send(press('2'))).resolves.toEqual(ok);
		await expect(a.send(press('1', 'right'))).resolves.toEqual(ok);
		await expect(b.send(press('1'))).resolves.toEqual(ok);
		await expect(b.send(press('1', 'right'))).resolves.toMatchObject(denied);
		await expect(a.send({ ...press('3'), value: 'long_press' })).resolves.toMatchObject(denied);
		await expect(a.send({ ...near(true), channel: 'button:left' })).resolves.toEqual(ok);
		expect((await a.read('button:left', PropertyCategory.EVENT)).value?.value ?? null).toBeNull();
		const before = Date.now();
		await a.disconnect();
		jest.advanceTimersByTime(1000);
		const resumed = await a.connect();
		await resumed.declare([button('left')]);
		await expect(resumed.send({ ...press('3'), observed_at: before })).resolves.toMatchObject(denied);
		expect(occurrences).toHaveBeenCalledTimes(4);
		app.events.off(EventType.CHANNEL_INPUT_OCCURRENCE, occurrences);
	});

	it('rejects a redelivery after 513 other presses, expiry of downstream deduplication and refresh', async () => {
		const panel = await app.panel();
		await panel.declare([button('left')]);
		const occurrences = jest.fn();
		app.events.on(EventType.CHANNEL_INPUT_OCCURRENCE, occurrences);
		try {
			for (let i = 1; i <= 514; i++) {
				if (i % 50 === 0) jest.advanceTimersByTime(1000);
				await expect(panel.send(press(String(i)))).resolves.toEqual(ok);
			}
			await expect(panel.send(press('1'))).resolves.toMatchObject(denied);
			await panel.declare([button('left')]);
			await expect(panel.send({ ...press('1'), value: 'up' })).resolves.toMatchObject(denied);
			await expect(panel.send(press('515'))).resolves.toEqual(ok);
			expect(occurrences).toHaveBeenCalledTimes(515);
		} finally {
			app.events.off(EventType.CHANNEL_INPUT_OCCURRENCE, occurrences);
		}
	}, 30000);

	it('requests session renewal on the final gesture and repeats the hint after a lost acknowledgement', async () => {
		const panel = await app.panel();
		await panel.declare([button('left'), lux]);
		await expect(panel.send(press('1'))).resolves.toEqual(ok);
		// Seed the replay set to exercise the boundary in a few SQLite transactions.
		const session = app.connections.currentSession(panel.id);
		const seen = app.telemetry['feeds'].get(session).occurrences;
		for (let i = 2; i < 65_536; i++) seen.add('button:left/' + i);
		const occurrences = jest.fn();
		app.events.on(EventType.CHANNEL_INPUT_OCCURRENCE, occurrences);
		try {
			const renewal = { data: { renew_session: true } };
			await expect(panel.send(press('65536'))).resolves.toMatchObject({ success: true, ...renewal });
			await panel.declare([button('left'), lux]);
			await expect(panel.send(press('65537'))).resolves.toMatchObject({ success: false, ...renewal });
			await expect(panel.send(light(35))).resolves.toMatchObject({ success: true, ...renewal });
			expect(seen.size).toBe(65_536);
			expect(occurrences).toHaveBeenCalledTimes(1);

			await panel.disconnect();
			jest.advanceTimersByTime(1000);
			const next = await panel.connect();
			await next.declare([button('left')]);
			await expect(panel.send(press('65538'))).resolves.toMatchObject(denied);
			await expect(next.send(press('65539'))).resolves.toEqual(ok);
			await expect(next.send(press('65539'))).resolves.toMatchObject(denied);
			expect(occurrences).toHaveBeenCalledTimes(2);
		} finally {
			app.events.off(EventType.CHANNEL_INPUT_OCCURRENCE, occurrences);
		}
	});

	it('keeps battery and link status separate from connectivity and rejects out-of-grant enums', async () => {
		const panel = await app.panel();
		await panel.declare([
			{
				category: 'device_information',
				properties: [
					{ category: 'connection_type', read: 'supported', values: ['wifi'] },
					{ category: 'link_quality', read: 'supported' },
				],
			},
			{
				category: 'battery',
				properties: [
					{ category: 'status', read: 'supported', values: ['ok', 'low'] },
					{ category: 'percentage', read: 'supported' },
				],
			},
			{ category: 'diagnostic_temperature', identifier: 'cpu', properties: [{ category: 'value', read: 'supported' }] },
		]);
		await expect(panel.send({ channel: 'battery', property: 'status', value: 'charging' })).resolves.toMatchObject(
			denied,
		);
		await expect(panel.send({ channel: 'battery', property: 'status', value: 'low' })).resolves.toEqual(ok);
		await expect(panel.send({ channel: 'battery', property: 'percentage', value: 7, unit: '%' })).resolves.toEqual(ok);
		await expect(
			panel.send({ channel: 'device_information', property: 'link_quality', value: 80, unit: '%' }),
		).resolves.toEqual(ok);
		await expect(
			panel.send({ channel: 'device_information', property: 'connection_type', value: 'wifi' }),
		).resolves.toEqual(ok);
		await expect(
			panel.send({ channel: 'diagnostic_temperature:cpu', property: 'value', value: 75.5, unit: '°C' }),
		).resolves.toEqual(ok);
		expect((await panel.read('battery', PropertyCategory.STATUS)).value.value).toBe('low');
		jest.advanceTimersByTime(30000);
		expect((await panel.read('battery', PropertyCategory.STATUS)).value.value).toBeNull();
		expect((await panel.read('device_information', PropertyCategory.STATUS)).value.value).toBe('connected');
	});

	it('returns clock samples on a rejected timestamp and distinguishes processing from transit', async () => {
		const panel = await app.panel();
		await panel.declare([button('left')]);
		const received = Date.now();
		await expect(panel.send({ ...press('1'), observed_at: received + 1 })).resolves.toMatchObject({
			success: false,
			data: { received_at: received, sent_at: received },
		});
		const read = app.properties.findOne.bind(app.properties) as typeof app.properties.findOne;
		jest.spyOn(app.properties, 'findOne').mockImplementationOnce(async (id) => {
			jest.advanceTimersByTime(700);
			return read(id);
		});
		await expect(panel.send(press('2'))).resolves.toEqual({
			success: true,
			data: { received_at: received, sent_at: received + 700 },
		});
	});

	it('corrects the cached time of an unchanged reading after a clock rollback and a fresh grant', async () => {
		const panel = await app.panel();
		await panel.declare([proximity]);
		const property = await panel.read('proximity', PropertyCategory.DETECTED);
		await expect(panel.send(near(true))).resolves.toEqual(ok);
		const before = Date.now();
		const changes = jest.fn();
		app.events.on(EventType.CHANNEL_PROPERTY_VALUE_SET, changes);
		try {
			jest.setSystemTime(before - 60000);
			await panel.declare([proximity]);
			await expect(panel.send(near(true))).resolves.toEqual(ok);
			const corrected = new Date().toISOString();
			property.value = await app.values.readLatest(property);
			expect(property.value).toMatchObject({ value: true, lastUpdated: corrected });
			expect(app.values.readValueSince(property)).toBe(corrected);
			jest.advanceTimersByTime(1000);
			await expect(panel.send(near(true))).resolves.toEqual(ok);
			expect((await app.values.readLatest(property)).lastUpdated).toBe(new Date().toISOString());
			expect(app.values.readValueSince(property)).toBe(corrected);
			expect(changes).not.toHaveBeenCalled();
		} finally {
			app.events.off(EventType.CHANNEL_PROPERTY_VALUE_SET, changes);
			jest.setSystemTime(before);
		}
	});

	it.each([-60000, 60000])('cancels a duration when a %i ms clock step invalidates its only reading', async (step) => {
		const panel = await app.panel();
		await panel.declare([proximity]);
		const { id: propertyId } = await panel.read('proximity', PropertyCategory.DETECTED);
		const fired = jest.fn();
		const stop = app.tracker.watch({ propertyId, to: true, forSeconds: 2 }, fired);
		await app.tracker.settled();
		const before = Date.now();
		try {
			await expect(panel.send(near(true))).resolves.toEqual(ok);
			expect(app.tracker.pendingTimers()).toBe(1);
			jest.setSystemTime(before + step);
			jest.advanceTimersByTime(2000);
			expect(fired).not.toHaveBeenCalled();
			expect(app.tracker.read(propertyId).status).toBe('invalid');
			await panel.declare([proximity]);
			await expect(panel.send(near(true))).resolves.toEqual(ok);
			jest.advanceTimersByTime(1999);
			expect(fired).not.toHaveBeenCalled();
			jest.advanceTimersByTime(1);
			expect(fired).toHaveBeenCalledTimes(1);
		} finally {
			stop();
			jest.setSystemTime(before);
		}
	});

	it('ends pending durations on an invalid read and waits for a new measurement even if the clock recovers', async () => {
		const panel = await app.panel();
		await panel.declare([proximity]);
		const property = await panel.read('proximity', PropertyCategory.DETECTED);
		const fired = jest.fn();
		const stop = app.tracker.watch({ propertyId: property.id, to: true, forSeconds: 2 }, fired);
		await app.tracker.settled();
		const before = Date.now();
		try {
			await expect(panel.send(near(true))).resolves.toEqual(ok);
			jest.setSystemTime(before - 60000);
			expect(app.tracker.read(property.id).status).toBe('invalid');
			expect(app.tracker.pendingTimers()).toBe(0);
			jest.setSystemTime(before);
			jest.advanceTimersByTime(2000);
			expect(fired).not.toHaveBeenCalled();
			expect(app.values.readQualifiedSample(property, 60000)).toBeNull();
			await expect(panel.send(near(true))).resolves.toEqual(ok);
			expect(app.tracker.read(property.id)).toEqual({ status: 'ok', value: true });
			jest.advanceTimersByTime(2000);
			expect(fired).toHaveBeenCalledTimes(1);
		} finally {
			stop();
			jest.setSystemTime(before);
		}
	});

	it('checks the latest equal reading for a duration that outlives its original lease', async () => {
		const panel = await app.panel();
		await panel.declare([proximity]);
		const { id: propertyId } = await panel.read('proximity', PropertyCategory.DETECTED);
		await expect(panel.send(near(true))).resolves.toEqual(ok);
		const fired = jest.fn();
		const stop = app.tracker.watch({ propertyId, to: true, forSeconds: 35 }, fired);
		await app.tracker.settled();
		try {
			jest.advanceTimersByTime(20000);
			await expect(panel.send(near(true))).resolves.toEqual(ok);
			jest.advanceTimersByTime(15000);
			expect(fired).toHaveBeenCalledTimes(1);
		} finally {
			stop();
		}
	});

	it('restores admission after a clock rollback without replenishing the socket budget or replaying input', async () => {
		const panel = await app.panel();
		const channels = [proximity, button('left')];
		await panel.declare(channels);
		const property = await panel.read('proximity', PropertyCategory.DETECTED);
		const edges = jest.fn();
		const stop = app.tracker.watch({ propertyId: property.id, to: false }, edges);
		await app.tracker.settled();
		await expect(panel.send(press('1'))).resolves.toEqual(ok);
		await expect(panel.send(near(true))).resolves.toEqual(ok);
		for (let i = 0; i < 62; i++) await panel.send({ quality: 'stale' });
		const before = Date.now();
		try {
			jest.setSystemTime(before - 60000);
			await panel.declare(channels);
			await expect(panel.send(near(false))).resolves.toMatchObject(denied);
			jest.advanceTimersByTime(1000);
			await expect(panel.send(near(false))).resolves.toEqual(ok);
			expect(app.values.readQualifiedSample(property, 60000)?.value).toBe(false);
			expect(app.tracker.read(property.id)).toEqual({ status: 'ok', value: false });
			expect(edges).not.toHaveBeenCalled();
			await expect(panel.send({ ...near(true), observed_at: Date.now() - 1 })).resolves.toMatchObject(denied);
			await expect(panel.send(near(true))).resolves.toEqual(ok);
			await expect(panel.send(near(false))).resolves.toEqual(ok);
			expect(edges).toHaveBeenCalledTimes(1);
			await expect(panel.send(press('1'))).resolves.toMatchObject(denied);
			await expect(panel.send(press('2'))).resolves.toEqual(ok);
		} finally {
			stop();
			jest.setSystemTime(before);
		}
	});

	it('limits input per connection, even across a capability refresh', async () => {
		const a = await app.panel();
		const b = await app.panel();
		await a.declare([proximity]);
		await b.declare([proximity]);
		for (let i = 0; i < 64; i++) await a.send({ quality: 'stale' });
		await a.declare([proximity]);
		await expect(a.send(near(true))).resolves.toMatchObject(denied);
		await expect(b.send(near(true))).resolves.toEqual(ok);
		jest.advanceTimersByTime(1000);
		await expect(a.send(near(false))).resolves.toEqual(ok);
	});

	it('checks the actual credential row after the occurrence service awaits its property', async () => {
		const panel = await app.panel();
		await panel.declare([button('left')]);
		const fired = jest.fn();
		app.events.on(EventType.CHANNEL_INPUT_OCCURRENCE, fired);
		const read = app.properties.findOne.bind(app.properties) as typeof app.properties.findOne;
		const delayed = jest.spyOn(app.properties, 'findOne').mockImplementationOnce(async (id) => {
			const property = await read(id);
			await panel.revoke();
			return property;
		});
		await expect(panel.send(press('22'))).resolves.toMatchObject(denied);
		expect(delayed).toHaveBeenCalled();
		expect(fired).not.toHaveBeenCalled();
		app.events.off(EventType.CHANNEL_INPUT_OCCURRENCE, fired);
	});

	it.each(['cold read', 'final credential check'])(
		'revocation during a %s cannot create live evidence or an edge',
		async (step) => {
			const panel = await app.panel();
			await panel.declare([lux]);
			const property = await panel.read('illuminance', PropertyCategory.ILLUMINANCE);
			if (step === 'final credential check') {
				await expect(panel.send(light(5))).resolves.toEqual(ok);
				jest.advanceTimersByTime(1000);
			}
			const samples = jest.fn();
			const changes = jest.fn();
			app.events.on(EventType.CHANNEL_PROPERTY_SAMPLE_ACCEPTED, samples);
			app.events.on(EventType.CHANNEL_PROPERTY_VALUE_SET, changes);
			jest.spyOn(app.storage, 'isConnected').mockReturnValue(true);
			app.storage.queryStrict.mockResolvedValue([]);
			app.storage.enqueueWritePoint.mockClear();
			let visibleDuringCheck: unknown;
			if (step === 'cold read') {
				app.storage.queryStrict.mockImplementationOnce(async () => {
					await panel.revoke();
					return [];
				});
			} else {
				const report = app.properties.reportSample.bind(app.properties) as typeof app.properties.reportSample;
				jest.spyOn(app.properties, 'reportSample').mockImplementationOnce((id, dto, evidence) => {
					let checks = 0;
					return report(id, dto, {
						...evidence,
						revalidate: async () => {
							if (++checks === 2) {
								visibleDuringCheck = (await app.values.readLatest(property)).value;
								await panel.revoke();
							}
							return evidence.revalidate();
						},
					});
				});
			}
			await expect(panel.send(light(900))).resolves.toMatchObject(denied);
			expect(app.storage.enqueueWritePoint).not.toHaveBeenCalled();
			if (step === 'final credential check') expect(visibleDuringCheck).toBe(5);
			expect(app.values.readQualifiedSample(property, 60000)).toBeNull();
			expect((await app.values.readLatest(property)).value).toBeNull();
			expect(samples).not.toHaveBeenCalled();
			expect(changes).not.toHaveBeenCalled();
			app.events.off(EventType.CHANNEL_PROPERTY_SAMPLE_ACCEPTED, samples);
			app.events.off(EventType.CHANNEL_PROPERTY_VALUE_SET, changes);
		},
	);

	it.each([
		{ interval: 1000, writeTime: 6000 },
		{ interval: 29000, writeTime: 2000 },
		{ interval: 1000, writeTime: 30000 },
	])(
		'preserves a threshold crossing accepted after $interval ms during a $writeTime ms write',
		async ({ interval, writeTime }) => {
			const panel = await app.panel();
			await panel.declare([lux]);
			const property = await panel.read('illuminance', PropertyCategory.ILLUMINANCE);
			const crossed = jest.fn();
			const stop = app.tracker.watch({ propertyId: property.id, above: 20 }, crossed);
			await app.tracker.settled();
			await expect(panel.send(light(10))).resolves.toEqual(ok);
			jest.advanceTimersByTime(interval);
			jest.spyOn(app.storage, 'isConnected').mockReturnValue(true);
			app.storage.queryStrict.mockResolvedValue([]);
			app.storage.enqueueWritePoint.mockClear().mockImplementationOnce(() => {
				jest.advanceTimersByTime(writeTime);
				return Promise.resolve();
			});
			await expect(panel.send(light(30))).resolves.toEqual(ok);
			expect(app.storage.enqueueWritePoint).toHaveBeenCalledTimes(1);
			expect(crossed).toHaveBeenCalledTimes(1);
			if (writeTime >= 30000) expect(app.tracker.read(property.id).status).toBe('invalid');
			else expect(app.tracker.read(property.id)).toEqual({ status: 'ok', value: 30 });
			stop();
		},
	);

	it('orders changed numeric and enum readings within one millisecond and rejects duplicates', async () => {
		const panel = await app.panel();
		await panel.declare([
			lux,
			{
				category: 'device_information',
				properties: [{ category: 'connection_type', read: 'supported', values: ['wifi', 'wired'] }],
			},
		]);
		const link = (value: string) => ({ channel: 'device_information', property: 'connection_type', value });
		for (const [first, next] of [
			[light(10), light(12)],
			[link('wifi'), link('wired')],
		]) {
			await expect(panel.send(first)).resolves.toEqual(ok);
			await expect(panel.send(next)).resolves.toEqual(ok);
			await expect(panel.send(next)).resolves.toMatchObject(denied);
		}
	});

	it('publishes the accepted edge before history and withdraws access on revocation during the write', async () => {
		const panel = await app.panel();
		await panel.declare([lux]);
		const property = await panel.read('illuminance', PropertyCategory.ILLUMINANCE);
		const crossed = jest.fn();
		const stop = app.tracker.watch({ propertyId: property.id, above: 20 }, crossed);
		await app.tracker.settled();
		await expect(panel.send(light(5))).resolves.toEqual(ok);
		jest.advanceTimersByTime(1000);
		const samples = jest.fn();
		const changes = jest.fn();
		app.events.on(EventType.CHANNEL_PROPERTY_SAMPLE_ACCEPTED, samples);
		app.events.on(EventType.CHANNEL_PROPERTY_VALUE_SET, changes);
		jest.spyOn(app.storage, 'isConnected').mockReturnValue(true);
		app.storage.queryStrict.mockResolvedValue([]);
		let atWrite: number[];
		app.storage.enqueueWritePoint.mockClear().mockImplementationOnce(async () => {
			atWrite = [samples.mock.calls.length, changes.mock.calls.length, crossed.mock.calls.length];
			await panel.revoke();
			app.events.emit(AuthEvent.TOKEN_REVOKED, { id: panel.tokenId, displayId: panel.id });
		});
		await expect(panel.send(light(30))).resolves.toEqual(ok);
		expect(atWrite).toEqual([1, 1, 1]);
		expect(app.storage.enqueueWritePoint).toHaveBeenCalledTimes(1);
		expect(app.values.readQualifiedSample(property, 60000)).toBeNull();
		expect((await app.values.readLatest(property)).value).toBeNull();
		expect(app.tracker.read(property.id).status).toBe('invalid');
		expect(changes).toHaveBeenCalledTimes(1);
		expect(crossed).toHaveBeenCalledTimes(1);
		await expect(panel.send(light(6))).resolves.toMatchObject(denied);
		expect(samples).toHaveBeenCalledTimes(1);
		stop();
		app.events.off(EventType.CHANNEL_PROPERTY_SAMPLE_ACCEPTED, samples);
		app.events.off(EventType.CHANNEL_PROPERTY_VALUE_SET, changes);
	});

	it('rejects a pending delivery when a capability revision supersedes its grant', async () => {
		const panel = await app.panel();
		await panel.declare([lux]);
		const samples = jest.fn();
		app.events.on(EventType.CHANNEL_PROPERTY_SAMPLE_ACCEPTED, samples);
		let release: () => void;
		let entered: () => void;
		const held = new Promise<void>((resolve) => {
			release = resolve;
		});
		const started = new Promise<void>((resolve) => {
			entered = resolve;
		});
		const original = app.properties.reportSample.bind(app.properties) as typeof app.properties.reportSample;
		jest.spyOn(app.properties, 'reportSample').mockImplementationOnce(async (id, dto, evidence) => {
			entered();
			await held;
			return original(id, dto, evidence);
		});
		const inFlight = panel.send(light(18));
		await started;
		const refresh = panel.declare([]);
		release();
		await expect(inFlight).resolves.toMatchObject(denied);
		await refresh;
		expect(samples).not.toHaveBeenCalled();
		app.events.off(EventType.CHANNEL_PROPERTY_SAMPLE_ACCEPTED, samples);
	});

	it('bounds the per-socket backlog and discards queued work on disconnect', async () => {
		const a = await app.panel();
		await a.declare([proximity]);
		const events = jest.fn();
		app.events.on(EventType.CHANNEL_PROPERTY_SAMPLE_ACCEPTED, events);
		const batch = Array.from({ length: 32 }, (_, index) => a.send(near(index % 2 === 0)));
		await expect(a.send(near(false))).resolves.toMatchObject(denied);
		await a.disconnect();
		expect((await Promise.all(batch)).every((entry) => !entry.success)).toBe(true);
		expect(events).not.toHaveBeenCalled();
		app.events.off(EventType.CHANNEL_PROPERTY_SAMPLE_ACCEPTED, events);
	});
});
