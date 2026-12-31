import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';

import { Injectable, OnModuleInit } from '@nestjs/common';
import { EventEmitter2, OnEvent } from '@nestjs/event-emitter';

import { SqliteDataSource, registerSqliteCommitGuard } from '../../../common/database/sqlite-data-source';
import { EventType as AuthEvent, TokenOwnerType } from '../../../modules/auth/auth.constants';
import { LongLiveTokenEntity } from '../../../modules/auth/entities/auth.entity';
import { ChannelCategory, EventType, PropertyCategory } from '../../../modules/devices/devices.constants';
import { ChannelEntity } from '../../../modules/devices/entities/devices.entity';
import { ChannelsPropertiesService } from '../../../modules/devices/services/channels.properties.service';
import { ChannelsService } from '../../../modules/devices/services/channels.service';
import { DeviceCreationContext } from '../../../modules/devices/services/device-creation-context';
import { DeviceStructureLockService } from '../../../modules/devices/services/device-structure-lock.service';
import { ManagedDeviceCleanup } from '../../../modules/devices/services/managed-device-owner';
import { EventType as DisplayEvent } from '../../../modules/displays/displays.constants';
import { DisplayConnectionStateService } from '../../../modules/displays/services/display-connection-state.service';
import { ClientUserDto } from '../../../modules/websocket/dto/client-user.dto';
import {
	CommandClient,
	CommandEventRegistryService,
} from '../../../modules/websocket/services/command-event-registry.service';
import { DEVICES_DISPLAY_TYPE, DISPLAY_DEVICE_OWNER } from '../devices-display.constants';
import {
	DisplayCapabilityReport,
	DisplayEvidence,
	DisplayOperation,
	DisplayPeripheral,
	MAX_CHANNELS,
	REPORT_EVENT,
	parseCapabilityReport,
} from '../display-capability-report';
import { DisplayChannelPropertyEntity, DisplayDeviceEntity } from '../entities/devices-display.entity';

import { DisplayDeviceLifecycleService } from './display-device-lifecycle.service';

// The gateway reserves DevicesModule.Internal.ChannelProperty.Sample* for process-local evidence.
export const DISPLAY_GRANT_INVALIDATED = 'DevicesModule.Internal.ChannelProperty.SampleDisplayGrantInvalidated';

class DisplayInventoryFull extends Error {}

interface SessionReports {
	revoked?: boolean;
	latest: number;
	lastQueued?: number;
	pending: number;
	accepted?: {
		report: DisplayCapabilityReport;
		generation: number;
		acceptedAt: number;
		expires: number;
		tokenId: string;
	};
}

@Injectable()
export class DisplayCapabilitiesService implements OnModuleInit {
	// No persisted grant. Disconnect, token replacement and restart invalidate access synchronously.
	private readonly reports = new WeakMap<object, SessionReports>();

	constructor(
		private readonly registry: CommandEventRegistryService,
		private readonly connections: DisplayConnectionStateService,
		private readonly lifecycle: DisplayDeviceLifecycleService,
		private readonly database: DataSource,
		private readonly lock: DeviceStructureLockService,
		private readonly channels: ChannelsService,
		private readonly properties: ChannelsPropertiesService,
		private readonly events: EventEmitter2,
	) {}

	onModuleInit(): void {
		this.registry.register(REPORT_EVENT, DEVICES_DISPLAY_TYPE, (user, payload, client) =>
			this.receive(user, payload, client),
		);
	}

	@OnEvent(AuthEvent.TOKEN_REVOKED)
	tokenRevoked({ id, displayId }: { id: string; displayId?: string }): void {
		if (displayId) this.revoke(displayId, id);
	}

	@OnEvent(DisplayEvent.DISPLAY_TOKEN_REVOKED)
	displayRevoked({ id }: { id: string }): void {
		this.revoke(id);
	}

	private revoke(displayId: string, tokenId?: string): void {
		const session = this.connections.currentSession(displayId);
		const state = session && this.reports.get(session);
		if (!state?.accepted || (tokenId && tokenId !== state.accepted.tokenId)) return;
		state.accepted = undefined;
		state.revoked = true;
		this.events.emit(DISPLAY_GRANT_INVALIDATED, displayId);
	}

	/** Synchronous fence between a live lookup and the final commit, send or result. */
	isCurrentReport(displayId: string, sequence: number, tokenId: string): boolean {
		const session = this.connections.currentSession(displayId);
		const state = session && this.reports.get(session);
		const accepted = state?.accepted;
		return (
			!!accepted &&
			state.latest === sequence &&
			accepted.report.sequence === sequence &&
			accepted.tokenId === tokenId &&
			accepted.generation === this.lifecycle.activeGeneration &&
			accepted.expires > Date.now()
		);
	}

	async canStartCommands(displayId: string, sequence: number, tokenId: string): Promise<boolean> {
		return this.isCurrentReport(displayId, sequence, tokenId) && this.hasLiveToken(displayId, tokenId);
	}

	private hasLiveToken(displayId: string, tokenId: string): Promise<boolean> {
		return this.database.manager.existsBy(LongLiveTokenEntity, {
			id: tokenId,
			ownerType: TokenOwnerType.DISPLAY,
			tokenOwnerId: displayId,
			revoked: false,
		});
	}

	/** One token check for the whole admin view. No credentials or socket identifiers leave this service. */
	async inspect(displayId: string) {
		const session = this.connections.currentSession(displayId);
		if (!session) return { state: 'offline' as const };
		if (this.lifecycle.activeGeneration === undefined) return { state: 'unavailable' as const };
		const state = this.reports.get(session);
		if (!state) return { state: 'legacy' as const };
		const accepted = state.accepted;
		if (state.revoked || (accepted && accepted.expires <= Date.now())) return { state: 'revoked' as const };
		if (!accepted || !this.isCurrentReport(displayId, accepted.report.sequence, accepted.tokenId))
			return { state: 'unavailable' as const };
		const live = await this.hasLiveToken(displayId, accepted.tokenId);
		if (
			this.connections.currentSession(displayId) !== session ||
			state.accepted !== accepted ||
			!this.isCurrentReport(displayId, accepted.report.sequence, accepted.tokenId)
		)
			return { state: 'unavailable' as const };
		if (!live) {
			this.revoke(displayId, accepted.tokenId);
			return { state: 'revoked' as const };
		}
		return {
			state: 'connected' as const,
			report: accepted.report,
			acceptedAt: accepted.acceptedAt,
			expires: accepted.expires,
		};
	}

	/** Live operation gate for telemetry and commands. Call again after awaits, including before delivery. */
	async lookup(
		displayId: string,
		identifier: string,
		category: PropertyCategory,
		operation: DisplayOperation,
		enumValue?: string,
	) {
		const session = this.connections.currentSession(displayId);
		const state = session && this.reports.get(session);
		const accepted = state?.accepted;
		if (!accepted || accepted.generation !== this.lifecycle.activeGeneration || accepted.expires <= Date.now())
			return null;
		// A refresh can rotate the credential without closing the old socket immediately.
		const live = await this.hasLiveToken(displayId, accepted.tokenId);
		if (!live && session === this.connections.currentSession(displayId) && state.accepted === accepted)
			this.revoke(displayId, accepted.tokenId);
		if (
			!live ||
			session !== this.connections.currentSession(displayId) ||
			state.accepted !== accepted ||
			accepted.generation !== this.lifecycle.activeGeneration ||
			accepted.expires <= Date.now()
		)
			return null;
		const channel = accepted.report.channels.find((entry) => entry.identifier === identifier);
		const property = channel?.properties.find((entry) => entry.category === category);
		const evidence: DisplayEvidence = property?.evidence[operation] ?? 'unknown';
		return {
			socketId: session.socketId,
			acceptedAt: accepted.acceptedAt,
			expiresAt: accepted.expires,
			// Synchronous veto for Devices callbacks. Still perform a new lookup after I/O to check the token row.
			isCurrent: (tokenId: string) =>
				tokenId === accepted.tokenId &&
				session === this.connections.currentSession(displayId) &&
				state.accepted === accepted &&
				accepted.report.sequence === state.latest &&
				accepted.generation === this.lifecycle.activeGeneration &&
				accepted.expires > Date.now(),
			sequence: accepted.report.sequence,
			complete: accepted.report.complete,
			evidence,
			removed: channel?.removed ?? false,
			allowed:
				channel?.usable === true &&
				evidence === 'supported' &&
				accepted.report.sequence === state.latest &&
				(enumValue === undefined || property.format?.some((choice) => choice === enumValue) === true),
			format: property?.format?.slice() ?? null,
			brightness: property?.brightness,
		};
	}

	private async receive(user: ClientUserDto, payload: unknown, client?: CommandClient) {
		const receivedAt = Date.now();
		const denied = { success: false, reason: 'Invalid display session' };
		if (user?.type !== 'token' || user.ownerType !== TokenOwnerType.DISPLAY || !user.id || !user.tokenId || !client?.id)
			return denied;
		const displayId = user.id;
		const tokenId = user.tokenId;
		const session = this.connections.currentSession(displayId);
		const generation = this.lifecycle.activeGeneration;
		if (session?.socketId !== client.id || generation === undefined) return denied;

		let report: DisplayCapabilityReport;
		try {
			report = parseCapabilityReport(payload, displayId, session.socketId);
		} catch {
			return { success: false, reason: 'Invalid display capability report' };
		}

		const state: SessionReports = this.reports.get(session) ?? { latest: 0, pending: 0 };
		if (report.sequence <= state.latest) return { success: false, reason: 'Stale display capability report' };
		this.reports.set(session, state);
		// Even a burst that exceeds the queue may carry a denial. Suspend older grants until a fresh report.
		state.latest = report.sequence;
		if (state.accepted) this.events.emit(DISPLAY_GRANT_INVALIDATED, displayId);
		if (state.pending >= 2) return { success: false, reason: 'Display capability refresh busy' };
		state.pending++;
		state.lastQueued = report.sequence;
		let expires = Infinity;
		const current = () =>
			generation === this.lifecycle.activeGeneration &&
			session === this.connections.currentSession(displayId) &&
			report.sequence === state.latest &&
			Date.now() < expires;
		try {
			await this.lock.runExclusive(async () => {
				if (!current()) return;
				await DeviceCreationContext.run<void>(
					(write) =>
						this.database instanceof SqliteDataSource
							? this.database.transactionWithWriteIntent(write)
							: this.database.transaction(write),
					DEVICES_DISPLAY_TYPE,
					async (context) => {
						const { manager } = context;
						if (this.database instanceof SqliteDataSource) registerSqliteCommitGuard(manager, current);
						const token = await manager.findOne(LongLiveTokenEntity, {
							select: { id: true, expiresAt: true },
							where: { id: tokenId, ownerType: TokenOwnerType.DISPLAY, tokenOwnerId: displayId, revoked: false },
						});
						// Only a matching live token can have an unlimited lifetime.
						expires = token?.expiresAt === null ? Infinity : (token?.expiresAt?.getTime() ?? 0);
						if (!current()) throw new Error('Display session expired');
						await this.reconcile(displayId, report, context);
						if (!current()) throw new Error('Display session superseded');
					},
					() => {
						if (current()) {
							state.revoked = false;
							state.accepted = { report, generation, expires, tokenId, acceptedAt: Date.now() };
						}
					},
				);
			});
			return current() && state.accepted?.report === report
				? {
						success: true,
						data: { accepted_at: state.accepted.acceptedAt, received_at: receivedAt, sent_at: Date.now() },
					}
				: denied;
		} catch (error) {
			if (!current()) return denied;
			if (error instanceof DisplayInventoryFull) return { success: false, reason: 'Too many display peripherals' };
			throw error;
		} finally {
			state.pending--;
			// A refused newer report can exhaust the panel's retries while both slots are occupied.
			// Request one fresh probe on drain unless another report has already taken its place.
			if (
				state.pending === 0 &&
				state.lastQueued !== state.latest &&
				generation === this.lifecycle.activeGeneration &&
				session === this.connections.currentSession(displayId)
			) {
				this.lifecycle.requestCapabilityRefresh(displayId);
			}
		}
	}

	private async reconcile(displayId: string, report: DisplayCapabilityReport, context: DeviceCreationContext) {
		const { manager } = context;
		const device = await manager
			.createQueryBuilder(DisplayDeviceEntity, 'device')
			.leftJoinAndSelect('device.channels', 'channel')
			.leftJoinAndSelect('channel.properties', 'property')
			.where('device.identifier = :displayId', { displayId })
			.callListeners(false)
			.getOneOrFail();
		const existing = new Map(device.channels.map((channel) => [channel.identifier, channel]));
		const cleanup = new ManagedDeviceCleanup(DISPLAY_DEVICE_OWNER);
		await cleanup.run(manager, async () => {
			for (const peripheral of report.channels) {
				const channel = existing.get(peripheral.identifier);
				if (peripheral.removed && channel) {
					await this.channels.remove(channel.id, manager);
					existing.delete(peripheral.identifier);
				}
			}
		});
		context.defer(() => cleanup.publish());

		// Cap the retained graph across many partial reports with changing peripheral identifiers.
		let count = existing.size;
		for (const peripheral of report.channels) {
			if (!peripheral.usable) continue;
			const channel = existing.get(peripheral.identifier);
			if (!channel) count++;
			if (count > MAX_CHANNELS + 1) throw new DisplayInventoryFull();
			await this.provision(device.id, channel, peripheral, context);
		}
	}

	private async provision(
		device: string,
		channel: ChannelEntity | undefined,
		peripheral: DisplayPeripheral,
		context: DeviceCreationContext,
	) {
		const type = DEVICES_DISPLAY_TYPE;
		const { category, identifier } = peripheral;
		const channelId = channel?.id ?? randomUUID();
		if (!channel) {
			if (category === ChannelCategory.DEVICE_INFORMATION) throw new Error('Display registration is incomplete');
			await this.channels.create(
				{ id: channelId, type, device, category, identifier, name: identifier.replace(/[_:]/g, ' ') },
				context,
			);
		}
		for (const property of peripheral.properties) {
			if (!property.mode) continue;
			const previous = channel?.properties.find((item) => item.category === property.category);
			const permissions = [property.mode];
			const { format, step } = property;
			if (!previous) {
				await this.properties.create(
					channelId,
					{
						id: randomUUID(),
						type,
						category: property.category,
						identifier: property.category,
						permissions,
						data_type: property.dataType,
						format,
						step,
					},
					context,
				);
			} else if (
				previous.permissions[0] !== property.mode ||
				JSON.stringify(previous.format) !== JSON.stringify(format)
			) {
				await context.manager.update(DisplayChannelPropertyEntity, previous.id, { permissions, format });
				context.defer(async () => {
					this.events.emit(EventType.CHANNEL_PROPERTY_UPDATED, await this.properties.getOneOrThrow(previous.id));
				});
			}
		}
	}
}
