/* eslint-disable @typescript-eslint/require-await -- Async storage/provider fixtures implement real interfaces. */
import { EventEmitter } from 'node:events';
import { ShellyPlus2Pm } from 'shellies-ds9';
import { v4 as uuid } from 'uuid';
import WebSocket from 'ws';

import { Characteristic, HAPStatus, Service } from '@homebridge/hap-nodejs';
import { EventEmitter2 } from '@nestjs/event-emitter';

import { SqliteDataSource } from '../../../common/database/sqlite-data-source';
import { AddShellyCoverRecoveries1000000000042 } from '../../../migrations/1000000000042-AddShellyCoverRecoveries';
import {
	ChannelCategory,
	ConnectionState,
	DataTypeType,
	DeviceCategory,
	PermissionType,
	PropertyCategory,
} from '../../../modules/devices/devices.constants';
import { ChannelEntity, ChannelPropertyEntity, DeviceEntity } from '../../../modules/devices/entities/devices.entity';
import { PreparedCompositeDeviceBatch } from '../../../modules/devices/platforms/device.platform';
import { ChannelsPropertiesTypeMapperService } from '../../../modules/devices/services/channels.properties-type-mapper.service';
import { ChannelsPropertiesService } from '../../../modules/devices/services/channels.properties.service';
import { CompositePropertyCommandRegistryService } from '../../../modules/devices/services/composite-property-command.registry.service';
import { DeviceConnectionStateService } from '../../../modules/devices/services/device-connection-state.service';
import { DeviceContributionRegistryService } from '../../../modules/devices/services/device-contribution.registry.service';
import { DeviceStructureLockService } from '../../../modules/devices/services/device-structure-lock.service';
import { PlatformRegistryService } from '../../../modules/devices/services/platform.registry.service';
import { PropertyCommandAdmissionRegistryService } from '../../../modules/devices/services/property-command-admission.registry.service';
import { PropertyCommandDispatchService } from '../../../modules/devices/services/property-command-dispatch.service';
import { PropertyCommandEntrySnapshot } from '../../../modules/devices/services/property-command-entry-snapshot';
import { PropertyCommandWindowService } from '../../../modules/devices/services/property-command-window.service';
import { PropertyMetadataService } from '../../../modules/devices/services/property-metadata.service';
import { PropertyProducerRegistryService } from '../../../modules/devices/services/property-producer.registry.service';
import { PropertyStateCoordinatorService } from '../../../modules/devices/services/property-state-coordinator.service';
import { PropertyValueLockService } from '../../../modules/devices/services/property-value-lock.service';
import { PropertyValueSourceRegistryService } from '../../../modules/devices/services/property-value-source.registry.service';
import { PropertyValueService } from '../../../modules/devices/services/property-value.service';
import { IntentEventType, IntentStatus, IntentTargetStatus } from '../../../modules/intents/intents.constants';
import { IntentRecord } from '../../../modules/intents/models/intent.model';
import { IntentsService } from '../../../modules/intents/services/intents.service';
import { UserRole } from '../../../modules/users/users.constants';
import { HomeKitCommandDispatcher } from '../../devices-homekit/services/homekit-command.dispatcher';
import { HomeKitMapperRegistryService } from '../../devices-homekit/services/homekit-mapper-registry.service';
import { HomeKitPropertyStateService } from '../../devices-homekit/services/homekit-property-state.service';
import { ConfigureVirtualLightGroupDto } from '../../devices-virtual/dto/producer-config.dto';
import {
	VirtualChannelEntity,
	VirtualChannelPropertyEntity,
	VirtualDeviceEntity,
	VirtualDeviceMode,
	VirtualValueOrigin,
} from '../../devices-virtual/entities/devices-virtual.entity';
import {
	VirtualLightGroupConfigEntity,
	VirtualLightGroupProfile,
} from '../../devices-virtual/entities/virtual-producer.entity';
import { VirtualStatusListener } from '../../devices-virtual/listeners/virtual-status.listener';
import { VirtualDependencyGraphService } from '../../devices-virtual/services/virtual-dependency-graph.service';
import { VirtualLightGroupCommandService } from '../../devices-virtual/services/virtual-light-group-command.service';
import { VirtualLightGroupContributionService } from '../../devices-virtual/services/virtual-light-group-contribution.service';
import { VirtualLightGroupStateService } from '../../devices-virtual/services/virtual-light-group-state.service';
import { VirtualProducerConfigService } from '../../devices-virtual/services/virtual-producer-config.service';
import { VirtualProducerStateService } from '../../devices-virtual/services/virtual-producer-state.service';
import { VirtualValueSourceService } from '../../devices-virtual/services/virtual-value-source.service';
import { CoverGroupIntentPort } from '../../spaces-home-control/services/cover-group-intent.port';
import { CoversIntentService } from '../../spaces-home-control/services/covers-intent.service';
import { LightingContributionPlannerService } from '../../spaces-home-control/services/lighting-contribution-planner.service';
import { CoverDevice, SpaceCoversStateService } from '../../spaces-home-control/services/space-covers-state.service';
import {
	EventType as CoversEventType,
	CoversIntentType,
	CoversMode,
	CoversRole,
} from '../../spaces-home-control/spaces-home-control.constants';
import { ShellyCoverRecoveryController } from '../controllers/shelly-cover-recovery.controller';
import { DelegatesManagerService } from '../delegates/delegates-manager.service';
import { ShellyDeviceDelegate } from '../delegates/shelly-device.delegate';
import { COVER_RECOVERY_ACKNOWLEDGEMENT } from '../dto/cover-recovery.dto';
import { CreateShellyNgChannelPropertyDto } from '../dto/create-channel-property.dto';
import { UpdateShellyNgChannelPropertyDto } from '../dto/update-channel-property.dto';
import {
	ShellyNgChannelEntity,
	ShellyNgChannelPropertyEntity,
	ShellyNgDeviceEntity,
} from '../entities/devices-shelly-ng.entity';
import { ShellyCoverOrderingEntity } from '../entities/shelly-cover-ordering.entity';
import { ShellyCoverRecoveryEntity } from '../entities/shelly-cover-recovery.entity';
import { ShellyNgDevicePlatform } from '../platforms/shelly-ng.device.platform';

import { GuardedShellyRpcHandler } from './guarded-shelly-rpc';
import { ShellyCoverOrderingService } from './shelly-cover-ordering.service';
import { ShellyCoverRecoveryLaneService } from './shelly-cover-recovery-lane.service';
import { ShellyCoverRecoveryService } from './shelly-cover-recovery.service';

const HOLD = Symbol('no response');
type Frame = { id: number; method: string; params: Record<string, unknown> };
class CoverTransport extends GuardedShellyRpcHandler {
	frames: Frame[] = [];
	onFrameForTest?: (method: string, id: number) => void;
	state: Record<string, unknown> = { id: 0, state: 'stopped', current_pos: 40, pos_control: true, tag: null };
	actionTag: string | null = null;
	post: (raw: Record<string, unknown>) => unknown = (raw) => raw;
	actionResponse: () => unknown = () => null;
	pre: (raw: Record<string, unknown>) => unknown = (raw) => raw;
	gate: Promise<void> = Promise.resolve();
	failStatusReads = false;
	protected override createSocket(): WebSocket {
		return Object.assign(new EventEmitter(), {
			readyState: WebSocket.OPEN,
			send: (data: string, callback: () => void) => {
				const frame = JSON.parse(data) as Frame;
				this.frames.push(frame);
				this.onFrameForTest?.(frame.method, frame.id);
				callback();
				if (frame.method === 'Cover.GetStatus' && this.failStatusReads) {
					queueMicrotask(() =>
						this.client.receive({
							jsonrpc: '2.0',
							id: frame.id,
							error: { code: -32603, message: 'Controlled moving observation transport failure' },
						}),
					);
					return;
				}
				let result: unknown;
				if (frame.method === 'Cover.GetStatus')
					result = this.actionTag ? this.post({ ...this.state, tag: this.actionTag }) : this.pre(this.state);
				else {
					this.actionTag = typeof frame.params.tag === 'string' ? frame.params.tag : null;
					this.state = {
						...this.state,
						state: frame.method === 'Cover.Open' ? 'opening' : frame.method === 'Cover.Close' ? 'closing' : 'stopped',
						...(frame.method === 'Cover.GoToPosition'
							? typeof frame.params.pos === 'number'
								? { current_pos: frame.params.pos }
								: { slat_pos: frame.params.slat_pos }
							: {}),
					};
					result = this.actionResponse();
				}
				if (result !== HOLD) queueMicrotask(() => this.answer(frame, result));
			},
		}) as unknown as WebSocket;
	}
	protected override connect(): Promise<void> {
		return this.gate;
	}
	protected override disconnect(): Promise<void> {
		return Promise.resolve();
	}
	setRequestTimeoutForTest(seconds: number): void {
		this.options.requestTimeout = seconds;
	}
	socketDisconnectForTest(): void {
		(this.socket as unknown as { readyState: number }).readyState = WebSocket.CLOSED;
		this.emit('disconnect', 1000, 'fixture', null);
	}
	answerError(frame: Frame): void {
		this.client.receive({
			jsonrpc: '2.0',
			id: frame.id,
			error: {
				code: 401,
				message: JSON.stringify({ auth_type: 'digest', algorithm: 'SHA-256', realm: 'fixture', nonce: 1 }),
			},
		});
	}
	answer(frame: Frame, result: unknown): void {
		this.client.receive({ jsonrpc: '2.0', id: frame.id, result });
	}
}
const until = async (condition: () => boolean | Promise<boolean>): Promise<void> => {
	for (let i = 0; i < 400; i++) {
		if (await condition()) return;
		await new Promise<void>((resolve) => setTimeout(resolve, 5));
	}
	throw new Error('Fixture did not reach expected transport boundary');
};

// A command whose readback the test holds back. It is a real deadline: the posts and reads the test waits for must
// all go out before it, including the SQLite admission on a busy runner.
const HELD_COMMAND_TTL_MS = 3000;
// The held read itself must outlive that deadline, so it is the command that ends first.
const HELD_REQUEST_TIMEOUT_S = 10;

jest.setTimeout(30000);
describe('real Shelly cover adapter, SQLite samples and core composite proof', () => {
	let db: SqliteDataSource;
	let metadata: PropertyMetadataService;
	let values: PropertyValueService;
	let producers: PropertyProducerRegistryService;
	let windows: PropertyCommandWindowService;
	let dispatcher: PropertyCommandDispatchService;
	let planner: VirtualLightGroupCommandService;
	let runtime: VirtualLightGroupStateService;
	let configs: VirtualProducerConfigService;
	let producerState: VirtualProducerStateService;
	let group: string;
	let groupCommand: string;
	let groupPosition: string;
	let transports: CoverTransport[];
	let physical: Array<{
		device: ShellyNgDeviceEntity;
		channel: ShellyNgChannelEntity;
		properties: ShellyNgChannelPropertyEntity[];
	}>;
	let manager: DelegatesManagerService;
	let configuration: ConfigureVirtualLightGroupDto;
	let platform: ShellyNgDevicePlatform;
	let platforms: PlatformRegistryService;
	let guards: PropertyCommandAdmissionRegistryService;
	let sources: PropertyValueSourceRegistryService;
	let events: EventEmitter2;
	let structure: DeviceStructureLockService;
	let graph: VirtualDependencyGraphService;
	let recoveryLane: ShellyCoverRecoveryLaneService;
	let recovery: ShellyCoverRecoveryService;
	beforeEach(async () => {
		db = await new SqliteDataSource({
			type: 'sqlite',
			database: ':memory:',
			synchronize: true,
			entities: [__dirname + '/../../../**/*.entity.ts'],
		}).initialize();
		events = new EventEmitter2();
		sources = new PropertyValueSourceRegistryService();
		structure = new DeviceStructureLockService();
		graph = new VirtualDependencyGraphService(db);
		sources.register(new VirtualValueSourceService(graph));
		producers = new PropertyProducerRegistryService(events);
		windows = new PropertyCommandWindowService();
		guards = new PropertyCommandAdmissionRegistryService();
		recoveryLane = new ShellyCoverRecoveryLaneService(guards, windows);
		recoveryLane.onModuleInit();
		values = new PropertyValueService(
			{
				isConnected: () => true,
				query: async () => [],
				enqueueWritePoint: () => undefined,
				flushQueuedWrites: async () => undefined,
			} as never,
			sources,
			new PropertyValueLockService(db),
			producers,
			events,
		);
		metadata = new PropertyMetadataService(db);
		const coordinator = new PropertyStateCoordinatorService();
		const mapper = new ChannelsPropertiesTypeMapperService();
		mapper.registerMapping({
			type: 'devices-shelly-ng',
			class: ShellyNgChannelPropertyEntity,
			createDto: CreateShellyNgChannelPropertyDto,
			updateDto: UpdateShellyNgChannelPropertyDto,
		});
		const propertiesService = new ChannelsPropertiesService(
			db.getRepository(ChannelPropertyEntity),
			mapper,
			values,
			sources,
			structure,
			coordinator,
			windows,
			db,
			events,
			undefined,
			metadata,
		);
		const devices = {
			findOne: async (id: string) => {
				const device = await db.manager.findOneBy(DeviceEntity, { id });
				if (device) device.status = { online: true, status: ConnectionState.CONNECTED, lastChanged: null };
				return device;
			},
		};
		const ordering = new ShellyCoverOrderingService(db.getRepository(ShellyCoverOrderingEntity));
		manager = new DelegatesManagerService(
			devices as never,
			{} as never,
			propertiesService,
			{} as never,
			{} as never,
			{} as never,
			{ get: () => null } as never,
			{} as never,
			undefined,
			undefined,
			undefined,
			undefined,
			values,
			ordering,
			recoveryLane,
		);
		recovery = new ShellyCoverRecoveryService(db, metadata, sources, manager, recoveryLane, structure);
		Object.assign(manager, {
			channelsService: {
				findAll: async (deviceId: string) =>
					db.manager.find(ShellyNgChannelEntity, { where: { device: { id: deviceId } } }),
			},
		});
		platform = new ShellyNgDevicePlatform(manager);
		platforms = new PlatformRegistryService();
		platforms.register(platform);
		transports = [];
		physical = [];
		const delegates = new Map<string, ShellyDeviceDelegate>();
		const owners = new Map<string, string>();
		const identifiers = new Map<string, Set<string>>();
		const sampleGenerations = new Map<string, number>();
		const fields = [
			{
				category: PropertyCategory.TYPE,
				identifier: null,
				dataType: DataTypeType.ENUM,
				format: ['blind'],
				step: null,
				permissions: [PermissionType.READ_ONLY],
			},
			{
				category: PropertyCategory.STATUS,
				identifier: 'state',
				dataType: DataTypeType.ENUM,
				format: ['opened', 'closed', 'opening', 'closing', 'stopped'],
				step: null,
				permissions: [PermissionType.READ_ONLY],
			},
			{
				category: PropertyCategory.POSITION,
				identifier: 'current_pos',
				dataType: DataTypeType.UCHAR,
				format: [0, 100],
				step: 1,
				permissions: [PermissionType.READ_WRITE],
			},
			{
				category: PropertyCategory.COMMAND,
				identifier: null,
				dataType: DataTypeType.ENUM,
				format: ['open', 'close', 'stop'],
				step: null,
				permissions: [PermissionType.WRITE_ONLY],
			},
			{
				category: PropertyCategory.OBSTRUCTION,
				identifier: 'obstruction',
				dataType: DataTypeType.BOOL,
				format: null,
				step: null,
				permissions: [PermissionType.READ_ONLY],
			},
		];
		for (let i = 0; i < 2; i++) {
			const deviceId = uuid(),
				channelId = uuid();
			const mac = `AABBCCDDEE0${i}`;
			const rpc = new CoverTransport('fixture.invalid', {
				clientId: 'fixture',
				requestTimeout: 1,
				password: 'fixture-only',
				pingInterval: 0,
				reconnectInterval: 0,
			});
			transports.push(rpc);
			const sdk = new ShellyPlus2Pm(
				{ id: `shellyplus2pm-${mac.toLowerCase()}`, mac, model: ShellyPlus2Pm.model, profile: 'cover' },
				rpc,
			);
			sdk.cover0.update(rpc.state);
			const delegate = new ShellyDeviceDelegate(sdk);
			await db.manager.insert(ShellyNgDeviceEntity, {
				id: deviceId,
				name: 'Physical',
				identifier: sdk.id,
				canonicalMac: mac,
				category: DeviceCategory.WINDOW_COVERING,
			});
			await db.manager.insert(ShellyNgChannelEntity, {
				id: channelId,
				device: deviceId,
				name: 'Cover',
				identifier: 'cover:0',
				category: ChannelCategory.WINDOW_COVERING,
			} as never);
			for (const field of fields)
				await db.manager.insert(ShellyNgChannelPropertyEntity, { ...field, id: uuid(), channel: channelId } as never);
			const channel = await db.manager.findOneOrFail(ShellyNgChannelEntity, {
				where: { id: channelId },
				relations: ['device', 'properties'],
			});
			physical.push({
				device: channel.device as ShellyNgDeviceEntity,
				channel,
				properties: channel.properties as ShellyNgChannelPropertyEntity[],
			});
			delegates.set(sdk.id, delegate);
			owners.set(sdk.id, deviceId);
			identifiers.set(sdk.id, new Set([sdk.id]));
			sampleGenerations.set(sdk.id, 1);
		}
		Object.assign(manager, {
			delegates,
			delegateDeviceIds: owners,
			identifierToDelegates: identifiers,
			sampleGenerations,
		});
		const groupDevice = uuid();
		group = uuid();
		await db.manager.insert(VirtualDeviceEntity, {
			id: groupDevice,
			name: 'Group',
			category: DeviceCategory.WINDOW_COVERING,
			mode: VirtualDeviceMode.ACTUATOR_GROUP,
		});
		await db.manager.insert(VirtualChannelEntity, {
			id: group,
			name: 'Group',
			device: groupDevice,
			category: ChannelCategory.WINDOW_COVERING,
		} as never);
		const outputs = new Map<PropertyCategory, string>();
		for (const field of fields) {
			const id = uuid();
			outputs.set(field.category, id);
			await db.manager.insert(VirtualChannelPropertyEntity, {
				...field,
				id,
				channel: group,
				permissions: [PermissionType.READ_ONLY],
				valueOrigin: VirtualValueOrigin.DERIVED,
			} as never);
		}
		groupCommand = outputs.get(PropertyCategory.COMMAND);
		groupPosition = outputs.get(PropertyCategory.POSITION);
		await graph.onApplicationBootstrap();
		const registry = new CompositePropertyCommandRegistryService();
		planner = new VirtualLightGroupCommandService(db, registry, devices as never, graph, metadata, values, windows);
		planner.onModuleInit();
		runtime = new VirtualLightGroupStateService(db, values, producers, devices as never, graph, events, structure);
		producerState = new VirtualProducerStateService(db, producers, graph, events);
		await producerState.onModuleInit();
		configs = new VirtualProducerConfigService(
			db,
			structure,
			graph,
			events,
			producerState,
			runtime,
			undefined,
			platforms,
		);
		configuration = Object.assign(new ConfigureVirtualLightGroupDto(), {
			profile: VirtualLightGroupProfile.COVER,
			expectedRevision: 0,
			members: physical.map((member) => ({
				sourceChannelId: member.channel.id,
				bindings: fields.map((field) => ({
					outputPropertyId: outputs.get(field.category),
					sourcePropertyId: member.properties.find((property) => property.category === field.category).id,
				})),
			})),
		});
		await configs.configureLightGroup(group, configuration);
		dispatcher = new PropertyCommandDispatchService(
			metadata,
			values,
			{} as never,
			devices as never,
			platforms,
			sources,
			structure,
			coordinator,
			windows,
			undefined,
			registry,
			events,
			guards,
		);

		for (let i = 0; i < physical.length; i++) {
			const delegate = manager.get(physical[i].device.identifier);
			await (
				manager as unknown as {
					bindSampleSources(delegate: ShellyDeviceDelegate, device: ShellyNgDeviceEntity): Promise<void>;
				}
			).bindSampleSources(delegate, physical[i].device);
			emitRaw(i, { ...transports[i].state });
			await until(
				() => values.readQualifiedSample(property(i, PropertyCategory.STATUS), 300000)?.nativeCoverTagPresent === true,
			);
		}
	});
	const producerConnectivity = async () => {
		const channel = await db.manager.findOneOrFail(VirtualChannelEntity, {
			where: { id: group },
			relations: ['device'],
		});
		const device = channel.device as VirtualDeviceEntity;
		const connections = new DeviceConnectionStateService({ isConnected: () => false } as never);
		const record = async (id: string, state: ConnectionState) =>
			connections.write(
				{ id } as DeviceEntity,
				{ id: `${id}-connectivity`, category: PropertyCategory.STATUS } as ChannelPropertyEntity,
				state,
			);
		const listener = new VirtualStatusListener(
			{ findProducerMode: () => device.mode } as never,
			{ setConnectionState: (id: string, update: { state: ConnectionState }) => record(id, update.state) } as never,
			connections,
		);
		await listener.recompute(device.id, 'real producer connectivity policy');
		const status = await connections.readLatest(device);
		expect(status).toMatchObject({ online: false, status: ConnectionState.UNKNOWN });
		return { connections, record, device, status };
	};
	const actualCoverRoom = async (channels: string[]) => {
		const connectivity = await producerConnectivity();
		const roles = new Map<string, { role: CoversRole }>();
		for (const id of channels) {
			const channel = await db.manager.findOneOrFail(ChannelEntity, { where: { id }, relations: ['device'] });
			const device = channel.device as DeviceEntity;
			if (device.type !== 'virtual') await connectivity.record(device.id, ConnectionState.CONNECTED);
			roles.set(`${device.id}:${id}`, { role: id === group ? CoversRole.BLACKOUT : CoversRole.PRIMARY });
		}
		const spaces = {
			findOne: () => Promise.resolve({ id: 'room' }),
			findDevicesBySpace: async () => {
				const owners = new Set<string>();
				for (const id of channels) {
					const channel = await db.manager.findOneOrFail(ChannelEntity, { where: { id }, relations: ['device'] });
					owners.add((channel.device as DeviceEntity).id);
				}
				const devices = await Promise.all(
					[...owners].map(async (id) => {
						const device = await db.manager.findOneOrFail(DeviceEntity, {
							where: { id },
							relations: ['channels', 'channels.properties'],
						});
						device.channels = device.channels.filter((channel) => channels.includes(channel.id));
						device.status = await connectivity.connections.readLatest(device);
						return device;
					}),
				);
				return devices;
			},
		};
		const registry = new DeviceContributionRegistryService();
		registry.register(new VirtualLightGroupContributionService(registry, configs, graph, metadata, runtime));
		const contributions = new LightingContributionPlannerService(registry);
		const timeseries = {
			getLastCoversMode: () => Promise.resolve(null),
			getModeValidity: () => Promise.resolve(null),
			storeModeValidity: () => Promise.resolve(),
			storeIntentCompletion: () => Promise.resolve(),
		};
		const state = new SpaceCoversStateService(
			spaces as never,
			{ getRoleMap: () => Promise.resolve(roles) } as never,
			timeseries as never,
			{ getAllCoversModeOrchestrations: () => new Map() } as never,
			contributions,
		);
		const intents = new IntentsService(events, timeseries as never);
		const completeIntent = jest.spyOn(intents, 'completeIntent');
		const completed = jest.fn();
		events.on(IntentEventType.COMPLETED, completed);
		const room = new CoversIntentService(
			spaces as never,
			platforms,
			dispatcher,
			state,
			events,
			{ captureSnapshot: () => Promise.resolve(null) } as never,
			{} as never,
			timeseries as never,
			intents,
			new CoverGroupIntentPort(
				{
					captureCommandEntry: () =>
						PropertyCommandEntrySnapshot.capture(windows, () => undefined, false, guards.capture()),
					releaseCommandEntry: (entry: PropertyCommandEntrySnapshot) => entry.dispose(),
				} as never,
				dispatcher,
				contributions,
			),
		);
		const execute = async (intent: Parameters<CoversIntentService['executeCoversIntent']>[1]) => {
			let published: () => void;
			const publication = new Promise<void>((resolve) => {
				published = resolve;
			});
			events.once(CoversEventType.COVERS_STATE_CHANGED, published);
			try {
				const result = await room.executeCoversIntent('room', intent);
				if (result.success) await publication;
				return result;
			} finally {
				events.off(CoversEventType.COVERS_STATE_CHANGED, published);
			}
		};
		return { room, state, execute, completeIntent, completed, ...connectivity };
	};
	it.each([false, true])(
		'discovers and commands an actual UNKNOWN group with raw room participants=%s without fallback or connectivity promotion',
		async (includeRaw) => {
			const fixture = await actualCoverRoom(includeRaw ? [group, physical[0].channel.id] : [group]);
			const discovery = await fixture.state.getCoversInSpace('room');
			expect(discovery.map((cover) => cover.coverChannel.id)).toEqual([group]);
			expect(discovery[0].device.status).toMatchObject({ online: false, status: ConnectionState.UNKNOWN });
			const reported = await fixture.state.getCoversState('room');
			expect(reported.hasCovers).toBe(true);
			expect(reported.devicesCount).toBe(2);
			expect(reported.groupOperations.find((op) => op.operation === 'open').commandable).toBe(true);
			const dispatch = jest.spyOn(dispatcher, 'dispatchBatch');
			const result = await fixture.execute({ type: CoversIntentType.OPEN });
			expect(result).toMatchObject({
				success: true,
				affectedDevices: 1,
				skippedOfflineDevices: 0,
				composites: [expect.objectContaining({ status: 'confirmed' })],
			});
			expect(dispatch).toHaveBeenCalledTimes(1);
			expect(dispatch.mock.calls[0][0].map((update) => update.property.id)).toEqual([groupCommand]);
			expect(transports.map((rpc) => rpc.frames.filter((frame) => frame.method === 'Cover.Open').length)).toEqual([
				1, 1,
			]);
			if (includeRaw)
				expect(fixture.completeIntent).toHaveBeenCalledWith(
					expect.any(String),
					expect.arrayContaining([
						expect.objectContaining({
							channelId: physical[0].channel.id,
							status: IntentTargetStatus.SKIPPED,
							error: 'represented_by_cover_group',
						}),
					]),
					expect.any(Array),
				);
			expect(await fixture.connections.readLatest(fixture.device)).toMatchObject({
				online: false,
				status: ConnectionState.UNKNOWN,
			});
		},
	);
	it('loads declared cover outputs once per update while preserving each member contract', async () => {
		const output = await metadata.findOne(groupCommand);
		const channel = output.channel as ChannelEntity;
		const find = jest.spyOn(db.manager, 'find');
		const plan = await planner.plan([
			{ property: output, channel, device: channel.device as DeviceEntity, value: 'open' },
		]);
		expect(find.mock.calls.filter(([entity]) => entity === VirtualChannelPropertyEntity)).toHaveLength(1);
		expect(plan.children).toHaveLength(2);
		expect(plan.children.every((child) => !!child.update)).toBe(true);
		find.mockRestore();
		await db.manager.delete(ShellyNgChannelPropertyEntity, property(0, PropertyCategory.STATUS).id);
		const drifted = await planner.plan([
			{ property: output, channel, device: channel.device as DeviceEntity, value: 'open' },
		]);
		expect(drifted.children.find((child) => child.memberIdentity === physical[0].channel.id)).toMatchObject({
			update: null,
		});
		expect(drifted.children.find((child) => child.memberIdentity === physical[1].channel.id).update).not.toBeNull();
	});
	it('reports only nonconfirmed child reasons in an actual partial room response', async () => {
		const fixture = await actualCoverRoom([group]);
		transports[0].pre = (raw) => ({ ...raw, pos_control: false });
		const response = await fixture.execute({ type: CoversIntentType.OPEN });
		expect(response).toMatchObject({ success: false, affectedDevices: 0, failedDevices: 1 });
		const composite = response.composites[0];
		expect(composite.status).toBe('partial');
		expect(composite.children.some((child) => child.status === 'confirmed')).toBe(true);
		const failed = composite.children.filter((child) => child.status !== 'confirmed');
		const completed = fixture.completeIntent.mock.results.at(-1)?.value as IntentRecord;
		expect(completed.results[0].error).toBe(failed.map((child) => child.reason ?? child.status).join('; '));
		expect(completed.results[0].error).not.toContain('cover_action_begun');
	});
	it('reports a raw-only role request as failed over the real intent transport even when its outside-role UNKNOWN group is ready', async () => {
		const fixture = await actualCoverRoom([group, physical[0].channel.id]);
		expect(
			(await fixture.state.getCoversState('room')).groupOperations.find((op) => op.operation === 'open').commandable,
		).toBe(true);
		const dispatch = jest.spyOn(dispatcher, 'dispatchBatch');
		expect(
			await fixture.execute({ type: CoversIntentType.ROLE_POSITION, role: CoversRole.PRIMARY, position: 90 }),
		).toMatchObject({
			success: false,
			affectedDevices: 0,
			failedDevices: 1,
			failedTargets: [physical[0].device.id],
		});
		expect(fixture.completeIntent.mock.results.at(-1)?.value).toMatchObject({
			status: IntentStatus.COMPLETED_FAILED,
			results: [
				{
					channelId: physical[0].channel.id,
					status: IntentTargetStatus.FAILED,
					error: 'cover_group_representative_not_targeted',
				},
			],
		});
		expect(fixture.completed).toHaveBeenCalledTimes(1);
		expect(fixture.completed).toHaveBeenCalledWith(
			expect.objectContaining({
				status: IntentStatus.COMPLETED_FAILED,
				results: [
					expect.objectContaining({
						channel_id: physical[0].channel.id,
						status: IntentTargetStatus.FAILED,
						error: 'cover_group_representative_not_targeted',
					}),
				],
			}),
		);
		expect(dispatch).not.toHaveBeenCalled();
		expect(transports.flatMap((rpc) => rpc.frames).filter((frame) => frame.method !== 'Cover.GetStatus')).toEqual([]);
	});
	it('keeps an unready UNKNOWN group visible and refuses through composites without a raw-role fallback', async () => {
		const fixture = await actualCoverRoom([group, physical[0].channel.id]);
		for (let i = 0; i < transports.length; i++) {
			transports[i].state.pos_control = false;
			emitRaw(i, { ...transports[i].state });
		}
		await until(
			async () => !(await configs.getLightGroup(group)).operations.find((op) => op.operation === 'open').commandable,
		);
		const reported = await fixture.state.getCoversState('room');
		expect(reported.groupOperations.find((op) => op.operation === 'open').commandable).toBe(false);
		expect(reported.averagePosition).toBeNull();
		const dispatch = jest.spyOn(dispatcher, 'dispatchBatch');
		const refused = await fixture.execute({ type: CoversIntentType.OPEN });
		expect(refused).toMatchObject({ success: false, affectedDevices: 0, failedDevices: 1, skippedOfflineDevices: 0 });
		expect(dispatch).toHaveBeenCalledTimes(1);
		expect(dispatch.mock.calls[0][0].map((update) => update.property.id)).toEqual([groupCommand]);
		// A role assigned to the represented raw participant does not authorize a direct fallback either.
		dispatch.mockClear();
		expect(
			await fixture.execute({ type: CoversIntentType.ROLE_POSITION, role: CoversRole.PRIMARY, position: 90 }),
		).toMatchObject({
			success: false,
			affectedDevices: 0,
			failedDevices: 1,
			failedTargets: [physical[0].device.id],
		});
		expect(fixture.completeIntent.mock.results.at(-1)?.value).toMatchObject({
			status: IntentStatus.COMPLETED_FAILED,
			results: [
				{
					channelId: physical[0].channel.id,
					status: IntentTargetStatus.FAILED,
					error: 'cover_group_representative_not_targeted',
				},
			],
		});
		expect(fixture.completed).toHaveBeenLastCalledWith(
			expect.objectContaining({
				status: IntentStatus.COMPLETED_FAILED,
				results: [
					expect.objectContaining({
						channel_id: physical[0].channel.id,
						status: IntentTargetStatus.FAILED,
						error: 'cover_group_representative_not_targeted',
					}),
				],
			}),
		);
		expect(dispatch).not.toHaveBeenCalled();
		for (const type of [CoversIntentType.POSITION_DELTA, CoversIntentType.SET_MODE]) {
			const result = await fixture.execute({ type, mode: CoversMode.OPEN });
			expect(result).toMatchObject({ success: false, affectedDevices: 0, failedDevices: 2 });
		}
		expect(dispatch).not.toHaveBeenCalled();
		expect(transports.flatMap((rpc) => rpc.frames).filter((frame) => frame.method !== 'Cover.GetStatus')).toEqual([]);
		expect(await fixture.connections.readLatest(fixture.device)).toMatchObject({
			online: false,
			status: ConnectionState.UNKNOWN,
		});
	});
	it.each([ConnectionState.UNKNOWN, ConnectionState.DISCONNECTED])(
		'still skips an ordinary physical %s cover without dispatch',
		async (status) => {
			const fixture = await actualCoverRoom([physical[0].channel.id]);
			await fixture.record(physical[0].device.id, status);
			const dispatch = jest.spyOn(dispatcher, 'dispatchBatch');
			expect(await fixture.execute({ type: CoversIntentType.OPEN })).toMatchObject({
				success: false,
				affectedDevices: 0,
				skippedOfflineDevices: 1,
			});
			expect(dispatch).not.toHaveBeenCalled();
		},
	);

	it.each(['confirmed', 'timeout', 'refusal'] as const)(
		'mixed room preserves nonprepared position-first ordinary dispatch independently of a %s qualified group',
		async (outcome) => {
			const producer = await producerConnectivity();
			const legacyId = uuid(),
				channelId = uuid(),
				positionId = uuid();
			await db.manager.insert(ShellyNgDeviceEntity, {
				id: legacyId,
				name: 'Legacy provider',
				identifier: 'legacy',
				category: DeviceCategory.WINDOW_COVERING,
			});
			await db.manager.insert(ShellyNgChannelEntity, {
				id: channelId,
				device: legacyId,
				name: 'Legacy',
				identifier: 'legacy',
				category: ChannelCategory.WINDOW_COVERING,
			} as never);
			await db.manager.insert(ShellyNgChannelPropertyEntity, {
				id: positionId,
				channel: channelId,
				identifier: 'position',
				category: PropertyCategory.POSITION,
				dataType: DataTypeType.UCHAR,
				format: [0, 100],
				permissions: [PermissionType.READ_WRITE],
			} as never);
			const legacySend = jest.fn(() => Promise.resolve(true));
			const originalGet = platforms.get.bind(platforms) as PlatformRegistryService['get'];
			jest
				.spyOn(platforms, 'get')
				.mockImplementation((device) =>
					(device as DeviceEntity).id === legacyId ? ({ processBatch: legacySend } as never) : originalGet(device),
				);
			const asCover = async (channel: string): Promise<CoverDevice> => {
				const entity = await db.manager.findOneOrFail(ChannelEntity, {
					where: { id: channel },
					relations: ['device', 'properties'],
				});
				const device = entity.device as DeviceEntity;
				device.status =
					channel === group ? producer.status : { online: true, status: ConnectionState.CONNECTED, lastChanged: null };
				return {
					device,
					coverChannel: entity,
					positionProperty: entity.properties.find((p) => p.category === PropertyCategory.POSITION) ?? null,
					commandProperty: entity.properties.find((p) => p.category === PropertyCategory.COMMAND) ?? null,
					tiltProperty: null,
					role: channel === group ? CoversRole.BLACKOUT : CoversRole.PRIMARY,
				};
			};
			const covers = await Promise.all([group, physical[0].channel.id, channelId].map(asCover));
			const contributionPlan = new LightingContributionPlannerService({
				getCoverage: (channel: ChannelEntity) =>
					Promise.resolve(
						channel.id === group ? { leaves: physical.map((p) => p.channel.id), isCurrent: () => true } : null,
					),
			} as never);
			const plan = jest.spyOn(contributionPlan, 'plan');
			const port = new CoverGroupIntentPort(
				{
					captureCommandEntry: () =>
						PropertyCommandEntrySnapshot.capture(windows, () => undefined, false, guards.capture()),
					releaseCommandEntry: (entry: PropertyCommandEntrySnapshot) => entry.dispose(),
				} as never,
				dispatcher,
				contributionPlan,
			);
			let expiresAt = new Date(0);
			const completeIntent = jest.fn();
			const room = new CoversIntentService(
				{ findOne: () => Promise.resolve({ id: 'room' }) } as never,
				platforms,
				dispatcher,
				{ getCoversInSpace: () => Promise.resolve(covers), getCoversState: () => Promise.resolve(null) } as never,
				events,
				{ captureSnapshot: () => Promise.resolve(null) } as never,
				{} as never,
				{ storeModeValidity: () => Promise.resolve() } as never,
				{
					createIntent: () => ({
						id: 'room-intent',
						expiresAt: (expiresAt = new Date(Date.now() + (outcome === 'confirmed' ? 5000 : 1500))),
					}),
					completeIntent,
				} as never,
				port,
			);
			for (const type of [CoversIntentType.POSITION_DELTA, CoversIntentType.SET_MODE]) {
				const refused = await room.executeCoversIntent('room', { type, mode: CoversMode.OPEN });
				expect(refused).toMatchObject({ success: false, affectedDevices: 0, failedDevices: 3 });
				expect(legacySend).not.toHaveBeenCalled();
				expect(transports.flatMap((rpc) => rpc.frames).filter((frame) => frame.method !== 'Cover.GetStatus')).toEqual(
					[],
				);
			}
			covers[0].device.status = { ...covers[0].device.status, online: false };
			const offlineGroupRefusal = await room.executeCoversIntent('room', { type: CoversIntentType.POSITION_DELTA });
			expect(offlineGroupRefusal).toMatchObject({
				success: false,
				affectedDevices: 0,
				failedDevices: 3,
				skippedOfflineDevices: 0,
			});
			expect(legacySend).not.toHaveBeenCalled();
			covers[0].device.status = producer.status;
			expect(plan).not.toHaveBeenCalled();
			const actualState = await (await actualCoverRoom([group, channelId])).state.getCoversState('room');
			for (const operation of ['open', 'close'])
				expect(actualState.groupOperations.find((item) => item.operation === operation)).toMatchObject({
					commandable: true,
					reasons: [],
				});
			expect(actualState.groupOperations.find((item) => item.operation === 'stop')).toMatchObject({
				commandable: false,
				reasons: [`${channelId}: control_unavailable:stop`],
			});
			// A non-targeted group cannot block an ordinary role-specific request.
			covers[1].role = CoversRole.BLACKOUT;
			const ordinaryRoleResult = await room.executeCoversIntent('room', {
				type: CoversIntentType.ROLE_POSITION,
				role: CoversRole.PRIMARY,
				position: 35,
			});
			expect(ordinaryRoleResult).toMatchObject({ success: true, affectedDevices: 1, failedDevices: 0 });
			expect(legacySend).toHaveBeenCalledWith([
				expect.objectContaining({ value: 35, property: expect.objectContaining({ id: positionId }) as unknown }),
			]);
			plan.mockClear();
			legacySend.mockClear();
			if (outcome === 'timeout') for (const rpc of transports) rpc.post = () => HOLD;
			if (outcome === 'refusal') for (const rpc of transports) rpc.pre = (raw) => ({ ...raw, pos_control: false });
			const pending = room.executeCoversIntent('room', { type: CoversIntentType.OPEN });
			await until(() => legacySend.mock.calls.length === 1);
			expect(Date.now()).toBeLessThan(expiresAt.getTime() - 100);
			expect(legacySend).toHaveBeenCalledWith([
				expect.objectContaining({ value: 100, property: expect.objectContaining({ id: positionId }) as unknown }),
			]);
			const result = await pending;
			if (outcome === 'confirmed')
				expect(result?.composites).toEqual([expect.objectContaining({ status: 'confirmed' })]);
			expect(plan).toHaveBeenCalledTimes(1);
			expect(result).toMatchObject({
				success: outcome === 'confirmed',
				affectedDevices: outcome === 'confirmed' ? 2 : 1,
				failedDevices: outcome === 'confirmed' ? 0 : 1,
			});
			expect(transports.map((rpc) => rpc.frames.filter((frame) => frame.method === 'Cover.Open').length)).toEqual(
				outcome === 'refusal' ? [0, 0] : [1, 1],
			);
			expect(completeIntent).toHaveBeenLastCalledWith(
				'room-intent',
				expect.arrayContaining([
					expect.objectContaining({ channelId: physical[0].channel.id, error: 'represented_by_cover_group' }),
				]),
				expect.any(Array),
			);
		},
	);

	const emitRaw = (i: number, raw: Record<string, unknown>) => {
		transports[i].emit('statusUpdate', { 'cover:0': raw, ts: Date.now() / 1000 });
	};
	afterEach(async () => {
		dispatcher?.onModuleDestroy();
		recoveryLane?.onModuleDestroy();
		planner?.onModuleDestroy();
		runtime?.onModuleDestroy();
		producerState?.onModuleDestroy();
		producers?.onModuleDestroy();
		metadata?.onModuleDestroy();
		for (const rpc of transports ?? []) await rpc.destroy();
		if (db?.isInitialized) await db.destroy();
	});
	const send = async (value: string | number = 'open', id = groupCommand, ttlMs = 1500) => {
		const property = await metadata.findOne(id);
		const channel = property.channel as ChannelEntity;
		return dispatcher.dispatchBatch([{ property, channel, device: channel.device as DeviceEntity, value }], { ttlMs });
	};
	const property = (index: number, category: PropertyCategory) =>
		physical[index].properties.find((property) => property.category === category);
	const expectDeadlineObservation = (result: Awaited<ReturnType<typeof send>>) => {
		expect(result.composite.status).toBe('failed');
		expect(
			result.composite.children.find((child) => child.propertyId === property(1, PropertyCategory.COMMAND).id),
		).toMatchObject({
			status: 'unavailable',
			generation: expect.any(String) as string,
			reason: 'Physical confirmation observed; final binding validation unavailable before deadline',
		});
		expect(result.composite.children.filter((child) => child.status === 'confirmed')).toHaveLength(0);
	};

	const recoveryActor = { auth: { type: 'user', id: 'operator', role: UserRole.OWNER } } as never;
	const recoveryContext = async () => {
		const controller = new ShellyCoverRecoveryController(recovery);
		const context = (
			await controller.context(
				recoveryActor,
				physical[0].device.id,
				physical[0].channel.id,
				property(0, PropertyCategory.COMMAND).id,
			)
		).data;
		return {
			controller,
			context,
			dto: {
				data: {
					context_id: context.context_id,
					expected_token: context.expected_token,
					expected_revision: context.expected_revision,
					acknowledgement: COVER_RECOVERY_ACKNOWLEDGEMENT,
					reason: 'Operator inspected the installation and accepts physical handback responsibility',
				},
			},
		};
	};
	const reserveRecovery = async () => {
		const physicalIdentity = `${physical[0].device.canonicalMac}|cover:0`;
		const token = uuid();
		await db.manager.insert(ShellyCoverOrderingEntity, { physicalIdentity, token, startedAt: new Date() });
		return { physicalIdentity, token };
	};
	it.each(['invalidated', 'invalid value'] as const)(
		'releases real Shelly preparation leases rejected after await: %s',
		async (failure) => {
			const original = manager.prepareCoverAction.bind(manager) as DelegatesManagerService['prepareCoverAction'];
			const disposals: jest.Mock[] = [];
			jest.spyOn(manager, 'prepareCoverAction').mockImplementation(async (target) => {
				const prepared = await original(target);
				if (!prepared) throw new Error('Expected real Shelly preparation');
				const dispose = jest.fn(() => prepared.dispose?.());
				disposals.push(dispose);
				if (failure === 'invalidated')
					transports[physical.findIndex((member) => member.device.id === target.device.id)].socketDisconnectForTest();
				return {
					...prepared,
					dispose,
					...(failure === 'invalid value'
						? { updates: prepared.updates.map((update) => ({ ...update, value: 'invalid' })) }
						: {}),
				};
			});
			// Avoid readiness creating a second preparation: this assertion concerns the
			// dispatcher ownership of the actual provider results rejected above.
			jest.spyOn(platform, 'getCommandReadiness').mockResolvedValue({ commandable: false, reasons: ['changed'] });
			const result = await send('open', groupCommand, 5000);
			expect(result.success).toBe(false);
			expect(result.composite.children.every((child) => child.status === 'unavailable')).toBe(true);
			expect(disposals).toHaveLength(2);
			for (const dispose of disposals) expect(dispose).toHaveBeenCalledTimes(1);
			expect(transports.flatMap((rpc) => rpc.frames)).toEqual([]);
			for (const member of physical) {
				const recovery = recoveryLane.begin(`${member.device.canonicalMac}|cover:0`);
				recovery.dispose();
			}
			expect(await db.manager.count(ShellyCoverOrderingEntity)).toBe(0);
		},
	);
	it('disposes late real Shelly preparations exactly once without dispatch or repairing terminal outcomes', async () => {
		const original = manager.prepareCoverAction.bind(manager) as DelegatesManagerService['prepareCoverAction'];
		const waiting: Array<() => void> = [];
		const disposals: jest.Mock[] = [];
		jest.spyOn(manager, 'prepareCoverAction').mockImplementation(async (target) => {
			const prepared = await original(target);
			if (!prepared) throw new Error('Expected real Shelly preparation');
			const dispose = jest.fn(() => prepared.dispose?.());
			disposals.push(dispose);
			return new Promise<PreparedCompositeDeviceBatch>((resolve) => {
				waiting.push(() => resolve({ ...prepared, dispose }));
			});
		});
		const pending = send('open', groupCommand, 5000);
		await until(() => waiting.length === 2);
		const result = await pending; // The independent one-second preparation bound wins.
		const terminal = JSON.stringify(result);
		expect(result.success).toBe(false);
		expect(result.composite.children.every((child) => child.status === 'unavailable')).toBe(true);
		for (const member of physical)
			expect(() => recoveryLane.begin(`${member.device.canonicalMac}|cover:0`)).toThrow('active or prepared');
		for (const settle of waiting) settle();
		await until(() => disposals.every((dispose) => dispose.mock.calls.length === 1));
		for (const member of physical) recoveryLane.begin(`${member.device.canonicalMac}|cover:0`).dispose();
		expect(transports.flatMap((rpc) => rpc.frames)).toEqual([]);
		expect(await db.manager.count(ShellyCoverOrderingEntity)).toBe(0);
		expect(JSON.stringify(result)).toBe(terminal);
		for (const dispose of disposals) expect(dispose).toHaveBeenCalledTimes(1);
	});
	it.each(['fault', 'missing tag'] as const)(
		'preserves the operator recovery reason over %s telemetry without qualifying recovery',
		async (condition) => {
			await reserveRecovery();
			const raw = { ...transports[0].state };
			if (condition === 'fault') raw.errors = ['obstruction'];
			else delete raw.tag;
			emitRaw(0, raw);
			await until(() =>
				condition === 'fault'
					? values.readQualifiedSample(property(0, PropertyCategory.STATUS), 300000) === null
					: values.readQualifiedSample(property(0, PropertyCategory.STATUS), 300000)?.nativeCoverTagPresent === false,
			);
			const command = property(0, PropertyCategory.COMMAND);
			const target = { device: physical[0].device, channel: physical[0].channel, property: command, value: 'open' };
			expect(await manager.coverCommandReadiness(target)).toEqual({
				commandable: false,
				reasons: ['cover_ordering_unresolved_operator_recovery_required'],
			});
			for (const category of [PropertyCategory.POSITION, PropertyCategory.TILT])
				expect(
					(
						await manager.coverCommandReadiness({
							...target,
							property: Object.assign(new ShellyNgChannelPropertyEntity(), command, { category }),
						})
					).reasons,
				).toContain('cover_ordering_unresolved_operator_recovery_required');
			expect(
				(
					await manager.coverCommandReadiness({
						...target,
						channel: Object.assign(new ShellyNgChannelEntity(), target.channel, { identifier: 'cover:1' }),
					})
				).reasons,
			).not.toContain('cover_ordering_unresolved_operator_recovery_required');
			transports[0].pre = () => raw;
			const { controller, dto } = await recoveryContext();
			await expect(
				controller.recover(recoveryActor, target.device.id, target.channel.id, command.id, dto),
			).rejects.toThrow('Fresh calibrated');
			expect(await db.manager.count(ShellyCoverOrderingEntity)).toBe(1);
			expect(await db.manager.count(ShellyCoverRecoveryEntity)).toBe(0);
			expect(transports[0].frames.every((frame) => frame.method === 'Cover.GetStatus')).toBe(true);
		},
	);
	it('exposes unresolved tokens only for the exact canonical ordinary cover target, never a group or different binding', async () => {
		await reserveRecovery();
		const controller = new ShellyCoverRecoveryController(recovery);
		const virtual = await db.manager.findOneOrFail(VirtualChannelEntity, {
			where: { id: group },
			relations: ['device'],
		});
		await expect(
			controller.context(recoveryActor, (virtual.device as DeviceEntity).id, group, groupCommand),
		).rejects.toThrow('canonical ordinary');
		await expect(
			controller.context(
				recoveryActor,
				physical[1].device.id,
				physical[0].channel.id,
				property(0, PropertyCategory.COMMAND).id,
			),
		).rejects.toThrow('canonical ordinary');
		await expect(
			controller.context(
				recoveryActor,
				physical[0].device.id,
				physical[0].channel.id,
				property(0, PropertyCategory.POSITION).id,
			),
		).rejects.toThrow('no guarded');
		expect(transports.flatMap((rpc) => rpc.frames)).toEqual([]);
		expect(await db.manager.count(ShellyCoverOrderingEntity)).toBe(1);
	});
	it('audits explicit operator override through the real API/provider after an uncertain sent RPC without confirming or replaying it', async () => {
		transports[0].actionResponse = () => HOLD;
		const old = await send('open', groupCommand, 3000);
		expect(old.composite.status).toBe('partial');
		const terminal = JSON.stringify(old);
		const oldFrame = transports[0].frames.find((frame) => frame.method === 'Cover.Open');
		const { controller, context, dto } = await recoveryContext();
		expect(context.physical_identity).toBe(`${physical[0].device.canonicalMac}|cover:0`);
		transports[0].state.state = 'stopped'; // Operator changed actual mock-device condition; no command is fabricated.
		const samples = values.currentSampleGeneration();
		const before = transports[0].frames.length;
		const result = await controller.recover(
			recoveryActor,
			physical[0].device.id,
			physical[0].channel.id,
			property(0, PropertyCategory.COMMAND).id,
			dto,
		);
		expect(result.data).toMatchObject({
			advisory: 'operator_overridden_unresolved_ordering',
			observed_state: 'stopped',
		});
		expect(transports[0].frames.slice(before).map((frame) => frame.method)).toEqual(['Cover.GetStatus']);
		expect(values.currentSampleGeneration()).toBe(samples);
		expect(await db.manager.count(ShellyCoverOrderingEntity)).toBe(0);
		expect(
			await db.manager.findOneByOrFail(ShellyCoverRecoveryEntity, { id: result.data.override_epoch }),
		).toMatchObject({
			actorId: 'operator',
			oldToken: context.expected_token,
			physicalIdentity: context.physical_identity,
			observedState: 'stopped',
			reason: dto.data.reason,
			advisory: 'operator_overridden_unresolved_ordering',
		});
		expect(JSON.stringify(old)).toBe(terminal);
		// A late response from the retired request cannot clear a new reservation or confirm its generation.
		const next = send('open', property(0, PropertyCategory.COMMAND).id, 1500);
		await until(
			async () =>
				(await db.manager.count(ShellyCoverOrderingEntity)) === 1 &&
				transports[0].frames.filter((frame) => frame.method === 'Cover.Open').length === 2,
		);
		const newer = await db.manager.findOneByOrFail(ShellyCoverOrderingEntity, {
			physicalIdentity: context.physical_identity,
		});
		expect(newer.token).not.toBe(context.expected_token);
		transports[0].answer(oldFrame, null);
		await new Promise<void>((resolve) => setTimeout(resolve, 10));
		expect(
			(await db.manager.findOneByOrFail(ShellyCoverOrderingEntity, { physicalIdentity: context.physical_identity }))
				.token,
		).toBe(newer.token);
		transports[0].answer(transports[0].frames.filter((frame) => frame.method === 'Cover.Open')[1], null);
		expect((await next).success).toBe(true);
		expect(JSON.stringify(old)).toBe(terminal);
	});
	it.each([
		{ state: 'opening' },
		{ state: 'closing' },
		{ state: 'calibrating' },
		{ state: 'unknown' },
		{ current_pos: null },
		{ current_pos: 101 },
		{ pos_control: false },
		{ errors: ['overpower'] },
		{ errors: null },
		{ tag: undefined },
	])('keeps the unresolved token and no audit when fresh recovery status is invalid: %j', async (change) => {
		const { token } = await reserveRecovery();
		const { controller, dto } = await recoveryContext();
		transports[0].pre = (raw) => ({ ...raw, ...change });
		await expect(
			controller.recover(
				recoveryActor,
				physical[0].device.id,
				physical[0].channel.id,
				property(0, PropertyCategory.COMMAND).id,
				dto,
			),
		).rejects.toThrow('Fresh calibrated');
		expect((await db.manager.findOneByOrFail(ShellyCoverOrderingEntity, { token })).token).toBe(token);
		expect(await db.manager.count(ShellyCoverRecoveryEntity)).toBe(0);
		expect(transports[0].frames.map((frame) => frame.method)).toEqual(['Cover.GetStatus']);
	});
	it.each(['token', 'metadata', 'disconnect', 'deletion', 'mapping'] as const)(
		'refuses stale recovery %s without deleting the reservation',
		async (change) => {
			const { physicalIdentity } = await reserveRecovery();
			const { controller, dto } = await recoveryContext();
			if (change === 'token')
				await db.manager.update(ShellyCoverOrderingEntity, { physicalIdentity }, { token: uuid() });
			if (change === 'metadata')
				await db.manager.update(ShellyNgChannelPropertyEntity, property(0, PropertyCategory.TYPE).id, {
					format: ['curtain'],
				});
			if (change === 'disconnect') transports[0].socketDisconnectForTest();
			if (change === 'deletion') await db.manager.delete(ShellyNgChannelEntity, physical[0].channel.id);
			if (change === 'mapping')
				Object.assign(manager, { propertyMappingStorage: { get: () => ({ read: 'changed' }) } });
			await expect(
				controller.recover(
					recoveryActor,
					physical[0].device.id,
					physical[0].channel.id,
					property(0, PropertyCategory.COMMAND).id,
					dto,
				),
			).rejects.toThrow();
			expect(
				await new ShellyCoverOrderingService(db.getRepository(ShellyCoverOrderingEntity)).blocked(physicalIdentity),
			).toBe(true);
			expect(await db.manager.count(ShellyCoverRecoveryEntity)).toBe(0);
		},
	);
	it('keeps the token blocked and retires read authority after a recovery status timeout', async () => {
		const { token } = await reserveRecovery();
		const { controller, dto } = await recoveryContext();
		transports[0].pre = () => HOLD;
		await expect(
			controller.recover(
				recoveryActor,
				physical[0].device.id,
				physical[0].channel.id,
				property(0, PropertyCategory.COMMAND).id,
				dto,
			),
		).rejects.toThrow('Fresh guarded cover status unavailable');
		expect((await db.manager.findOneByOrFail(ShellyCoverOrderingEntity, { token })).token).toBe(token);
		expect(await db.manager.count(ShellyCoverRecoveryEntity)).toBe(0);
		transports[0].answer(transports[0].frames[0], { ...transports[0].state, tag: null });
		expect(await db.manager.count(ShellyCoverRecoveryEntity)).toBe(0);
	});
	it('rolls back token deletion on audit failure and refuses replayed contexts across restart', async () => {
		const { physicalIdentity, token } = await reserveRecovery();
		const { controller, dto } = await recoveryContext();
		await db.query(
			`CREATE TRIGGER fail_cover_audit BEFORE INSERT ON devices_shelly_ng_cover_recoveries BEGIN SELECT RAISE(ABORT, 'audit unavailable'); END`,
		);
		await expect(
			controller.recover(
				recoveryActor,
				physical[0].device.id,
				physical[0].channel.id,
				property(0, PropertyCategory.COMMAND).id,
				dto,
			),
		).rejects.toThrow('audit unavailable');
		await db.query('DROP TRIGGER fail_cover_audit');
		expect((await db.manager.findOneByOrFail(ShellyCoverOrderingEntity, { physicalIdentity })).token).toBe(token);
		expect(await db.manager.count(ShellyCoverRecoveryEntity)).toBe(0);
		const restarted = new ShellyCoverRecoveryService(db, metadata, sources, manager, recoveryLane, structure);
		await expect(
			restarted.recover(
				'operator',
				physical[0].device.id,
				physical[0].channel.id,
				property(0, PropertyCategory.COMMAND).id,
				dto.data,
			),
		).rejects.toThrow('context expired');
	});
	it('refuses overlapping recoveries and commands while a distinct fresh status is pending, fencing old aliases and sibling effects', async () => {
		await reserveRecovery();
		await db.manager.insert(ShellyNgChannelPropertyEntity, {
			id: uuid(),
			channel: physical[0].channel.id,
			category: PropertyCategory.TILT,
			dataType: DataTypeType.UCHAR,
			format: [0, 100],
			permissions: [PermissionType.READ_WRITE],
		} as never);
		physical[0].properties.push(
			await db.manager.findOneByOrFail(ShellyNgChannelPropertyEntity, {
				channel: { id: physical[0].channel.id },
				category: PropertyCategory.TILT,
			}),
		);
		const first = await recoveryContext(),
			second = await recoveryContext();
		const old = guards.capture();
		const updates = await Promise.all(
			[PropertyCategory.COMMAND, PropertyCategory.POSITION, PropertyCategory.TILT].map(async (category) => {
				const p = await metadata.findOne(property(0, category).id);
				const c = p.channel as ChannelEntity;
				return {
					device: c.device as DeviceEntity,
					channel: c,
					property: p,
					value: category === PropertyCategory.COMMAND ? 'open' : 50,
				};
			}),
		);
		for (const update of updates)
			windows.open({
				canonicalTarget: { deviceId: update.device.id, channelId: update.channel.id, propertyId: update.property.id },
				requestedTargets: [{ deviceId: 'alias-device', channelId: 'alias-channel', propertyId: 'alias-property' }],
				commandedValue: update.value,
				previousValue: null,
				ttlMs: 30000,
				effectScope: `shelly-ng:${first.context.physical_identity}`,
			});
		transports[0].pre = () => HOLD;
		const pending = first.controller.recover(
			recoveryActor,
			physical[0].device.id,
			physical[0].channel.id,
			property(0, PropertyCategory.COMMAND).id,
			first.dto,
		);
		for (const update of updates) {
			expect(windows.get(update.property.id)).toBeNull();
			expect(old.isCurrent(update)).toBe(false);
		}
		const during = guards.capture();
		await until(() => transports[0].frames.length === 1);
		await expect(
			second.controller.recover(
				recoveryActor,
				physical[0].device.id,
				physical[0].channel.id,
				property(0, PropertyCategory.COMMAND).id,
				second.dto,
			),
		).rejects.toThrow(/context expired|already in progress/);
		expect((await send('open', property(0, PropertyCategory.COMMAND).id)).success).toBe(false);
		expect(transports[0].frames).toHaveLength(1);
		transports[0].answer(transports[0].frames[0], { ...transports[0].state, tag: null });
		await pending;
		for (const update of updates) {
			expect(old.isCurrent(update)).toBe(false);
			expect(during.isCurrent(update)).toBe(false);
			expect(guards.capture().isCurrent(update)).toBe(true);
		}
	});
	it('rejects recovery for the full post-response polling lifetime even after prepared work is disposed', async () => {
		transports[0].setRequestTimeoutForTest(10);
		transports[0].post = () => HOLD;
		const output = await metadata.findOne(property(0, PropertyCategory.COMMAND).id);
		const channel = output.channel as ChannelEntity;
		const update = { property: output, channel, device: channel.device as DeviceEntity, value: 'open' };
		const original = manager.prepareCoverAction.bind(manager) as DelegatesManagerService['prepareCoverAction'];
		let captured: Awaited<ReturnType<DelegatesManagerService['prepareCoverAction']>>;
		jest.spyOn(manager, 'prepareCoverAction').mockImplementation(async (target) => {
			const prepared = await original(target);
			if (target.property.id === output.id) captured = prepared;
			return prepared;
		});
		const pending = dispatcher.dispatchBatch([update], { ttlMs: 5000 });
		await until(() => transports[0].frames.length >= 3);
		const oldSession = manager
			.get(update.device.identifier)
			.prepareCoverSession(
				'cover:0',
				physical[0].device.canonicalMac,
				new ShellyCoverOrderingService(db.getRepository(ShellyCoverOrderingEntity)),
			);
		expect(oldSession.hasActiveDispatch()).toBe(true);
		captured.dispose();
		await reserveRecovery();
		const { controller, dto } = await recoveryContext();
		await expect(
			controller.recover(recoveryActor, physical[0].device.id, physical[0].channel.id, output.id, dto),
		).rejects.toThrow('active or prepared');
		expect(oldSession.identityIsCurrent()).toBe(false);
		expect(oldSession.hasActiveDispatch()).toBe(true);
		transports[0].answer(transports[0].frames[2], { ...transports[0].state, tag: transports[0].actionTag });
		expect((await pending).success).toBe(false);
		await until(() => !oldSession.hasActiveDispatch());
		expect(await db.manager.count(ShellyCoverRecoveryEntity)).toBe(0);
		expect(await db.manager.count(ShellyCoverOrderingEntity)).toBe(1);
	});
	it.each(['metadata-during-read', 'disconnect-during-read', 'disconnect-during-audit'] as const)(
		'keeps ordering blocked on %s',
		async (change) => {
			const { token } = await reserveRecovery();
			const { controller, dto } = await recoveryContext();
			if (change === 'disconnect-during-audit')
				db.subscribers.push({
					listenTo: () => ShellyCoverRecoveryEntity,
					afterInsert: () => transports[0].socketDisconnectForTest(),
				});
			else transports[0].pre = () => HOLD;
			const pending = controller.recover(
				recoveryActor,
				physical[0].device.id,
				physical[0].channel.id,
				property(0, PropertyCategory.COMMAND).id,
				dto,
			);
			const rejected = expect(pending).rejects.toThrow();
			if (change !== 'disconnect-during-audit') {
				await until(() => transports[0].frames.length === 1);
				if (change === 'metadata-during-read')
					await db.manager.update(ShellyNgChannelPropertyEntity, property(0, PropertyCategory.TYPE).id, {
						format: ['curtain'],
					});
				else transports[0].socketDisconnectForTest();
				transports[0].answer(transports[0].frames[0], { ...transports[0].state, tag: null });
			}
			await rejected;
			expect((await db.manager.findOneByOrFail(ShellyCoverOrderingEntity, { token })).token).toBe(token);
			expect(await db.manager.count(ShellyCoverRecoveryEntity)).toBe(0);
		},
	);
	it('applies incremental migration 42 and refuses to discard durable operator acceptance history', async () => {
		const runner = db.createQueryRunner();
		const migration = new AddShellyCoverRecoveries1000000000042();
		await migration.down(runner);
		await migration.up(runner);
		const table = await runner.getTable('devices_shelly_ng_cover_recoveries');
		const column = db.getMetadata(ShellyCoverRecoveryEntity).findColumnWithPropertyName('observedPosition');
		expect(table.findColumnByName('observedPosition').type).toBe('real');
		expect(column.type).toBe(table.findColumnByName('observedPosition').type);
		transports[0].state.current_pos = 40.25;
		await reserveRecovery();
		const { controller, dto } = await recoveryContext();
		await controller.recover(
			recoveryActor,
			physical[0].device.id,
			physical[0].channel.id,
			property(0, PropertyCategory.COMMAND).id,
			dto,
		);
		await expect(migration.down(runner)).rejects.toThrow('Cannot discard');
		expect(await db.manager.count(ShellyCoverRecoveryEntity)).toBe(1);
		expect((await db.manager.find(ShellyCoverRecoveryEntity))[0].observedPosition).toBe(40.25);
		await runner.release();
	});
	it.each(['queued', 'auth-retry'] as const)(
		'revokes %s physical sends before await and refuses recovery during active local dispatch',
		async (phase) => {
			let release: () => void;
			const gate = new Promise<void>((resolve) => {
				release = resolve;
			});
			if (phase === 'queued')
				transports[0].pre = (raw) => {
					transports[0].gate = gate;
					return raw;
				};
			else transports[0].actionResponse = () => HOLD;
			const pending = send('open', property(0, PropertyCategory.COMMAND).id, 3000);
			await until(async () => (await db.manager.count(ShellyCoverOrderingEntity)) === 1);
			if (phase === 'auth-retry') {
				await until(() => transports[0].frames.some((frame) => frame.method === 'Cover.Open'));
				transports[0].gate = gate;
				transports[0].answerError(transports[0].frames.find((frame) => frame.method === 'Cover.Open'));
			}
			const { controller, dto } = await recoveryContext();
			await expect(
				controller.recover(
					recoveryActor,
					physical[0].device.id,
					physical[0].channel.id,
					property(0, PropertyCategory.COMMAND).id,
					dto,
				),
			).rejects.toThrow('active or prepared');
			release();
			expect((await pending).success).toBe(false);
			await new Promise<void>((resolve) => setTimeout(resolve, 20));
			expect(transports[0].frames.filter((frame) => frame.method === 'Cover.Open')).toHaveLength(
				phase === 'queued' ? 0 : 1,
			);
			if (phase === 'queued') await until(async () => (await db.manager.count(ShellyCoverOrderingEntity)) === 0);
			else expect(await db.manager.count(ShellyCoverOrderingEntity)).toBe(1);
			expect(await db.manager.count(ShellyCoverRecoveryEntity)).toBe(0);
		},
	);
	it.each([false, true])(
		'routes real HAP group position through the qualified core proof (partial=%s)',
		async (partial) => {
			await runtime.refresh();
			const channel = await db.manager.findOneOrFail(VirtualChannelEntity, {
				where: { id: group },
				relations: ['device', 'properties'],
			});
			const device = channel.device as VirtualDeviceEntity;
			device.channels = [channel];
			device.status = { online: true } as DeviceEntity['status'];
			for (const property of channel.properties) property.channel = channel;
			const hapRegistry = new HomeKitMapperRegistryService(new HomeKitPropertyStateService(producers, sources));
			const hapDispatch = new HomeKitCommandDispatcher({
				canExecuteCompositeProperty: () => true,
				executePropertyCommandById: (id: string, value: number) => send(value, id),
			} as never);
			const staged = hapRegistry.buildAccessory(device, hapDispatch);
			hapRegistry.commitStaged(staged);
			const service = staged.accessory.getService(Service.WindowCovering);
			const target = service.getCharacteristic(Characteristic.TargetPosition);
			const actual = service.getCharacteristic(Characteristic.CurrentPosition);
			expect(await actual.handleGetRequest()).toBe(40);
			if (partial) transports[0].actionResponse = () => ({ refused: true });
			if (partial) await expect(target.handleSetRequest(70)).rejects.toBe(HAPStatus.SERVICE_COMMUNICATION_FAILURE);
			else await target.handleSetRequest(70);
			await runtime.refresh();
			if (partial) await expect(actual.handleGetRequest()).rejects.toBe(HAPStatus.SERVICE_COMMUNICATION_FAILURE);
			else expect(await actual.handleGetRequest()).toBe(70);
			expect(
				staged.accessory
					.getService(Service.WindowCovering)
					.testCharacteristic(Characteristic.CurrentHorizontalTiltAngle),
			).toBe(false);
		},
	);

	it.each([0, 37, 100])(
		'confirms a group percentage target %s only after fresh idle physical feedback',
		async (target) => {
			const result = await send(target, groupPosition);
			expect(result.composite.children.map((child) => ({ status: child.status, reason: child.reason }))).toEqual([
				expect.objectContaining({ status: 'confirmed' }),
				expect.objectContaining({ status: 'confirmed' }),
			]);
			expect(result.composite.children.every((child) => child.reason === 'cover_target_observed')).toBe(true);
			for (const rpc of transports) {
				expect(rpc.frames.map((frame) => frame.method)).toEqual([
					'Cover.GetStatus',
					'Cover.GoToPosition',
					'Cover.GetStatus',
				]);
				expect(rpc.frames[1].params).toMatchObject({ id: 0, pos: target, tag: expect.any(String) as string });
			}
		},
	);
	it.each(['moving', 'wrong target', 'obstruction', 'unknown position'])(
		'keeps POSITION partial after %s then read failure, without rewriting successful sibling feedback',
		async (failure) => {
			transports[0].post = (raw) => {
				transports[0].failStatusReads = true;
				return {
					...raw,
					...(failure === 'moving'
						? { state: 'opening' }
						: failure === 'wrong target'
							? { current_pos: 49 }
							: failure === 'obstruction'
								? { errors: ['obstruction'] }
								: { current_pos: null }),
				};
			};
			const result = await send(50, groupPosition, 1500);
			expect(result.composite.status).toBe('partial');
			expect(result.composite.children.filter((child) => child.status === 'confirmed')).toHaveLength(1);
			await runtime.refresh();
			expect(producers.read(groupPosition)?.value ?? null).toBe(failure === 'moving' ? 50 : null);
		},
	);
	it.each(['position', 'tilt'] as const)(
		'requires post-response readback for %s, not an RPC acknowledgement',
		async (kind) => {
			let target = groupPosition;
			if (kind === 'tilt') target = await installTilt();
			transports[0].setRequestTimeoutForTest(0.1);
			transports[0].post = () => HOLD;
			const issued = send(60, target, 1500);
			await until(() => transports[0].frames.length >= 3);
			const pendingFrame = transports[0].frames[2];
			const result = await issued;
			expect(result.composite.status).toBe('partial');
			transports[0].answer(pendingFrame, { ...transports[0].state, tag: transports[0].actionTag });
			expect(
				windows.get(property(0, kind === 'position' ? PropertyCategory.POSITION : PropertyCategory.TILT).id),
			).toBeNull();
		},
	);
	const installTilt = async () => {
		const id = uuid();
		await db.manager.insert(VirtualChannelPropertyEntity, {
			id,
			channel: group,
			category: PropertyCategory.TILT,
			dataType: DataTypeType.UCHAR,
			format: [0, 100],
			step: 1,
			permissions: [PermissionType.READ_ONLY],
			valueOrigin: VirtualValueOrigin.DERIVED,
		} as never);
		for (let i = 0; i < physical.length; i++) {
			const tiltId = uuid();
			await db.manager.insert(ShellyNgChannelPropertyEntity, {
				id: tiltId,
				channel: physical[i].channel.id,
				identifier: 'slat_pos',
				category: PropertyCategory.TILT,
				dataType: DataTypeType.UCHAR,
				format: [0, 100],
				step: 1,
				permissions: [PermissionType.READ_WRITE],
			} as never);
			const tilt = await db.manager.findOne(ShellyNgChannelPropertyEntity, {
				where: { id: tiltId },
				relations: ['channel', 'channel.device'],
			});
			physical[i].properties.push(tilt);
			transports[i].state.slat_pos = 20;
		}
		const dto = await configs.getLightGroup(group);
		await configs.configureLightGroup(group, {
			expectedRevision: dto.revision,
			profile: VirtualLightGroupProfile.COVER,
			members: dto.members.map((member) => {
				const i = physical.findIndex((target) => target.channel.id === member.source_channel);
				return {
					sourceChannelId: physical[i].channel.id,
					bindings: [
						...member.bindings.map((binding) => ({
							outputPropertyId: binding.output_property,
							sourcePropertyId: binding.source_property,
						})),
						{ outputPropertyId: id, sourcePropertyId: property(i, PropertyCategory.TILT).id },
					],
				};
			}),
		} as never);
		for (let i = 0; i < transports.length; i++) {
			await manager['unbindSamples'](manager.get(physical[i].device.identifier));
			await manager['bindSampleSources'](manager.get(physical[i].device.identifier), physical[i].device);
			emitRaw(i, transports[i].state);
		}
		await until(() => values.readQualifiedSample(property(0, PropertyCategory.TILT), 300000)?.value === 20);
		return id;
	};
	it.each([{ dataType: DataTypeType.FLOAT, format: [-90, 90], step: 1 }, { identifier: 'operator-renamed-slat' }])(
		'refuses queued native slat samples after incompatible metadata drift: %j',
		async (metadata) => {
			const tilt = await installTilt();
			await db.manager.update(ShellyNgChannelPropertyEntity, property(0, PropertyCategory.TILT).id, metadata);
			emitRaw(0, { ...transports[0].state, slat_pos: 70 });
			await until(() => values.readQualifiedSample(property(0, PropertyCategory.TILT), 300000) === null);
			const result = await send(70, tilt);
			expect(result.success).toBe(false);
			expect(result.composite.children.some((child) => child.status === 'unavailable')).toBe(true);
			expect(transports[0].frames.some((frame) => frame.method === 'Cover.GoToPosition')).toBe(false);
		},
	);
	it.each([-1, 101])('refuses tilt readiness for out-of-range native slat status %p', async (slat) => {
		await installTilt();
		const delegate = manager.get(physical[0].device.identifier);
		Object.assign(delegate.covers.get(0), { slat_pos: slat });
		const target = {
			device: physical[0].device,
			channel: physical[0].channel,
			property: property(0, PropertyCategory.TILT),
			value: 70,
		};
		expect((await manager.coverCommandReadiness(target)).commandable).toBe(false);
		expect(await manager.prepareCoverAction(target)).toBeNull();
		expect(transports[0].frames).toEqual([]);
	});

	it('commands native slat percentages without inventing an angle or a matching vertical position', async () => {
		const tilt = await installTilt();
		const result = await send(70, tilt);
		expect(result.composite.status).toBe('confirmed');
		for (const rpc of transports) expect(rpc.frames[1].params).toMatchObject({ slat_pos: 70 });
		await runtime.refresh();
		expect(producers.read(tilt)?.value).toBe(70);
		expect(producers.read(groupPosition)?.value).toBe(40);
	});

	it('confirms tagged motion begun through real RPC, sample admission and composite windows without inventing endpoint state', async () => {
		const result = await send();
		expect(result.composite.status).toBe('confirmed');
		expect(result.composite.children.every((child) => child.reason === 'cover_action_begun')).toBe(true);
		for (const rpc of transports) {
			expect(rpc.frames.map((frame) => frame.method)).toEqual(['Cover.GetStatus', 'Cover.Open', 'Cover.GetStatus']);
			expect(rpc.frames[1].params.tag).toHaveLength(20);
		}
		await runtime.refresh();
		expect(runtime.getReportedState(group).properties.get(PropertyCategory.STATUS).value).toBe('opening');
		expect(producers.read(groupPosition)?.value).toBe(40);
		const type = runtime.getReportedModel(group).properties.find((field) => field.category === PropertyCategory.TYPE);
		expect(type).toMatchObject({ value: 'blind', provenance: 'configured' });
		expect(values.readQualifiedSample(property(0, PropertyCategory.TYPE), 300000)).toBeNull();
		expect(values.readQualifiedSample(property(0, PropertyCategory.COMMAND), 300000)).toBeNull();
		expect(await db.manager.count(ShellyCoverOrderingEntity)).toBe(0);
	});
	it.each(['open', 'close', 'stop'])(
		'confirms explicit terminal/no-op %s from a fresh distinct status request',
		async (action) => {
			for (const rpc of transports) {
				rpc.state = {
					...rpc.state,
					state: action === 'open' ? 'open' : action === 'close' ? 'closed' : 'stopped',
					current_pos: action === 'open' ? 100 : action === 'close' ? 0 : 40,
				};
				rpc.post = (raw) => ({
					...raw,
					state: action === 'open' ? 'open' : action === 'close' ? 'closed' : 'stopped',
					tag: 'old-noop-tag',
				});
			}
			expect((await send(action)).composite.status).toBe('confirmed');
		},
	);
	it.each([
		['wrong tag', { tag: 'wrong' }],
		['missing tag', { tag: undefined }],
		['wrong direction', { state: 'closing' }],
		['calibrating', { state: 'calibrating' }],
		['unknown state', { state: 'unknown' }],
		['null position', { current_pos: null }],
		['out-of-range position', { current_pos: 101 }],
		['uncalibrated', { pos_control: false }],
		['obstruction', { errors: ['obstruction'] }],
	] as const)('does not confirm %s while retaining other member success', async (_name, override) => {
		// End via the bounded read timeout, leaving parent-finalization budget under host load.
		// Dedicated ACK/deadline cases separately exercise absolute composite expiration.
		let observed = false;
		transports[0].post = (raw) => {
			if (observed) return HOLD;
			observed = true;
			return { ...raw, ...override };
		};
		const result = await send('open', groupCommand, 3000);
		if (result.composite?.status !== 'partial')
			throw new Error(`Unexpected member outcomes: ${JSON.stringify(result)}`);
		expect(result.composite.status).toBe('partial');
		if (
			[
				'null position',
				'out-of-range position',
				'uncalibrated',
				'obstruction',
				'calibrating',
				'unknown state',
				'missing tag',
			].includes(_name)
		)
			expect(values.readQualifiedSample(property(0, PropertyCategory.POSITION), 300000)).toBeNull();

		expect(result.composite.children.filter((child) => child.status === 'confirmed')).toHaveLength(1);
	});

	it('qualifies ordinary complete raw cover reports and immediately invalidates missing/uncalibrated position without clamping', async () => {
		const emit = (raw: Record<string, unknown>) => emitRaw(0, raw);
		emit({ id: 0, state: 'stopped', current_pos: 42, pos_control: true, tag: null });
		await until(() => values.readQualifiedSample(property(0, PropertyCategory.POSITION), 300000)?.value === 42);
		emit({ id: 0, state: 'stopped', pos_control: false, tag: null });
		await until(() => values.readQualifiedSample(property(0, PropertyCategory.POSITION), 300000) === null);
		const readiness = await platform.getCommandReadiness({
			...physical[0],
			property: property(0, PropertyCategory.COMMAND),
			value: 'open',
		});
		expect(readiness).toMatchObject({ commandable: false, reasons: ['position_unavailable_uncalibrated'] });
	});

	it('does not report a generic imperative STOP echo as native physical stopped state', async () => {
		for (let i = 0; i < 2; i++) {
			const now = new Date();
			await values.writeSampleWithState(property(i, PropertyCategory.STATUS), 'stopped', {
				sampledAt: now,
				receivedAt: now,
				observedAt: now,
				provenance: 'live',
			});
		}
		await runtime.refresh();
		expect(runtime.getReportedState(group).properties.get(PropertyCategory.STATUS).value).toBeNull();
	});
	it('refuses firmware without factual native tag support while retaining actual observations', async () => {
		const raw = { ...transports[0].state };
		delete raw.tag;
		emitRaw(0, raw);
		await until(
			() => values.readQualifiedSample(property(0, PropertyCategory.STATUS), 300000)?.nativeCoverTagPresent === false,
		);
		const readiness = await platform.getCommandReadiness({
			...physical[0],
			property: property(0, PropertyCategory.COMMAND),
			value: 'open',
		});
		expect(readiness.commandable).toBe(false);
		const result = await send('open', groupCommand, 1500);
		expect(result.composite.status).not.toBe('confirmed');
		expect(transports[0].frames).toHaveLength(0);
	});
	it('cannot borrow a newer unrelated same-value sample to qualify an old readback', async () => {
		transports[0].post = () => HOLD;
		const pending = send('open', groupCommand, 600);
		await until(() => transports[0].frames.length >= 3);
		await new Promise<void>((resolve) => setTimeout(resolve, 10));
		emitRaw(0, { id: 0, state: 'opening', current_pos: 40, pos_control: true, tag: 'external' });
		await until(() => values.readQualifiedSample(property(0, PropertyCategory.STATUS), 300000)?.value === 'opening');
		transports[0].answer(transports[0].frames[2], {
			id: 0,
			state: 'opening',
			current_pos: 40,
			pos_control: true,
			tag: transports[0].actionTag,
		});
		const result = await pending;
		expectDeadlineObservation(result);
		expect(result.composite.children.filter((child) => child.status === 'confirmed')).toHaveLength(0);
	});
	it.each([{ current_pos: 55 }, { apower: 12 }, { state: 'opening' }])(
		'refreshes native telemetry delta %j using a distinct full read without cached-field synthesis',
		async (delta) => {
			transports[0].state = { ...transports[0].state, current_pos: 55, state: 'opening' };
			const before = values.readQualifiedSample(property(0, PropertyCategory.STATUS), 300000).acceptanceGeneration;
			emitRaw(0, delta);
			await until(() => values.readQualifiedSample(property(0, PropertyCategory.POSITION), 300000)?.value === 55);
			expect(values.readQualifiedSample(property(0, PropertyCategory.STATUS), 300000).value).toBe('opening');
			expect(
				values.readQualifiedSample(property(0, PropertyCategory.STATUS), 300000).acceptanceGeneration,
			).toBeGreaterThan(before);
			expect(transports[0].frames.map((frame) => frame.method)).toEqual(['Cover.GetStatus']);
			expect(values.readQualifiedSample(property(0, PropertyCategory.COMMAND), 300000)).toBeNull();
		},
	);
	it.each([{ errors: null }, { id: 0, state: 'stopped', current_pos: 40, pos_control: true, errors: null }])(
		'recovers native fault-clear delta %j only from a new complete status read',
		async (delta) => {
			emitRaw(0, { errors: ['obstruction'] });
			await until(
				() =>
					values.readQualifiedSample(property(0, PropertyCategory.STATUS), 300000) === null &&
					values.readQualifiedSample(property(0, PropertyCategory.POSITION), 300000) === null,
			);
			expect(transports[0].frames).toHaveLength(0);
			transports[0].pre = () => HOLD;
			emitRaw(0, delta);
			await until(() => transports[0].frames.length === 1);
			expect(transports[0].frames[0].method).toBe('Cover.GetStatus');
			expect(values.readQualifiedSample(property(0, PropertyCategory.STATUS), 300000)).toBeNull();
			expect(values.readQualifiedSample(property(0, PropertyCategory.POSITION), 300000)).toBeNull();
			// Neither cached position nor cached tag may be promoted by the null delta.
			transports[0].answer(transports[0].frames[0], { id: 0, state: 'stopped', current_pos: 55, pos_control: true });
			await until(() => values.readQualifiedSample(property(0, PropertyCategory.POSITION), 300000)?.value === 55);
			expect(values.readQualifiedSample(property(0, PropertyCategory.STATUS), 300000)).toMatchObject({
				value: 'stopped',
				nativeCoverTagPresent: false,
			});
			expect(
				values.readQualifiedSample(property(0, PropertyCategory.STATUS), 300000).commandObservation,
			).toBeUndefined();
			expect(values.readQualifiedSample(property(0, PropertyCategory.COMMAND), 300000)).toBeNull();
		},
	);
	it.each([{ errors: ['obstruction'] }, { errors: 'obstruction' }, { errors: {} }, { errors: 1 }, { errors: false }])(
		'keeps nonempty or malformed native errors %j invalid without a refresh',
		async ({ errors }) => {
			emitRaw(0, { errors });
			await until(
				() =>
					values.readQualifiedSample(property(0, PropertyCategory.STATUS), 300000) === null &&
					values.readQualifiedSample(property(0, PropertyCategory.POSITION), 300000) === null,
			);
			expect(transports[0].frames).toHaveLength(0);
			expect(values.readQualifiedSample(property(0, PropertyCategory.COMMAND), 300000)).toBeNull();
		},
	);
	it.each([
		{ id: 1 },
		{ state: 'unknown' },
		{ current_pos: null },
		{ current_pos: 101 },
		{ pos_control: false },
		{ tag: {} },
		{ state: 'open', current_pos: 40 },
		{ errors: ['obstruction'] },
	])('keeps a complete fault-clear envelope with invalid fields %j unavailable without a refresh', async (invalid) => {
		emitRaw(0, { id: 0, state: 'stopped', current_pos: 40, pos_control: true, errors: null, ...invalid });
		await until(
			() =>
				values.readQualifiedSample(property(0, PropertyCategory.STATUS), 300000) === null &&
				values.readQualifiedSample(property(0, PropertyCategory.POSITION), 300000) === null,
		);
		expect(transports[0].frames).toHaveLength(0);
		expect(values.readQualifiedSample(property(0, PropertyCategory.COMMAND), 300000)).toBeNull();
	});
	it('admits complete valid native status without errors directly without a refresh or command proof', async () => {
		emitRaw(0, { id: 0, state: 'opening', current_pos: 55, pos_control: true, tag: 'external' });
		await until(() => values.readQualifiedSample(property(0, PropertyCategory.POSITION), 300000)?.value === 55);
		expect(values.readQualifiedSample(property(0, PropertyCategory.STATUS), 300000).value).toBe('opening');
		expect(values.readQualifiedSample(property(0, PropertyCategory.STATUS), 300000).commandObservation).toBeUndefined();
		expect(transports[0].frames).toHaveLength(0);
		expect(values.readQualifiedSample(property(0, PropertyCategory.COMMAND), 300000)).toBeNull();
	});
	it('discards an in-flight refresh overtaken by a delta and coalesces one newer full read', async () => {
		transports[0].pre = () => HOLD;
		emitRaw(0, { current_pos: 50 });
		await until(() => transports[0].frames.length === 1);
		emitRaw(0, { current_pos: 60 });
		transports[0].state.current_pos = 60;
		transports[0].pre = (raw) => raw;
		transports[0].answer(transports[0].frames[0], { ...transports[0].state, current_pos: 50 });
		await until(() => values.readQualifiedSample(property(0, PropertyCategory.POSITION), 300000)?.value === 60);
		expect(transports[0].frames).toHaveLength(2);
	});
	it('coalesces normal delta bursts and invalidates on failed full refresh without minting command proof', async () => {
		transports[0].state.current_pos = 55;
		emitRaw(0, { apower: 1 });
		await until(() => values.readQualifiedSample(property(0, PropertyCategory.POSITION), 300000)?.value === 55);
		const original = values.readQualifiedSample(property(0, PropertyCategory.POSITION), 300000);
		transports[0].pre = () => HOLD;
		emitRaw(0, { apower: 1 });
		emitRaw(0, { current_pos: 41 });
		emitRaw(0, { state: 'opening' });
		await until(() => transports[0].frames.length === 2);
		expect(values.readQualifiedSample(property(0, PropertyCategory.POSITION), 300000)).toMatchObject({
			value: 55,
			acceptanceGeneration: original.acceptanceGeneration,
			sampledAt: original.sampledAt,
		});
		await until(() => values.readQualifiedSample(property(0, PropertyCategory.POSITION), 300000) === null);
		expect(values.readQualifiedSample(property(0, PropertyCategory.STATUS), 300000)).toBeNull();
		expect(transports[0].frames).toHaveLength(2);
	});
	it.each(['disconnect', 'remap', 'newer full fault'])('fences a pending normal refresh across %s', async (change) => {
		transports[0].pre = () => HOLD;
		emitRaw(0, { current_pos: 55 });
		await until(() => transports[0].frames.length === 1);
		if (change === 'disconnect') transports[0].socketDisconnectForTest();
		else if (change === 'remap') manager.get(physical[0].device.identifier).setSampleComponentKeys([]);
		else {
			emitRaw(0, { id: 0, state: 'stopped', current_pos: null, pos_control: false, errors: ['obstruction'] });
			await until(() => values.readQualifiedSample(property(0, PropertyCategory.POSITION), 300000) === null);
		}
		transports[0].answer(transports[0].frames[0], {
			id: 0,
			state: 'opening',
			current_pos: 55,
			pos_control: true,
			tag: 'external',
		});
		await new Promise<void>((resolve) => setTimeout(resolve, 20));
		expect(values.readQualifiedSample(property(0, PropertyCategory.POSITION), 300000)?.value).not.toBe(55);
	});
	it.each([
		{ apower: 12 },
		{ errors: null },
		{ id: 0, state: 'opening', current_pos: 40, pos_control: true, errors: null },
	])(
		'normal refreshed status after delta %j with an action tag cannot confirm an ACK-only command readback',
		async (delta) => {
			transports[0].post = () => HOLD;
			transports[0].setRequestTimeoutForTest(HELD_REQUEST_TIMEOUT_S);
			const pending = send('open', groupCommand, HELD_COMMAND_TTL_MS);
			await until(() => transports[0].frames.length >= 3);
			emitRaw(0, delta);
			await until(() => transports[0].frames.length >= 4);
			transports[0].answer(transports[0].frames[3], {
				id: 0,
				state: 'opening',
				current_pos: 40,
				pos_control: true,
				tag: transports[0].actionTag,
			});
			await until(() => values.readQualifiedSample(property(0, PropertyCategory.STATUS), 300000)?.value === 'opening');
			expect(windows.get(property(0, PropertyCategory.COMMAND).id)?.state).toBe('pending');
			expectDeadlineObservation(await pending);
		},
	);
	it('ACK-only stays pending, times out and cannot be repaired by a late readback', async () => {
		const startedAt = Date.now();
		const diagnostics: string[] = [];
		let observing = true;
		const text = (value: unknown): string | null => (typeof value === 'string' ? value.slice(0, 256) : null);
		const record = (kind: string, ...fields: Array<string | number | boolean | null>): void => {
			try {
				if (!observing) return;
				diagnostics.push(JSON.stringify([Date.now() - startedAt, kind, ...fields]).slice(0, 512));
				if (diagnostics.length > 128) diagnostics.shift();
			} catch {
				// Primitive-only bounded diagnostics must never affect the command or transport.
			}
		};
		const priorFrameObservers = transports.map((transport) => transport.onFrameForTest);
		for (const [index, transport] of transports.entries())
			transport.onFrameForTest = (method, id) => record('frame', index, text(method), id);
		const onProgress = (event: {
			sequence: number;
			deadlineAt: number;
			children: Array<{ status: string; reason?: string }>;
		}): void => {
			try {
				record('progress', event.sequence, event.deadlineAt - Date.now());
				for (const [index, child] of event.children.slice(0, 8).entries())
					record('progress-child', event.sequence, index, text(child.status), text(child.reason));
			} catch {
				// An observer must never throw back into the synchronous event emitter.
			}
		};
		events.on('DevicesModule.CompositeCommand.Progress', onProgress);
		try {
			transports[0].post = () => HOLD;
			// Keep the held read alive beyond the parent deadline so expiry precedes the late reply.
			transports[0].setRequestTimeoutForTest(HELD_REQUEST_TIMEOUT_S);
			const pending = send('open', groupCommand, HELD_COMMAND_TTL_MS);
			// Observe a side branch without replacing/awaiting pending or changing its rejection.
			void pending.then(
				(result) => {
					try {
						record('settled', result.success, text(result.reason), text(result.composite?.status));
						for (const [index, child] of (result.composite?.children ?? []).slice(0, 8).entries())
							record('terminal-child', index, text(child.status), text(child.reason));
					} catch {
						// Diagnostics must not create an unhandled rejection or alter the original result.
					}
				},
				(error: unknown) => {
					try {
						record(
							'rejected',
							error instanceof Error ? text(error.name) : typeof error,
							error instanceof Error ? text(error.message) : null,
						);
					} catch {
						// The original pending promise still rejects at its existing await.
					}
				},
			);
			try {
				await until(() => transports[0].frames.length >= 3);
			} catch (error) {
				throw new Error(
					`Fixture did not reach expected transport boundary; ACK-only diagnostics: ${JSON.stringify(diagnostics)}`,
					{ cause: error },
				);
			}
			expect(windows.get(property(0, PropertyCategory.COMMAND).id)?.state).toBe('pending');
			const result = await pending;
			expectDeadlineObservation(result);
			const terminal = JSON.stringify(result);
			transports[0].answer(transports[0].frames[2], { ...transports[0].state, tag: transports[0].actionTag });
			await new Promise<void>((resolve) => setTimeout(resolve, 10));
			expect(result.composite.children.filter((child) => child.status === 'confirmed')).toHaveLength(0);
			expect(JSON.stringify(result)).toBe(terminal);
		} finally {
			observing = false;
			events.off('DevicesModule.CompositeCommand.Progress', onProgress);
			for (const [index, transport] of transports.entries()) transport.onFrameForTest = priorFrameObservers[index];
		}
	});

	it('does not admit a pre-action/status replay while the action RPC response is pending', async () => {
		const initial = values.readQualifiedSample(property(0, PropertyCategory.STATUS), 300000).acceptanceGeneration;
		transports[0].actionResponse = () => HOLD;
		const pending = send('open', groupCommand, 1500);
		await until(() => transports[0].frames.length >= 2);
		transports[0].answer(transports[0].frames[0], { ...transports[0].state, tag: transports[0].actionTag });
		expect(windows.get(property(0, PropertyCategory.COMMAND).id)?.state).toBe('pending');
		expect(values.readQualifiedSample(property(0, PropertyCategory.STATUS), 300000).acceptanceGeneration).toBe(initial);
		transports[0].answer(transports[0].frames[1], null);
		expect((await pending).composite.status).toBe('confirmed');
	});
	it('direct STOP supersedes the pending group OPEN readback and a late old reply cannot revive it', async () => {
		transports[0].post = () => HOLD;
		transports[0].setRequestTimeoutForTest(HELD_REQUEST_TIMEOUT_S);
		const old = send('open', groupCommand, HELD_COMMAND_TTL_MS);
		await until(() => transports[0].frames.length >= 3);
		const oldRead = transports[0].frames[2];
		const oldTag = transports[0].actionTag;
		transports[0].post = (raw) => raw;
		const stopped = await send('stop', property(0, PropertyCategory.COMMAND).id);
		expect(stopped.composite.status).toBe('confirmed');
		expect(transports[0].actionTag).not.toBe(oldTag);
		const superseded = await old;
		expect(superseded.success).toBe(false);
		transports[0].answer(oldRead, { id: 0, state: 'opening', current_pos: 40, pos_control: true, tag: oldTag });
		await new Promise<void>((resolve) => setTimeout(resolve, 10));
		expect(superseded.composite.children.some((child) => child.status === 'superseded')).toBe(true);
		expect(values.readQualifiedSample(property(0, PropertyCategory.STATUS), 300000)?.value).toBe('stopped');
	});
	it('releases only proven unsent action ordering after a queued-send guard rejection, including a new session', async () => {
		let release: () => void;
		transports[0].pre = (raw) => {
			transports[0].gate = new Promise<void>((resolve) => {
				release = resolve;
			});
			return raw;
		};
		const old = send('open', groupCommand, 5000);
		await until(
			async () => (await db.manager.count(ShellyCoverOrderingEntity)) === 1 && transports[1].frames.length >= 3,
		);
		await send(60, property(0, PropertyCategory.POSITION).id);
		release();
		expect((await old).success).toBe(false);
		await until(async () => (await db.manager.count(ShellyCoverOrderingEntity)) === 0);
		expect(transports[0].frames.some((frame) => frame.method === 'Cover.Open')).toBe(false);
		transports[0].pre = (raw) => raw;
		expect((await send('open', property(0, PropertyCategory.COMMAND).id)).success).toBe(true);
		// Drop the cached session and recreate journal access, as after process restart.
		(
			manager.get(physical[0].device.identifier) as unknown as { coverSessions: Map<number, unknown> }
		).coverSessions.clear();
		Object.assign(manager, {
			coverOrdering: new ShellyCoverOrderingService(db.getRepository(ShellyCoverOrderingEntity)),
		});
		expect((await send('stop', property(0, PropertyCategory.COMMAND).id)).success).toBe(true);
	});

	it('retires a timed-out never-sent reservation and fences a later connect release', async () => {
		let release: () => void;
		transports[0].pre = (raw) => {
			transports[0].gate = new Promise<void>((resolve) => {
				release = resolve;
			});
			return raw;
		};
		const old = send('open', groupCommand, 5000);
		await until(
			async () => (await db.manager.count(ShellyCoverOrderingEntity)) === 1 && transports[1].frames.length >= 3,
		);
		expect((await old).success).toBe(false);
		await until(async () => (await db.manager.count(ShellyCoverOrderingEntity)) === 0);
		release();
		await new Promise<void>((resolve) => setTimeout(resolve, 20));
		expect(transports[0].frames.some((frame) => frame.method === 'Cover.Open')).toBe(false);
		transports[0].pre = (raw) => raw;
		expect((await send('stop', property(0, PropertyCategory.COMMAND).id)).success).toBe(true);
	});
	it('does not resend an expired/superseded cover action during SDK digest authentication retry', async () => {
		transports[0].actionResponse = () => HOLD;
		const old = send('open', groupCommand, 1500);
		await until(() => transports[0].frames.length >= 2);
		await send(60, property(0, PropertyCategory.POSITION).id);
		transports[0].answerError(transports[0].frames[1]);
		expect((await old).success).toBe(false);
		await new Promise<void>((resolve) => setTimeout(resolve, 10));
		expect(transports[0].frames.filter((frame) => frame.method === 'Cover.Open')).toHaveLength(1);
		expect(await db.manager.count(ShellyCoverOrderingEntity)).toBe(1);
		expect(
			await new ShellyCoverOrderingService(db.getRepository(ShellyCoverOrderingEntity)).blocked(
				`${physical[0].device.canonicalMac}|cover:0`,
			),
		).toBe(true);
	});
	it('checks sibling effect ownership at admission and while accepting a proof', async () => {
		let allowed = true;
		const effectId = property(0, PropertyCategory.POSITION).id;
		guards.register({
			capture: () => ({
				isEffectCurrent: (effect) => effect.property.id !== effectId || allowed,
				assertEffectAllowed: async (effect) => {
					if (effect.property.id === effectId && !allowed) throw new Error('Effect reserved');
				},
				isCurrent: (update) => !update || update.property.id !== effectId || allowed,
				assertAllowed: async (update) => {
					if (update.property.id === effectId && !allowed) throw new Error('Effect reserved');
				},
			}),
			assertAllowed: async () => undefined,
		});
		transports[0].post = () => HOLD;
		const old = send('open', groupCommand, 1500);
		await until(() => transports[0].frames.length >= 3);
		allowed = false;
		transports[0].answer(transports[0].frames[2], { ...transports[0].state, tag: transports[0].actionTag });
		expect((await old).success).toBe(false);
	});
	it('a late matched action response establishes ordering only and never repairs the old command result', async () => {
		// The held RPC must remain matchable beyond this command's shorter composite deadline.
		transports[0].setRequestTimeoutForTest(10);
		let sent: () => void;
		const actionSent = new Promise<void>((resolve) => {
			sent = resolve;
		});
		transports[0].actionResponse = () => {
			sent();
			return HOLD;
		};
		let confirmed: () => void;
		const siblingConfirmed = new Promise<void>((resolve) => {
			confirmed = resolve;
		});
		const healthyId = property(1, PropertyCategory.COMMAND).id;
		let healthyWindow: ReturnType<PropertyCommandWindowService['get']>;
		const stopObserving = windows.observeConfirmation((handle) => {
			if (handle.canonicalPropertyId !== healthyId) return;
			healthyWindow = windows.get(healthyId);
			confirmed();
		});
		// Coverage/SQLite preparation is part of the absolute budget. Allow this test's real
		// protocol phases to finish before expiry, rather than assuming they fit in 400 ms.
		const pending = send('open', groupCommand, 5000);
		try {
			await Promise.race([
				Promise.all([actionSent, siblingConfirmed]),
				pending.then((early) => {
					throw new Error(`Required protocol phases missed deadline: ${JSON.stringify(early.composite)}`);
				}),
			]);
		} finally {
			stopObserving();
		}
		expect(healthyWindow.state).toBe('confirmed_grace');
		expect(healthyWindow.confirmedAt).toBeLessThan(healthyWindow.expiresAt);
		const action = transports[0].frames.find((frame) => frame.method === 'Cover.Open');
		expect(action).toBeDefined();
		const result = await pending;
		expect(result.composite.status).toBe('failed');
		expect(result.composite.children.find((child) => child.propertyId === healthyId)).toMatchObject({
			status: 'unavailable',
			reason: 'Physical confirmation observed; final binding validation unavailable before deadline',
		});
		expect(
			result.composite.children.find((child) => child.propertyId === property(0, PropertyCategory.COMMAND).id),
		).toMatchObject({ status: 'timed_out' });
		const terminal = JSON.stringify(result);
		expect(await db.manager.count(ShellyCoverOrderingEntity)).toBe(1);
		const beforeStop = transports[0].frames.length;
		expect((await send('stop', property(0, PropertyCategory.COMMAND).id)).success).toBe(false);
		expect(transports[0].frames).toHaveLength(beforeStop);
		transports[0].answer(action, null);
		await until(async () => (await db.manager.count(ShellyCoverOrderingEntity)) === 0);
		expect(transports[0].frames).toHaveLength(beforeStop); // Late ACK cannot start an expired readback.
		transports[0].actionResponse = () => null;
		expect((await send('stop', property(0, PropertyCategory.COMMAND).id)).success).toBe(true);
		expect(JSON.stringify(result)).toBe(terminal);
	});

	it.each([
		PropertyCategory.TYPE,
		PropertyCategory.STATUS,
		PropertyCategory.POSITION,
		PropertyCategory.COMMAND,
		PropertyCategory.OBSTRUCTION,
	])('excludes the whole member after declared %s metadata disappears', async (category) => {
		await db.manager.delete(ShellyNgChannelPropertyEntity, property(0, category).id);
		const result = await send();
		expect(result.composite.status).toBe('partial');
		expect(transports[0].frames).toHaveLength(0);
		await runtime.refresh();
		expect(runtime.getReportedState(group).properties.get(PropertyCategory.POSITION).value).toBeNull();
		const config = await configs.getLightGroup(group);
		expect(
			config.operations
				.find((operation) => operation.operation === 'open')
				.members.some((member) => !member.commandable && member.reasons.length > 0),
		).toBe(true);
	});
	it('exposes per-operation readiness, preserving observation-only configuration and static TYPE provenance', async () => {
		const ready = await configs.getLightGroup(group);
		expect(
			ready.operations.filter((operation) => operation.commandable).map((operation) => operation.operation),
		).toEqual(['open', 'close', 'stop', 'position']);
		await db.manager.update(ShellyNgChannelPropertyEntity, property(0, PropertyCategory.TYPE).id, {
			format: ['blind', 'curtain'],
		});
		const unconfigured = await configs.getLightGroup(group);
		expect(unconfigured.operations.every((operation) => !operation.commandable)).toBe(true);
		expect(transports.every((rpc) => rpc.frames.length === 0)).toBe(true);
	});
	it('shutdown revokes pending observation authority, stops polling and never replays', async () => {
		transports[0].post = () => HOLD;
		transports[0].setRequestTimeoutForTest(HELD_REQUEST_TIMEOUT_S);
		const pending = send('open', groupCommand, HELD_COMMAND_TTL_MS);
		await until(() => transports[0].frames.length >= 3);
		dispatcher.onModuleDestroy();
		const result = await pending;
		expect(result.success).toBe(false);
		const count = transports[0].frames.length;
		transports[0].answer(transports[0].frames[2], { ...transports[0].state, tag: transports[0].actionTag });
		await new Promise<void>((resolve) => setTimeout(resolve, 80));
		expect(transports[0].frames).toHaveLength(count);
		expect(new PropertyCommandWindowService().get(property(0, PropertyCategory.COMMAND).id)).toBeNull();
	});
	it.each([false, true])(
		'STOP needs explicit nonmoving feedback; unchanged moving position plus injected observation failure (explicit grace expiry=%s)',
		async (expireGrace) => {
			const startedAt = Date.now();
			const contextBefore = {
				metadata: metadata.getGeneration(),
				graph: await graph.revision(),
				config: (await db.manager.findOneByOrFail(VirtualLightGroupConfigEntity, { groupChannelId: group })).revision,
			};
			type Progress = {
				sequence: number;
				revision: number;
				deadlineAt: number;
				children: Array<{ property_id: string; status: string; reason?: string; generation?: string }>;
			};
			const progress: Array<{
				elapsed: number;
				remaining: number;
				sequence: number;
				revision: number;
				children: Progress['children'];
			}> = [];
			const recordProgress = (event: Progress) => {
				progress.push({
					elapsed: Date.now() - startedAt,
					remaining: event.deadlineAt - Date.now(),
					sequence: event.sequence,
					revision: event.revision,
					children: event.children.map(({ property_id, status, reason, generation }) => ({
						property_id,
						status,
						reason,
						generation,
					})),
				});
				if (progress.length > 64) progress.shift();
			};
			events.on('DevicesModule.CompositeCommand.Progress', recordProgress);
			transports[0].state.state = 'opening';
			const unchangedPosition = transports[0].state.current_pos;
			let readMoving: () => void, confirmed: () => void;
			const movingRead = new Promise<void>((resolve) => {
				readMoving = resolve;
			});
			const siblingConfirmed = new Promise<void>((resolve) => {
				confirmed = resolve;
			});
			transports[0].post = (raw) => {
				expect(raw.current_pos).toBe(unchangedPosition);
				readMoving();
				return { ...raw, state: 'opening' };
			};
			const healthyId = property(1, PropertyCategory.COMMAND).id;
			const generations: Array<{ elapsed: number; generation: string | null }> = [];
			const stopGenerations = windows.observeGeneration((propertyId, generation) => {
				if (propertyId !== healthyId) return;
				generations.push({ elapsed: Date.now() - startedAt, generation });
				if (generations.length > 32) generations.shift();
			});
			let progressAtConfirmation: { before: (typeof progress)[number]; after?: (typeof progress)[number] };
			let healthyWindow: ReturnType<PropertyCommandWindowService['get']>;
			const stopObserving = windows.observeConfirmation((handle) => {
				if (handle.canonicalPropertyId !== healthyId) return;
				healthyWindow = windows.get(healthyId);
				progressAtConfirmation = { before: progress.at(-1) };
				queueMicrotask(() => {
					progressAtConfirmation.after = progress.at(-1);
				});
				confirmed();
			});
			// SQLite/coverage preparation belongs to the absolute deadline. Require both
			// actual protocol phases before testing the moving member's intentional expiry.
			const pending = send('stop', groupCommand, 5000).finally(() => {
				events.off('DevicesModule.CompositeCommand.Progress', recordProgress);
				stopGenerations();
			});
			try {
				await Promise.race([
					Promise.all([movingRead, siblingConfirmed]),
					pending.then((early) => {
						throw new Error(`Required STOP phases missed deadline: ${JSON.stringify(early.composite)}`);
					}),
				]);
			} finally {
				stopObserving();
			}
			expect(healthyWindow.state).toBe('confirmed_grace');
			expect(healthyWindow.confirmedAt).toBeLessThan(healthyWindow.expiresAt);
			if (expireGrace) {
				// Expiring an already-confirmed observation window alone is not a new
				// generation or a binding revision and must retain the parent's partial result.
				await new Promise<void>((resolve) =>
					setTimeout(resolve, Math.max(1, healthyWindow.confirmationExpiresAt - Date.now() + 1)),
				);
				expect(windows.get(healthyId)).toBeNull();
			}
			// The actual SDK read error ends this member before parent expiry, leaving
			// time for real durable SQLite validation of the healthy physical proof.
			transports[0].failStatusReads = true;
			const result = await pending;
			if (result.composite.status !== 'partial') {
				const terminalReasons = result.composite.children.map((child) => child.reason);
				throw new Error(
					`STOP composite diagnostic: ${JSON.stringify({
						classification: terminalReasons.includes('Physical generation superseded or cancelled')
							? 'generation_fenced'
							: terminalReasons.includes('Binding revision changed before parent completion')
								? 'final_plan_validation'
								: terminalReasons.some((reason) =>
											reason?.startsWith('Physical confirmation observed; final binding validation'),
									  )
									? 'final_validation_unavailable'
									: progress.some((event) =>
												event.children.some((child) => child.property_id === healthyId && child.status === 'confirmed'),
										  )
										? 'confirmed_child_lost_other_reason'
										: 'healthy_confirmation_not_recorded_in_progress',
						terminal: result.composite,
						contextBefore,
						contextAfter: {
							metadata: metadata.getGeneration(),
							graph: await graph.revision(),
							config: (await db.manager.findOneByOrFail(VirtualLightGroupConfigEntity, { groupChannelId: group }))
								.revision,
						},
						healthy: {
							propertyId: healthyId,
							generation: healthyWindow.generation,
							state: healthyWindow.state,
							openedAt: healthyWindow.openedAt,
							expiresAt: healthyWindow.expiresAt,
							confirmedAt: healthyWindow.confirmedAt,
							confirmationExpiresAt: healthyWindow.confirmationExpiresAt,
							effectScope: healthyWindow.effectScope,
							currentGeneration: windows.peekGeneration(healthyId),
						},
						physicalScopes: physical.map((member) => `shelly-ng:${member.device.canonicalMac}|cover:0`),
						progressAtConfirmation,
						generations,
						progress,
					})}`,
				);
			}
			expect(result.composite.status).toBe('partial');
			expect(result.composite.children.find((child) => child.propertyId === healthyId)).toMatchObject({
				status: 'confirmed',
				reason: 'cover_stopped',
			});
			if (expireGrace) expect(generations.some((event) => event.generation === null)).toBe(false);
			const movingId = property(0, PropertyCategory.COMMAND).id;
			expect(result.composite.children.find((child) => child.propertyId === movingId)).toMatchObject({
				status: 'failed',
			});
			expect(transports[0].frames.filter((frame) => frame.method === 'Cover.Stop')).toHaveLength(1);
			expect(values.readQualifiedSample(property(0, PropertyCategory.COMMAND), 300000)).toBeNull();
			const terminal = JSON.stringify(result);
			emitRaw(0, { ...transports[0].state, state: 'stopped', tag: transports[0].actionTag });
			await until(() => values.readQualifiedSample(property(0, PropertyCategory.STATUS), 300000)?.value === 'stopped');
			expect(values.readQualifiedSample(property(0, PropertyCategory.COMMAND), 300000)).toBeNull();
			expect(JSON.stringify(result)).toBe(terminal);
		},
	);
	it('retains the durable config check independently of an insufficient true synchronous send guard', async () => {
		const output = await metadata.findOne(groupCommand);
		const channel = output.channel as ChannelEntity;
		const plan = await planner.plan([
			{ property: output, channel, device: channel.device as DeviceEntity, value: 'stop' },
		]);
		const generation = metadata.getGeneration();
		const revision = await graph.revision();
		await db.manager.increment(VirtualLightGroupConfigEntity, { groupChannelId: group }, 'revision', 1);
		expect(metadata.getGeneration()).toBe(generation);
		expect(await graph.revision()).toBe(revision);
		expect(plan.isDispatchCurrent()).toBe(true);
		expect(await plan.isCurrent()).toBe(false);
		expect(transports.flatMap((rpc) => rpc.frames)).toEqual([]);
	});
	it('STOP moving-only expiry is timed out, and later stopped feedback cannot repair it', async () => {
		transports[0].state.state = 'opening';
		const position = transports[0].state.current_pos;
		let moving: () => void;
		const movingRead = new Promise<void>((resolve) => {
			moving = resolve;
		});
		transports[0].post = (raw) => {
			expect(raw.current_pos).toBe(position);
			moving();
			return { ...raw, state: 'opening' };
		};
		const pending = send('stop', property(0, PropertyCategory.COMMAND).id, 5000);
		await Promise.race([
			movingRead,
			pending.then((early) => {
				throw new Error(`Moving STOP phases missed: ${JSON.stringify(early.composite)}`);
			}),
		]);
		const result = await pending;
		expect(result.composite.status).toBe('failed');
		expect(result.composite.children).toEqual([expect.objectContaining({ status: 'timed_out' })]);
		expect(transports[0].frames.filter((frame) => frame.method === 'Cover.Stop')).toHaveLength(1);
		expect(values.readQualifiedSample(property(0, PropertyCategory.COMMAND), 300000)).toBeNull();
		const terminal = JSON.stringify(result);
		emitRaw(0, { ...transports[0].state, state: 'stopped', tag: transports[0].actionTag });
		await until(() => values.readQualifiedSample(property(0, PropertyCategory.STATUS), 300000)?.value === 'stopped');
		expect(values.readQualifiedSample(property(0, PropertyCategory.COMMAND), 300000)).toBeNull();
		expect(JSON.stringify(result)).toBe(terminal);
	});
	it('direct POSITION supersedes a group COMMAND across the motor scope and confirms its own target', async () => {
		transports[0].post = () => HOLD;
		const pending = send('open', groupCommand, 1500);
		await until(() => transports[0].frames.length >= 3);
		transports[0].post = (raw) => raw;
		const direct = await send(60, property(0, PropertyCategory.POSITION).id);
		expect(direct.success).toBe(true);
		expect((await pending).composite.children.some((child) => child.status === 'superseded')).toBe(true);
		expect(transports[0].frames.some((frame) => frame.method === 'Cover.GoToPosition')).toBe(true);
	});
	it('blocks a new STOP after an earlier sent action response becomes uncertain, including restart of the ordering service', async () => {
		let sent: () => void, confirmed: () => void;
		const sentAction = new Promise<void>((resolve) => {
			sent = resolve;
		});
		const healthyConfirmed = new Promise<void>((resolve) => {
			confirmed = resolve;
		});
		transports[0].actionResponse = () => {
			sent();
			return HOLD;
		};
		const stopObserving = windows.observeConfirmation((handle) => {
			if (handle.canonicalPropertyId === property(1, PropertyCategory.COMMAND).id) confirmed();
		});
		const pending = send('open', groupCommand, 5000);
		try {
			await Promise.race([
				Promise.all([sentAction, healthyConfirmed]),
				pending.then((early) => {
					throw new Error(`Required uncertain-action phases missed deadline: ${JSON.stringify(early.composite)}`);
				}),
			]);
		} finally {
			stopObserving();
		}
		expect((await pending).composite.status).toBe('partial');
		const ledger = new ShellyCoverOrderingService(db.getRepository(ShellyCoverOrderingEntity));
		expect(await ledger.blocked(`${physical[0].device.canonicalMac}|cover:0`)).toBe(true);
		const configured = await configs.getLightGroup(group);
		expect(
			configured.operations
				.find((operation) => operation.operation === 'open')
				.members.find((member) => member.source_identity === physical[0].channel.id).reasons,
		).toContain('cover_ordering_unresolved_operator_recovery_required');

		const before = transports[0].frames.length;
		const stop = await send('stop');
		expect(stop.composite.status).toBe('partial');
		expect(transports[0].frames).toHaveLength(before);
	});
	it.each(['metadata', 'configuration', 'deletion', 'disconnect'] as const)(
		'fences %s while readback is pending',
		async (change) => {
			transports[0].post = () => HOLD;
			const pending = send('open', groupCommand, 1500);
			await until(() => transports[0].frames.length >= 3);
			if (change === 'metadata')
				await db.manager.update(ShellyNgChannelPropertyEntity, property(0, PropertyCategory.STATUS).id, {
					format: ['stopped'],
				});
			if (change === 'configuration')
				await configs.configureLightGroup(
					group,
					Object.assign(new ConfigureVirtualLightGroupDto(), configuration, { expectedRevision: 1 }),
				);
			if (change === 'deletion') await db.manager.delete(ShellyNgChannelEntity, physical[0].channel.id);
			if (change === 'disconnect') transports[0].socketDisconnectForTest();
			transports[0].answer(transports[0].frames[2], { ...transports[0].state, tag: transports[0].actionTag });
			expect((await pending).success).toBe(false);
		},
	);
});
