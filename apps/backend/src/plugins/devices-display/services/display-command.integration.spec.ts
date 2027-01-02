import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';

import { EventEmitter2 } from '@nestjs/event-emitter';

import { SqliteDataSource } from '../../../common/database/sqlite-data-source';
import { TokenOwnerType } from '../../../modules/auth/auth.constants';
import { LongLiveTokenEntity } from '../../../modules/auth/entities/auth.entity';
import {
	ChannelCategory,
	ConnectionState,
	DeviceCategory,
	PropertyCategory,
} from '../../../modules/devices/devices.constants';
import { DeviceCommandGraphService } from '../../../modules/devices/services/device-command-graph.service';
import { DeviceStructureLockService } from '../../../modules/devices/services/device-structure-lock.service';
import { PlatformRegistryService } from '../../../modules/devices/services/platform.registry.service';
import {
	PLATFORM_ANSWER_LIMIT_MS,
	PropertyCommandDispatchService,
} from '../../../modules/devices/services/property-command-dispatch.service';
import { SUPERSEDED_COMMAND_REASON } from '../../../modules/devices/services/property-command-order.registry';
import { PropertyCommandWindowService } from '../../../modules/devices/services/property-command-window.service';
import { PropertyCommandService } from '../../../modules/devices/services/property-command.service';
import { PropertyMetadataService } from '../../../modules/devices/services/property-metadata.service';
import { PropertyStateCoordinatorService } from '../../../modules/devices/services/property-state-coordinator.service';
import { PropertyValueSourceRegistryService } from '../../../modules/devices/services/property-value-source.registry.service';
import { PropertyValueService } from '../../../modules/devices/services/property-value.service';
import { ConnectionState as DisplayState, EventType } from '../../../modules/displays/displays.constants';
import { DisplaysValidationException } from '../../../modules/displays/displays.exceptions';
import { DisplayEntity } from '../../../modules/displays/entities/displays.entity';
import { DisplayConnectionStateService } from '../../../modules/displays/services/display-connection-state.service';
import { DisplaysService } from '../../../modules/displays/services/displays.service';
import { IntentsService } from '../../../modules/intents/services/intents.service';
import { UserRole } from '../../../modules/users/users.constants';
import { ClientUserDto } from '../../../modules/websocket/dto/client-user.dto';
import { WebsocketGateway } from '../../../modules/websocket/gateway/websocket.gateway';
import { CommandEventRegistryService } from '../../../modules/websocket/services/command-event-registry.service';
import { EXCHANGE_ROOM } from '../../../modules/websocket/websocket.constants';
import { REPORT_EVENT, parseCapabilityReport } from '../display-capability-report';
import {
	DisplayCommandHeader,
	DisplayCommandStatus,
	EXECUTE_EVENT,
	READY_EVENT,
	RESULT_EVENT,
} from '../display-command';
import {
	DisplayChannelEntity,
	DisplayChannelPropertyEntity,
	DisplayDeviceEntity,
} from '../entities/devices-display.entity';

import { DisplayCapabilitiesService } from './display-capabilities.service';
import { DisplayCommandTransport } from './display-command-transport.service';
import { DisplayCommandPlatform } from './display-command.platform';
import { DisplayHardwareService } from './display-hardware.service';

jest.setTimeout(60000);

const supported = (category: string, extra: object = {}) => ({ category, write: 'supported', ...extra });
const screen = {
	category: 'screen',
	properties: [
		supported('brightness', { brightness: 'backlight' }),
		supported('on'),
		supported('command', { values: ['wake', 'sleep'] }),
		{ category: 'state', read: 'supported', values: ['awake'] },
	],
};
const audio = (category: string) => ({ category, properties: [supported('active'), supported('volume')] });
const channels = [
	screen,
	audio('speaker'),
	audio('microphone'),
	{
		category: 'indicator',
		identifier: 'left',
		properties: [supported('on'), supported('brightness'), supported('color_red', { values: ['blue', 'off'] })],
	},
];

interface Execution extends DisplayCommandHeader {
	command_id: string;
	order: number;
	channel: string;
	property: PropertyCategory;
	value: unknown;
	source: string;
	timeout_ms: number;
	deadline_ms: number;
}

async function until(test: () => boolean) {
	const end = Date.now() + 3000;
	while (!test()) {
		if (Date.now() >= end) throw new Error('Expected command activity did not arrive');
		await delay(5);
	}
}

function setup(db: SqliteDataSource) {
	const events = new EventEmitter2();
	const connections = new DisplayConnectionStateService({} as never);
	const displays = new DisplaysService(db.getRepository(DisplayEntity), null, null, db, events, null, null);
	const platforms = new PlatformRegistryService();
	const registry = new CommandEventRegistryService();
	const gateway = new WebsocketGateway(registry, events, null, null, null, null);
	const messages: { room: string; event: string; payload: Execution }[] = [];
	Object.assign(gateway, {
		server: {
			to: (room: string) => ({
				emit: (_event: string, message: { event: string; payload: Execution }) => messages.push({ room, ...message }),
			}),
		},
	});
	gateway.enable();

	const lock = new DeviceStructureLockService();
	const metadata = new PropertyMetadataService(db);
	const values = { readLatest: () => Promise.resolve(null) } as unknown as PropertyValueService;
	const graphs = new DeviceCommandGraphService(metadata, values, {
		readLatest: () => Promise.resolve({ online: true, status: ConnectionState.CONNECTED, lastChanged: null }),
	} as never);
	const windows = new PropertyCommandWindowService();
	const dispatch = new PropertyCommandDispatchService(
		metadata,
		values,
		null,
		null,
		platforms,
		new PropertyValueSourceRegistryService(),
		lock,
		new PropertyStateCoordinatorService(),
		windows,
	);
	const history = jest.fn();
	const intents = new IntentsService(events, { storeIntentCompletion: history } as never);
	const commands = new PropertyCommandService(graphs, null, metadata, values, platforms, intents, dispatch, windows);
	// Provision the fixture below. Every grant, admission, save and acknowledgement uses the production services.
	const lifecycle = { activeGeneration: 1 };
	const capabilities = new DisplayCapabilitiesService(
		registry,
		connections,
		lifecycle as never,
		db,
		lock,
		null,
		null,
		events,
	);
	capabilities.onModuleInit();
	const transport = new DisplayCommandTransport(registry, connections, capabilities, gateway);
	const platform = new DisplayCommandPlatform(db, displays, commands, platforms, transport);
	platform.onModuleInit();
	const deliveries = () => messages.filter((message) => message.event === EXECUTE_EVENT);
	const next = async (index = 0) => {
		await until(() => deliveries().length > index);
		return deliveries()[index].payload;
	};

	async function panel() {
		const id = randomUUID();
		const device = randomUUID();
		const tokenId = randomUUID();
		const user: ClientUserDto = { type: 'token', id, tokenId, ownerType: TokenOwnerType.DISPLAY, role: UserRole.USER };
		await db.manager.insert(DisplayEntity, {
			id,
			macAddress: id,
			brightness: 45,
			speakerVolume: 39,
			screenLockDuration: 21,
			screenPowerOff: true,
		});
		await db.manager.insert(LongLiveTokenEntity, {
			id: tokenId,
			name: 'test',
			hashedToken: randomUUID(),
			ownerType: TokenOwnerType.DISPLAY,
			tokenOwnerId: id,
			expiresAt: new Date(Date.now() + 60000),
		});
		await db.manager.insert(DisplayDeviceEntity, {
			id: device,
			name: 'test',
			identifier: id,
			category: DeviceCategory.DISPLAY,
		});
		const ids = new Map<string, string>();
		const report = parseCapabilityReport(
			{ version: 1, display_id: id, session_id: 'fixture', sequence: 1, complete: true, channels },
			id,
			'fixture',
		);
		for (const { identifier, category, properties } of report.channels) {
			const channel = randomUUID();
			await db.manager.insert(DisplayChannelEntity, { id: channel, identifier, category, device, name: identifier });
			for (const property of properties) {
				const slot = randomUUID();
				ids.set(identifier + '.' + property.category, slot);
				await db.manager.insert(DisplayChannelPropertyEntity, {
					id: slot,
					channel,
					category: property.category,
					identifier: property.category,
					permissions: [property.mode],
					dataType: property.dataType,
					format: property.format,
					step: property.step,
				});
			}
		}

		const command = (key: string, value: unknown) =>
			commands.executePropertyCommandById(ids.get(key), value, { context: { origin: 'automation' } });
		async function connect(socketId: string, sequence = 1, descriptors: object[] = channels) {
			if (connections.currentSession(id)?.socketId !== socketId)
				connections.transition(id, socketId, DisplayState.CONNECTED);
			const client = { id: socketId, join: jest.fn(), leave: jest.fn() };
			const send = (event: string, payload: object, principal = user) =>
				registry.get(event)[0].handler(principal, payload, client);
			const header = { version: 1, display_id: id, session_id: socketId, capability_sequence: sequence };
			const accepted = await send(REPORT_EVENT, {
				version: 1,
				display_id: id,
				session_id: socketId,
				sequence,
				complete: true,
				channels: descriptors,
			});
			expect(accepted).toMatchObject({ success: true });
			const ready = () => send(READY_EVENT, header);
			const answer = (execution: Execution, status: DisplayCommandStatus = 'applied', extra = {}) =>
				send(RESULT_EVENT, { ...header, command_id: execution.command_id, status, ...extra });
			return { ready, answer, send, header };
		}
		return { id, device, user, ids, command, connect, read: () => displays.getOneOrThrow(id) };
	}

	const ready = async () => {
		const owner = await panel();
		const socket = await owner.connect('current');
		expect(await socket.ready()).toEqual({ success: true });
		await next(4);
		for (const { payload } of deliveries()) expect(await socket.answer(payload)).toEqual({ success: true });
		await until(() => history.mock.calls.length === 5);
		history.mockClear();
		messages.length = 0;
		return { ...owner, ...socket };
	};
	const close = () => {
		platform.onModuleDestroy();
		transport.onModuleDestroy();
		commands.onModuleDestroy();
		dispatch.onModuleDestroy();
		metadata.onModuleDestroy();
	};
	return {
		panel,
		ready,
		displays,
		connections,
		messages,
		deliveries,
		next,
		history,
		commands,
		windows,
		capabilities,
		lifecycle,
		transport,
		metadata,
		dispatch,
		close,
	};
}

describe('Display commands across Displays, Devices, SQLite and two sockets', () => {
	let db: SqliteDataSource;
	let app: ReturnType<typeof setup>;
	beforeAll(async () => {
		db = await new SqliteDataSource({
			type: 'sqlite',
			database: ':memory:',
			entities: [__dirname + '/../../../**/*.entity.ts'],
			migrations: [__dirname + '/../../../migrations/*.ts'],
			migrationsRun: true,
			migrationsTransactionMode: 'each',
		}).initialize();
	});
	beforeEach(() => {
		app = setup(db);
	});
	afterEach(() => {
		jest.restoreAllMocks();
		app?.close();
	});
	afterAll(async () => {
		if (db?.isInitialized) await db.destroy();
	});

	function pauseMetadataRead() {
		let release: () => void;
		const paused = new Promise<void>((resolve) => {
			release = resolve;
		});
		jest.spyOn(app.metadata, 'findOne').mockImplementationOnce(async (id) => {
			await paused;
			return app.metadata.findOne(id);
		});
		return release;
	}

	it('keeps command feedback scoped to one current registration and separate from observations', async () => {
		const panel = await app.ready();
		const peer = await app.panel();
		await peer.connect('other');
		const hardware = new DisplayHardwareService(db, app.capabilities, app.transport, { reading: () => null } as never);
		const brightness = async (id: string) => {
			const snapshot = await hardware.inspect(id);
			return snapshot.functions.find(
				(item) => item.channel === ChannelCategory.SCREEN && item.property === PropertyCategory.BRIGHTNESS,
			);
		};
		const pending = panel.command('screen.brightness', 0);
		const execution = await app.next();
		expect(await brightness(panel.id)).toMatchObject({
			result: 'pending',
			requested: 0,
			permissions: ['wo'],
			value: null,
		});
		expect(await brightness(peer.id)).toMatchObject({ result: null, requested: null, value: null });
		expect(await panel.answer(execution, 'rejected')).toEqual({ success: true });
		await pending;
		expect(await brightness(panel.id)).toMatchObject({ result: 'rejected', requested: 0, value: null });
		const snapshot = await hardware.inspect(panel.id);
		expect(snapshot.ready).toBe(true);
		expect(JSON.stringify(snapshot)).not.toContain(panel.user.tokenId);
		expect(JSON.stringify(snapshot)).not.toContain(execution.command_id);
		expect(JSON.stringify(snapshot)).not.toContain(panel.id);
		expect(await hardware.inspect(randomUUID())).toBeNull();
	});

	it.each(['applied', 'rejected', 'timed_out', 'superseded'] as const)(
		'retains the last %s command across disconnect and negotiation until the next Ready',
		async (status) => {
			const panel = await app.ready();
			const hardware = new DisplayHardwareService(db, app.capabilities, app.transport, {
				reading: () => null,
			} as never);
			const command = panel.command('screen.command', 'wake');
			expect(await panel.answer(await app.next(), status)).toEqual({ success: true });
			await command;
			const inspect = async () => {
				const snapshot = await hardware.inspect(panel.id);
				return {
					ready: snapshot.ready,
					action: snapshot.functions.find((item) => item.property === PropertyCategory.COMMAND),
				};
			};
			const retained = { ready: false, action: { result: status, requested: 'wake', value: null, permissions: [] } };

			app.connections.transition(panel.id, 'current', DisplayState.DISCONNECTED);
			await app.transport.connectionChanged({ user: panel.user } as never);
			expect(await inspect()).toMatchObject(retained);

			const next = await panel.connect('new', 1, []);
			expect(await inspect()).toMatchObject(retained);
			expect(await next.ready()).toEqual({ success: true });
			expect(await inspect()).toMatchObject({ ready: true, action: { result: null, requested: null } });
		},
	);

	it('targets one socket and waits for execution even when the preference was saved', async () => {
		const panel = await app.ready();
		const other = await app.panel();
		const peer = await other.connect('other');
		const pending = panel.command('screen.brightness', 70);
		const execution = await app.next();
		expect(execution).toMatchObject({
			...panel.header,
			channel: 'screen',
			property: 'brightness',
			value: 70,
			source: 'automation',
			timeout_ms: 5000,
		});
		expect(app.deliveries().map(({ room }) => room)).toEqual(['current']);
		expect(
			app.messages.filter(({ event }) => event === String(EventType.DISPLAY_UPDATED)).map(({ room }) => room),
		).toEqual(['current', EXCHANGE_ROOM]);
		expect(await panel.read()).toMatchObject({ brightness: 70 });
		expect(await other.read()).toMatchObject({ brightness: 45 });
		expect(await peer.answer(execution)).toEqual(expect.objectContaining({ success: false }));
		expect(await peer.answer(execution, 'applied', panel.header)).toMatchObject({ success: false });
		expect(await panel.answer(execution, 'applied', { extra: 'unexpected' })).toMatchObject({ success: false });
		expect(await panel.answer(execution, 'applied', { capability_sequence: 2 })).toMatchObject({ success: false });
		expect(app.history).not.toHaveBeenCalled();
		expect(await panel.answer(execution)).toEqual({ success: true });
		expect(await pending).toMatchObject({ success: true });
		expect(await panel.answer(execution, 'rejected')).toMatchObject({ success: false });
		expect(app.deliveries()).toHaveLength(1);
	});

	it('persists a mixed Displays edit once and reports independent terminal outcomes without inventing readback', async () => {
		const panel = await app.ready();
		await db.manager.update(DisplayEntity, panel.id, { speaker: true });
		const save = jest.spyOn(app.displays, 'updateFromCommand');
		const updates = await app.displays.update(panel.id, { speaker: false, speaker_volume: 25, dark_mode: true });
		expect(updates).toMatchObject({ speaker: false, speakerVolume: 25, darkMode: true });
		const mute = await app.next();
		const volume = await app.next(1);
		expect(save).not.toHaveBeenCalled();
		expect(
			app.messages.filter(({ event, room }) => event === String(EventType.DISPLAY_UPDATED) && room === EXCHANGE_ROOM),
		).toHaveLength(1);
		expect(mute).toMatchObject({ channel: 'speaker', property: 'active', value: false, source: 'admin' });
		expect(volume).toMatchObject({ channel: 'speaker', property: 'volume', value: 25, source: 'admin' });
		expect(mute.order).toBeLessThan(volume.order);
		expect(await panel.answer(volume, 'unconfirmed')).toEqual({ success: true });
		expect(await panel.answer(mute)).toEqual({ success: true });
		await until(() => app.history.mock.calls.length === 1);
		expect(app.history).toHaveBeenCalledWith(
			expect.objectContaining({
				context: { origin: 'admin', displayId: panel.id },
				results: [
					expect.objectContaining({ status: 'success' }),
					expect.objectContaining({ status: 'failed', error: 'Display command unconfirmed' }),
				],
			}),
		);
		expect(app.deliveries()).toHaveLength(2);
		const slot = await app.metadata.findOne(panel.ids.get('speaker.volume'));
		expect(
			await app.commands.usesAuthoritativePropertyReadback(
				slot.channel instanceof DisplayChannelEntity ? slot.channel.device : '',
				slot,
			),
		).toBe(true);
		expect(slot.value ?? null).toBeNull();
	});

	it('prevents an old failure from undoing a newer admin slider change and keeps command ordering', async () => {
		const panel = await app.ready();
		const older = panel.command('speaker.volume', 8);
		const first = await app.next();
		await app.displays.update(panel.id, { speaker_volume: 79 });
		const second = await app.next(1);
		expect(second.order).toBeGreaterThan(first.order);
		expect(second.command_id).not.toEqual(first.command_id);
		expect(await older).toMatchObject({ success: false, reason: SUPERSEDED_COMMAND_REASON });
		expect(await panel.answer(second)).toEqual({ success: true });
		expect(await panel.answer(first, 'rejected')).toMatchObject({ success: false });
		expect(await panel.read()).toMatchObject({ speakerVolume: 79, speaker: false });
		expect(app.deliveries()).toHaveLength(2);
	});

	it('does not let a delayed metadata read commit behind a newer edit', async () => {
		const panel = await app.ready();
		const release = pauseMetadataRead();
		const older = panel.command('screen.brightness', 11);
		await app.displays.update(panel.id, { brightness: 87 });
		const current = await app.next();
		release();
		expect(await older).toMatchObject({ success: false, reason: SUPERSEDED_COMMAND_REASON });
		expect(await panel.answer(current)).toEqual({ success: true });
		expect(await panel.read()).toMatchObject({ brightness: 87 });
		expect(app.deliveries()).toHaveLength(1);
	});

	it('keeps the higher client sequence when that request arrived first but preparation ran late', async () => {
		const panel = await app.ready();
		const session = randomUUID();
		const release = pauseMetadataRead();
		const change = (sequence: number, value: number) =>
			app.commands.executePropertyCommandById(panel.ids.get('speaker.volume'), value, {
				order: { session, sequence },
			});
		const newer = change(2, 88);
		const older = change(1, 21);
		const first = await app.next();
		release();
		const second = await app.next(1);
		expect(await older).toMatchObject({ success: false, reason: SUPERSEDED_COMMAND_REASON });
		expect(await panel.answer(first)).toMatchObject({ success: false });
		expect(await panel.answer(second)).toEqual({ success: true });
		expect(await newer).toMatchObject({ success: true });
		expect(await panel.read()).toMatchObject({ speakerVolume: 88 });
	});

	it('checks caller order and correlates each member of a rejected or superseded batch', async () => {
		const panel = await app.ready();
		const session = randomUUID();
		const requestId = randomUUID();
		const targets = [
			{ propertyId: panel.ids.get('speaker.active'), value: true },
			{ propertyId: panel.ids.get('speaker.volume'), value: 49 },
			{ propertyId: panel.ids.get('indicator:left.on'), value: true },
			{ propertyId: panel.ids.get('indicator:left.brightness'), value: 132 },
		];
		const batch = app.commands.executePropertyCommands(targets, { requestId, order: { session, sequence: 2 } });
		await app.next(3);
		const statuses = ['applied', 'rejected', 'superseded', 'timed_out'] as const;
		for (const [index, { payload }] of app.deliveries().entries()) {
			expect(await panel.answer(payload, statuses[index])).toEqual({ success: true });
		}
		expect(await batch).toMatchObject({
			success: false,
			results: [
				{ success: true },
				{ success: false, reason: 'Display command rejected' },
				{ success: false, reason: SUPERSEDED_COMMAND_REASON },
				{ success: false, reason: 'Display command timed out' },
			],
		});
		expect(app.history).toHaveBeenCalledWith(expect.objectContaining({ requestId }));
		// The display provides authoritative readback. Its acknowledgements never seed generic windows.
		for (const { propertyId } of targets) expect(app.windows.get(propertyId)).toBeNull();
		expect(await app.commands.executePropertyCommands(targets, { order: { session, sequence: 1 } })).toMatchObject({
			success: false,
		});
		expect(app.deliveries()).toHaveLength(4);
	});

	it('keeps wake, sleep, direct power and indicator actions out of the stored preferences', async () => {
		const panel = await app.ready();
		const save = jest.spyOn(app.displays, 'updateFromCommand');
		const off = panel.command('screen.on', false);
		const old = await app.next();
		const wake = panel.command('screen.command', 'wake');
		const current = await app.next(1);
		expect(await off).toMatchObject({ success: false, reason: SUPERSEDED_COMMAND_REASON });
		expect(await panel.answer(old)).toMatchObject({ success: false });
		expect(await panel.answer(current)).toEqual({ success: true });
		expect(await wake).toMatchObject({ success: true });
		for (const [key, value] of [
			['screen.command', 'sleep'],
			['indicator:left.on', true],
			['indicator:left.brightness', 255],
			['indicator:left.color_red', 'blue'],
		] as const) {
			const pending = panel.command(key, value);
			const command = await app.next(app.deliveries().length);
			expect(command.channel + '.' + command.property).toBe(key);
			expect(command.value).toBe(value);
			expect(await panel.answer(command)).toEqual({ success: true });
			expect(await pending).toMatchObject({ success: true });
		}
		expect(save).not.toHaveBeenCalled();
		expect(await panel.read()).toMatchObject({ screenLockDuration: 21, brightness: 45, screenPowerOff: true });
	});

	it('refuses invalid types, ranges, narrowed enums and read-only or unsupported targets before saving', async () => {
		const panel = await app.ready();
		for (const [key, value] of [
			['screen.brightness', '45'],
			['speaker.active', 'true'],
			['speaker.volume', 1.1],
			['screen.brightness', NaN],
			['screen.brightness', -1],
			['screen.brightness', 101],
			['screen.state', 'awake'],
			['screen.command', 'reset'],
			['indicator:left.color_red', 'red'],
			['indicator:left.brightness', 256],
		] as const) {
			expect(await panel.command(key, value)).toMatchObject({ success: false });
		}
		await expect(app.displays.update(panel.id, { speaker_volume: -0.1 })).rejects.toThrow(DisplaysValidationException);
		await expect(app.displays.update(panel.id, { brightness: 12, screen_lock_duration: -1 })).rejects.toThrow(
			DisplaysValidationException,
		);
		expect(await panel.read()).toMatchObject({ brightness: 45, speakerVolume: 39 });
		expect(app.deliveries()).toHaveLength(0);
	});

	it('routes a fresh local enable after a cold start even when the saved microphone preference is on', async () => {
		const panel = await app.ready();
		await db.manager.update(DisplayEntity, panel.id, { microphone: true });
		await app.displays.update(panel.id, { microphone: true });
		await app.displays.update(panel.id, { microphone: true, microphone_volume: 50 }, 'panel');
		await app.displays.update(panel.id, { microphone: true }, 'panel');
		const enable = await app.next();
		expect(enable).toMatchObject({ channel: 'microphone', property: 'active', source: 'panel', value: true });
		expect(await panel.answer(enable)).toEqual({ success: true });
		await until(() => app.history.mock.calls.length === 1);
		expect(app.deliveries()).toHaveLength(1);

		const limited = await panel.connect('current', 2, [screen]);
		expect(await limited.ready()).toEqual({ success: true });
		await expect(app.displays.update(panel.id, { microphone: true }, 'panel')).rejects.toThrow(
			DisplaysValidationException,
		);
		expect(await panel.read()).toMatchObject({ microphone: true });
		expect(app.deliveries()).toHaveLength(1);
	});

	it('only permits microphone settings with a live grant and never accepts a forged source or a scene', async () => {
		const panel = await app.ready();
		const mic = panel.ids.get('microphone.active');
		const active = await app.metadata.findOne(mic);
		const channel = active.channel as DisplayChannelEntity;
		const device = channel.device as DisplayDeviceEntity;
		expect(await app.dispatch.dispatchBatch([{ device, channel, property: active, value: true }])).toMatchObject({
			success: false,
		});
		expect(await panel.command('microphone.active', true)).toMatchObject({ success: false });
		expect(
			await app.commands.executePropertyCommandById(panel.ids.get('microphone.volume'), 92, {
				context: { displayId: panel.id, origin: 'admin', extra: { source: 'panel', platformRequest: {} } },
			}),
		).toMatchObject({ success: false });
		expect(app.deliveries()).toHaveLength(0);
		await db.manager.update(DisplayEntity, panel.id, { microphone: true });
		await app.displays.update(panel.id, { microphone: false, microphone_volume: 38 }, 'panel');
		const mute = await app.next();
		const gain = await app.next(1);
		expect(mute).toMatchObject({ channel: 'microphone', property: 'active', source: 'panel', value: false });
		expect(gain).toMatchObject({ channel: 'microphone', property: 'volume', source: 'panel', value: 38 });
		expect(await panel.answer(mute)).toEqual({ success: true });
		expect(await panel.answer(gain, 'rejected')).toEqual({ success: true });
		const denied = await panel.connect('current', 2, [
			{
				category: 'microphone',
				properties: [
					{ category: 'active', write: 'permission_denied' },
					{ category: 'volume', write: 'unsupported' },
				],
			},
		]);
		expect(await denied.ready()).toEqual({ success: true });
		await expect(app.displays.update(panel.id, { microphone: true })).rejects.toThrow(DisplaysValidationException);
		await expect(app.displays.update(panel.id, { microphone_volume: 90 })).rejects.toThrow(DisplaysValidationException);
		await app.displays.update(panel.id, { microphone: false, microphone_volume: 38, dark_mode: true });
		expect(await denied.ready()).toEqual({ success: true });
		expect(app.deliveries()).toHaveLength(2);
		expect(await panel.read()).toMatchObject({ microphone: false, microphoneVolume: 38, darkMode: true });
	});

	it('saves settings between capability reports and Ready and reconciles only changed preferences', async () => {
		const panel = await app.ready();
		const refreshed = await panel.connect('current', 2);
		await expect(app.displays.update(panel.id, { microphone: true })).rejects.toThrow(DisplaysValidationException);
		await expect(app.displays.update(panel.id, { microphone_volume: 92 })).rejects.toThrow(DisplaysValidationException);
		await app.displays.update(panel.id, { brightness: 62, dark_mode: true });
		expect(await panel.read()).toMatchObject({ brightness: 62, darkMode: true });
		expect(await panel.command('screen.brightness', 11)).toMatchObject({ success: false });
		expect(app.deliveries()).toHaveLength(0);
		expect(await refreshed.ready()).toEqual({ success: true });
		const sync = await app.next();
		expect(sync).toMatchObject({ capability_sequence: 2, source: 'reconcile', property: 'brightness', value: 62 });
		expect(await refreshed.answer(sync)).toEqual({ success: true });
		expect(app.deliveries()).toHaveLength(1);
	});

	it('routes a committed preference once even when reconciling a simultaneous rename fails', async () => {
		const panel = await app.ready();
		const older = panel.command('screen.brightness', 21);
		const first = await app.next();
		const edit = { name: 'Hall', brightness: 74 };
		jest.spyOn(app.displays, 'reconcileDevice').mockRejectedValueOnce(new Error('rename failed'));
		await expect(app.displays.update(panel.id, edit)).rejects.toThrow('rename failed');
		expect(await panel.read()).toMatchObject(edit);
		const second = await app.next(1);
		expect(second).toMatchObject({ property: 'brightness', value: 74, source: 'admin' });
		expect(await older).toMatchObject({ success: false, reason: SUPERSEDED_COMMAND_REASON });
		expect(await panel.answer(first)).toMatchObject({ success: false });
		expect(await panel.answer(second)).toEqual({ success: true });
		await app.displays.update(panel.id, edit);
		expect(await panel.ready()).toEqual({ success: true });
		expect(app.deliveries()).toHaveLength(2);
	});

	it('keeps the pending command when an unrelated full form repeats the saved preferences', async () => {
		const panel = await app.ready();
		const pending = panel.command('screen.brightness', 73);
		const execution = await app.next();
		const form = { brightness: 73, speaker: false, speaker_volume: 39, microphone: false, microphone_volume: 50 };
		await app.displays.update(panel.id, { ...form, dark_mode: true });
		await app.displays.update(panel.id, form);
		expect(await panel.answer(execution)).toEqual({ success: true });
		expect(await pending).toMatchObject({ success: true });
		expect(await panel.ready()).toEqual({ success: true });
		expect(app.deliveries()).toHaveLength(1);
		expect(await panel.read()).toMatchObject({ brightness: 73, darkMode: true });
	});

	it('saves a full admin form with missing audio grants and executes only supported preferences', async () => {
		const panel = await app.ready();
		const limited = await panel.connect('current', 2, [screen]);
		expect(await limited.ready()).toEqual({ success: true });
		const saved = await app.displays.update(panel.id, {
			brightness: 57,
			speaker: true,
			speaker_volume: 30,
			microphone: false,
			microphone_volume: 50,
			dark_mode: true,
		});
		expect(saved).toMatchObject({
			brightness: 57,
			speaker: true,
			speakerVolume: 30,
			microphone: false,
			microphoneVolume: 50,
			darkMode: true,
		});
		const edit = await app.next();
		expect(edit).toMatchObject({ channel: 'screen', property: 'brightness', value: 57, source: 'admin' });
		expect(await limited.answer(edit)).toEqual({ success: true });
		expect(await panel.command('speaker.volume', 24)).toMatchObject({ success: false });
		expect(await limited.ready()).toEqual({ success: true });
		expect(app.deliveries()).toHaveLength(1);
		expect(await panel.read()).toMatchObject({ speakerVolume: 30 });
	});

	it.each(['rejected', 'timed_out', 'unconfirmed'] as const)(
		'retries a %s newer edit on Ready without resending pending or applied fields',
		async (status) => {
			const panel = await app.ready();
			await app.displays.update(panel.id, { brightness: 67 });
			const edit = await app.next();
			expect(await panel.ready()).toEqual({ success: true });
			expect(app.deliveries()).toHaveLength(1);
			expect(await panel.answer(edit, status)).toEqual({ success: true });
			await until(() => app.history.mock.calls.length === 1);
			await Promise.all([panel.ready(), panel.ready()]);
			const retry = await app.next(1);
			expect(retry).toMatchObject({ property: 'brightness', value: 67, source: 'reconcile' });
			expect(retry.command_id).not.toEqual(edit.command_id);
			expect(await panel.answer(retry)).toEqual({ success: true });
			await until(() => app.history.mock.calls.length === 2);
			expect(await panel.ready()).toEqual({ success: true });
			expect(app.deliveries()).toHaveLength(2);
		},
	);

	it('retries one refused field while another edit in the same form is still pending', async () => {
		const panel = await app.ready();
		await app.displays.update(panel.id, { brightness: 81, speaker_volume: 28 });
		const brightness = await app.next();
		const volume = await app.next(1);
		expect(await panel.answer(brightness, 'rejected')).toEqual({ success: true });
		expect(await panel.ready()).toEqual({ success: true });
		const retry = await app.next(2);
		expect(retry).toMatchObject({ property: 'brightness', value: 81, source: 'reconcile' });
		expect(await panel.answer(volume)).toEqual({ success: true });
		expect(await panel.answer(retry)).toEqual({ success: true });
		await until(() => app.history.mock.calls.length === 2);
		expect(await panel.ready()).toEqual({ success: true });
		expect(app.deliveries()).toHaveLength(3);
	});

	it('keeps only the latest saved edit when a retry races another PATCH', async () => {
		const panel = await app.ready();
		await app.displays.update(panel.id, { brightness: 68 });
		expect(await panel.answer(await app.next(), 'rejected')).toEqual({ success: true });
		await until(() => app.history.mock.calls.length === 1);
		const snapshot = await panel.read();
		let release: () => void;
		const paused = new Promise<void>((resolve) => {
			release = resolve;
		});
		const sync = jest.spyOn(app.displays, 'settingsForSync').mockImplementationOnce(async () => {
			await paused;
			return snapshot;
		});
		const ready = panel.ready();
		await until(() => sync.mock.calls.length === 1);
		await app.displays.update(panel.id, { brightness: 92 });
		const newer = await app.next(1);
		expect(await panel.answer(newer, 'rejected')).toEqual({ success: true });
		await until(() => app.history.mock.calls.length === 2);
		release();
		expect(await ready).toEqual({ success: true });
		expect(await panel.ready()).toEqual({ success: true });
		const retry = await app.next(2);
		expect(retry).toMatchObject({ property: 'brightness', value: 92, source: 'reconcile' });
		expect(await panel.answer(retry)).toEqual({ success: true });
		expect(app.deliveries()).toHaveLength(3);
	});

	it('preserves legacy settings until a current authenticated socket explicitly opts in', async () => {
		const panel = await app.panel();
		const neighbor = await app.panel();
		await neighbor.connect('neighbor');
		const old = await panel.connect('old');
		const socket = await panel.connect('replacement');
		expect(await old.ready()).toMatchObject({ success: false });
		expect(await socket.send(READY_EVENT, socket.header, { ...panel.user, tokenId: randomUUID() })).toMatchObject({
			success: false,
		});
		expect(await socket.send(READY_EVENT, socket.header, { type: 'user', role: UserRole.ADMIN })).toMatchObject({
			success: false,
		});
		expect(await socket.send(READY_EVENT, { ...socket.header, unknown: true })).toMatchObject({ success: false });
		expect(await panel.command('screen.brightness', 52)).toMatchObject({ success: false });
		expect(await app.displays.update(panel.id, { brightness: 34 })).toMatchObject({ brightness: 34 });
		await expect(app.displays.update(panel.id, { speaker_volume: 100.1 })).rejects.toThrow(DisplaysValidationException);
		await expect(app.displays.update(panel.id, { brightness: '12' as never })).rejects.toThrow(
			DisplaysValidationException,
		);
		expect(
			app.messages.filter(({ event }) => event === String(EventType.DISPLAY_UPDATED)).map(({ room }) => room),
		).toEqual(['replacement', EXCHANGE_ROOM]);
		app.messages.length = 0;
		app.connections.transition(panel.id, 'replacement', DisplayState.DISCONNECTED);
		await app.displays.update(panel.id, { brightness: 29 });
		expect(
			app.messages.filter(({ event }) => event === String(EventType.DISPLAY_UPDATED)).map(({ room }) => room),
		).toEqual([EXCHANGE_ROOM]);
		expect(app.deliveries()).toHaveLength(0);
	});

	it('bounds delayed wake by the first Ready clock even on retry, queueing and a wall-clock adjustment', async () => {
		const panel = await app.panel();
		const socket = await panel.connect('timed', 1, [
			{ category: 'screen', properties: [supported('command', { values: ['wake', 'sleep'] })] },
		]);
		let now = 1000;
		jest.spyOn(performance, 'now').mockImplementation(() => now);
		expect(await socket.ready()).toEqual({ success: true });
		now = 9000;
		expect(await socket.ready()).toEqual({ success: true });
		const release = pauseMetadataRead();
		const wake = panel.command('screen.command', 'wake');
		now += 1500;
		release();
		const action = await app.next();
		// 8000 ms since first Ready at admission + 5000 ms, including 1500 ms of preparation.
		expect(action).toMatchObject({ timeout_ms: 3500, deadline_ms: 13000 });
		now = 14000;
		jest.spyOn(Date, 'now').mockReturnValue(Date.now() - 60000);
		expect(await socket.answer(action)).toMatchObject({ success: false });
		expect(await wake).toMatchObject({ success: false, reason: 'Display command timed out' });
		const resume = pauseMetadataRead();
		const sleep = panel.command('screen.command', 'sleep');
		now += 5001;
		resume();
		expect(await sleep).toMatchObject({ success: false, reason: 'Display command timed out' });
		expect(app.deliveries()).toHaveLength(1);
	});

	it('drops expired actions, rejects offline writes and sends only the latest supported settings once after reconnect', async () => {
		const panel = await app.ready();
		const pending = panel.command('screen.command', 'wake');
		const wake = await app.next();
		app.connections.transition(panel.id, 'current', DisplayState.DISCONNECTED);
		await app.transport.connectionChanged({ user: panel.user } as never);
		expect(await pending).toMatchObject({ success: false, reason: 'Display command unconfirmed' });
		const hardware = new DisplayHardwareService(db, app.capabilities, app.transport, { reading: () => null } as never);
		const wakeRequest = async () =>
			(await hardware.inspect(panel.id)).functions.find((item) => item.property === PropertyCategory.COMMAND);
		expect(await wakeRequest()).toMatchObject({ result: 'unconfirmed', requested: 'wake', permissions: [] });
		expect(await panel.command('screen.command', 'sleep')).toMatchObject({ success: false });
		expect(await panel.command('screen.brightness', 94)).toMatchObject({ success: false });
		expect(await panel.read()).toMatchObject({ brightness: 45 });
		await app.displays.update(panel.id, { brightness: 13 });
		const saving = app.displays.update(panel.id, { brightness: 28 });
		const socket = await panel.connect('new', 1, [screen]);
		expect(await socket.ready()).toEqual({ success: true });
		await saving;
		expect(await wakeRequest()).toMatchObject({ result: null, requested: null });
		const sync = await app.next(1);
		expect(sync).toMatchObject({
			session_id: 'new',
			channel: 'screen',
			property: 'brightness',
			value: 28,
			source: 'reconcile',
		});
		expect(await socket.ready()).toEqual({ success: true });
		expect(await panel.answer(wake)).toMatchObject({ success: false });
		expect(await socket.answer(wake)).toMatchObject({ success: false });
		expect(await socket.answer(sync)).toEqual({ success: true });
		expect(app.deliveries()).toHaveLength(2);
	});

	it('normalizes fractional settings from older clients before saving and sending commands', async () => {
		const panel = await app.panel();
		expect(await app.displays.update(panel.id, { name: 'Hall', speaker_volume: 30.5 })).toMatchObject({
			name: 'Hall',
			speakerVolume: 31,
		});
		const socket = await panel.connect('current', 1, [screen, audio('speaker')]);
		expect(await socket.ready()).toEqual({ success: true });
		await app.next(2);
		expect(app.deliveries().map(({ payload }) => payload)).toContainEqual(
			expect.objectContaining({ channel: 'speaker', property: 'volume', value: 31 }),
		);
		for (const { payload } of app.deliveries()) expect(await socket.answer(payload)).toEqual({ success: true });
		expect(await app.displays.update(panel.id, { brightness: 26.4 })).toMatchObject({ brightness: 26 });
		const command = await app.next(3);
		expect(command).toMatchObject({ channel: 'screen', property: 'brightness', value: 26 });
		expect(await socket.answer(command)).toEqual({ success: true });
	});

	it.each(['rejected', 'timed_out', 'unconfirmed'] as const)(
		'retries a %s preference on the same Ready without replaying applied or pending commands',
		async (status) => {
			const panel = await app.panel();
			const socket = await panel.connect('current', 1, [screen, audio('speaker')]);
			expect(await socket.ready()).toEqual({ success: true });
			await app.next(2);
			const [first, second, pending] = app.deliveries().map(({ payload }) => payload);
			expect(await socket.answer(first)).toEqual({ success: true });
			expect(await socket.answer(second, status)).toEqual({ success: true });
			await until(() => app.history.mock.calls.length === 2);
			const acknowledgements = await Promise.all([socket.ready(), socket.ready()]);
			expect(acknowledgements).toEqual([{ success: true }, { success: true }]);
			const retry = await app.next(3);
			expect(retry).toMatchObject({
				channel: second.channel,
				property: second.property,
				value: second.value,
				source: 'reconcile',
			});
			expect(retry.command_id).not.toBe(second.command_id);
			expect(await socket.answer(pending)).toEqual({ success: true });
			expect(await socket.answer(retry)).toEqual({ success: true });
			await until(() => app.history.mock.calls.length === 4);
			expect(await socket.ready()).toEqual({ success: true });
			expect(app.deliveries()).toHaveLength(4);
		},
	);

	it('keeps a newer slider edit in flight when the initial command failed and Ready repeats', async () => {
		const panel = await app.panel();
		const socket = await panel.connect('current', 1, [screen]);
		expect(await socket.ready()).toEqual({ success: true });
		expect(await socket.answer(await app.next(), 'rejected')).toEqual({ success: true });
		await until(() => app.history.mock.calls.length === 1);
		const edit = panel.command('screen.brightness', 85);
		const newer = await app.next(1);
		const submit = jest.spyOn(app.commands, 'executePropertyCommands');
		expect(await socket.ready()).toEqual({ success: true });
		expect(submit).not.toHaveBeenCalled();
		expect(await socket.answer(newer)).toEqual({ success: true });
		expect(await edit).toMatchObject({ success: true });
		expect(await panel.read()).toMatchObject({ brightness: 85 });
		expect(app.deliveries()).toHaveLength(2);
	});

	it('retries Ready on the same socket and report after a disabled display device is enabled', async () => {
		const panel = await app.panel();
		const socket = await panel.connect('current', 1, [screen]);
		await db.manager.update(DisplayDeviceEntity, panel.device, { enabled: false });
		expect(await socket.ready()).toMatchObject({ success: false });
		expect(app.deliveries()).toHaveLength(0);
		await db.manager.update(DisplayDeviceEntity, panel.device, { enabled: true });
		expect(await socket.ready()).toEqual({ success: true });
		const retry = await app.next();
		expect(retry).toMatchObject({ property: 'brightness', value: 45, source: 'reconcile' });
		expect(await socket.answer(retry)).toEqual({ success: true });
		expect(app.deliveries()).toHaveLength(1);
	});

	it('retries a failed submission without requiring another capability report', async () => {
		const panel = await app.panel();
		const socket = await panel.connect('current', 1, [screen]);
		jest.spyOn(app.commands, 'executePropertyCommands').mockRejectedValueOnce(new Error('submission failed'));
		expect(await socket.ready()).toEqual({ success: true });
		expect(await socket.ready()).toEqual({ success: true });
		const retry = await app.next();
		expect(retry).toMatchObject({ property: 'brightness', value: 45, source: 'reconcile' });
		expect(await socket.answer(retry)).toEqual({ success: true });
		expect(app.deliveries()).toHaveLength(1);
	});

	it('does not reapply acknowledged preferences on a refresh or accept replies after the plugin stops', async () => {
		const panel = await app.ready();
		const refreshed = await panel.connect('current', 2);
		expect(await refreshed.ready()).toEqual({ success: true });
		const pending = panel.command('screen.command', 'wake');
		const action = await app.next();
		expect(action).toMatchObject({ capability_sequence: 2, property: 'command', value: 'wake' });
		app.lifecycle.activeGeneration++;
		expect(await refreshed.answer(action)).toMatchObject({ success: false });
		expect(await pending).toMatchObject({ success: false, reason: 'Display command unconfirmed' });
		expect(await panel.command('screen.command', 'sleep')).toMatchObject({ success: false });
		expect(app.deliveries()).toHaveLength(1);
	});

	it('rejects a stale report and checks exact enum support again after asynchronous preparation', async () => {
		const panel = await app.ready();
		const grant = await app.capabilities.lookup(panel.id, 'screen', PropertyCategory.COMMAND, 'write', 'sleep');
		const check = jest
			.spyOn(app.capabilities, 'lookup')
			.mockResolvedValueOnce(grant)
			.mockResolvedValueOnce({ ...grant, allowed: false });
		expect(await panel.command('screen.command', 'sleep')).toMatchObject({ success: false });
		expect(check).toHaveBeenLastCalledWith(panel.id, 'screen', PropertyCategory.COMMAND, 'write', 'sleep');
		check.mockResolvedValueOnce({ ...grant, sequence: 7 });
		expect(await panel.command('screen.command', 'wake')).toMatchObject({ success: false });
		check.mockResolvedValueOnce({ ...grant, socketId: 'stale' });
		expect(await panel.command('screen.command', 'wake')).toMatchObject({ success: false });
		expect(app.deliveries()).toHaveLength(0);
	});

	it('rolls back a preference when the platform answer limit expires before SQLite commits', async () => {
		const panel = await app.ready();
		const property = await app.metadata.findOne(panel.ids.get('screen.brightness'));
		const channel = property.channel as DisplayChannelEntity;
		const device = channel.device as DisplayDeviceEntity;
		let now = performance.now();
		jest.spyOn(performance, 'now').mockImplementation(() => now);
		const observer = {
			afterUpdate: () => {
				now += PLATFORM_ANSWER_LIMIT_MS + 1;
			},
		};
		db.subscribers.push(observer);
		try {
			// A direct Devices dispatch has no intent deadline of its own.
			expect(await app.dispatch.dispatchBatch([{ device, channel, property, value: 31 }])).toMatchObject({
				success: false,
				reason: 'Display command timed out',
			});
		} finally {
			db.subscribers.splice(db.subscribers.indexOf(observer), 1);
		}
		expect(await panel.read()).toMatchObject({ brightness: 45 });
		expect(app.deliveries()).toHaveLength(0);
	});

	it('fences the actual SQLite commit when the session is replaced during persistence', async () => {
		const panel = await app.ready();
		const observer = {
			afterUpdate: () => {
				app.connections.transition(panel.id, 'new', DisplayState.CONNECTED);
			},
		};
		db.subscribers.push(observer);
		try {
			expect(await panel.command('screen.brightness', 31)).toMatchObject({ success: false });
		} finally {
			db.subscribers.splice(db.subscribers.indexOf(observer), 1);
		}
		expect(await panel.read()).toMatchObject({ brightness: 45 });
		expect(app.deliveries()).toHaveLength(0);
	});

	it('invalidates an in-flight reply on a capability refresh and stops revoked credentials', async () => {
		const panel = await app.ready();
		const pending = panel.command('speaker.active', true);
		const first = await app.next();
		const refreshed = await panel.connect('current', 2, []);
		expect(await panel.answer(first)).toMatchObject({ success: false });
		expect(await pending).toMatchObject({ success: false, reason: 'Display command unconfirmed' });
		expect(await panel.ready()).toMatchObject({ success: false });
		expect(await refreshed.ready()).toEqual({ success: true });
		expect(await panel.command('speaker.active', false)).toMatchObject({ success: false });
		expect(app.deliveries()).toHaveLength(1);
		const next = await panel.connect('current', 3, [{ category: 'screen', properties: [supported('on')] }]);
		expect(await next.ready()).toEqual({ success: true });
		const power = panel.command('screen.on', true);
		const second = await app.next(1);
		expect(second.order).toBeGreaterThan(first.order);
		await db.manager.update(LongLiveTokenEntity, panel.user.tokenId, { revoked: true });
		expect(await next.answer(second)).toMatchObject({ success: false });
		expect(await power).toMatchObject({ success: false, reason: 'Display command unconfirmed' });
		expect(await panel.command('screen.on', false)).toMatchObject({ success: false });
		expect(app.deliveries()).toHaveLength(2);
	});

	it('never transfers a delayed older command to a new session, even when the socket ID is reused', async () => {
		const panel = await app.ready();
		const release = pauseMetadataRead();
		const older = panel.command('screen.command', 'wake');
		app.connections.transition(panel.id, 'current', DisplayState.CONNECTED);
		const socket = await panel.connect('current', 1, [
			{ category: 'screen', properties: [supported('command', { values: ['wake', 'sleep'] })] },
		]);
		expect(await socket.ready()).toEqual({ success: true });
		release();
		expect(await older).toMatchObject({ success: false });
		expect(app.deliveries()).toHaveLength(0);
	});

	it('times out a silent socket and ignores late success without changing the saved preference', async () => {
		const panel = await app.ready();
		const pending = panel.command('speaker.volume', 16);
		const sent = await app.next();
		expect(await pending).toMatchObject({ success: false, reason: 'Display command timed out' });
		expect(await panel.answer(sent)).toMatchObject({ success: false });
		expect(await panel.read()).toMatchObject({ speakerVolume: 16 });
		expect(await panel.ready()).toEqual({ success: true });
		const retry = await app.next(1);
		expect(retry).toMatchObject({ source: 'reconcile', channel: 'speaker', property: 'volume', value: 16 });
		expect(await panel.answer(retry)).toEqual({ success: true });
		expect(app.deliveries()).toHaveLength(2);
	});
});
