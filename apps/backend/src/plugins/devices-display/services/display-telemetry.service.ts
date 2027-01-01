import { DataSource } from 'typeorm';

import { Injectable, OnModuleInit } from '@nestjs/common';

import { TokenOwnerType } from '../../../modules/auth/auth.constants';
import { PermissionType } from '../../../modules/devices/devices.constants';
import { ChannelInputOccurrencesService } from '../../../modules/devices/services/channel-input-occurrences.service';
import { DeviceConnectionStateService } from '../../../modules/devices/services/device-connection-state.service';
import { DeviceStructureLockService } from '../../../modules/devices/services/device-structure-lock.service';
import { DisplayConnectionStateService } from '../../../modules/displays/services/display-connection-state.service';
import { ClientUserDto } from '../../../modules/websocket/dto/client-user.dto';
import {
	CommandClient,
	CommandEventRegistryService,
} from '../../../modules/websocket/services/command-event-registry.service';
import { DEVICES_DISPLAY_TYPE } from '../devices-display.constants';
import {
	DisplayTelemetryReport,
	MAX_TRANSIT_MS,
	TELEMETRY_EVENT,
	parseTelemetryReport,
} from '../display-telemetry-report';
import { DisplayChannelPropertyEntity } from '../entities/devices-display.entity';

import { DisplayCapabilitiesService } from './display-capabilities.service';
import { DisplayTelemetryFreshnessService } from './display-telemetry-freshness.service';

const denied = { success: false, reason: 'Rejected display observation' };
const maxPending = 32;
const maxPerSecond = 64;
// Keep opaque IDs until disconnect. Ask the panel for a new session before
// another gesture would overflow this socket's replay protection.
const maxOccurrencesPerSession = 65_536;

class SessionFeed {
	tail = Promise.resolve();
	pending = 0;
	start = performance.now();
	count = 0;
	revision = 0;
	sequence = 0;
	readonly last = new Map<string, Pick<DisplayTelemetryReport, 'observedAt' | 'value'>>();
	readonly occurrences = new Set<string>();

	admit(): boolean {
		// A wall-clock correction must neither freeze nor refill the socket budget.
		const now = performance.now();
		if (now - this.start >= 1000) {
			this.start = now;
			this.count = 0;
		}
		return this.pending < maxPending && ++this.count <= maxPerSecond;
	}
}

@Injectable()
export class DisplayTelemetryService implements OnModuleInit {
	private readonly feeds = new WeakMap<object, SessionFeed>();

	constructor(
		private readonly registry: CommandEventRegistryService,
		private readonly connections: DisplayConnectionStateService,
		private readonly capabilities: DisplayCapabilitiesService,
		private readonly database: DataSource,
		private readonly lock: DeviceStructureLockService,
		private readonly devices: DeviceConnectionStateService,
		private readonly freshness: DisplayTelemetryFreshnessService,
		private readonly inputs: ChannelInputOccurrencesService,
	) {}

	onModuleInit(): void {
		this.registry.register(TELEMETRY_EVENT, DEVICES_DISPLAY_TYPE, (user, payload, client) =>
			this.receive(user, payload, client),
		);
	}

	private async receive(user: ClientUserDto, payload: unknown, client?: CommandClient) {
		if (user?.type !== 'token' || user.ownerType !== TokenOwnerType.DISPLAY || !user.id || !user.tokenId || !client?.id)
			return denied;
		const { id, tokenId } = user;
		const session = this.connections.currentSession(id);
		if (session?.socketId !== client.id) return denied;
		const receivedAt = Date.now();
		const feed = this.feeds.get(session) ?? new SessionFeed();
		this.feeds.set(session, feed);
		// Exclude time spent waiting on the database from the panel's transport estimate.
		// Even a rejected timestamp can then recover on the next new measurement.
		const ack = (accepted: boolean) => ({
			...(accepted ? { success: true } : denied),
			data: {
				received_at: receivedAt,
				sent_at: Date.now(),
				// Repeat on later ACKs if the final accepted gesture's ACK was lost.
				...(feed.occurrences.size >= maxOccurrencesPerSession ? { renew_session: true } : {}),
			},
		});
		if (!feed.admit()) return denied;
		let report: DisplayTelemetryReport;
		try {
			report = parseTelemetryReport(payload, id, session.socketId, receivedAt);
		} catch {
			return ack(false);
		}

		// Serialize only this socket. A slow ownership lookup must not reorder near/far or repeated presses.
		feed.pending++;
		const work = feed.tail.then(() =>
			this.lock.runShared(() => this.deliver(id, tokenId, session, feed, report, receivedAt), {
				waitMs: MAX_TRANSIT_MS,
			}),
		);
		feed.tail = work.then<void, void>(
			() => undefined,
			() => undefined,
		);
		try {
			return ack(await work);
		} catch {
			// A removed channel or unavailable credential store cannot authorize a delivery.
			return ack(false);
		} finally {
			feed.pending--;
		}
	}

	private async deliver(
		displayId: string,
		tokenId: string,
		session: Readonly<{ socketId: string }>,
		feed: SessionFeed,
		report: DisplayTelemetryReport,
		receivedAt: number,
	): Promise<boolean> {
		const { channel, property, value, occurrenceId, observedAt, sequence, capabilitySequence } = report;
		const timely = () =>
			session === this.connections.currentSession(displayId) &&
			Date.now() >= receivedAt &&
			Date.now() - observedAt < MAX_TRANSIT_MS;
		if (!timely()) return false;
		const lookup = () =>
			this.capabilities.lookup(
				displayId,
				channel,
				property,
				occurrenceId ? 'event' : 'read',
				typeof value === 'string' ? value : undefined,
			);
		const grant = await lookup();
		if (
			grant?.allowed !== true ||
			grant.socketId !== session.socketId ||
			grant.sequence !== capabilitySequence ||
			!grant.isCurrent(tokenId) ||
			observedAt < grant.acceptedAt ||
			!timely()
		)
			return false;

		if (feed.revision !== capabilitySequence) {
			feed.revision = capabilitySequence;
			feed.sequence = 0;
			feed.last.clear();
		}
		if (sequence <= feed.sequence) return false;
		feed.sequence = sequence;
		const slot = channel + '/' + property;
		const previous = feed.last.get(slot);
		if (
			previous &&
			(observedAt < previous.observedAt ||
				(!occurrenceId && observedAt === previous.observedAt && value === previous.value))
		)
			return false;
		const key = channel + '/' + occurrenceId;
		if (occurrenceId && (feed.occurrences.has(key) || feed.occurrences.size >= maxOccurrencesPerSession)) return false;

		const target = await this.database
			.createQueryBuilder(DisplayChannelPropertyEntity, 'property')
			.innerJoinAndSelect('property.channel', 'channel')
			.innerJoinAndSelect('channel.device', 'device')
			.where('device.identifier = :displayId AND device.type = :type AND device.enabled = :enabled', {
				displayId,
				type: DEVICES_DISPLAY_TYPE,
				enabled: true,
			})
			.andWhere('channel.identifier = :channel AND channel.category = :category AND channel.type = :type', {
				channel,
				category: report.category,
			})
			.andWhere('property.category = :property', { property })
			.callListeners(false)
			.getOne();
		if (!target || typeof target.channel === 'string' || typeof target.channel.device === 'string') return false;
		const deviceId = target.channel.device.id;
		const sourceIsCurrent = () => grant.isCurrent(tokenId) && this.devices.isCurrentlyOnline(deviceId);
		const isCurrent = () => timely() && feed.sequence === sequence && sourceIsCurrent();
		const revalidate = async () => {
			if (!isCurrent()) return false;
			const latest = await lookup();
			return (
				latest?.allowed === true &&
				latest.sequence === capabilitySequence &&
				latest.socketId === session.socketId &&
				latest.isCurrent(tokenId) &&
				isCurrent()
			);
		};
		if (!(await revalidate()) || !isCurrent()) return false;
		if (occurrenceId) {
			if (!target.permissions.includes(PermissionType.EVENT_ONLY) || typeof value !== 'string') return false;
			const occurrence = await this.inputs.publishOccurrence(
				{
					deviceId,
					channelId: target.channel.id,
					propertyId: target.id,
					event: value,
					sourceTimestamp: new Date(observedAt).toISOString(),
					sourceOccurrenceId: occurrenceId,
				},
				{ revalidate, isCurrent },
			);
			if (!occurrence) return false;
			// Also reject a source ID resent as another gesture, even across a capability refresh.
			feed.occurrences.add(key);
		} else {
			if (!target.permissions.includes(PermissionType.READ_ONLY)) return false;
			if (
				!(await this.freshness.publish(displayId, session.socketId, target, report, receivedAt, grant.expiresAt, {
					sourceIsCurrent,
					isCurrent,
					revalidate,
				}))
			)
				return false;
		}
		feed.last.set(slot, { observedAt, value });
		return true;
	}
}
