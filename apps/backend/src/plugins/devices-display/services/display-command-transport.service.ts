import { randomUUID } from 'node:crypto';

import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';

import { TokenOwnerType } from '../../../modules/auth/auth.constants';
import { DataTypeType } from '../../../modules/devices/devices.constants';
import { ChannelEntity, ChannelPropertyEntity } from '../../../modules/devices/entities/devices.entity';
import type { PropertyCommandOrder } from '../../../modules/devices/services/property-command-order.registry';
import { EventType as DisplayEvent } from '../../../modules/displays/displays.constants';
import { DisplayConnectionStateService } from '../../../modules/displays/services/display-connection-state.service';
import { ClientUserDto } from '../../../modules/websocket/dto/client-user.dto';
import { WsClientDto } from '../../../modules/websocket/dto/ws-client.dto';
import { WebsocketGateway } from '../../../modules/websocket/gateway/websocket.gateway';
import {
	CommandClient,
	CommandEventRegistryService,
} from '../../../modules/websocket/services/command-event-registry.service';
import { WsEventType } from '../../../modules/websocket/websocket.constants';
import { DEVICES_DISPLAY_TYPE } from '../devices-display.constants';
import {
	COMMAND_TIMEOUT_MS,
	DisplayAction,
	DisplayCommandHeader,
	DisplayCommandStatus,
	EXECUTE_EVENT,
	READY_EVENT,
	RESULT_EVENT,
	actionKey,
	validHeader,
	validResult,
} from '../display-command';

import { DisplayCapabilitiesService } from './display-capabilities.service';

interface CommandFeedback {
	status: DisplayCommandStatus | 'pending';
	value: DisplayAction['value'];
}

export interface DisplayCommandSession {
	readonly header: DisplayCommandHeader;
	readonly connection: Readonly<{ socketId: string }>;
	readonly tokenId: string;
	readonly startedAt: number;
	readonly latest: Map<string, DisplayCommandTicket>;
	/** Only keys, never a copy of the user's preferences or measured state. */
	readonly applied: Set<string>;
	sync?: Promise<boolean>;
	order: number;
}

export interface DisplayCommandTicket {
	readonly startedAt: number;
	readonly clientOrder?: PropertyCommandOrder;
	pending: boolean;
}

interface PendingCommand {
	session: DisplayCommandSession;
	action: DisplayAction;
	deadline: number;
	current: () => boolean;
	finish: (status: DisplayCommandStatus) => void;
}

const denied = { success: false, reason: 'Invalid or expired display command' };

@Injectable()
export class DisplayCommandTransport implements OnModuleDestroy {
	private readonly sessions = new WeakMap<object, DisplayCommandSession>();
	private readonly inspections = new WeakMap<
		DisplayCommandSession,
		ReturnType<DisplayCapabilitiesService['inspect']>
	>();
	private readonly pending = new Map<string, PendingCommand>();
	// Retain the last result per slot through disconnect, including an interrupted request.
	// A new Ready handshake starts with an empty set. Never retain the socket or token here.
	private readonly results = new Map<string, Map<string, CommandFeedback>>();
	private stopped = false;

	constructor(
		private readonly registry: CommandEventRegistryService,
		private readonly connections: DisplayConnectionStateService,
		private readonly capabilities: DisplayCapabilitiesService,
		private readonly gateway: WebsocketGateway,
	) {}

	register(sync: (session: DisplayCommandSession) => Promise<void>): void {
		this.gateway.registerDisplaySessionResolver((id) => this.connections.currentSession(id)?.socketId);
		this.registry.register(READY_EVENT, DEVICES_DISPLAY_TYPE, async (user, payload, client) => {
			const startedAt = performance.now();
			const connection = this.authenticate(user, client);
			if (!connection || !validHeader(payload, user.id, connection.socketId, false)) return denied;
			const sequence = payload.capability_sequence;
			if (
				!(await this.capabilities.canStartCommands(user.id, sequence, user.tokenId)) ||
				this.authenticate(user, client) !== connection ||
				!this.capabilities.isCurrentReport(user.id, sequence, user.tokenId)
			)
				return denied;

			const previous = this.sessions.get(connection);
			let session = previous;
			if (previous?.header.capability_sequence !== sequence) {
				session = {
					header: { ...payload },
					connection,
					tokenId: user.tokenId,
					startedAt,
					order: previous?.order ?? 0,
					latest: new Map(),
					applied: previous?.applied ?? new Set(),
				};
				this.sessions.set(connection, session);
				this.results.set(user.id, new Map());
				this.expire(user.id);
			}
			// Concurrent retries share the same sync and time origin, including before its acknowledgement.
			session.sync ??= sync(session).then(
				() => true,
				() => {
					session.sync = undefined;
					return false;
				},
			);
			return (await session.sync) && this.current(session) ? { success: true } : denied;
		});
		this.registry.register(RESULT_EVENT, DEVICES_DISPLAY_TYPE, async (user, payload, client) => {
			const connection = this.authenticate(user, client);
			if (!connection || !validHeader(payload, user.id, connection.socketId, true) || !validResult(payload))
				return denied;
			const command = this.pending.get(payload.command_id);
			if (
				!command ||
				command.session.connection !== connection ||
				command.session.tokenId !== user.tokenId ||
				command.session.header.capability_sequence !== payload.capability_sequence
			)
				return denied;
			if (performance.now() >= command.deadline) {
				command.finish('timed_out');
				return denied;
			}
			if (!command.current()) return denied;
			const allowed = await this.allowed(command.session, command.action);
			if (this.pending.get(payload.command_id) !== command || performance.now() >= command.deadline) return denied;
			if (!allowed || !this.current(command.session) || !command.current()) {
				command.finish('unconfirmed');
				return denied;
			}
			if (command.action.field && payload.status === 'applied') command.session.applied.add(command.action.field);
			command.finish(payload.status);
			return { success: true };
		});
	}

	private authenticate(user: ClientUserDto, client?: CommandClient) {
		if (
			this.stopped ||
			user?.type !== 'token' ||
			user.ownerType !== TokenOwnerType.DISPLAY ||
			!user.id ||
			!user.tokenId ||
			!client?.id
		)
			return undefined;
		const connection = this.connections.currentSession(user.id);
		return connection?.socketId === client.id ? connection : undefined;
	}

	feedback(displayId: string, channel: string, property: string): Readonly<CommandFeedback> | undefined {
		return this.results.get(displayId)?.get(channel + '.' + property);
	}

	@OnEvent(DisplayEvent.DISPLAY_DELETED)
	removed({ id }: { id: string }): void {
		this.results.delete(id);
	}

	session(displayId: string): DisplayCommandSession | undefined {
		const connection = this.connections.currentSession(displayId);
		return connection && this.sessions.get(connection);
	}

	current(session: DisplayCommandSession): boolean {
		const { display_id, capability_sequence } = session.header;
		return (
			!this.stopped &&
			this.session(display_id) === session &&
			this.capabilities.isCurrentReport(display_id, capability_sequence, session.tokenId)
		);
	}

	// Share the in-flight token check across the properties of one discovery pass. Never cache a
	// grant after the check or use it to deliver an action. Delivery rechecks the concrete value.
	async offers(
		session: DisplayCommandSession,
		channel: ChannelEntity,
		property: ChannelPropertyEntity,
	): Promise<boolean> {
		if (!this.current(session)) return false;
		let inspection = this.inspections.get(session);
		if (inspection === undefined) {
			inspection = this.capabilities.inspect(session.header.display_id).finally(() => this.inspections.delete(session));
			this.inspections.set(session, inspection);
		}
		const access = await inspection;
		if (
			access.state !== 'connected' ||
			!this.current(session) ||
			access.report.sequence !== session.header.capability_sequence
		)
			return false;
		const peripheral = access.report.channels.find((item) => item.identifier === channel.identifier);
		const grant = peripheral?.properties.find((item) => item.category === property.category);
		return (
			peripheral?.usable === true &&
			peripheral.category === channel.category &&
			grant?.evidence.write === 'supported' &&
			property.permissions.length === 1 &&
			property.permissions[0] === grant.mode &&
			(property.dataType !== DataTypeType.ENUM ||
				(!!grant.format?.length && JSON.stringify(grant.format) === JSON.stringify(property.format)))
		);
	}

	async allowed(session: DisplayCommandSession, action: DisplayAction): Promise<boolean> {
		if (!this.current(session)) return false;
		const { display_id, session_id, capability_sequence } = session.header;
		const grant = await this.capabilities.lookup(
			display_id,
			action.channel,
			action.property,
			'write',
			typeof action.value === 'string' ? action.value : undefined,
		);
		return (
			grant?.allowed === true &&
			grant.socketId === session_id &&
			grant.sequence === capability_sequence &&
			this.current(session)
		);
	}

	/** Caller rechecked all grants together. No await between the final fence and private-room delivery. */
	send(
		session: DisplayCommandSession,
		action: DisplayAction,
		source: string,
		current: () => boolean,
		deadlineAt: number,
	): Promise<DisplayCommandStatus> {
		const now = performance.now();
		const timeout = Math.floor(Math.min(COMMAND_TIMEOUT_MS, deadlineAt - now));
		if (timeout <= 0) return Promise.resolve('timed_out');
		const deadline = now + timeout;
		if (!this.current(session) || !current()) return Promise.resolve('superseded');
		for (const pending of this.pending.values()) {
			if (pending.session === session && actionKey(action) === actionKey(pending.action)) pending.finish('superseded');
		}
		const id = randomUUID();
		const key = action.channel + '.' + action.property;
		const result: CommandFeedback = {
			status: 'pending',
			value: action.value,
		};
		// Finishing an older command mutates only its own result, never a newer request for that property.
		this.results.get(session.header.display_id)?.set(key, result);
		return new Promise((resolve) => {
			const finish = (status: DisplayCommandStatus) => {
				clearTimeout(timer);
				this.pending.delete(id);
				result.status = status;
				resolve(status);
			};
			const timer = setTimeout(() => finish(this.current(session) ? 'timed_out' : 'unconfirmed'), timeout);
			timer.unref?.();
			this.pending.set(id, { session, action, current, deadline, finish });
			try {
				this.gateway.sendToRoom(session.connection.socketId, EXECUTE_EVENT, {
					...session.header,
					command_id: id,
					order: ++session.order,
					channel: action.channel,
					property: action.property,
					value: action.value,
					source,
					timeout_ms: timeout,
					// The panel starts its own monotonic clock before first sending Ready.
					// Its elapsed time therefore includes both the handshake and network delay.
					deadline_ms: Math.floor(deadline - session.startedAt),
				});
			} catch {
				finish('unconfirmed');
			}
		});
	}

	@OnEvent(WsEventType.CLIENT_CONNECTED)
	@OnEvent(WsEventType.CLIENT_DISCONNECTED)
	@OnEvent(WsEventType.CLIENT_LOST)
	async connectionChanged({ user }: WsClientDto): Promise<void> {
		if (user?.ownerType !== TokenOwnerType.DISPLAY || !user.id) return;
		// The Displays listener claims the new session synchronously in this event turn.
		await Promise.resolve();
		this.expire(user.id);
	}

	private expire(displayId: string): void {
		for (const command of this.pending.values()) {
			if (command.session.header.display_id === displayId && !this.current(command.session))
				command.finish('unconfirmed');
		}
	}

	onModuleDestroy(): void {
		this.stopped = true;
		this.results.clear();
		for (const command of this.pending.values()) command.finish('unconfirmed');
	}
}
