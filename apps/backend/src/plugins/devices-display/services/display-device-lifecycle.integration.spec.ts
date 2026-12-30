import { useContainer } from 'class-validator';
import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import { copyFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { EventEmitter2 } from '@nestjs/event-emitter';
import { JwtService } from '@nestjs/jwt';

import { SqliteDataSource } from '../../../common/database/sqlite-data-source';
import { TokenOwnerType, TokenType } from '../../../modules/auth/auth.constants';
import { CreateLongLiveTokenDto } from '../../../modules/auth/dto/create-token.dto';
import { UpdateLongLiveTokenDto } from '../../../modules/auth/dto/update-token.dto';
import { LongLiveTokenEntity, TokenEntity } from '../../../modules/auth/entities/auth.entity';
import { TokenMetadataService } from '../../../modules/auth/services/token-metadata.service';
import { TokenUsageService } from '../../../modules/auth/services/token-usage.service';
import { TokensTypeMapperService } from '../../../modules/auth/services/tokens-type-mapper.service';
import { TokensService } from '../../../modules/auth/services/tokens.service';
import { hashToken } from '../../../modules/auth/utils/token.utils';
import { AutomationEngine } from '../../../modules/automations/engine/automation-engine';
import { AutomationNodeReference } from '../../../modules/automations/graph/node-type';
import { ReferenceCleanupListener } from '../../../modules/automations/listeners/reference-cleanup.listener';
import { AutomationEngineService } from '../../../modules/automations/services/automation-engine.service';
import {
	ENGINE_ACTION_TYPE,
	ENGINE_TRIGGER_TYPE,
	EngineHarness,
	graph,
	node,
} from '../../../modules/automations/testing/engine-harness';
import { FakeTrackerClock } from '../../../modules/automations/testing/fake-tracker-clock';
import { PluginsTypeMapperService } from '../../../modules/config/services/plugins-type-mapper.service';
import { PageEntity } from '../../../modules/dashboard/entities/dashboard.entity';
import {
	ChannelCategory,
	ConnectionState,
	DataTypeType,
	DeviceCategory,
	EventType,
	PermissionType,
	PropertyCategory,
} from '../../../modules/devices/devices.constants';
import { DevicesNotAllowedException } from '../../../modules/devices/devices.exceptions';
import { DeviceZoneEntity } from '../../../modules/devices/entities/device-zone.entity';
import { ChannelEntity, ChannelPropertyEntity, DeviceEntity } from '../../../modules/devices/entities/devices.entity';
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
import { DisplaysValidationException } from '../../../modules/displays/displays.exceptions';
import { DisplayEntity } from '../../../modules/displays/entities/displays.entity';
import { WebsocketExchangeListener } from '../../../modules/displays/listeners/websocket-exchange.listener';
import { DisplayConnectionStateService } from '../../../modules/displays/services/display-connection-state.service';
import { DisplayTokenService } from '../../../modules/displays/services/display-token.service';
import { DisplaysService } from '../../../modules/displays/services/displays.service';
import { DisplaysModuleResetService } from '../../../modules/displays/services/module-reset.service';
import { RegistrationService } from '../../../modules/displays/services/registration.service';
import { SpaceSelectionValidatorRegistryService } from '../../../modules/displays/services/space-selection-validator-registry.service';
import { DisplayEntitySubscriber } from '../../../modules/displays/subscribers/display-entity.subscriber';
import { SpaceEntity } from '../../../modules/spaces/entities/space.entity';
import { SpacesService } from '../../../modules/spaces/services/spaces.service';
import { EventType as SpaceEvent } from '../../../modules/spaces/spaces.constants';
import { StorageService } from '../../../modules/storage/services/storage.service';
import { UserRole } from '../../../modules/users/users.constants';
import { WsClientDto, WsClientEventType } from '../../../modules/websocket/dto/ws-client.dto';
import { DeviceChannelDataSourceEntity } from '../../data-sources-device-channel/entities/data-sources-device-channel.entity';
import { ReTerminalDeviceEntity } from '../../devices-reterminal/entities/devices-reterminal.entity';
import { RoomSpaceEntity } from '../../spaces-home-control/entities/room-space.entity';
import { ZoneSpaceEntity } from '../../spaces-home-control/entities/zone-space.entity';
import { DEVICES_DISPLAY_PLUGIN_NAME, DEVICES_DISPLAY_TYPE, DISPLAY_DEVICE_OWNER } from '../devices-display.constants';
import { DevicesDisplayPlugin } from '../devices-display.plugin';
import {
	DisplayChannelEntity,
	DisplayChannelPropertyEntity,
	DisplayDeviceEntity,
} from '../entities/devices-display.entity';

import { DisplayDeviceLifecycleService } from './display-device-lifecycle.service';

jest.setTimeout(60000);

const openDatabase = (database: string, migrate = false) =>
	new SqliteDataSource({
		type: 'sqlite',
		database,
		busyTimeout: 5000,
		entities: [__dirname + '/../../../**/*.entity.ts'],
		migrations: migrate ? [__dirname + '/../../../migrations/*.ts'] : [],
		migrationsRun: migrate,
		migrationsTransactionMode: 'each',
	}).initialize();

const mac = 'aa:bb:cc:dd:ee:01';
const placeholder = '00:00:00:00:00:00';

async function setup(file: string) {
	const db = await openDatabase(file);
	const events = new EventEmitter2();
	const storage = { isConnected: () => false, dropMeasurement: jest.fn() } as unknown as StorageService;
	const lock = new DeviceStructureLockService();
	const source = new PropertyValueSourceRegistryService();
	const values = new PropertyValueService(storage, source, new PropertyValueLockService(db));
	const deviceStates = new DeviceConnectionStateService(storage);
	const connections = new DisplayConnectionStateService(storage);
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
	const tokenMapper = new TokensTypeMapperService();
	tokenMapper.registerMapping({
		type: TokenType.LONG_LIVE,
		class: LongLiveTokenEntity,
		createDto: CreateLongLiveTokenDto,
		updateDto: UpdateLongLiveTokenDto,
	});
	const metadata = new TokenMetadataService(db);
	const tokens = new TokensService(db.getRepository(TokenEntity), tokenMapper, db, new TokenUsageService(db), metadata);
	const repo = db.getRepository(DisplayEntity);
	const displays = new DisplaysService(
		repo,
		db.getRepository(SpaceEntity),
		db.getRepository(PageEntity),
		db,
		events,
		new SpaceSelectionValidatorRegistryService(),
		tokens,
	);
	const displayTokens = new DisplayTokenService(tokens, new JwtService({ secret: 'display-lifecycle-test' }));
	const registration = new RegistrationService(displays, tokens, displayTokens, repo);
	const lifecycle = new DisplayDeviceLifecycleService(
		db,
		lock,
		devices,
		channels,
		properties,
		connectivity,
		connections,
		events,
	);
	const config = new PluginsTypeMapperService();
	const register = jest.fn();
	new DevicesDisplayPlugin(
		config,
		deviceMapper,
		channelMapper,
		propertyMapper,
		{ registerPluginMetadata: jest.fn() } as never,
		{ register } as never,
		displays,
		lifecycle,
	).onModuleInit();
	expect(register).toHaveBeenCalledWith(lifecycle);
	const configMapping = config.getMapping(DEVICES_DISPLAY_PLUGIN_NAME);
	expect(new configMapping.class().enabled).toBe(true);
	const spaces = new SpacesService(
		db.getRepository(SpaceEntity),
		db.getRepository(DeviceEntity),
		repo,
		zones,
		devices,
		{} as never,
		deviceStates,
		db,
		events,
		{} as never,
	);
	// emitAsync awaits the listener result even though on() declares a void callback.
	events.on(SpaceEvent.DISPLAY_ASSIGNMENT_CHANGED, (ids: string[]): unknown => lifecycle.assigned(ids));
	const ws = new WebsocketExchangeListener(displays, connections, events);
	const pair = (address = mac, ip = '192.0.2.1') =>
		registration.registerDisplay(
			{
				mac_address: address,
				version: '1.0',
				screen_width: 800,
				screen_height: 480,
				audio_output_supported: true,
			},
			'FastyBird-Display',
			ip,
		);
	const read = (identifier: string) =>
		db
			.getRepository(DisplayDeviceEntity)
			.findOneOrFail({ where: { identifier }, relations: ['channels', 'channels.properties'] });
	const live = (id: string) =>
		db
			.getRepository(LongLiveTokenEntity)
			.findBy({ tokenOwnerId: id, ownerType: TokenOwnerType.DISPLAY, revoked: false });
	const close = async () => {
		metadata.onModuleDestroy();
		await db.destroy();
	};
	return {
		db,
		displays,
		devices,
		channels,
		properties,
		live,
		pair,
		read,
		close,
		ws,
		events,
		lifecycle,
		spaces,
		registration,
		displayTokens,
		storage,
		repo,
	};
}

type App = Awaited<ReturnType<typeof setup>>;
const ids = (device: DeviceEntity) => [
	device.id,
	...device.channels.flatMap((channel) => [channel.id, ...channel.properties.map((p) => p.id).sort()]),
];
const socket = (id: string, socketId: string, ipAddress = '192.0.2.1'): WsClientDto => ({
	socketId,
	ipAddress,
	user: { id, type: 'token', ownerType: TokenOwnerType.DISPLAY, role: UserRole.USER },
	eventType: WsClientEventType.CONNECTED,
});

describe('Registered display devices on migrated SQLite', () => {
	let directory: string;
	let file: string;
	let template: string;
	let app: App;
	const validation = new AsyncLocalStorage<DevicesService>();
	beforeAll(async () => {
		directory = await mkdtemp(join(tmpdir(), 'managed-displays-'));
		template = join(directory, 'migrated.sqlite');
		const database = await openDatabase(template, true);
		await database.destroy();
		useContainer({
			get: <T>(type: new () => T): T => {
				if (type === (DeviceExistsConstraintValidator as never))
					return new DeviceExistsConstraintValidator(validation.getStore() ?? app.devices) as T;
				return new type();
			},
		});
	});
	beforeEach(async () => {
		file = join(directory, randomUUID() + '.sqlite');
		await copyFile(template, file);
		app = await setup(file);
	});
	afterEach(async () => {
		jest.restoreAllMocks();
		if (app?.db.isInitialized) await app.close();
	});
	afterAll(async () => {
		useContainer(undefined);
		if (directory) await rm(directory, { force: true, recursive: true });
	});

	it('provisions only read-only information, with a unique link and stable IDs on replay and rotation', async () => {
		await app.lifecycle.start();
		const first = await app.pair();
		const device = await app.read(first.display.id);
		expect(device.category).toBe(DeviceCategory.DISPLAY);
		expect(device.channels).toHaveLength(1);
		expect(device.channels[0].category).toBe(ChannelCategory.DEVICE_INFORMATION);
		expect(device.channels[0].properties.map((p) => p.category).sort()).toEqual([
			PropertyCategory.MANUFACTURER,
			PropertyCategory.MODEL,
			PropertyCategory.SERIAL_NUMBER,
			PropertyCategory.STATUS,
		]);
		for (const property of device.channels[0].properties) {
			expect(property.permissions).toEqual([PermissionType.READ_ONLY]);
			if (property.category !== PropertyCategory.STATUS) expect(property.value?.value ?? null).toBeNull();
		}
		await expect(
			app.db.manager.insert(DisplayDeviceEntity, {
				name: 'duplicate',
				identifier: first.display.id,
				category: DeviceCategory.DISPLAY,
			}),
		).rejects.toThrow(/UNIQUE/);
		jest.spyOn(app.displayTokens, 'issue').mockRejectedValueOnce(new Error('issue failure'));
		await expect(app.pair(mac, '192.0.2.2')).rejects.toThrow('issue failure');
		expect(await app.live(first.display.id)).toMatchObject([{ hashedToken: hashToken(first.accessToken) }]);
		expect((await app.displays.getOneOrThrow(first.display.id)).registeredFromIp).toBe('192.0.2.1');
		const replay = await app.pair(mac, '192.0.2.2');
		expect(replay.display.id).toBe(first.display.id);
		await app.registration.refreshDisplayToken(first.display.id, replay.accessToken);
		expect(await app.live(first.display.id)).toHaveLength(1);
		expect(ids(await app.read(first.display.id))).toEqual(ids(device));
	});

	it('serializes competing bootstraps and registration replays across two connections', async () => {
		const other = await setup(file);
		try {
			const pending = await app.repo.save(app.repo.create({ macAddress: mac }));
			const withOther = <T>(work: () => Promise<T>) => validation.run(other.devices, work);
			await Promise.all([app.lifecycle.start(), withOther(() => other.lifecycle.start()), app.lifecycle.start()]);
			const before = ids(await app.read(pending.id));
			const fresh = 'aa:bb:cc:dd:ee:02';
			const attempts = await Promise.all([
				app.pair(),
				app.pair(),
				withOther(() => other.pair()),
				app.pair(fresh),
				withOther(() => other.pair(fresh)),
			]);
			expect(new Set(attempts.map(({ display }) => display.id)).size).toBe(2);
			expect(ids(await app.read(pending.id))).toEqual(before);
			for (const { id } of await app.repo.find()) expect(await app.live(id)).toHaveLength(1);
			expect(await app.db.manager.count(DisplayDeviceEntity)).toBe(2);
			expect(await app.db.manager.count(DisplayChannelEntity)).toBe(2);
			expect(await app.db.manager.count(DisplayChannelPropertyEntity)).toBe(8);
		} finally {
			await other.close();
		}
	});

	it('rolls back interrupted provisioning and repairs a partial graph without replacing surviving references', async () => {
		await app.lifecycle.start();
		const announce = jest.fn();
		app.events.on(EventType.DEVICE_CREATED, announce);
		await app.db.query(
			`CREATE TRIGGER fail_slot BEFORE INSERT ON devices_module_channels_properties WHEN NEW.category = 'serial_number' BEGIN SELECT RAISE(ABORT,'slot failure'); END`,
		);
		await expect(app.pair()).rejects.toThrow(/slot failure/);
		expect(announce).not.toHaveBeenCalled();
		expect(await app.db.manager.count(DisplayDeviceEntity)).toBe(0);
		expect(await app.db.manager.count(DisplayChannelEntity)).toBe(0);
		expect(await app.db.manager.count(DisplayChannelPropertyEntity)).toBe(0);
		const pending = await app.repo.findOneByOrFail({ macAddress: mac });
		expect(await app.live(pending.id)).toHaveLength(0);
		await app.db.query('DROP TRIGGER fail_slot');
		const replay = await app.pair();
		expect(replay.display.id).toBe(pending.id);
		const original = await app.read(pending.id);
		const removed = original.channels[0].properties.find((slot) => slot.category === PropertyCategory.MODEL);
		await app.db.manager.delete(DisplayChannelPropertyEntity, removed.id);
		await app.lifecycle.start();
		const repaired = await app.read(pending.id);
		expect(ids(repaired)).toHaveLength(6);
		expect(ids(repaired)).toEqual(expect.arrayContaining(ids(original).filter((id) => id !== removed.id)));
		expect(announce).toHaveBeenCalledTimes(1);
	});

	it('isolates identical registrations and a local terminal and mirrors only a room, including bulk reassignment', async () => {
		const host = await app.db.manager.save(ReTerminalDeviceEntity, {
			name: 'Panel',
			category: DeviceCategory.TERMINAL,
			identifier: 'local',
		});
		const room = await app.db.manager.save(RoomSpaceEntity, { name: 'Hall' });
		const otherRoom = await app.db.manager.save(RoomSpaceEntity, { name: 'Kitchen' });
		const zone = await app.db.manager.save(ZoneSpaceEntity, { name: 'Floor' });
		await app.lifecycle.start();
		const { display: a } = await app.pair();
		const { display: b } = await app.pair('aa:bb:cc:dd:ee:02');
		await app.displays.update(a.id, { name: 'Panel', space_id: room.id });
		await app.displays.update(b.id, { name: 'Panel', space_id: otherRoom.id });
		const first = await app.read(a.id);
		const second = await app.read(b.id);
		expect(first).toMatchObject({ name: 'Panel', roomId: room.id });
		expect(second).toMatchObject({ name: 'Panel', roomId: otherRoom.id });
		// Pairing has no model field. Simulate both read-only model reports through the catalog.
		for (const panel of [first, second]) {
			const model = panel.channels[0].properties.find((slot) => slot.category === PropertyCategory.MODEL);
			await app.properties.update(model.id, { type: DEVICES_DISPLAY_TYPE, value: 'identical-panel' });
		}
		await app.lifecycle.start();
		for (const panel of [a, b]) {
			const info = (await app.read(panel.id)).channels[0];
			expect(info.properties.find((slot) => slot.category === PropertyCategory.MODEL).value?.value).toBe(
				'identical-panel',
			);
		}
		expect(ids(first).some((id) => ids(second).includes(id))).toBe(false);
		await app.displays.update(a.id, { name: 'Renamed', space_id: zone.id });
		expect(await app.read(a.id)).toMatchObject({ name: 'Renamed', roomId: null });
		await app.spaces.bulkAssign(otherRoom.id, { displayIds: [a.id] });
		expect((await app.read(a.id)).roomId).toBe(otherRoom.id);
		await expect(app.spaces.bulkAssign(room.id, { deviceIds: [first.id] })).rejects.toThrow(DevicesNotAllowedException);
		await expect(app.spaces.unassignDevices([first.id])).rejects.toThrow(DevicesNotAllowedException);
		await app.spaces.unassignDisplays([a.id]);
		expect((await app.read(a.id)).roomId).toBeNull();
		expect(ids(await app.read(a.id))).toEqual(ids(first));
		expect(ids(await app.read(b.id))).toEqual(ids(second));
		expect(await app.db.manager.findOneByOrFail(ReTerminalDeviceEntity, { id: host.id })).toMatchObject({
			category: DeviceCategory.TERMINAL,
			identifier: 'local',
			name: 'Panel',
		});
	});

	it('rejects two zero-address clients before lookup, preserves legacy credentials and recovers by separate pairing', async () => {
		const room = await app.db.manager.save(RoomSpaceEntity, { name: 'Hall' });
		const legacy = await app.repo.save(app.repo.create({ macAddress: placeholder, spaceId: room.id }));
		const issued = await app.displayTokens.issue(legacy);
		await app.lifecycle.start();
		const original = await app.read(legacy.id);
		const lookup = jest.spyOn(app.displays, 'findByMacAddress');
		const attempts = await Promise.allSettled([
			app.pair(placeholder),
			app.pair(placeholder, '192.0.2.2'),
			app.pair('00-00-00-00-00-00'),
			app.pair('02:00:00:00:00:00'),
			app.pair('ff:ff:ff:ff:ff:ff'),
			app.pair(''),
			app.registration.registerDisplay({ version: '1.0' } as never, '', '192.0.2.2'),
		]);
		for (const attempt of attempts) {
			expect(attempt.status).toBe('rejected');
			if (attempt.status === 'rejected') expect(attempt.reason).toBeInstanceOf(DisplaysValidationException);
		}
		expect(lookup).not.toHaveBeenCalled();
		expect(await app.live(legacy.id)).toMatchObject([{ hashedToken: hashToken(issued.accessToken) }]);
		await app.registration.refreshDisplayToken(legacy.id, issued.accessToken);
		const { display: next } = await app.pair();
		const replacement = await app.read(next.id);
		expect(next.id).not.toBe(legacy.id);
		expect(replacement.roomId).toBeNull();
		expect(ids(replacement).some((id) => ids(original).includes(id))).toBe(false);
		expect(ids(await app.read(legacy.id))).toEqual(ids(original));
		expect((await app.read(legacy.id)).roomId).toBe(room.id);
	});

	it('ignores stale disconnects including delayed callbacks, and re-enables from the current socket', async () => {
		await app.lifecycle.start();
		const { display } = await app.pair();
		const original = await app.read(display.id);
		const old = socket(display.id, 'old');
		const next = socket(display.id, 'new', '192.0.2.2');
		await app.ws.handleClientConnected(old);
		expect((await app.read(display.id)).status.online).toBe(true);
		await Promise.all([app.ws.handleClientDisconnected(old), app.ws.handleClientConnected(next)]);
		await app.ws.handleClientLost(old);
		await app.ws.handleClientDisconnected(old);
		expect(await app.displays.findOne(display.id)).toMatchObject({ online: true, currentIpAddress: next.ipAddress });
		expect((await app.read(display.id)).status.online).toBe(true);
		await app.lifecycle.stop();
		expect((await app.read(display.id)).status.online).toBe(false);
		await app.displays.update(display.id, { name: 'Changed while disabled' });
		await app.lifecycle.start();
		expect(await app.read(display.id)).toMatchObject({ name: 'Changed while disabled', status: { online: true } });
		await app.ws.handleClientLost(next);
		expect((await app.read(display.id)).status).toMatchObject({ online: false, status: ConnectionState.LOST });
		await app.ws.handleClientConnected(old);
		await app.ws.handleClientDisconnected(old);
		expect((await app.read(display.id)).status).toMatchObject({ online: false, status: ConnectionState.DISCONNECTED });
		expect(ids(await app.read(display.id))).toEqual(ids(original));
	});

	it('restores a SQLite backup without inheriting a live session or replacing graph IDs', async () => {
		await app.lifecycle.start();
		const { display } = await app.pair();
		await app.ws.handleClientConnected(socket(display.id, 'up'));
		const original = await app.read(display.id);
		expect(original.status.online).toBe(true);
		const status = (panel: DisplayDeviceEntity) =>
			panel.channels[0].properties.find((slot) => slot.category === PropertyCategory.STATUS).value?.value;
		expect(status(original)).toBe(ConnectionState.CONNECTED);
		const backup = join(directory, 'backup.sqlite');
		await app.db.query('VACUUM INTO ?', [backup]);
		await app.close();
		app = await setup(backup);
		await app.lifecycle.onApplicationBootstrap();
		expect(status(await app.read(display.id))).toBe(ConnectionState.DISCONNECTED);
		await app.lifecycle.start();
		const restored = await app.read(display.id);
		expect(ids(restored)).toEqual(ids(original));
		expect(restored.status.online).toBe(false);
	});

	it('blocks direct unlinking and cleans a referenced property only after owner deletion commits', async () => {
		await app.lifecycle.start();
		const { display } = await app.pair();
		await app.ws.handleClientConnected(socket(display.id, 'active'));
		const device = await app.read(display.id);
		const channel = device.channels[0];
		const property = channel.properties[0];
		const binding = await app.db.manager.save(DeviceChannelDataSourceEntity, {
			parentType: 'tile',
			parentId: randomUUID(),
			device: device.id,
			channel: channel.id,
			property: property.id,
		});
		const clock = new FakeTrackerClock();
		const engine = new AutomationEngine({ clock, lookup: new EngineHarness(clock).lookup });
		const listener = new ReferenceCleanupListener({
			invalidateReferences: async (matches: (reference: AutomationNodeReference) => boolean) =>
				(await engine.invalidate(matches)).map(({ id }) => id),
		} as unknown as AutomationEngineService);
		app.events.on(EventType.CHANNEL_PROPERTY_DELETED, (removed: ChannelPropertyEntity) =>
			listener.handlePropertyDeleted(removed),
		);
		const deleted = jest.fn();
		app.events.on(EventType.DEVICE_DELETED, deleted);
		await engine.load({
			id: 'automation',
			enabled: true,
			mode: 'restart',
			revision: 1,
			graph: graph(
				[
					node('t', ENGINE_TRIGGER_TYPE, { references: [{ kind: 'property', id: property.id }] }),
					node('a', ENGINE_ACTION_TYPE),
				],
				['t:out>a'],
			),
		});
		const type = DEVICES_DISPLAY_TYPE;
		await expect(app.devices.create({ type, name: 'Fake', category: DeviceCategory.DISPLAY })).rejects.toThrow(
			/display registration/,
		);
		await expect(
			app.channels.create({ type, device: device.id, name: 'Fake', category: ChannelCategory.DEVICE_INFORMATION }),
		).rejects.toThrow(DevicesNotAllowedException);
		await expect(
			app.properties.create(channel.id, {
				type,
				category: PropertyCategory.MODEL,
				permissions: [PermissionType.READ_ONLY],
				data_type: DataTypeType.STRING,
			}),
		).rejects.toThrow(DevicesNotAllowedException);
		await expect(app.devices.update(device.id, { type, identifier: randomUUID() })).rejects.toThrow(
			DevicesNotAllowedException,
		);
		await expect(app.devices.update(device.id, { type, name: 'Fake' })).rejects.toThrow(DevicesNotAllowedException);
		await expect(app.channels.update(channel.id, { type, identifier: 'fake' })).rejects.toThrow(
			DevicesNotAllowedException,
		);
		await expect(app.properties.update(property.id, { type, identifier: 'fake' })).rejects.toThrow();
		await expect(app.devices.remove(device.id)).rejects.toThrow(DevicesNotAllowedException);
		await expect(app.channels.remove(channel.id)).rejects.toThrow(DevicesNotAllowedException);
		await expect(app.properties.remove(property.id)).rejects.toThrow(DevicesNotAllowedException);
		await expect(
			app.devices.remove(device.id, { owner: Symbol('fake'), identifier: display.id, removeRegistration: jest.fn() }),
		).rejects.toThrow(DevicesNotAllowedException);
		const removeRegistration = jest.fn();
		await expect(
			app.devices.remove(device.id, { owner: DISPLAY_DEVICE_OWNER, identifier: randomUUID(), removeRegistration }),
		).rejects.toThrow(DevicesNotAllowedException);
		expect(removeRegistration).not.toHaveBeenCalled();
		await app.db.query(
			`CREATE TRIGGER fail_delete BEFORE DELETE ON devices_module_devices BEGIN SELECT RAISE(ABORT,'owner rollback'); END`,
		);
		await expect(app.displays.remove(display.id)).rejects.toThrow(/owner rollback/);
		await engine.idle();
		expect(engine.state('automation')).toMatchObject({ status: 'ok', armed: true });
		expect(deleted).not.toHaveBeenCalled();
		expect(await app.db.manager.existsBy(DeviceChannelDataSourceEntity, { id: binding.id })).toBe(true);
		expect(await app.live(display.id)).toHaveLength(1);
		expect((await app.displays.getOneOrThrow(display.id)).online).toBe(true);
		const restored = await app.read(display.id);
		expect(restored.status.online).toBe(true);
		expect(ids(restored)).toEqual(ids(device));
		await app.db.query('DROP TRIGGER fail_delete');
		await app.lifecycle.stop();
		await app.displays.remove(display.id);
		await engine.idle();
		expect(engine.state('automation')).toMatchObject({
			status: 'invalid',
			armed: false,
			problems: [{ code: 'missing_reference' }],
		});
		expect(deleted).toHaveBeenCalledTimes(1);
		expect(await app.live(display.id)).toHaveLength(0);
		expect(await app.repo.count()).toBe(0);
		expect(await app.db.manager.count(DisplayDeviceEntity)).toBe(0);
		expect(await app.db.manager.count(DisplayChannelEntity)).toBe(0);
		expect(await app.db.manager.count(DisplayChannelPropertyEntity)).toBe(0);
		expect(await app.db.manager.existsBy(DeviceChannelDataSourceEntity, { id: binding.id })).toBe(false);
		await app.lifecycle.start();
		const next = await app.pair();
		expect(next.display.id).not.toBe(display.id);
		expect(ids(await app.read(next.display.id)).some((id) => ids(device).includes(id))).toBe(false);
	});

	it('removes a registration created while disabled without leaving a token or provisioning on restart', async () => {
		const { display } = await app.pair();
		expect(await app.db.manager.count(DisplayDeviceEntity)).toBe(0);
		expect(await app.live(display.id)).toHaveLength(1);
		await app.displays.remove(display.id);
		await app.lifecycle.start();
		expect(await app.repo.count()).toBe(0);
		expect(await app.live(display.id)).toHaveLength(0);
		expect(await app.db.manager.count(DisplayDeviceEntity)).toBe(0);
	});

	it('keeps ordinary deletion working with the climate ledger and resets registrations through their owner', async () => {
		await app.lifecycle.start();
		const { display } = await app.pair();
		const ordinary = await app.db.manager.save(ReTerminalDeviceEntity, {
			name: 'Host',
			category: DeviceCategory.TERMINAL,
			identifier: 'local',
		});
		await expect(
			app.devices.remove(ordinary.id, { owner: Symbol(), identifier: 'local', removeRegistration: jest.fn() }),
		).rejects.toThrow(DevicesNotAllowedException);
		await app.devices.remove(ordinary.id);
		expect(await app.db.manager.count(ReTerminalDeviceEntity)).toBe(0);
		expect(await app.db.manager.count(DisplayDeviceEntity)).toBe(1);
		await new DisplaysModuleResetService(app.displays, app.storage).reset();
		expect(await app.live(display.id)).toHaveLength(0);
		expect(await app.repo.count()).toBe(0);
		expect(await app.db.manager.count(DisplayDeviceEntity)).toBe(0);
		expect(await app.db.manager.count(DisplayChannelPropertyEntity)).toBe(0);
	});
});
