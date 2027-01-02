import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';

import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';

import { createExtensionLogger } from '../../../common/logger';
import { ChannelCategory } from '../../../modules/devices/devices.constants';
import { ChannelEntity, ChannelPropertyEntity, DeviceEntity } from '../../../modules/devices/entities/devices.entity';
import {
	IDevicePlatform,
	IDevicePropertyData,
	PlatformCommandContext,
	PlatformCommandResult,
} from '../../../modules/devices/platforms/device.platform';
import { PlatformRegistryService } from '../../../modules/devices/services/platform.registry.service';
import { platformAnswerLimitMs } from '../../../modules/devices/services/property-command-dispatch.service';
import { SUPERSEDED_COMMAND_REASON } from '../../../modules/devices/services/property-command-order.registry';
import { PropertyCommandService } from '../../../modules/devices/services/property-command.service';
import { DisplaysValidationException } from '../../../modules/displays/displays.exceptions';
import { UpdateDisplayDto } from '../../../modules/displays/dto/update-display.dto';
import { DisplayEntity } from '../../../modules/displays/entities/displays.entity';
import {
	DisplayCommandGuard,
	DisplaySettingsSource,
	DisplaysService,
} from '../../../modules/displays/services/displays.service';
import { DEVICES_DISPLAY_PLUGIN_NAME, DEVICES_DISPLAY_TYPE } from '../devices-display.constants';
import {
	COMMAND_TIMEOUT_MS,
	DisplayAction,
	DisplayCommandStatus,
	actionFor,
	actionKey,
	isWritable,
	preferences,
} from '../display-command';
import { DisplayDeviceEntity } from '../entities/devices-display.entity';

import {
	DisplayCommandSession,
	DisplayCommandTicket,
	DisplayCommandTransport,
} from './display-command-transport.service';

/** Only the Displays entry point can create this request. Intent origin and extra data are untrusted. */
class SettingsRequest {
	constructor(
		readonly session: DisplayCommandSession,
		readonly ticket: DisplayCommandTicket,
		readonly source: DisplaySettingsSource | 'reconcile',
	) {}
}

const rejected = { success: false, reason: 'Display command rejected' };
const reasons = {
	timed_out: 'Display command timed out',
	unconfirmed: 'Display command unconfirmed',
	rejected: rejected.reason,
	superseded: SUPERSEDED_COMMAND_REASON,
};

function outcome(updates: readonly IDevicePropertyData[], statuses: DisplayCommandStatus[]): PlatformCommandResult {
	const confirmed: string[] = [];
	const superseded: string[] = [];
	const failures: Record<string, string> = {};
	for (const [index, status] of statuses.entries()) {
		const id = updates[index].property.id;
		if (status === 'applied') confirmed.push(id);
		else if (status === 'superseded') superseded.push(id);
		else failures[id] = reasons[status];
	}
	if (confirmed.length === updates.length) return { success: true };
	return {
		success: false,
		reason: Object.values(failures)[0] ?? SUPERSEDED_COMMAND_REASON,
		confirmed,
		superseded,
		failures,
	};
}

@Injectable()
export class DisplayCommandPlatform implements IDevicePlatform, OnModuleInit, OnModuleDestroy {
	private readonly logger = createExtensionLogger(DEVICES_DISPLAY_PLUGIN_NAME, 'DisplayCommandPlatform');
	private registration?: Readonly<{ dispose: () => void }>;

	constructor(
		private readonly database: DataSource,
		private readonly displays: DisplaysService,
		private readonly commands: PropertyCommandService,
		private readonly platforms: PlatformRegistryService,
		private readonly transport: DisplayCommandTransport,
	) {}

	onModuleInit(): void {
		this.registration = this.platforms.registerOwned(this);
		if (!this.registration) throw new Error('Display command platform is already registered');
		this.transport.register((session) => this.reconcile(session));
		this.displays.registerSettingsRouter({
			guard: (id, changes) => this.microphoneGuard(id, changes),
			saved: (id, changes, source, startedAt) => {
				const session = this.transport.session(id);
				if (!session) return;
				// The next Ready can inherit this set even when the previous report has expired.
				const edits = preferences.filter(({ column }) => changes[column] != null);
				for (const { field } of edits) session.applied.delete(field);
				if (!edits.length || startedAt < session.startedAt || !this.transport.current(session)) return;
				const dto = Object.fromEntries(edits.map(({ field, column }) => [field, changes[column]]));
				this.schedule(new SettingsRequest(session, { startedAt, pending: true }, source), dto);
			},
		});
	}

	/** Never turn a denied request to enable input or change gain into a deferred command. */
	private microphoneGuard(id: string, changes: Partial<DisplayEntity>): DisplayCommandGuard | undefined {
		const session = this.transport.session(id);
		if (!session) return undefined;
		const inputs = preferences.filter(
			({ field }) =>
				(field === 'microphone' && changes.microphone === true) ||
				(field === 'microphone_volume' && changes.microphoneVolume !== undefined),
		);
		if (!inputs.length) return undefined;
		return {
			current: () => this.transport.current(session),
			allowed: async () => {
				for (const { channel, property, column } of inputs) {
					if (!(await this.transport.allowed(session, { channel, property, value: changes[column] }))) return false;
				}
				return true;
			},
		};
	}

	onModuleDestroy(): void {
		this.registration?.dispose();
	}

	getType(): string {
		return DEVICES_DISPLAY_TYPE;
	}

	getCommandTimeoutMs(): number {
		return COMMAND_TIMEOUT_MS;
	}

	async canWriteProperty(
		device: DeviceEntity,
		channel: ChannelEntity,
		property: ChannelPropertyEntity,
	): Promise<boolean> {
		if (!device.enabled || device.hidden || !device.identifier || channel.category === ChannelCategory.MICROPHONE)
			return false;
		const session = this.transport.session(device.identifier);
		return !!session && this.transport.offers(session, channel, property);
	}

	/** PATCH must never seed a readback, even for a property with a known baseline. */
	usesAuthoritativePropertyReadback(): boolean {
		return true;
	}

	/** Reject direct platform calls without Devices admission (including forwarded aliases). */
	process(): Promise<boolean> {
		return Promise.resolve(false);
	}
	processBatch(): Promise<boolean> {
		return Promise.resolve(false);
	}

	private async device(displayId: string): Promise<DisplayDeviceEntity> {
		// A disabled device must fail synchronization so the same Ready can retry after it is enabled.
		return this.database
			.createQueryBuilder(DisplayDeviceEntity, 'device')
			.leftJoinAndSelect('device.channels', 'channel')
			.leftJoinAndSelect('channel.properties', 'property')
			.where('device.identifier = :displayId AND device.enabled = :enabled', { displayId, enabled: true })
			.callListeners(false)
			.getOneOrFail();
	}

	private async reconcile(session: DisplayCommandSession): Promise<void> {
		const id = session.header.display_id;
		const before = new Map(session.latest);
		const display = await this.displays.settingsForSync(id);
		const device = await this.device(id);
		// Treat each preference independently: a denied input must not block a working screen.
		for (const { channel, property, field, column } of preferences) {
			const value = display[column];
			if (!this.transport.current(session)) return;
			const allowed = await this.transport.allowed(session, { channel, property, value });
			if (!this.transport.current(session)) return;
			if (!allowed) session.applied.delete(field);
			const key = actionKey({ channel, property, value });
			const latest = session.latest.get(key);
			// Never replay a snapshot taken before a newer edit, even if it has already failed.
			if (!allowed || session.applied.has(field) || latest?.pending || latest !== before.get(key)) continue;
			const ticket = {
				startedAt: latest?.startedAt ?? session.startedAt,
				clientOrder: latest?.clientOrder,
				pending: true,
			};
			this.schedule(new SettingsRequest(session, ticket, 'reconcile'), { [field]: value }, device);
		}
	}

	/** Reserve the target before asynchronous preparation. Ready and PATCH never wait for hardware. */
	private schedule(request: SettingsRequest, dto: UpdateDisplayDto, graph?: DisplayDeviceEntity): void {
		const { session, ticket } = request;
		for (const { channel, property, field } of preferences) {
			const value = dto[field];
			if (value != null) session.latest.set(actionKey({ channel, property, value }), ticket);
		}
		void this.submit(request, dto, graph).then(
			() => {
				ticket.pending = false;
			},
			() => {
				ticket.pending = false;
				session.sync = undefined;
				this.logger.warn('Display preference synchronization failed');
			},
		);
	}

	private async submit(request: SettingsRequest, dto: UpdateDisplayDto, graph?: DisplayDeviceEntity): Promise<void> {
		const { session, source } = request;
		const displayId = session.header.display_id;
		const device = graph ?? (await this.device(displayId));
		if (!this.transport.current(session)) return;
		const targets: Parameters<PropertyCommandService['executePropertyCommands']>[0] = [];
		for (const { field, channel, property } of preferences) {
			const value = dto[field];
			if (value == null) continue;
			const target = device.channels.find((item) => item.identifier === String(channel));
			const slot = target?.properties.find((item) => item.category === property);
			if (!slot || !isWritable(slot)) continue;
			const action = { channel, property, value };
			if (source !== 'reconcile' && !(await this.transport.allowed(session, action))) continue;
			if (session.latest.get(actionKey(action)) !== request.ticket) continue;
			targets.push({ requestedDeviceId: device.id, requestedChannelId: target.id, propertyId: slot.id, value });
		}
		if (!targets.length || !this.transport.current(session)) return;
		const result = await this.commands.executePropertyCommands(targets, {
			requestId: randomUUID(),
			context: { origin: source === 'admin' ? 'admin' : source === 'panel' ? 'panel.device' : 'api', displayId },
			platformRequest: request,
		});
		if (!result.success) {
			throw new DisplaysValidationException(result.results.find((item) => !item.success)?.reason ?? rejected.reason);
		}
	}

	async processCommandBatch(
		updates: readonly IDevicePropertyData[],
		context: PlatformCommandContext,
	): Promise<PlatformCommandResult> {
		// The dispatcher stops waiting at this limit even for preferences without an intent deadline.
		const answerDeadline = performance.now() + platformAnswerLimitMs(this, updates.length);
		const id = updates[0]?.device.identifier;
		if (!id || updates.some(({ device }) => device.id !== updates[0].device.id || device.identifier !== id))
			return rejected;
		const session = this.transport.session(id);
		const request = context.platformRequest instanceof SettingsRequest ? context.platformRequest : undefined;
		const startedAt = request?.ticket.startedAt ?? context.startedAt;
		if (
			!session ||
			(request && request.session !== session) ||
			startedAt < session.startedAt ||
			!this.transport.current(session)
		)
			return rejected;
		const actions: DisplayAction[] = [];
		const dto: UpdateDisplayDto = {};
		for (const update of updates) {
			const action = actionFor(update, !!request);
			if (!action || actions.some((item) => actionKey(item) === actionKey(action))) return rejected;
			actions.push(action);
			if (action.field) Object.assign(dto, { [action.field]: action.value });
		}

		// Respect one client's numbered commands even if their metadata lookups finish in reverse.
		// Different clients and unnumbered writes share only the server's monotonic receipt time.
		const { clientOrder } = context;
		const current = (action: DisplayAction, index: number) => {
			if (!context.isCurrent(updates[index])) return false;
			const last = session.latest.get(actionKey(action));
			if (request) return last === request.ticket;
			if (clientOrder && last?.clientOrder?.session.toLowerCase() === clientOrder.session.toLowerCase()) {
				return last.clientOrder.sequence <= clientOrder.sequence;
			}
			return !last || last.startedAt <= startedAt;
		};
		// Expire transient requests while they are waiting for admission, too.
		const deadline = Math.min(
			answerDeadline,
			performance.now() + ((context.deadlineAt ?? Infinity) - Date.now()),
			actions.some((action) => !action.field) ? startedAt + COMMAND_TIMEOUT_MS : Infinity,
		);
		const allCurrent = () => this.transport.current(session) && performance.now() < deadline && actions.every(current);
		const allowed = async () =>
			(await Promise.all(actions.map((action) => this.transport.allowed(session, action)))).every(Boolean);
		const refused = (): PlatformCommandResult => {
			if (!this.transport.current(session)) return { success: false, reason: reasons.unconfirmed };
			if (performance.now() >= deadline) return { success: false, reason: reasons.timed_out };
			return outcome(
				updates,
				actions.map((action, index) => (current(action, index) ? 'rejected' : 'superseded')),
			);
		};
		if (!(await allowed()) || !allCurrent()) return refused();

		if (!request && Object.keys(dto).length) {
			try {
				// A refresh while the owner is saving must not inherit proof of the previous preference.
				for (const { field } of actions) if (field) session.applied.delete(field);
				await this.displays.updateFromCommand(id, dto, {
					allowed,
					current: allCurrent,
				});
			} catch (error) {
				if (error instanceof DisplaysValidationException) return refused();
				throw error;
			}
		}
		if (!allCurrent()) return refused();
		const ticket = request?.ticket ?? { startedAt, clientOrder, pending: true };
		for (const action of actions) {
			session.latest.set(actionKey(action), ticket);
			if (action.field) session.applied.delete(action.field);
		}
		try {
			const grants = await Promise.all(actions.map((action) => this.transport.allowed(session, action)));
			if (!this.transport.current(session) || performance.now() >= deadline) return refused();

			const source = request?.source ?? context.origin ?? 'devices';
			const execute = async (action: DisplayAction, index: number): Promise<DisplayCommandStatus> => {
				const status = grants[index]
					? await this.transport.send(session, action, source, () => current(action, index), deadline)
					: 'rejected';
				// One field may fail while another in the same form is still waiting for its reply.
				const key = actionKey(action);
				if (action.field && status !== 'applied' && session.latest.get(key) === ticket) {
					session.latest.set(key, { ...ticket, pending: false });
					session.sync = undefined;
				}
				return status;
			};
			return outcome(updates, await Promise.all(actions.map(execute)));
		} finally {
			ticket.pending = false;
			if (actions.some(({ field }) => field && !session.applied.has(field))) session.sync = undefined;
		}
	}
}
