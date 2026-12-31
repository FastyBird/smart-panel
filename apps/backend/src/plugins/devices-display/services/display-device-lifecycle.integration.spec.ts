import { useContainer } from 'class-validator';
import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import { copyFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Socket } from 'socket.io';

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
import { CreateChannelPropertyDto } from '../../../modules/devices/dto/create-channel-property.dto';
import { CreateChannelDto } from '../../../modules/devices/dto/create-channel.dto';
import { UpdateChannelPropertyDto } from '../../../modules/devices/dto/update-channel-property.dto';
import { UpdateChannelDto } from '../../../modules/devices/dto/update-channel.dto';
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
import { ConnectionState as DisplayState } from '../../../modules/displays/displays.constants';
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
import { SpacesTypeMapperService } from '../../../modules/spaces/services/spaces-type-mapper.service';
import { SpacesService } from '../../../modules/spaces/services/spaces.service';
import {
	SpaceRoomCategory,
	SpaceType,
	SpaceZoneCategory,
	EventType as SpacesEvent,
} from '../../../modules/spaces/spaces.constants';
import { StorageService } from '../../../modules/storage/services/storage.service';
import { UserRole } from '../../../modules/users/users.constants';
import { WsClientDto, WsClientEventType } from '../../../modules/websocket/dto/ws-client.dto';
import { WebsocketGateway } from '../../../modules/websocket/gateway/websocket.gateway';
import { CommandEventRegistryService } from '../../../modules/websocket/services/command-event-registry.service';
import { WsAuthService } from '../../../modules/websocket/services/ws-auth.service';
import { WsEventType } from '../../../modules/websocket/websocket.constants';
import { DeviceChannelDataSourceEntity } from '../../data-sources-device-channel/entities/data-sources-device-channel.entity';
import { DEVICES_RETERMINAL_TYPE } from '../../devices-reterminal/devices-reterminal.constants';
import {
	ReTerminalChannelEntity,
	ReTerminalChannelPropertyEntity,
	ReTerminalDeviceEntity,
} from '../../devices-reterminal/entities/devices-reterminal.entity';
import { CreateHomeControlSpaceDto } from '../../spaces-home-control/dto/create-home-control-space.dto';
import { UpdateHomeControlSpaceDto } from '../../spaces-home-control/dto/update-home-control-space.dto';
import { RoomSpaceEntity } from '../../spaces-home-control/entities/room-space.entity';
import { ZoneSpaceEntity } from '../../spaces-home-control/entities/zone-space.entity';
import { DEVICES_DISPLAY_PLUGIN_NAME, DEVICES_DISPLAY_TYPE, DISPLAY_DEVICE_OWNER } from '../devices-display.constants';
import { DevicesDisplayPlugin } from '../devices-display.plugin';
import { REPORT_EVENT } from '../display-capability-report';
import {
	DisplayChannelEntity,
	DisplayChannelPropertyEntity,
	DisplayDeviceEntity,
} from '../entities/devices-display.entity';

import { DisplayCapabilitiesService } from './display-capabilities.service';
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
	const spaceMapper = new SpacesTypeMapperService();
	for (const [type, entity] of [
		[SpaceType.ROOM, RoomSpaceEntity],
		[SpaceType.ZONE, ZoneSpaceEntity],
	] as const) {
		spaceMapper.registerMapping<SpaceEntity, CreateHomeControlSpaceDto, UpdateHomeControlSpaceDto>({
			type,
			class: entity,
			createDto: CreateHomeControlSpaceDto,
			updateDto: UpdateHomeControlSpaceDto,
			subtypeColumns: { category: null, suggestionsEnabled: true, statusWidgets: null },
		});
	}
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
		spaceMapper,
	);
	const displays = new DisplaysService(
		repo,
		db.getRepository(SpaceEntity),
		db.getRepository(PageEntity),
		db,
		events,
		new SpaceSelectionValidatorRegistryService(),
		tokens,
		spaces,
	);
	const jwt = new JwtService({ secret: 'display-lifecycle-test' });
	const displayTokens = new DisplayTokenService(tokens, jwt);
	const auth = new WsAuthService(jwt, tokens, {} as never);
	const sendToRoom = jest.fn();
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
		{ sendToRoom } as never,
	);
	const registry = new CommandEventRegistryService();
	const capabilities = new DisplayCapabilitiesService(
		registry,
		connections,
		lifecycle,
		db,
		lock,
		channels,
		properties,
		events,
	);
	capabilities.onModuleInit();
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
		ws.onModuleDestroy();
		lifecycle.onModuleDestroy();
		metadata.onModuleDestroy();
		await db.destroy();
	};
	return {
		db,
		connectivity,
		values,
		channelMapper,
		propertyMapper,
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
		lock,
		lifecycle,
		capabilities,
		auth,
		sendToRoom,
		registry,
		connections,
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
		jest.useRealTimers();
		jest.restoreAllMocks();
		if (app?.db.isInitialized) await app.close();
	});
	afterAll(async () => {
		useContainer(undefined);
		if (directory) await rm(directory, { force: true, recursive: true });
	});

	async function connect(displayId: string, socketId = 'socket-a') {
		const peer = socket(displayId, socketId);
		peer.user.tokenId = (await app.live(displayId))[0].id;
		await app.ws.handleClientConnected(peer);
		const client = { id: socketId, join: jest.fn(), leave: jest.fn() };
		const [route] = app.registry.get(REPORT_EVENT);
		const send = (sequence: number, channels: object[], extra: object = {}) =>
			route.handler(
				peer.user,
				{
					version: 1,
					display_id: displayId,
					session_id: socketId,
					sequence,
					complete: true,
					channels,
					...extra,
				},
				client,
			);
		return { peer, send, client, route };
	}

	const proximity = { category: 'proximity', properties: [{ category: 'detected', read: 'supported' }] };
	const mic = (write: string, read = 'unknown') => ({
		category: 'microphone',
		properties: [{ category: 'active', read, write }],
	});

	it('negotiates through the JWT handshake and command gateway and narrows individual command choices', async () => {
		await app.lifecycle.start();
		const { display, accessToken } = await app.pair();
		const client = {
			id: 'current',
			data: {},
			handshake: { auth: { token: accessToken } },
			join: jest.fn(),
			disconnect: jest.fn(),
		} as unknown as Socket;
		const gateway = new WebsocketGateway(
			app.registry,
			app.events,
			app.auth,
			{ resolve: () => ({ address: '192.0.2.1' }) } as never,
			{} as never,
			{} as never,
		);
		let admission: Promise<void>;
		app.events.on(WsEventType.CLIENT_CONNECTED, (peer: WsClientDto) => {
			admission = app.ws.handleClientConnected(peer);
		});
		expect(await app.auth.validateClient(client)).toBe(true);
		await gateway.handleConnection(client);
		await admission;
		const payload = {
			version: 1,
			display_id: display.id,
			session_id: client.id,
			sequence: 1,
			complete: true,
			channels: [{ category: 'screen', properties: [{ category: 'command', write: 'supported', values: ['wake'] }] }],
		};
		const reply = await gateway.handleCommand({ event: REPORT_EVENT, payload }, client);
		expect(reply.results).toMatchObject([{ handler: DEVICES_DISPLAY_TYPE, success: true }]);
		const lookup = (value: string) =>
			app.capabilities.lookup(display.id, 'screen', PropertyCategory.COMMAND, 'write', value);
		expect(await lookup('wake')).toMatchObject({ allowed: true, format: ['wake'] });
		expect(await lookup('sleep')).toMatchObject({ allowed: false });
		const command = (await app.read(display.id)).channels.find((c) => c.identifier === 'screen').properties[0];
		expect(command.format).toEqual(['wake']);
		expect(command.value?.value ?? null).toBeNull();
		const replay = await gateway.handleCommand({ event: REPORT_EVENT, payload }, client);
		expect(replay.results).toMatchObject([{ success: false }]);
		await app.registration.refreshDisplayToken(display.id, accessToken);
		expect(await lookup('wake')).toBeNull();
	});

	it('accepts only a current display socket and the matching live token, never a body-selected target', async () => {
		await app.lifecycle.start();
		const a = (await app.pair()).display.id;
		const b = (await app.pair('aa:bb:cc:dd:ee:02')).display.id;
		const { send, peer, route, client } = await connect(a);
		const other = await connect(b, 'other');
		const malicious = {
			version: 1,
			display_id: a,
			session_id: client.id,
			sequence: 1,
			complete: true,
			channels: [proximity],
		};
		await expect(route.handler({ ...peer.user, type: 'user' }, malicious, client)).resolves.toMatchObject({
			success: false,
		});
		await expect(
			route.handler({ ...peer.user, ownerType: TokenOwnerType.USER }, malicious, client),
		).resolves.toMatchObject({ success: false });
		await expect(send(1, [proximity], { display_id: b })).resolves.toMatchObject({ success: false });
		await expect(send(1, [proximity], { session_id: 'other' })).resolves.toMatchObject({ success: false });
		await expect(other.send(1, [mic('supported')])).resolves.toMatchObject({ success: true });
		await expect(send(1, [proximity])).resolves.toMatchObject({ success: true });
		expect((await app.read(a)).channels.map((c) => c.identifier).sort()).toEqual(['device_information', 'proximity']);
		expect((await app.read(b)).channels.map((c) => c.identifier).sort()).toEqual(['device_information', 'microphone']);
		await app.pair();
		expect(await app.capabilities.lookup(a, 'proximity', PropertyCategory.DETECTED, 'read')).toBeNull();
		await expect(send(2, [mic('supported')])).resolves.toMatchObject({ success: false });
		expect((await app.read(a)).channels).toHaveLength(2);
	});

	it('accepts a token without an expiry and still checks revocation for lookups and reports', async () => {
		await app.lifecycle.start();
		const id = (await app.pair()).display.id;
		const { send } = await connect(id);
		const [token] = await app.live(id);
		const tokens = app.db.getRepository(LongLiveTokenEntity);
		const lookup = () => app.capabilities.lookup(id, 'proximity', PropertyCategory.DETECTED, 'read');
		await tokens.update(token.id, { expiresAt: null });
		await expect(send(1, [proximity])).resolves.toMatchObject({ success: true });
		expect(await lookup()).toMatchObject({ allowed: true });

		await tokens.update(token.id, { revoked: true });
		expect(await lookup()).toBeNull();
		await expect(send(2, [proximity])).resolves.toMatchObject({ success: false });
	});

	it('rejects expired and missing tokens before provisioning peripherals', async () => {
		await app.lifecycle.start();
		const id = (await app.pair()).display.id;
		const { send, peer } = await connect(id);
		const [token] = await app.live(id);
		await app.db.getRepository(LongLiveTokenEntity).update(token.id, { expiresAt: new Date(0) });
		await expect(send(1, [proximity])).resolves.toMatchObject({ success: false });
		peer.user.tokenId = randomUUID();
		await expect(send(2, [proximity])).resolves.toMatchObject({ success: false });
		expect((await app.read(id)).channels).toHaveLength(1);
	});

	it('keeps IDs through denied, missing, unavailable and unsupported evidence and cleans up only explicit removal', async () => {
		await app.lifecycle.start();
		const id = (await app.pair()).display.id;
		const { send } = await connect(id);
		const lookup = () => app.capabilities.lookup(id, 'microphone', PropertyCategory.ACTIVE, 'write');
		await expect(send(1, [mic('permission_denied')])).resolves.toMatchObject({ success: true });
		expect((await app.read(id)).channels).toHaveLength(1);
		expect(await lookup()).toMatchObject({ allowed: false, evidence: 'permission_denied' });
		await expect(send(2, [mic('supported'), proximity])).resolves.toMatchObject({ success: true });
		const graph = await app.read(id);
		const original = ids(graph).sort();
		const input = graph.channels.find((c) => c.identifier === 'microphone');
		expect(input.properties[0].permissions).toEqual(['wo']);
		expect(await lookup()).toMatchObject({ allowed: true });
		await expect(send(3, [], { complete: false })).resolves.toMatchObject({ success: true });
		expect(await lookup()).toMatchObject({ allowed: false, evidence: 'unknown', complete: false });
		for (const [i, evidence] of ['permission_denied', 'unavailable', 'unsupported'].entries()) {
			await expect(send(4 + i, [mic(evidence)])).resolves.toMatchObject({ success: true });
			expect(await lookup()).toMatchObject({ allowed: false, evidence });
			expect(ids(await app.read(id)).sort()).toEqual(original);
		}
		await expect(send(7, [mic('supported', 'supported')])).resolves.toMatchObject({ success: true });
		await expect(send(6, [mic('unsupported')])).resolves.toMatchObject({ success: false });
		await expect(send(7, [])).resolves.toMatchObject({ success: false });
		await expect(send(8, [mic('unknown')], { extra: true })).resolves.toMatchObject({ success: false });
		expect(await lookup()).toMatchObject({ allowed: true, sequence: 7 });
		expect(ids(await app.read(id)).sort()).toEqual(original);
		expect((await app.read(id)).channels.find((c) => c.id === input.id).properties[0].permissions).toEqual(['rw']);
		const deleted = jest.fn();
		app.events.on(EventType.CHANNEL_PROPERTY_DELETED, deleted);
		await expect(send(8, [{ category: 'microphone', removed: true }])).resolves.toMatchObject({ success: true });
		expect(await lookup()).toMatchObject({ allowed: false, removed: true });
		expect(deleted).toHaveBeenCalledWith(expect.objectContaining({ id: input.properties[0].id }));
		expect((await app.read(id)).channels).toHaveLength(2);
	});

	it('bounds the retained inventory across partial enumerations and invalidates grants during a burst', async () => {
		await app.lifecycle.start();
		const id = (await app.pair()).display.id;
		const { send } = await connect(id);
		const button = (identifier: string) => ({
			category: 'button',
			identifier,
			properties: [{ category: 'event', event: 'supported', values: ['press'] }],
		});
		const keys = Array.from({ length: 32 }, (_, i) => button('key' + i));
		await expect(send(1, keys, { complete: false })).resolves.toMatchObject({ success: true });
		await expect(send(2, [button('overflow')], { complete: false })).resolves.toMatchObject({ success: false });
		expect((await app.read(id)).channels).toHaveLength(33);
		await expect(
			send(3, [{ category: 'button', identifier: 'key0', removed: true }, proximity]),
		).resolves.toMatchObject({ success: true });
		const check = () => app.capabilities.lookup(id, 'proximity', PropertyCategory.DETECTED, 'read');
		expect(await check()).toMatchObject({ allowed: true });
		const burst = await Promise.all([send(4, [proximity]), send(5, [proximity]), send(6, [])]);
		expect(burst.map((result) => result.success)).toEqual([false, false, false]);
		expect(await check()).toMatchObject({ allowed: false });
		await expect(send(7, [proximity])).resolves.toMatchObject({ success: true });
		expect(await check()).toMatchObject({ allowed: true });
	});

	it.each(['current', 'replaced', 'stopped'])('drains a capability backlog once for a %s session', async (state) => {
		await app.lifecycle.start();
		const id = (await app.pair()).display.id;
		const { send } = await connect(id);
		app.sendToRoom.mockClear();

		// Hold the structure lock across the initial probe and all three retries.
		let release: () => void;
		const paused = new Promise<void>((resolve) => {
			release = resolve;
		});
		const holder = app.lock.runExclusive(() => paused);
		let stopping: Promise<void> | undefined;
		const first = send(1, [proximity]);
		const second = send(2, [proximity]);
		try {
			for (const sequence of [3, 4]) {
				await expect(send(sequence, [])).resolves.toMatchObject({
					success: false,
					reason: 'Display capability refresh busy',
				});
			}
			expect(app.sendToRoom).not.toHaveBeenCalled();
			if (state === 'replaced') app.connections.transition(id, 'socket-b', DisplayState.CONNECTED);
			if (state === 'stopped') stopping = app.lifecycle.stop();
		} finally {
			release();
			await Promise.all([holder, stopping]);
		}
		await expect(first).resolves.toMatchObject({ success: false });
		await expect(second).resolves.toMatchObject({ success: false });
		expect(await app.capabilities.lookup(id, 'proximity', PropertyCategory.DETECTED, 'read')).toBeNull();
		if (state !== 'current') {
			expect(app.sendToRoom).not.toHaveBeenCalled();
			return;
		}
		expect(app.sendToRoom).toHaveBeenCalledTimes(1);
		expect(app.sendToRoom).toHaveBeenCalledWith('socket-a', 'DisplaysModule.DisplayCapabilities.Refresh', {
			version: 1,
		});
		await expect(send(5, [proximity])).resolves.toMatchObject({ success: true });
		expect(app.sendToRoom).toHaveBeenCalledTimes(1);
	});

	it('rejects superseded transactions before commit and clears grants across reconnect and plugin restart', async () => {
		await app.lifecycle.start();
		const id = (await app.pair()).display.id;
		const { send } = await connect(id);
		const lookup = () => app.capabilities.lookup(id, 'proximity', PropertyCategory.DETECTED, 'read');
		const create = app.properties.create.bind(app.properties) as typeof app.properties.create;
		// A second socket callback must not inherit the first transaction's AsyncLocalStorage lease.
		const incoming = AsyncLocalStorage.snapshot();
		let newer: ReturnType<typeof send>;
		jest.spyOn(app.properties, 'create').mockImplementationOnce(async (...args) => {
			const result = await create(...args);
			newer = incoming(() => send(2, [proximity]));
			return result;
		});
		await expect(send(1, [mic('supported')])).resolves.toMatchObject({ success: false });
		await expect(newer).resolves.toMatchObject({ success: true });
		expect((await app.read(id)).channels).toHaveLength(2);
		expect(await lookup()).toMatchObject({ allowed: true, sequence: 2 });
		jest.spyOn(app.properties, 'create').mockImplementationOnce(async (...args) => {
			const result = await create(...args);
			app.connections.transition(id, 'socket-b', DisplayState.CONNECTED);
			return result;
		});
		await expect(send(3, [mic('supported')])).resolves.toMatchObject({ success: false });
		expect(await lookup()).toBeNull();
		await expect(send(4, [mic('supported')])).resolves.toMatchObject({ success: false });
		expect((await app.read(id)).channels).toHaveLength(2);
		const next = await connect(id, 'socket-b');
		await expect(next.send(1, [proximity])).resolves.toMatchObject({ success: true });
		expect(await lookup()).toMatchObject({ allowed: true, sequence: 1, socketId: 'socket-b' });
		await app.lifecycle.stop();
		await app.lifecycle.start();
		expect(app.sendToRoom).toHaveBeenCalledWith('socket-b', 'DisplaysModule.DisplayCapabilities.Refresh', {
			version: 1,
		});
		expect(await lookup()).toBeNull();
		await expect(next.send(2, [proximity])).resolves.toMatchObject({ success: true });
		await app.ws.handleClientDisconnected(next.peer);
		expect(await lookup()).toBeNull();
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
		await expect(app.spaces.bulkAssign(otherRoom.id, { displayIds: [a.id] })).resolves.toEqual({
			devicesAssigned: 0,
			displaysAssigned: 1,
		});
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

	it('mirrors placement while stopped without creating devices or bringing them online', async () => {
		const hall = await app.db.manager.save(RoomSpaceEntity, { name: 'Hall' });
		const kitchen = await app.db.manager.save(RoomSpaceEntity, { name: 'Kitchen' });
		await app.lifecycle.start();
		const { display } = await app.pair();
		await app.ws.handleClientConnected(socket(display.id, 'connected'));
		const original = await app.read(display.id);
		await app.lifecycle.stop();
		const other = (await app.pair('aa:bb:cc:dd:ee:02')).display;
		const connectivity = jest.spyOn(app.connectivity, 'trySetConnectionState');

		await app.spaces.bulkAssign(hall.id, { displayIds: [display.id, other.id] });
		expect(await app.read(display.id)).toMatchObject({ roomId: hall.id, status: { online: false } });
		await app.spaces.unassignDisplays([display.id]);
		expect((await app.read(display.id)).roomId).toBeNull();
		await app.displays.update(display.id, { name: 'Moved', space_id: kitchen.id });
		const moved = await app.read(display.id);
		expect(moved).toMatchObject({ name: 'Moved', roomId: kitchen.id, status: { online: false } });
		expect(ids(moved)).toEqual(ids(original));
		expect(await app.db.manager.count(DisplayDeviceEntity)).toBe(1);
		expect(connectivity).not.toHaveBeenCalled();

		await app.lifecycle.start();
		expect(await app.read(other.id)).toMatchObject({ roomId: hall.id, status: { online: false } });
		expect(await app.read(display.id)).toMatchObject({ id: original.id, roomId: kitchen.id, status: { online: true } });
	});

	it('repairs a committed name and room on an identical retry without another display update', async () => {
		await app.lifecycle.start();
		const { display } = await app.pair();
		const room = await app.db.manager.save(RoomSpaceEntity, { name: 'Hall' });
		const update = { name: 'Door', space_id: room.id };
		const changed = jest.spyOn(app.repo, 'update');
		jest.spyOn(app.lifecycle, 'reconcile').mockRejectedValueOnce(new Error('interrupted'));

		await expect(app.displays.update(display.id, update)).rejects.toThrow('interrupted');
		expect((await app.read(display.id)).roomId).toBeNull();
		await app.displays.update(display.id, update);
		expect(await app.read(display.id)).toMatchObject({ name: 'Door', roomId: room.id });
		expect(changed).toHaveBeenCalledTimes(1);
	});

	it('rolls back a mixed assignment and unassignment when the last managed device cannot move', async () => {
		await app.lifecycle.start();
		const first = (await app.pair()).display.id;
		const last = (await app.pair('aa:bb:cc:dd:ee:02')).display.id;
		const host = await app.db.manager.save(ReTerminalDeviceEntity, {
			name: 'Host',
			category: DeviceCategory.TERMINAL,
			identifier: 'local',
		});
		const room = await app.db.manager.save(RoomSpaceEntity, { name: 'Hall' });
		const displayIds = [first, first, last];
		const assign = () => app.spaces.bulkAssign(room.id, { deviceIds: [host.id], displayIds });
		const check = async (roomId: string | null) => {
			for (const id of [first, last]) {
				expect((await app.displays.getOneOrThrow(id)).spaceId).toBe(roomId);
				expect((await app.read(id)).roomId).toBe(roomId);
			}
		};
		const changed = jest.fn();
		app.events.on(EventType.DEVICE_UPDATED, changed);
		const block = () =>
			app.db.query(
				`CREATE TRIGGER fail_room BEFORE UPDATE OF roomId ON devices_module_devices
				 WHEN OLD.identifier = '${last}' BEGIN SELECT RAISE(ABORT,'room failure'); END`,
			);
		await block();
		await expect(assign()).rejects.toThrow(/room failure/);
		await check(null);
		expect((await app.db.manager.findOneByOrFail(ReTerminalDeviceEntity, { id: host.id })).roomId).toBeNull();
		expect(changed).not.toHaveBeenCalled();
		await app.db.query('DROP TRIGGER fail_room');
		await expect(assign()).resolves.toEqual({ devicesAssigned: 1, displaysAssigned: 2 });
		await check(room.id);
		expect(changed).toHaveBeenCalledTimes(3);

		await block();
		await expect(app.spaces.unassignDisplays(displayIds)).rejects.toThrow(/room failure/);
		await check(room.id);
		expect(changed).toHaveBeenCalledTimes(3);
		await app.db.query('DROP TRIGGER fail_room');
		await expect(app.spaces.unassignDisplays(displayIds)).resolves.toBe(2);
		await check(null);
		expect(changed).toHaveBeenCalledTimes(5);
	});

	it('commits space type and managed rooms together, even with the plugin stopped', async () => {
		await app.lifecycle.start();
		const { display } = await app.pair();
		const room = await app.db.manager.save(RoomSpaceEntity, { name: 'Hall' });
		await app.spaces.bulkAssign(room.id, { displayIds: [display.id] });
		const device = await app.read(display.id);
		const spaces = jest.fn();
		const devices = jest.fn();
		app.events.on(SpacesEvent.SPACE_UPDATED, spaces);
		app.events.on(EventType.DEVICE_UPDATED, devices);
		const zone = { type: SpaceType.ZONE, category: SpaceZoneCategory.FLOOR_FIRST };
		await app.db.query(`CREATE TRIGGER reject_move BEFORE UPDATE OF roomId ON devices_module_devices
			WHEN OLD.id = '${device.id}' BEGIN SELECT RAISE(ABORT,'room failure'); END`);
		await expect(app.spaces.update(room.id, zone)).rejects.toThrow(/room failure/);
		expect((await app.spaces.getOneOrThrow(room.id)).type).toBe(SpaceType.ROOM);
		expect((await app.read(display.id)).roomId).toBe(room.id);
		expect(spaces).not.toHaveBeenCalled();
		expect(devices).not.toHaveBeenCalled();
		await app.db.query('DROP TRIGGER reject_move');
		await app.spaces.update(room.id, zone);
		expect((await app.read(display.id)).roomId).toBeNull();
		await app.lifecycle.stop();
		const restored = { type: SpaceType.ROOM, category: SpaceRoomCategory.OFFICE };
		await app.spaces.update(room.id, restored);
		expect(await app.read(display.id)).toMatchObject({ id: device.id, roomId: room.id, status: { online: false } });
		expect(spaces).toHaveBeenCalledTimes(2);
		expect(devices).toHaveBeenCalledTimes(2);
	});

	it('backs off after a failed registration scan and provisions from a fresh scan', async () => {
		const { display } = await app.pair();
		jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask', 'performance'] });
		const query = app.db.createQueryBuilder(DisplayEntity, 'display');
		const scan = jest
			.spyOn(query, 'getMany')
			.mockRejectedValueOnce(new Error('database busy'))
			.mockRejectedValueOnce(new Error('database busy'))
			.mockResolvedValueOnce([display]);
		jest
			.spyOn(app.db, 'createQueryBuilder')
			.mockReturnValueOnce(query)
			.mockReturnValueOnce(query)
			.mockReturnValueOnce(query);
		const reconcile = jest.spyOn(app.lifecycle, 'reconcile');

		await app.lifecycle.start();
		await jest.advanceTimersByTimeAsync(999);
		expect(scan).toHaveBeenCalledTimes(1);
		await jest.advanceTimersByTimeAsync(2000);
		expect(scan).toHaveBeenCalledTimes(2);
		expect(reconcile).not.toHaveBeenCalled();
		await jest.advanceTimersByTimeAsync(1);
		expect(reconcile).toHaveBeenCalledWith(display.id);
		await reconcile.mock.results[0].value;
		expect((await app.read(display.id)).identifier).toBe(display.id);
		expect(app.lifecycle.getState()).toBe('started');
		await jest.advanceTimersByTimeAsync(60000);
		expect(reconcile).toHaveBeenCalledTimes(1);
	});

	it.each(['stop', 'destroy'])('caps retries of a failed registration scan and cancels them on %s', async (action) => {
		await app.pair();
		jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask', 'performance'] });
		const queries = jest.spyOn(app.db, 'createQueryBuilder').mockImplementation(() => {
			throw new Error('registration query failed');
		});
		await app.lifecycle.start();
		// 0, 1, 3, 7, 15, 31 and 61 seconds. The next interval cannot exceed 30 seconds.
		await jest.advanceTimersByTimeAsync(60999);
		expect(queries).toHaveBeenCalledTimes(6);
		await jest.advanceTimersByTimeAsync(1);
		expect(queries).toHaveBeenCalledTimes(7);
		queries.mockRestore();
		if (action === 'stop') await app.lifecycle.stop();
		else app.lifecycle.onModuleDestroy();
		const obsolete = jest.spyOn(app.db, 'createQueryBuilder');
		await jest.advanceTimersByTimeAsync(60000);
		expect(obsolete).not.toHaveBeenCalled();
	});

	it('continues startup and retries only the registration that failed to reconcile', async () => {
		const paired = [await app.pair(), await app.pair('aa:bb:cc:dd:ee:02')];
		jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask', 'performance'] });
		const refresh = jest.spyOn(app.lifecycle, 'requestCapabilityRefresh');
		const reconcile = jest.spyOn(app.lifecycle, 'reconcile').mockRejectedValueOnce(new Error('database busy'));
		await app.lifecycle.start();
		expect(app.lifecycle.getState()).toBe('started');
		expect(reconcile).toHaveBeenCalledTimes(2);
		const [[failed], [other]] = reconcile.mock.calls;
		expect([failed, other].sort()).toEqual(paired.map(({ display }) => display.id).sort());
		expect((await app.read(other)).identifier).toBe(other);
		await jest.advanceTimersByTimeAsync(1000);
		expect(reconcile).toHaveBeenLastCalledWith(failed);
		await reconcile.mock.results[2].value;
		expect((await app.read(failed)).identifier).toBe(failed);
		expect(refresh.mock.calls).toEqual([[other], [failed]]);
		await jest.advanceTimersByTimeAsync(60000);
		expect(reconcile).toHaveBeenCalledTimes(3);
	});

	it('preserves a startup capability refresh across a pending assignment retry and further failures', async () => {
		await app.lifecycle.start();
		const { display } = await app.pair();
		await app.ws.handleClientConnected(socket(display.id, 'connected'));
		await app.lifecycle.stop();
		const room = await app.db.manager.save(RoomSpaceEntity, { name: 'Hall' });
		jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask', 'performance'] });
		app.sendToRoom.mockClear();
		const reconcile = jest
			.spyOn(app.lifecycle, 'reconcile')
			.mockImplementationOnce(async () => {
				jest.spyOn(app.connectivity, 'trySetConnectionState').mockResolvedValueOnce(false).mockResolvedValueOnce(false);
				await app.spaces.bulkAssign(room.id, { displayIds: [display.id] });
				await jest.advanceTimersByTimeAsync(500);
				throw new Error('startup failed');
			})
			.mockRejectedValueOnce(new Error('still busy'));
		await app.lifecycle.start();
		await jest.advanceTimersByTimeAsync(500);
		// The existing timer still fires one second after the assignment failure.
		expect(reconcile).toHaveBeenCalledTimes(2);
		expect(app.sendToRoom).not.toHaveBeenCalled();
		await jest.advanceTimersByTimeAsync(2000);
		expect(reconcile).toHaveBeenCalledTimes(3);
		await reconcile.mock.results[2].value;
		expect(app.sendToRoom).toHaveBeenCalledWith('connected', 'DisplaysModule.DisplayCapabilities.Refresh', {
			version: 1,
		});
		await jest.advanceTimersByTimeAsync(60000);
		expect(reconcile).toHaveBeenCalledTimes(3);
		expect(app.sendToRoom).toHaveBeenCalledTimes(1);
	});

	it('finishes every placement and later connectivity refresh despite a failed post-commit refresh', async () => {
		await app.lifecycle.start();
		const first = (await app.pair()).display.id;
		const last = (await app.pair('aa:bb:cc:dd:ee:02')).display.id;
		const room = await app.db.manager.save(RoomSpaceEntity, { name: 'Hall' });
		jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask', 'performance'] });
		const retry = jest.spyOn(app.lifecycle, 'reconcile');
		const refresh = jest
			.spyOn(app.connectivity, 'trySetConnectionState')
			.mockResolvedValueOnce(false)
			.mockResolvedValueOnce(false);
		await expect(app.spaces.bulkAssign(room.id, { displayIds: [first, last] })).resolves.toMatchObject({
			displaysAssigned: 2,
		});
		const a = await app.read(first);
		const b = await app.read(last);
		expect(refresh.mock.calls.map(([id]) => id)).toEqual([a.id, a.id, b.id]);
		expect([a.roomId, b.roomId]).toEqual([room.id, room.id]);
		await jest.advanceTimersByTimeAsync(1000);
		expect(retry).toHaveBeenCalledWith(first);
		await retry.mock.results[0].value;
		expect(refresh.mock.calls.map(([id]) => id)).toEqual([a.id, a.id, b.id, a.id]);
		await jest.advanceTimersByTimeAsync(30000);
		expect(retry).toHaveBeenCalledTimes(1);
	});

	it('backs off after failed assignment recovery and cancels pending work when disabled', async () => {
		await app.lifecycle.start();
		const { display } = await app.pair();
		const room = await app.db.manager.save(RoomSpaceEntity, { name: 'Hall' });
		jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask', 'performance'] });
		const retry = jest.spyOn(app.lifecycle, 'reconcile').mockRejectedValue(new Error('database busy'));
		jest.spyOn(app.connectivity, 'trySetConnectionState').mockResolvedValueOnce(false).mockResolvedValueOnce(false);
		await app.spaces.bulkAssign(room.id, { displayIds: [display.id] });
		await jest.advanceTimersByTimeAsync(2999);
		expect(retry).toHaveBeenCalledTimes(1);
		await jest.advanceTimersByTimeAsync(1);
		expect(retry).toHaveBeenCalledTimes(2);
		await app.lifecycle.stop();
		await jest.advanceTimersByTimeAsync(60000);
		expect(retry).toHaveBeenCalledTimes(2);
	});

	it.each([false, true])(
		'a late startup failure cannot overwrite stop or a new start (restart %s)',
		async (restart) => {
			await app.pair();
			let entered: () => void;
			let reject: (error: Error) => void;
			const started = new Promise<void>((resolve) => {
				entered = resolve;
			});
			const held = new Promise<void>((_, fail) => {
				reject = fail;
			});
			jest.spyOn(app.lifecycle, 'reconcile').mockImplementationOnce(() => {
				entered();
				return held;
			});
			const obsolete = app.lifecycle.start();
			await started;
			await app.lifecycle.stop();
			const current = restart ? app.lifecycle.start() : undefined;
			reject(new Error('old startup failed'));
			await expect(obsolete).rejects.toThrow('old startup failed');
			await current;
			expect(app.lifecycle.getState()).toBe(restart ? 'started' : 'stopped');
		},
	);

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

	it('keeps a display and its device online until the final socket closes even during pending lookups', async () => {
		await app.lifecycle.start();
		const { display } = await app.pair();
		const old = socket(display.id, 'old');
		const next = socket(display.id, 'new');
		await Promise.all([
			app.ws.handleClientConnected(old),
			app.ws.handleClientConnected(next),
			app.ws.handleClientDisconnected(next),
		]);
		await app.ws.handleClientLost(next);
		expect((await app.displays.getOneOrThrow(display.id)).online).toBe(true);
		expect((await app.read(display.id)).status.online).toBe(true);
		await app.ws.handleClientLost(old);
		expect((await app.displays.getOneOrThrow(display.id)).online).toBe(false);
		expect((await app.read(display.id)).status).toMatchObject({ online: false, status: ConnectionState.LOST });
	});

	it.each([false, true])('recovers a failed offline sweep only while disabled (restart %s)', async (restart) => {
		await app.lifecycle.start();
		const { display } = await app.pair();
		await app.ws.handleClientConnected(socket(display.id, 'up'));
		const device = await app.read(display.id);
		await app.close();
		app = await setup(file);
		jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask', 'performance'] });
		const refresh = jest
			.spyOn(app.connectivity, 'trySetConnectionState')
			.mockResolvedValueOnce(false)
			.mockResolvedValueOnce(false);
		await app.lifecycle.onApplicationBootstrap();
		expect(app.lifecycle.getState()).toBe('error');
		expect(refresh).toHaveBeenCalledTimes(2);
		if (restart) {
			await app.lifecycle.start();
			await app.ws.handleClientConnected(socket(display.id, 'new'));
			refresh.mockClear();
			await jest.advanceTimersByTimeAsync(60000);
			expect(refresh).not.toHaveBeenCalled();
			expect((await app.read(display.id)).status.online).toBe(true);
			expect(app.lifecycle.getState()).toBe('started');
		} else {
			const query = app.db.createQueryBuilder(DisplayDeviceEntity, 'device');
			jest.spyOn(query, 'getMany').mockResolvedValueOnce([device]);
			jest.spyOn(app.db, 'createQueryBuilder').mockReturnValueOnce(query);
			await jest.advanceTimersByTimeAsync(1000);
			expect(refresh).toHaveBeenCalledTimes(3);
			await refresh.mock.results[2].value;
			await jest.advanceTimersByTimeAsync(60000);
			expect(refresh).toHaveBeenCalledTimes(3);
			expect(app.lifecycle.getState()).toBe('stopped');
			expect((await app.read(display.id)).status.online).toBe(false);
		}
	});

	it.each([true, false])('finishes the service manager stop during teardown (stop first %s)', async (stopFirst) => {
		await app.lifecycle.start();
		const { display } = await app.pair();
		await app.ws.handleClientConnected(socket(display.id, 'up'));
		expect((await app.read(display.id)).status.online).toBe(true);
		const stopping = stopFirst ? app.lifecycle.stop() : undefined;
		app.lifecycle.onModuleDestroy();
		await (stopping ?? app.lifecycle.stop());
		expect(app.lifecycle.getState()).toBe('stopped');
		expect((await app.read(display.id)).status.online).toBe(false);
	});

	it('retries offline writes, attempts every device, and leaves a failed stop recoverable', async () => {
		await app.lifecycle.start();
		const a = (await app.pair()).display.id;
		const b = (await app.pair('aa:bb:cc:dd:ee:02')).display.id;
		await app.ws.handleClientConnected(socket(a, 'a'));
		await app.ws.handleClientConnected(socket(b, 'b'));
		const refresh = jest
			.spyOn(app.connectivity, 'trySetConnectionState')
			.mockResolvedValueOnce(false)
			.mockResolvedValueOnce(false);
		await expect(app.lifecycle.stop()).rejects.toThrow(/offline/);
		expect(app.lifecycle.getState()).toBe('error');
		expect(new Set(refresh.mock.calls.map(([id]) => id)).size).toBe(2);
		expect([(await app.read(a)).status.online, (await app.read(b)).status.online].sort()).toEqual([false, true]);
		await app.lifecycle.stop();
		expect(app.lifecycle.getState()).toBe('stopped');
		expect([(await app.read(a)).status.online, (await app.read(b)).status.online]).toEqual([false, false]);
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
		const refresh = jest.spyOn(app.connectivity, 'trySetConnectionState').mockResolvedValueOnce(false);
		await app.lifecycle.onApplicationBootstrap();
		expect(refresh).toHaveBeenCalledTimes(2);
		expect(status(await app.read(display.id))).toBe(ConnectionState.DISCONNECTED);
		await app.lifecycle.start();
		const restored = await app.read(display.id);
		expect(ids(restored)).toEqual(ids(original));
		expect(restored.status.online).toBe(false);
	});

	it('checks the stored device and channel owners even when the child belongs to another integration', async () => {
		const type = DEVICES_RETERMINAL_TYPE;
		app.channelMapper.registerMapping({
			type,
			class: ReTerminalChannelEntity,
			createDto: CreateChannelDto,
			updateDto: UpdateChannelDto,
		});
		app.propertyMapper.registerMapping({
			type,
			class: ReTerminalChannelPropertyEntity,
			createDto: CreateChannelPropertyDto,
			updateDto: UpdateChannelPropertyDto,
		});
		await app.lifecycle.start();
		const device = await app.read((await app.pair()).display.id);
		const channel = { type, name: 'Other', category: ChannelCategory.GENERIC };
		const property = {
			type,
			category: PropertyCategory.GENERIC,
			permissions: [PermissionType.READ_ONLY],
			data_type: DataTypeType.STRING,
		};
		await expect(app.channels.create({ ...channel, device: device.id })).rejects.toThrow(DevicesNotAllowedException);
		await expect(app.properties.create(device.channels[0].id, property)).rejects.toThrow(DevicesNotAllowedException);
		expect(ids(await app.read(device.identifier))).toEqual(ids(device));

		// Model an ordinary channel left on a managed device by an earlier release.
		const existing = await app.db.manager.save(ReTerminalChannelEntity, {
			device: device.id,
			name: channel.name,
			category: channel.category,
		});
		await expect(app.properties.create(existing.id, property)).rejects.toThrow(DevicesNotAllowedException);
		const host = await app.db.manager.save(ReTerminalDeviceEntity, {
			name: 'Host',
			category: DeviceCategory.TERMINAL,
			identifier: 'local',
		});
		const ordinary = await app.channels.create({ ...channel, device: host.id });
		await expect(app.properties.create(ordinary.id, property)).resolves.toMatchObject({ type });
	});

	it('finishes history cleanup and deletion events after a post-commit listener throws', async () => {
		await app.lifecycle.start();
		const { display } = await app.pair();
		const clear = jest.spyOn(app.values, 'delete');
		const property = jest.fn();
		const channel = jest.fn();
		const device = jest.fn();
		app.events.on(EventType.CHANNEL_PROPERTY_DELETED, property);
		app.events.once(EventType.CHANNEL_PROPERTY_DELETED, () => {
			throw new Error('failed property listener');
		});
		app.events.on(EventType.CHANNEL_DELETED, channel);
		app.events.on(EventType.DEVICE_DELETED, device);
		app.events.once(EventType.DEVICE_DELETED, () => {
			throw new Error('failed device listener');
		});

		await expect(app.displays.remove(display.id)).resolves.toBeUndefined();
		expect(clear).toHaveBeenCalledTimes(4);
		expect(property).toHaveBeenCalledTimes(4);
		expect(channel).toHaveBeenCalledTimes(1);
		expect(device).toHaveBeenCalledTimes(1);
		expect(await app.repo.count()).toBe(0);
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
