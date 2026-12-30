import { randomUUID } from 'node:crypto';
import { DataSource, EntityManager } from 'typeorm';

import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { EventEmitter2, OnEvent } from '@nestjs/event-emitter';

import { SqliteDataSource } from '../../../common/database/sqlite-data-source';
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
import { SpaceType, EventType as SpacesEvent } from '../../../modules/spaces/spaces.constants';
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
	implements DisplayDeviceLifecycle, IManagedExtensionService, OnApplicationBootstrap
{
	readonly owner = { kind: 'plugin', type: DEVICES_DISPLAY_PLUGIN_NAME } as const;
	readonly serviceId = 'connector';
	private state: ServiceState = 'stopped';
	private activation = 0;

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
		return this.state === 'started' || this.state === 'starting';
	}

	async onApplicationBootstrap(): Promise<void> {
		// The service manager skips disabled plugins on cold start. Ignore old online history, too.
		if (!this.active && process.env.FB_CLI !== 'on') await this.markUnavailable();
	}

	/** A stop/start requires fresh evidence even if the display socket stayed connected. */
	get activeGeneration(): number | undefined {
		return this.active ? this.activation : undefined;
	}

	async start(): Promise<void> {
		this.activation++;
		this.state = 'starting';
		try {
			const displays = await this.database
				.createQueryBuilder(DisplayEntity, 'display')
				.select('display.id')
				.callListeners(false)
				.getMany();
			for (const { id } of displays) {
				await this.reconcile(id);
				// A display can stay connected while the plugin is disabled.
				this.requestCapabilityRefresh(id);
			}
			if (this.state === 'starting') this.state = 'started';
		} catch (error) {
			this.state = 'error';
			throw error;
		}
	}

	/** Socket.IO gives each socket a private room. Do not broadcast a refresh to every display. */
	requestCapabilityRefresh(displayId: string): void {
		const session = this.connections.currentSession(displayId);
		if (this.active && session) {
			this.gateway.sendToRoom(session.socketId, 'DisplaysModule.DisplayCapabilities.Refresh', { version: 1 });
		}
	}

	async stop(): Promise<void> {
		this.state = 'stopping';
		await this.markUnavailable();
		this.state = 'stopped';
	}

	private async markUnavailable(): Promise<void> {
		await this.lock.runExclusive(async () => {
			const devices = await this.database
				.createQueryBuilder(DisplayDeviceEntity, 'device')
				.select('device.id')
				.callListeners(false)
				.getMany();
			for (const { id } of devices) {
				await this.connectivity.setConnectionState(id, { state: ConnectionState.DISCONNECTED }, () => !this.active);
			}
		});
	}

	@OnEvent(SpacesEvent.DISPLAY_ASSIGNMENT_CHANGED, { suppressErrors: false })
	async assigned(displayIds: string[]): Promise<void> {
		for (const id of new Set(displayIds)) await this.reconcile(id);
	}

	@OnEvent(SpacesEvent.SPACE_UPDATED)
	async spaceUpdated(space: SpaceEntity): Promise<void> {
		if (!this.active) return;
		const displays = await this.database
			.createQueryBuilder(DisplayEntity, 'display')
			.select('display.id')
			.where('display.spaceId = :id', { id: space.id })
			.callListeners(false)
			.getMany();
		await this.assigned(displays.map(({ id }) => id));
	}

	async reconcile(displayId: string): Promise<void> {
		if (!this.active) return;

		await this.lock.runExclusive(async () => {
			if (!this.active) return;
			// Reserve the SQLite writer *before* checking for the link. Other bootstraps, including
			// on another connection, then see the committed graph instead of racing a stale read.
			const id = await DeviceCreationContext.run<string | null>(
				(write) => this.withWriter(write),
				DEVICES_DISPLAY_TYPE,
				(context) => this.provision(displayId, context),
				() => undefined,
			);
			if (!id || !this.active) return;
			const state = states[this.connections.currentState(displayId)];
			const current = () => this.active && states[this.connections.currentState(displayId)] === state;
			const applied = await this.connectivity.trySetConnectionState(id, { state }, current);
			if (!applied && current()) throw new Error('Failed to synchronize registered display connectivity.');
		});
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
		const existing = await manager
			.createQueryBuilder(DisplayDeviceEntity, 'device')
			.leftJoinAndSelect('device.channels', 'channel')
			.leftJoinAndSelect('channel.properties', 'property')
			.where('device.identifier = :displayId', { displayId })
			.callListeners(false)
			.getOne();

		const id = existing?.id ?? randomUUID();
		if (!existing) {
			await this.devices.create({ id, type, category, identifier: displayId, name, room_id: roomId }, context);
		} else if (existing.name !== name || existing.roomId !== roomId || existing.category !== category) {
			await manager.update(DisplayDeviceEntity, id, { name, roomId, category });
			context.defer(async () => {
				this.events.emit(EventType.DEVICE_UPDATED, await this.devices.getOneOrThrow(id));
			});
		}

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
