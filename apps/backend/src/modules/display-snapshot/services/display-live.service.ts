import { randomUUID } from 'node:crypto';
import type { Socket } from 'socket.io';

import { Injectable, OnModuleDestroy, OnModuleInit, UnauthorizedException } from '@nestjs/common';

import { EventType as Automations } from '../../automations/automations.constants';
import { DisplayContentScopeService } from '../../dashboard/services/display-content-scope.service';
import { ChannelCategory, EventType as Devices, PropertyCategory } from '../../devices/devices.constants';
import { DisplayDevicesService } from '../../devices/services/display-devices.service';
import { DISPLAY_SNAPSHOT_PROTOCOL, EventType as Displays } from '../../displays/displays.constants';
import type { DisplayRecipient } from '../../intents/display-command';
import { IntentEventType } from '../../intents/intents.constants';
import { EventType as Security } from '../../security/security.constants';
import type { DisplayDelivery, DisplayMessage } from '../../websocket/display-delivery';
import { WebsocketGateway } from '../../websocket/gateway/websocket.gateway';
import { DISPLAY_INTERNAL_ROOM } from '../../websocket/websocket.constants';

import {
	LiveSelection,
	intentSummary,
	occurrence,
	securitySummary,
	selectionKey,
	structural,
} from './display-live-selection';
import { DisplaySnapshotService, Principal, SnapshotInvalidated } from './display-snapshot.service';

const MAX_EVENTS = 128;
const MAX_BYTES = 256 * 1024;
const START_TIMEOUT = 30_000;
const COALESCE_MS = 50;
const intents = new Set<string>(Object.values(IntentEventType));

interface Session {
	socket: Socket;
	displayId: string;
	tokenId: string;
	expiresAt: number;
	expiry?: NodeJS.Timeout;
	stream?: Stream;
	hydrating?: { stream: Stream; cancel: (revoked?: boolean) => void };
	rings?: DisplayMessage[];
	ringsDirty?: boolean;
}

interface Stream {
	id: string;
	sequence: number;
	reading: boolean;
	resume?: () => void;
	selection?: LiveSelection;
	masterRoomId?: string;
	pending: DisplayMessage[];
	bytes: number;
	timeout?: NodeJS.Timeout;
	check?: NodeJS.Timeout;
	checkGeneration: number;
	checking?: boolean;
	dirty?: boolean;
	master?: NodeJS.Timeout;
	masterDirty?: boolean;
}

type Ack = (reply: object | false) => void;

function empty(request: unknown) {
	return request && typeof request === 'object' && !Array.isArray(request) && !Object.keys(request).length;
}

/** One active socket per opted-in display, one single-use HTTP handover per socket.
 * All asynchronous continuations must still own the same session and stream. */
@Injectable()
export class DisplayLiveService implements DisplayDelivery, OnModuleInit, OnModuleDestroy {
	private readonly sessions = new Map<string, Session>();
	private readonly sockets = new Map<Socket, Session>();
	private readonly pendingStarts = new WeakMap<Socket, Ack>();

	constructor(
		private readonly gateway: WebsocketGateway,
		private readonly snapshots: DisplaySnapshotService,
		private readonly resolver: DisplayContentScopeService,
		private readonly devices: DisplayDevicesService,
	) {}

	onModuleInit() {
		this.gateway.registerDisplayDelivery(this);
	}

	onModuleDestroy() {
		for (const socket of this.sockets.keys()) this.disconnect(socket);
	}

	prepare(socket: Socket) {
		socket.on('display-scope-start', (body: unknown, ack: Ack) => {
			if (typeof ack !== 'function') return;
			if (socket.disconnected || !empty(body) || this.pendingStarts.has(socket)) return ack(false);
			const session = this.sockets.get(socket);
			// Keep only one acknowledgement, never a queue of client payloads.
			if (!session) {
				this.pendingStarts.set(socket, ack);
				return;
			}
			this.start(session, ack);
		});
		socket.on('display-scope-status', (body: unknown, ack: Ack) => {
			if (typeof ack !== 'function') return;
			const session = this.sockets.get(socket);
			const stream = session?.stream;
			ack(
				stream?.selection && this.current(session) && empty(body)
					? { stream_id: stream.id, sequence: stream.sequence }
					: false,
			);
		});
	}

	connect(socket: Socket, displayId: string, tokenId: string, expiresAt: number) {
		const previous = this.sessions.get(displayId);
		if (previous) previous.socket.disconnect(true);
		const session: Session = { socket, displayId, tokenId, expiresAt };
		this.sessions.set(displayId, session);
		this.sockets.set(socket, session);
		this.expire(session);
		const ack = this.pendingStarts.get(socket);
		this.pendingStarts.delete(socket);
		if (ack) this.start(session, ack);
	}

	private start(session: Session, ack: Ack) {
		if (!this.current(session)) return ack(false);
		this.clear(session);
		const stream: Stream = { id: randomUUID(), sequence: 0, reading: false, pending: [], bytes: 0, checkGeneration: 0 };
		session.stream = stream;
		stream.timeout = setTimeout(() => {
			if (session.hydrating?.stream === stream) session.hydrating.cancel();
			this.invalidate(session, stream);
		}, START_TIMEOUT);
		stream.timeout.unref();
		ack({ protocol: DISPLAY_SNAPSHOT_PROTOCOL, stream_id: stream.id });
	}

	disconnect(socket: Socket, revoked = false) {
		this.pendingStarts.delete(socket);
		const session = this.sockets.get(socket);
		if (!session) return;
		this.sockets.delete(socket);
		if (this.sessions.get(session.displayId) === session) this.sessions.delete(session.displayId);
		clearTimeout(session.expiry);
		session.hydrating?.cancel(revoked);
		this.clear(session);
	}

	async read(streamId: string, principal: Principal, options: { revision?: string; masterRoomId?: string }) {
		const session = this.sessions.get(principal.displayId);
		const stream = session?.stream;
		if (
			!stream ||
			stream.id !== streamId ||
			stream.reading ||
			session.tokenId !== principal.tokenId ||
			!this.current(session)
		)
			throw new SnapshotInvalidated();

		stream.reading = true;
		stream.masterRoomId = options.masterRoomId;
		// Only the latest ticket can wait for an outstanding snapshot. Its original start deadline
		// still applies, and retiring the ticket releases the HTTP request without starting more work.
		if (session.hydrating) {
			await new Promise<void>((resume) => {
				stream.resume = resume;
			});
			stream.resume = undefined;
			if (!this.current(session, stream)) throw new SnapshotInvalidated();
		}

		// Retiring a stream must neither restart the deadline nor let rapid starts create
		// parallel reads. Release the slot on the original deadline even if a driver stalls.
		const timer = stream.timeout;
		const controller = new AbortController();
		const cancelled = new Promise<never>((_, reject) => {
			session.hydrating = {
				stream,
				cancel: (revoked) => {
					const error = revoked
						? new UnauthorizedException('Display token is no longer valid')
						: new SnapshotInvalidated();
					controller.abort(error);
					reject(error);
				},
			};
		});
		try {
			const read = this.snapshots.read(
				principal,
				options,
				(scope, watch, snapshot, assignment) => {
					if (!this.current(session, stream)) throw new SnapshotInvalidated();
					clearTimeout(stream.timeout);
					stream.timeout = undefined;
					stream.selection = new LiveSelection(scope, snapshot, watch, assignment);
					session.socket.emit('display-scope', {
						stream_id: stream.id,
						sequence: 0,
						kind: 'ready',
						revision: snapshot.revision,
					});
					this.drain(session, stream);
				},
				controller.signal,
			);
			return await Promise.race([read, cancelled]);
		} catch (error) {
			this.invalidate(session, stream);
			if (error instanceof UnauthorizedException && this.current(session)) session.socket.disconnect(true);
			throw error;
		} finally {
			clearTimeout(timer);
			session.hydrating = undefined;
			session.stream?.resume?.();
		}
	}

	assignmentChanged(payload: Record<string, unknown>) {
		if (typeof payload?.id !== 'string') return;
		const session = this.sessions.get(payload.id);
		const stream = session?.stream;
		if (session?.rings) session.ringsDirty = true;
		if (stream?.reading && (!stream.selection || stream.selection.assignmentChanged(payload)))
			this.invalidate(session, stream);
	}

	publish(message: DisplayMessage, recipient?: DisplayRecipient, room?: string) {
		const { payload } = message;
		const event = message.event as Displays | Devices | Security;
		for (const session of this.sessions.values()) {
			if (!this.current(session) || (room && room !== DISPLAY_INTERNAL_ROOM && !session.socket.rooms.has(room)))
				continue;
			const { socket, stream, displayId } = session;
			if (session.rings && structural(event)) session.ringsDirty = true;
			if (
				room === socket.id &&
				(message.event === 'DisplaysModule.DisplayCapabilities.Refresh' ||
					message.event === 'DisplaysModule.DisplayCommand.Execute')
			) {
				socket.emit('event', message);
			} else if (intents.has(event)) {
				if (recipient?.displayId === displayId && recipient.tokenId === session.tokenId)
					socket.emit('event', { ...message, payload: intentSummary(payload) });
			} else if (event === Security.SECURITY_STATUS) {
				socket.emit('event', {
					...message,
					payload: securitySummary(payload, !!stream?.selection?.overview && !stream.check),
				});
			} else if (
				event === Displays.DISPLAY_UPDATED ||
				event === Displays.DISPLAY_DELETED ||
				event === Displays.DISPLAY_TOKEN_REVOKED
			) {
				if (payload.id !== displayId) {
					// Deleting the last assignee can turn a private page into a shared page.
					if (event === Displays.DISPLAY_DELETED && stream?.reading) {
						if (stream.selection) this.recheck(session, stream);
						else this.invalidate(session, stream);
					}
					continue;
				}
				if (room && event === Displays.DISPLAY_UPDATED) this.assignmentChanged(payload);
				socket.emit('event', message);
			} else if (event === Devices.CHANNEL_INPUT_OCCURRENCE && payload.channelCategory === ChannelCategory.DOORBELL) {
				this.ring(session, message);
			} else if (stream?.reading) {
				this.route(session, stream, message);
			}
		}
	}

	private route(session: Session, stream: Stream, message: DisplayMessage) {
		const event = message.event as Automations;
		const selection = stream.selection;
		if (structural(event)) {
			// The automation listener publishes a graph-free update after the admin-only bus event.
			if (event === Automations.AUTOMATION_UPDATED && !stream.check && selection?.project(message)) {
				this.deliver(session, stream, message);
				return;
			}
			if (!selection || selection.touches(message)) return this.invalidate(session, stream);
			// Pause synchronously before looking up possible additions. One check per burst,
			// with at most one follow-up when another write races the lookup.
			this.recheck(session, stream);
			return;
		}

		if (!selection || stream.check) {
			if (selection && !selection.project(message) && !selection.rooms) return;
			if (
				!/^(DevicesModule\.(ChannelProperty\.Value|Device\.Connection|ChannelInput\.)|ScenesModule\.Scene\.|SpacesModule\.|SystemModule\.HouseMode\.|WeatherModule\.Weather\.)/.test(
					event,
				)
			)
				return;
			const json = JSON.stringify(message);
			stream.bytes += Buffer.byteLength(json);
			if (stream.pending.length >= MAX_EVENTS || stream.bytes > MAX_BYTES) return this.invalidate(session, stream);
			stream.pending.push(JSON.parse(json) as DisplayMessage);
			return;
		}
		this.deliver(session, stream, message);
	}

	private deliver(session: Session, stream: Stream, message: DisplayMessage) {
		const { payload } = message;
		const event = message.event as Devices;
		const projected = stream.selection.project(message);
		if (projected) this.send(session, stream, event, projected);
		if (
			stream.selection.rooms &&
			(event === Devices.DEVICE_CONNECTION_CHANGED ||
				((event === Devices.CHANNEL_PROPERTY_VALUE_SET || event === Devices.CHANNEL_PROPERTY_VALUE_STATE_CHANGED) &&
					payload.category === PropertyCategory.TEMPERATURE))
		) {
			this.refreshMaster(session, stream);
		}
	}

	private drain(session: Session, stream: Stream) {
		stream.bytes = 0;
		for (const message of stream.pending.splice(0)) this.deliver(session, stream, message);
	}

	private recheck(session: Session, stream: Stream) {
		if (stream.checking) stream.dirty = true;
		if (stream.check) return;
		stream.checkGeneration++;
		stream.timeout ??= setTimeout(() => this.invalidate(session, stream), START_TIMEOUT);
		stream.timeout.unref();
		stream.check = setTimeout(() => {
			stream.checking = true;
			this.resolver
				.resolve(session.displayId, { masterRoomId: stream.masterRoomId })
				.then((scope) => {
					if (!this.current(session, stream)) return;
					if (stream.selection.key !== selectionKey(scope)) return this.invalidate(session, stream);
					stream.checking = false;
					stream.check = undefined;
					if (stream.dirty) {
						stream.dirty = false;
						return this.recheck(session, stream);
					}
					clearTimeout(stream.timeout);
					stream.timeout = undefined;
					this.drain(session, stream);
					if (stream.selection.rooms) this.refreshMaster(session, stream);
				})
				.catch(() => this.invalidate(session, stream));
		}, COALESCE_MS);
		stream.check.unref();
	}

	private refreshMaster(session: Session, stream: Stream) {
		stream.masterDirty = true;
		if (stream.master) return;
		stream.master = setTimeout(() => {
			if (stream.check) {
				stream.master = undefined;
				return;
			}
			void this.readMaster(session, stream).catch(() => this.invalidate(session, stream));
		}, 500);
		stream.master.unref();
	}

	private async readMaster(session: Session, stream: Stream) {
		stream.masterDirty = false;
		const generation = stream.checkGeneration;
		const summary = await this.devices.readMaster(stream.selection.rooms).catch<null>(() => null);
		if (!this.current(session, stream)) return;
		stream.master = undefined;
		// An active recheck schedules a fresh read on completion. A completed one may have
		// already requested that read while this one was still in flight.
		if (stream.check) return;
		if (generation !== stream.checkGeneration) return this.refreshMaster(session, stream);
		if (!summary) return this.invalidate(session, stream);
		this.send(session, stream, 'DisplayScope.Master', {
			total_devices: summary.totalDevices,
			online_devices: summary.onlineDevices,
			rooms: summary.rooms.map((row) => ({
				space_id: row.spaceId,
				total_devices: row.totalDevices,
				online_devices: row.onlineDevices,
				temperature: row.temperature,
			})),
		});
		if (stream.masterDirty) this.refreshMaster(session, stream);
	}

	// A ring cannot be recovered from a snapshot. During a handover use the same resolver for
	// current overlay eligibility, independently of the outgoing room or any automatic retry.
	private ring(session: Session, message: DisplayMessage) {
		const { stream } = session;
		const payload = occurrence(message.payload);
		if (
			typeof payload.deviceId !== 'string' ||
			typeof payload.channelId !== 'string' ||
			typeof payload.propertyId !== 'string'
		)
			return;
		if (session.rings) {
			if (session.rings.length < MAX_EVENTS) session.rings.push({ ...message, payload });
			return;
		}
		if (stream?.selection && !stream.check) {
			if (
				stream.selection.bells.has(payload.deviceId) &&
				stream.selection.inputs.get(payload.propertyId) === payload.channelId &&
				stream.selection.doorbellChannels.has(payload.channelId) &&
				stream.selection.channels.get(payload.channelId) === payload.deviceId
			)
				session.socket.emit('event', { ...message, payload });
			return;
		}
		session.rings = [{ ...message, payload }];
		void this.checkRings(session);
	}

	private async checkRings(session: Session) {
		try {
			// A second overlay change during the retry makes this batch unsafe to deliver.
			for (let attempt = 0; attempt < 2; attempt++) {
				session.ringsDirty = false;
				const scope = await this.resolver.resolve(session.displayId);
				if (!this.current(session)) return;
				if (session.ringsDirty) continue;
				const eligible = new Set(scope.doorbellDeviceIds);
				const ids = new Set<string>();
				for (const { payload } of session.rings) {
					if (typeof payload.deviceId === 'string' && eligible.has(payload.deviceId)) ids.add(payload.deviceId);
				}
				if (!ids.size) return;
				const count = session.rings.length;
				const inputs = await this.devices.doorbellInputs([...ids]);
				if (!this.current(session)) return;
				if (session.ringsDirty) continue;
				for (const ring of session.rings.splice(0, count)) {
					const { deviceId, channelId, propertyId } = ring.payload;
					const owner = typeof propertyId === 'string' && inputs.get(propertyId);
					if (owner && owner.deviceId === deviceId && owner.channelId === channelId) session.socket.emit('event', ring);
				}
				if (session.rings.length) continue;
				return;
			}
		} catch {
			// A failed lookup grants no ring access. Leave unrelated delivery alone.
		} finally {
			session.rings = undefined;
		}
	}

	private send(session: Session, stream: Stream, event: string, payload: Record<string, unknown>) {
		session.socket.emit('display-scope', {
			stream_id: stream.id,
			sequence: ++stream.sequence,
			kind: 'event',
			event,
			payload,
		});
	}

	private invalidate(session: Session, stream: Stream) {
		if (!this.current(session, stream)) return;
		this.clear(session);
		session.socket.emit('display-scope', { stream_id: stream.id, sequence: ++stream.sequence, kind: 'invalidated' });
	}

	private clear(session: Session) {
		const stream = session.stream;
		if (!stream) return;
		if (session.hydrating?.stream !== stream) clearTimeout(stream.timeout);
		clearTimeout(stream.check);
		clearTimeout(stream.master);
		stream.pending = [];
		session.stream = undefined;
		stream.resume?.();
	}

	private current(session: Session, stream?: Stream) {
		return (
			this.sessions.get(session.displayId) === session &&
			!session.socket.disconnected &&
			session.expiresAt > Date.now() &&
			(!stream || session.stream === stream)
		);
	}

	private expire(session: Session) {
		const delay = session.expiresAt - Date.now();
		if (delay <= 0) return session.socket.disconnect(true);
		session.expiry = setTimeout(() => this.expire(session), Math.min(delay, 2_147_483_647));
		session.expiry.unref();
	}
}
