import { randomUUID } from 'node:crypto';
import { DataSource, EntityManager } from 'typeorm';

import { Injectable, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';

import { SqliteDataSource } from '../../../common/database/sqlite-data-source';
import { createExtensionLogger } from '../../../common/logger';
import {
	ChannelCategory,
	ConnectionState,
	DataTypeType,
	DeviceCategory,
	EventType,
	PermissionType,
	PropertyCategory,
} from '../../../modules/devices/devices.constants';
import { ChannelsPropertiesService } from '../../../modules/devices/services/channels.properties.service';
import { ChannelsService } from '../../../modules/devices/services/channels.service';
import { DeviceConnectivityService } from '../../../modules/devices/services/device-connectivity.service';
import { DeviceCreationContext } from '../../../modules/devices/services/device-creation-context';
import { DeviceStructureLockService } from '../../../modules/devices/services/device-structure-lock.service';
import { DevicesService } from '../../../modules/devices/services/devices.service';
import { ManagedDeviceCleanup } from '../../../modules/devices/services/managed-device-owner';
import { ConnectionState as DisplayState } from '../../../modules/displays/displays.constants';
import { DisplayEntity } from '../../../modules/displays/entities/displays.entity';
import { DisplayConnectionStateService } from '../../../modules/displays/services/display-connection-state.service';
import { DisplayDeviceLifecycle } from '../../../modules/displays/services/displays.service';
import {
	IManagedExtensionService,
	ServiceState,
} from '../../../modules/extensions/services/managed-extension-service.interface';
import { SpaceEntity } from '../../../modules/spaces/entities/space.entity';
import { SpaceType } from '../../../modules/spaces/spaces.constants';
import { WebsocketGateway } from '../../../modules/websocket/gateway/websocket.gateway';
import { DEVICES_DISPLAY_PLUGIN_NAME, DEVICES_DISPLAY_TYPE, DISPLAY_DEVICE_OWNER } from '../devices-display.constants';
import { DisplayDeviceEntity } from '../entities/devices-display.entity';

const information = [
	PropertyCategory.MANUFACTURER,
	PropertyCategory.MODEL,
	PropertyCategory.SERIAL_NUMBER,
	PropertyCategory.STATUS,
];
const states: Record<DisplayState, ConnectionState> = {
	[DisplayState.CONNECTED]: ConnectionState.CONNECTED,
	[DisplayState.DISCONNECTED]: ConnectionState.DISCONNECTED,
	[DisplayState.LOST]: ConnectionState.LOST,
	[DisplayState.UNKNOWN]: ConnectionState.DISCONNECTED,
};

@Injectable()
export class DisplayDeviceLifecycleService
	implements DisplayDeviceLifecycle, IManagedExtensionService, OnApplicationBootstrap, OnModuleDestroy
{
	readonly owner = { kind: 'plugin', type: DEVICES_DISPLAY_PLUGIN_NAME } as const;
	readonly serviceId = 'connector';
	private readonly logger = createExtensionLogger(DEVICES_DISPLAY_PLUGIN_NAME, 'DisplayDeviceLifecycleService');
	private state: ServiceState = 'stopped';
	private attempt = 0;
	private sweepRetry?: NodeJS.Timeout;
	private readonly retries = new Map<string, { timer: NodeJS.Timeout; refresh: boolean }>();
	private destroyed = false;

	constructor(
		private readonly database: DataSource,
		private readonly lock: DeviceStructureLockService,
		private readonly devices: DevicesService,
		private readonly channels: ChannelsService,
		private readonly properties: ChannelsPropertiesService,
		private readonly connectivity: DeviceConnectivityService,
		private readonly connections: DisplayConnectionStateService,
		private readonly events: EventEmitter2,
		private readonly gateway: WebsocketGateway,
	) {}

	getState(): ServiceState {
		return this.state;
	}

	private get active(): boolean {
		return !this.destroyed && (this.state === 'started' || this.state === 'starting');
	}

	private beginAttempt(): number {
		clearTimeout(this.sweepRetry);
		this.sweepRetry = undefined;
		for (const { timer } of this.retries.values()) clearTimeout(timer);
		this.retries.clear();
		return ++this.attempt;
	}

	onModuleDestroy(): void {
		this.destroyed = true;
		// The service manager can call stop before or after this hook. An
		// explicit stop already cancelled all retries and must finish its write.
		if (this.state !== 'stopping') this.beginAttempt();
	}

	async onApplicationBootstrap(): Promise<void> {
		// The service manager skips disabled plugins on cold start. Ignore old online history, too.
		if (!this.active && process.env.FB_CLI !== 'on') {
			// A damaged registration must not prevent the backend from starting and repairing it.
			await this.stop().catch((error: unknown) => {
				this.logger.error('Failed to mark registered displays offline on startup', error as Error);
			});
		}
	}

	/** A stop/start requires fresh evidence even if the display socket stayed connected. */
	get activeGeneration(): number | undefined {
		return this.active ? this.attempt : undefined;
	}

	async start(): Promise<void> {
		const attempt = this.beginAttempt();
		this.state = 'starting';
		const backfill = async (): Promise<void> => {
			const displays = await this.database
				.createQueryBuilder(DisplayEntity, 'display')
				.select('display.id')
				.callListeners(false)
				.getMany();
			for (const { id } of displays) {
				if (attempt !== this.attempt) return;
				try {
					await this.reconcile(id);
					// A display can stay connected while the plugin is disabled.
					if (attempt === this.attempt) this.requestCapabilityRefresh(id);
				} catch (error) {
					if (attempt !== this.attempt) throw error;
					this.logger.warn(`Failed to provision display ${id} on startup, scheduling a retry`, (error as Error).stack);
					this.retryConnection(id, attempt, 1000, true);
				}
			}
		};
		try {
			await backfill();
		} catch (error) {
			if (attempt !== this.attempt) throw error;
			// Live registrations can proceed while the initial list is unavailable.
			this.retrySweep(attempt, backfill, error);
		}
		if (attempt === this.attempt) this.state = 'started';
	}

	/** Socket.IO gives each socket a private room. Do not broadcast a refresh to every display. */
	requestCapabilityRefresh(displayId: string): void {
		const session = this.connections.currentSession(displayId);
		if (this.active && session) {
			this.gateway.sendToRoom(session.socketId, 'DisplaysModule.DisplayCapabilities.Refresh', { version: 1 });
		}
	}

	async stop(): Promise<void> {
		const attempt = this.beginAttempt();
		this.state = 'stopping';
		const offline = async (): Promise<void> => {
			await this.markUnavailable(attempt);
			if (attempt === this.attempt) this.state = 'stopped';
		};
		try {
			await offline();
		} catch (error) {
			if (attempt === this.attempt) {
				this.state = 'error';
				this.retrySweep(attempt, offline, error);
			}
			throw error;
		}
	}

	// A sweep is either startup backfill or marking devices offline. Retry only
	// that operation, without opening a new generation or cancelling per-display work.
	private retrySweep(attempt: number, sweep: () => Promise<void>, error: unknown, delayMs = 1000): void {
		if (this.destroyed || attempt !== this.attempt) return;
		this.logger.warn(`Failed to refresh registered displays, retrying in ${delayMs} ms`, (error as Error).stack);
		this.sweepRetry = setTimeout(() => {
			if (this.destroyed || attempt !== this.attempt) return;
			this.sweepRetry = undefined;
			void sweep().catch((failure: unknown) => this.retrySweep(attempt, sweep, failure, Math.min(30000, delayMs * 2)));
		}, delayMs).unref();
	}

	private async markUnavailable(attempt: number): Promise<void> {
		const current = () => attempt === this.attempt && !this.active;
		await this.lock.runExclusive(async () => {
			if (!current()) return;
			const devices = await this.database
				.createQueryBuilder(DisplayDeviceEntity, 'device')
				.select('device.id')
				.callListeners(false)
				.getMany();
			const failures: unknown[] = [];
			for (const { id } of devices) {
				if (!current()) return;
				try {
					await this.applyState(id, ConnectionState.DISCONNECTED, current);
				} catch (error) {
					failures.push(error);
				}
			}
			if (failures.length && current())
				throw new AggregateError(failures, `Failed to mark ${failures.length} registered display device(s) offline.`);
		});
	}

	/** Reserve structure before SQLite. All placements and their graphs commit or roll back together. */
	async assignDisplays<T>(ids: string[], write: (manager: EntityManager) => Promise<T>): Promise<T> {
		const failed = new Set<string>();
		const result = await this.lock.runExclusive(() =>
			DeviceCreationContext.run<T>(
				(operation) => this.withWriter(operation),
				DEVICES_DISPLAY_TYPE,
				async (context) => {
					const result = await write(context.manager);
					for (const displayId of ids) {
						const id = await this.provision(displayId, context);
						// Connectivity is external to placement. Run each refresh independently after commit.
						if (id)
							context.defer(async () => {
								try {
									await this.syncConnection(displayId, id);
								} catch (error) {
									failed.add(displayId);
									throw error;
								}
							});
					}
					return result;
				},
				() => undefined,
			),
		);
		// Schedule outside the structural lock so the timer cannot inherit its owner's lease.
		for (const id of failed) this.retryConnection(id, this.attempt, 1000);
		return result;
	}

	private retryConnection(id: string, attempt: number, delayMs: number, refresh = false): void {
		if (!this.active || attempt !== this.attempt) return;
		const pending = this.retries.get(id);
		if (pending) {
			// A placement retry can also own startup recovery. Keep the original deadline.
			pending.refresh ||= refresh;
			return;
		}
		const timer = setTimeout(() => {
			if (!this.active || attempt !== this.attempt) return;
			this.retries.delete(id);
			// Re-read the registration and the live socket, never replay a captured online state.
			void this.reconcile(id)
				.then(() => {
					if (retry.refresh && attempt === this.attempt) this.requestCapabilityRefresh(id);
				})
				.catch((error: unknown) => {
					this.logger.warn(`Failed to refresh display device ${id}`, (error as Error).stack);
					this.retryConnection(id, attempt, Math.min(30000, delayMs * 2), retry.refresh);
				});
		}, delayMs);
		const retry = { timer: timer.unref(), refresh };
		this.retries.set(id, retry);
	}

	/** Use the space writer's transaction. Never provision a device or change availability here. */
	async syncSpaceRooms(space: SpaceEntity, manager: EntityManager): Promise<string[]> {
		const roomId = space.type === SpaceType.ROOM ? space.id : null;
		const linked = await manager
			.createQueryBuilder(DisplayDeviceEntity, 'device')
			.innerJoin(DisplayEntity, 'display', 'display.id = device.identifier')
			.select(['device.id', 'device.roomId'])
			.where('display.spaceId = :id', { id: space.id })
			.andWhere('device.type = :type', { type: DEVICES_DISPLAY_TYPE })
			.callListeners(false)
			.getMany();
		const moved = linked.filter((device) => device.roomId !== roomId).map((device) => device.id);
		if (moved.length) await manager.update(DisplayDeviceEntity, moved, { roomId });
		return moved;
	}

	async reconcile(displayId: string): Promise<void> {
		await this.lock.runExclusive(async () => {
			// Reserve the SQLite writer *before* checking for the link. Other bootstraps, including
			// on another connection, then see the committed graph instead of racing a stale read.
			const id = await DeviceCreationContext.run<string | null>(
				(write) => this.withWriter(write),
				DEVICES_DISPLAY_TYPE,
				(context) => this.provision(displayId, context),
				() => undefined,
			);
			if (id) await this.syncConnection(displayId, id);
		});
	}

	private async syncConnection(displayId: string, id: string): Promise<void> {
		const state = states[this.connections.currentState(displayId)];
		await this.applyState(id, state, () => this.active && states[this.connections.currentState(displayId)] === state);
	}

	private async applyState(id: string, state: ConnectionState, current: () => boolean): Promise<void> {
		// A stale transition also returns false. Only retry a failed write while it still applies.
		for (let attempt = 0; attempt < 2 && current(); attempt++) {
			if (await this.connectivity.trySetConnectionState(id, { state }, current)) return;
		}
		if (current()) throw new Error(`Failed to synchronize registered display device ${id} to ${state}.`);
	}

	private withWriter<T>(write: (manager: EntityManager) => Promise<T>): Promise<T> {
		return this.database instanceof SqliteDataSource
			? this.database.transactionWithWriteIntent(write)
			: this.database.transaction(write);
	}

	private async provision(displayId: string, context: DeviceCreationContext): Promise<string | null> {
		const { manager } = context;
		// Re-read authority under the writer, including for a queued event after removal or reassignment.
		const display = await manager
			.createQueryBuilder(DisplayEntity, 'display')
			.leftJoinAndSelect('display.space', 'space')
			.where('display.id = :displayId', { displayId })
			.callListeners(false)
			.getOne();
		if (!display) return null;

		const name = display.name?.trim() || 'Display';
		const roomId = display.space?.type === SpaceType.ROOM ? display.space.id : null;
		const type = DEVICES_DISPLAY_TYPE;
		const category = DeviceCategory.DISPLAY;
		// A stopped plugin still mirrors the registration on existing devices.
		// Leave creation, channel repair and connectivity to the next start.
		const provision = this.active;
		const query = manager
			.createQueryBuilder(DisplayDeviceEntity, 'device')
			.where('device.identifier = :displayId', { displayId })
			.callListeners(false);
		if (provision)
			query.leftJoinAndSelect('device.channels', 'channel').leftJoinAndSelect('channel.properties', 'property');
		const existing = await query.getOne();
		if (!existing && (!provision || !this.active)) return null;

		const id = existing?.id ?? randomUUID();
		if (!existing) {
			await this.devices.create({ id, type, category, identifier: displayId, name, room_id: roomId }, context);
		} else if (existing.name !== name || existing.roomId !== roomId || existing.category !== category) {
			await manager.update(DisplayDeviceEntity, id, { name, roomId, category });
			context.defer(async () => {
				this.events.emit(EventType.DEVICE_UPDATED, await this.devices.getOneOrThrow(id));
			});
		}

		if (!provision || !this.active) return null;

		// An interrupted older provision may already have the parent and some children.
		// Keep every existing identifier and leave any optional peripheral channels alone.
		const channel = existing?.channels.find((entry) => entry.category === ChannelCategory.DEVICE_INFORMATION);
		const channelId = channel?.id ?? randomUUID();
		if (!channel) {
			await this.channels.create(
				{
					id: channelId,
					type,
					device: id,
					identifier: ChannelCategory.DEVICE_INFORMATION,
					category: ChannelCategory.DEVICE_INFORMATION,
					name: 'Device Information',
				},
				context,
			);
		}
		for (const slot of information) {
			if (channel?.properties.some((property) => property.category === slot)) continue;
			const status = slot === PropertyCategory.STATUS;
			await this.properties.create(
				channelId,
				{
					id: randomUUID(),
					type,
					identifier: slot,
					category: slot,
					permissions: [PermissionType.READ_ONLY],
					data_type: status ? DataTypeType.ENUM : DataTypeType.STRING,
					format: status ? Object.values(ConnectionState) : null,
				},
				context,
			);
		}
		return id;
	}

	async remove(displayId: string, removeRegistration: (manager: EntityManager) => Promise<void>): Promise<void> {
		await this.lock.runExclusive(async () => {
			const device = await this.database.getRepository(DisplayDeviceEntity).findOneBy({ identifier: displayId });
			if (device) {
				await this.devices.remove(device.id, {
					owner: DISPLAY_DEVICE_OWNER,
					identifier: displayId,
					removeRegistration,
				});
				return;
			}

			// A never-enabled plugin or a factory reset that cleared Devices first has no graph.
			const cleanup = new ManagedDeviceCleanup(DISPLAY_DEVICE_OWNER);
			await this.withWriter(async (manager) => {
				if (await manager.existsBy(DisplayDeviceEntity, { identifier: displayId })) {
					throw new Error('A display device appeared during removal. Retry the removal.');
				}
				await cleanup.run(manager, () => removeRegistration(manager));
			});
			await cleanup.publish();
		});
	}
}
