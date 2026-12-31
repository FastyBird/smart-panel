import { randomUUID } from 'node:crypto';

import { Injectable, OnModuleDestroy, Optional } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';

import { createExtensionLogger } from '../../../common/logger/extension-logger.service';
import { DEVICES_MODULE_NAME, PermissionType, PropertyCategory } from '../devices.constants';
import { ChannelPropertyEntity } from '../entities/devices.entity';
import { PropertyValueState } from '../models/property-value-state.model';
import {
	IDevicePlatform,
	IDevicePropertyData,
	PlatformCommandContext,
	PlatformCommandResult,
	PreparedCompositeDeviceBatch,
	PreparedCoverAction,
} from '../platforms/device.platform';
import { PropertyCommandValue, validatePropertyCommandValue } from '../utils/property-command-value.utils';

import { ChannelsService } from './channels.service';
import { CommandLatencyTraceCollectorService } from './command-latency-trace-collector.service';
import {
	CompositeChildOutcome,
	CompositeCommandOutcome,
	CompositePropertyCommandRegistryService,
} from './composite-property-command.registry.service';
import { coverActionContext, coverConfirmationReason, isCoverControl, validCoverAction } from './cover-action-proof';
import { DeviceStructureLockService, DeviceStructureLockWaitTimeoutError } from './device-structure-lock.service';
import { DevicesService } from './devices.service';
import { PlatformRegistryService } from './platform.registry.service';
import {
	PropertyCommandAdmissionRegistryService,
	PropertyCommandAdmissionSnapshot,
	PropertyCommandEffect,
} from './property-command-admission.registry.service';
import { PropertyCommandEntrySnapshot } from './property-command-entry-snapshot';
import { PropertyCommandTicket, SUPERSEDED_COMMAND_REASON } from './property-command-order.registry';
import {
	PropertyCommandWindowHandle,
	PropertyCommandWindowService,
	PropertyCommandWindowTarget,
} from './property-command-window.service';
import { PropertyMetadataService } from './property-metadata.service';
import { PropertyStateCoordinatorService } from './property-state-coordinator.service';
import { PropertyValueSourceRegistryService } from './property-value-source.registry.service';
import { PropertyValueService } from './property-value.service';

/** How long a command without its own deadline waits for the device structure lock before it is not sent. */
export const COMMAND_STRUCTURE_WAIT_MS = 30_000;

/**
 * The least a platform gets to finish a command before the caller is answered. A platform with its own, longer budget
 * keeps it. Below the 30 s the admin and the panel wait for an answer.
 */
export const PLATFORM_ANSWER_LIMIT_MS = 25_000;

/** How long a command can occupy the dispatcher: after this time it no longer waits for the platform. */
export const platformAnswerLimitMs = (platform: IDevicePlatform | null, commandCount: number): number =>
	Math.max(platform?.getCommandTimeoutMs?.(commandCount) || 0, PLATFORM_ANSWER_LIMIT_MS);

/** A group without a new report rechecks its bindings in memory this often. */
const COMPOSITE_RECHECK_MS = 250;

const PLATFORM_SILENT_REASON = 'The device did not answer in time';

const WITHDRAWN_REASON = 'Command withdrawn before dispatch';

const STRUCTURE_BUSY_REASON = 'Device structure is busy, the command was not sent';

export const COMPOSITE_INTENT_FINISH_MARGIN_MS = 100;

/** Runs work under the structure lock; the work ends at `deadlineAt` when given. */
type UnderStructure = <T>(work: (deadlineAt?: number) => Promise<T>) => Promise<T>;

class CompositeAdmissionSnapshotChangedError extends Error {}
class CompositeDeadlineExceededError extends Error {}
/** A platform call is still running past its limit. It may yet reach the device, so it is not reported as unsent. */
class PlatformSilentError extends Error {}
/** Part of a composite command was replaced before any of its physical leaves was reserved. */
class CompositeSupersededError extends Error {}

export interface PropertyCommandDispatchOptions extends Partial<
	Pick<PlatformCommandContext, 'startedAt' | 'origin' | 'platformRequest' | 'clientOrder'>
> {
	readonly intentId?: string;
	readonly requestId?: string;
	/** Minted internal request lifetime evidence; never read from a public DTO. */
	readonly commandEntry?: PropertyCommandEntrySnapshot;
	/** Internal caller selection fence, captured before room/budget metadata awaits. */
	readonly isRequestCurrent?: () => boolean;
	/** Asked again after each wait for the device structure, so a command withdrawn meanwhile is not sent. */
	readonly confirmCurrent?: () => Promise<boolean>;
	readonly ttlMs?: number;
	/** How long a composite may wait for the device structure without using up its `ttlMs`. */
	readonly structureWaitMs?: number;
	/** Internal absolute bound for a composite admission; never supplied by a public DTO. */
	readonly deadlineAt?: number;
	/** Internal stricter acknowledgement policy for expanded physical leaves. */
	readonly requiresLiveEvidence?: boolean;
	/** The caller already performed its platform-specific preparation. The dispatcher never prepares again. */
	readonly prepared?: boolean;
	/** A PATCH generation admitted before its optimistic local persistence. */
	readonly windowHandles?: readonly PropertyCommandWindowHandle[];
	/** Place of the command among the numbered commands of its client. */
	readonly order?: PropertyCommandTicket;
	/** Requested updates already replaced by a newer command; a composite reports them with its other targets. */
	readonly replacedUpdates?: readonly IDevicePropertyData[];
	/** Keeps the dispatch path of the whole request when some of its updates were replaced. */
	readonly composite?: boolean;
}

export interface PropertyCommandDispatchResult extends PlatformCommandResult {
	readonly composite?: CompositeCommandOutcome;
}

/** The dispatch stopped for a newer command; updates that were not sent yet can be dispatched again. */
class SupersededDispatch {
	constructor(readonly sent: readonly IDevicePropertyData[] = []) {}
}

/** A pre-admitted API PATCH generation, kept internal to the devices module. */
export interface PreparedApiPropertyCommand {
	readonly handle: PropertyCommandWindowHandle;
	readonly canonicalPropertyId: string;
	readonly baseline: PropertyValueState | null;
	readonly optimisticEligible: boolean;
}

interface WindowAdmission {
	readonly canonicalPropertyId: string;
	readonly canonicalTarget: PropertyCommandWindowTarget;
	readonly requestedTargets: readonly PropertyCommandWindowTarget[];
	readonly commandedValue: PropertyCommandValue;
	readonly previousValue: PropertyCommandValue | null;
	readonly baseline: PropertyValueState | null;
	readonly eligible: boolean;
	readonly effectScope?: string;
}

interface AdmittedWindow {
	readonly handle: PropertyCommandWindowHandle;
	readonly admission: WindowAdmission;
}

/**
 * Brackets one existing platform batch call with command-window ownership. It deliberately does
 * not prepare, re-route, or otherwise change platform I/O; alias/source validation is completed
 * under the lifecycle admission before that platform call begins.
 */
@Injectable()
export class PropertyCommandDispatchService implements OnModuleDestroy {
	private readonly logger = createExtensionLogger(DEVICES_MODULE_NAME, 'PropertyCommandDispatch');
	private readonly eventEpoch = randomUUID();
	private eventSequence = 0;
	private disposed = false;
	private activeComposites = 0;
	private readonly compositeCleanups = new Set<() => void>();
	onModuleDestroy(): void {
		this.disposed = true;
		for (const cleanup of this.compositeCleanups) cleanup();
		this.compositeCleanups.clear();
	}

	constructor(
		private readonly propertyMetadata: PropertyMetadataService,
		private readonly propertyValues: PropertyValueService,
		private readonly channelsService: ChannelsService,
		private readonly devicesService: DevicesService,
		private readonly platformRegistryService: PlatformRegistryService,
		private readonly valueSourceRegistry: PropertyValueSourceRegistryService,
		private readonly structureLock: DeviceStructureLockService,
		private readonly propertyStateCoordinator: PropertyStateCoordinatorService,
		private readonly commandWindowService: PropertyCommandWindowService,
		@Optional()
		private readonly commandLatencyTraceCollector: CommandLatencyTraceCollectorService = new CommandLatencyTraceCollectorService(),
		@Optional() private readonly composites?: CompositePropertyCommandRegistryService,
		@Optional() private readonly events?: EventEmitter2,
		@Optional() private readonly admissionGuards?: PropertyCommandAdmissionRegistryService,
	) {}

	/**
	 * Dispatches ordinary batches or composite leaves under captured request and ownership fences.
	 * Properties the client has sent a newer command for are left out, also when that newer command
	 * arrives while this one is still being prepared.
	 */
	async dispatchBatch(
		updates: readonly IDevicePropertyData[],
		options: PropertyCommandDispatchOptions = {},
	): Promise<PropertyCommandDispatchResult> {
		options = { ...options, startedAt: options.commandEntry?.startedAt ?? options.startedAt ?? performance.now() };
		const order = options.order;
		if (!order) return (await this.dispatchCurrent(updates, options)) as PropertyCommandDispatchResult;

		let remaining = updates;
		const replaced: IDevicePropertyData[] = [];
		// What is left is still sent the way the whole request would be, per physical channel if needed.
		const composite = this.isComposite(updates);
		for (;;) {
			replaced.push(...remaining.filter((update) => this.isSuperseded(update, order)));
			remaining = remaining.filter((update) => !replaced.includes(update));
			const superseded = replaced.map((update) => update.property.id);

			if (superseded.length > 0 && remaining.length === 0) {
				return superseded.length === updates.length
					? { success: false, reason: SUPERSEDED_COMMAND_REASON, superseded }
					: { success: true, superseded };
			}

			const result = await this.dispatchCurrent(remaining, { ...options, replacedUpdates: replaced, composite });
			if (!(result instanceof SupersededDispatch)) {
				const all = [...superseded, ...(result.superseded ?? [])];

				return all.length ? { ...result, superseded: all } : result;
			}

			const { sent } = result;
			remaining = remaining.filter((update) => !sent.includes(update));
		}
	}

	/**
	 * Group leaves always require strict proof. Direct legacy providers retain ordinary semantics;
	 * cover-effect adapters keep the shared motor generation and causal proof path.
	 */
	private isComposite(updates: readonly IDevicePropertyData[]): boolean {
		return updates.some(
			(update) =>
				!!this.composites?.get(update.property) ||
				(isCoverControl(update) &&
					(this.valueSourceRegistry.resolve(update.property) !== update.property.id ||
						typeof this.platformRegistryService.get(update.device)?.getCoverEffectScope === 'function')),
		);
	}

	/** The property a command to this one really writes; an alias resolves to its source. */
	canonicalPropertyId(property: ChannelPropertyEntity): string {
		return this.valueSourceRegistry.resolve(property);
	}

	private isSuperseded(update: IDevicePropertyData, order: PropertyCommandTicket | undefined): boolean {
		return !!order && this.orderKeys(update).some((key) => order.isSuperseded(key));
	}

	/**
	 * What a newer command has to share with an older one to replace it. An alias and its source are one
	 * property, and position, tilt and open/close/stop of a cover drive one motor.
	 */
	private orderKeys(update: IDevicePropertyData): string[] {
		const propertyId = this.valueSourceRegistry.resolve(update.property);

		return isCoverControl(update) ? [propertyId, `cover:${this.coverScope(update)}`] : [propertyId];
	}

	private coverScope(update: IDevicePropertyData): string {
		return this.platformRegistryService.get(update.device)?.getCoverEffectScope?.(update) ?? update.channel.id;
	}

	private async dispatchCurrent(
		updates: readonly IDevicePropertyData[],
		options: PropertyCommandDispatchOptions,
	): Promise<PropertyCommandDispatchResult | SupersededDispatch> {
		const hasSuperseded = () => updates.some((update) => this.isSuperseded(update, options.order));
		const admission = this.admissionGuards?.capture?.();
		const isCurrent = () =>
			(options.commandEntry?.isActive() ?? true) &&
			(options.isRequestCurrent?.() ?? true) &&
			(options.deadlineAt === undefined || Date.now() < options.deadlineAt) &&
			(admission?.isRequestCurrent?.() ?? admission?.isCurrent() ?? true);
		const isLeafCurrent = (update: IDevicePropertyData) =>
			isCurrent() && (options.commandEntry?.isActive(update) ?? true) && (admission?.isCurrent(update) ?? true);
		const isConfirmed = async () => (await options.confirmCurrent?.()) ?? true;
		if (!isCurrent()) return { success: false, reason: 'Command admission changed or expired' };
		if (updates.length === 0) {
			return { success: true };
		}

		if (options.composite ?? this.isComposite(updates)) {
			try {
				return await this.dispatchComposite(updates, { ...options, isRequestCurrent: isCurrent }, admission);
			} catch (error) {
				if (error instanceof CompositeSupersededError) return new SupersededDispatch();
				throw error;
			}
		}

		const platform = this.platformRegistryService.get(updates[0].device);

		if (platform === null) {
			return { success: false, reason: 'Unsupported device type' };
		}

		if (options.order) {
			// Refuse the command here if it can't be sent: it must not replace an older valid command.
			const targets = await this.canonicalOrdinaryUpdates(updates);
			const values = new Map(targets?.map((target) => [target.property.id, target.value]));
			if (!targets || targets.some((target) => values.get(target.property.id) !== target.value)) {
				return { success: false, reason: 'Canonical property target is invalid or conflicts within the batch' };
			}
			for (const update of [...updates, ...targets]) {
				await options.commandEntry?.assertAllowed(update);
				await admission?.assertAllowed(update);
			}
			if (!isCurrent()) return { success: false, reason: 'Command admission changed or expired' };
			if (hasSuperseded()) return new SupersededDispatch();
		}

		// A stuck structure holder must not keep this command waiting past its own deadline.
		const structureDeadlineAt = options.deadlineAt ?? Date.now() + COMMAND_STRUCTURE_WAIT_MS;
		const structureWaitMs = Math.max(0, structureDeadlineAt - Date.now());
		let handles: readonly PropertyCommandWindowHandle[] | undefined;

		try {
			handles =
				options.windowHandles ??
				(
					await this.admitWindows(
						updates,
						options,
						undefined,
						undefined,
						() => {
							options.order?.admit(updates.flatMap((update) => this.orderKeys(update)));

							return true;
						},
						(work) => this.sharedStructure(structureWaitMs, work),
					)
				)?.map(({ handle }) => handle);
		} catch (error) {
			if (error instanceof DeviceStructureLockWaitTimeoutError) {
				return this.structureBusy(error);
			}

			throw error;
		}

		if (hasSuperseded()) {
			this.failOwned(handles ?? []);

			return new SupersededDispatch();
		}
		if (handles === undefined) {
			return { success: false, reason: 'Canonical property target is invalid or conflicts within the batch' };
		}
		if (options.windowHandles !== undefined) {
			let verified: boolean;

			try {
				verified = await this.verifyPreopenedWindows(updates, handles, undefined, structureWaitMs);
			} catch (error) {
				if (!(error instanceof DeviceStructureLockWaitTimeoutError)) {
					throw error;
				}

				this.failOwned(handles);

				return this.structureBusy(error);
			}

			if (!verified) {
				this.failOwned(handles);

				return { success: false, reason: 'Canonical property target changed before dispatch' };
			}
		}

		try {
			if (!isCurrent()) {
				this.failOwned(handles);
				return { success: false, reason: 'Command admission changed before dispatch' };
			}
			const canonicalUpdates =
				this.admissionGuards?.hasGuards?.() || options.isRequestCurrent
					? await this.canonicalOrdinaryUpdates(updates)
					: [...updates];
			if (!canonicalUpdates) {
				this.failOwned(handles);
				return { success: false, reason: 'Physical target changed before dispatch' };
			}
			const admissionUpdates = [...updates, ...canonicalUpdates];
			for (const update of admissionUpdates) {
				await options.commandEntry?.assertAllowed(update);
				await admission?.assertAllowed(update);
			}
			if (!(await isConfirmed())) {
				this.failOwned(handles);
				return { success: false, reason: WITHDRAWN_REASON };
			}
			if (hasSuperseded()) {
				this.failOwned(handles);

				return new SupersededDispatch();
			}
			// Claimable providers use their prepared transport guard all the way through queued/retried I/O.
			let success: boolean;
			// Canonical ids a provider may have sent; they are never reported as replaced.
			const possiblySent = new Set<string>();
			if (
				options.isRequestCurrent ||
				canonicalUpdates.some((update) => this.admissionGuards?.requiresGuardedDispatch?.(update))
			) {
				const byDevice = new Map<string, IDevicePropertyData[]>();
				for (const update of canonicalUpdates) {
					const batch = byDevice.get(update.device.id) ?? [];
					batch.push(update);
					byDevice.set(update.device.id, batch);
				}
				success = true;
				const deadline = Date.now() + (options.ttlMs ?? 3000);
				const sentIds = new Set<string>();
				for (const batch of byDevice.values()) {
					const owner = this.platformRegistryService.get(batch[0].device);
					const batchIds = new Set(batch.map((update) => update.property.id));
					const batchUpdates = updates.filter((_, index) => batchIds.has(canonicalUpdates[index].property.id));
					const isBatchSuperseded = () => batchUpdates.some((update) => this.isSuperseded(update, options.order));
					// An ordered command keeps going for other devices when one of them got a newer command.
					const batchHandles = options.order
						? handles.filter((handle) => batchIds.has(handle.canonicalPropertyId))
						: handles;
					let mayHaveSent = false;
					const guard = () =>
						isCurrent() &&
						!isBatchSuperseded() &&
						admissionUpdates.every(isLeafCurrent) &&
						Date.now() < deadline &&
						batchHandles.every(
							(handle) => this.commandWindowService.peekGeneration(handle.canonicalPropertyId) === handle.generation,
						);
					let endDispatch: (() => void) | undefined;
					// Preparing and sending share one limit: later devices of the request wait only that long for this one.
					const preparedFrom = performance.now();
					const prepared = owner?.prepareCompositeBatch
						? await this.withPlatformLimit(owner.prepareCompositeBatch(batch), owner, batch.length, (late) =>
								late?.dispose?.(),
							)
						: undefined;
					const preparationMs = performance.now() - preparedFrom;
					if (
						!prepared &&
						!options.isRequestCurrent &&
						owner &&
						batch.every((update) => this.admissionGuards?.allowsTrackedDispatch(update))
					) {
						// Admit the write under the structural read lease, then send it without the lease. A platform can
						// need seconds, and one structure change queued behind the lease would stop every value write and
						// command meanwhile. A new thermostat is refused this output until the write has ended.
						try {
							success = await this.sharedStructure(Math.max(0, structureDeadlineAt - Date.now()), async () => {
								for (const update of batch) await admission?.assertAllowed(update);
								if (!(await isConfirmed())) return false;
								if (!guard() || this.platformRegistryService.get(batch[0].device) !== owner) return false;
								endDispatch = this.admissionGuards?.beginDispatch(batch);
								mayHaveSent = true;
								return true;
							});
							if (success)
								success = await this.runPlatform(
									owner,
									batch.length,
									() => owner.processBatch(batch),
									endDispatch,
									preparationMs,
								);
						} catch (error) {
							if (!(error instanceof DeviceStructureLockWaitTimeoutError)) throw error;
							// Not sent: the loop fails the command like any other unsent batch.
							this.warnStructureBusy(error);
							success = false;
						}
					} else {
						try {
							success =
								!!prepared &&
								(await isConfirmed()) &&
								guard() &&
								prepared.isCurrent() &&
								(await this.runPlatform(
									owner,
									batch.length,
									() =>
										prepared.dispatch(() => {
											const admitted = guard() && prepared.isCurrent();
											if (admitted) endDispatch ??= this.admissionGuards?.beginDispatch(batch);
											mayHaveSent ||= admitted;
											return admitted;
										}),
									() => endDispatch?.(),
									preparationMs,
								));
						} finally {
							prepared?.dispose?.();
						}
					}
					if (mayHaveSent) for (const id of batchIds) possiblySent.add(id);
					if (!success && !mayHaveSent && isBatchSuperseded()) {
						this.failOwned(handles.filter((handle) => !sentIds.has(handle.canonicalPropertyId)));

						return new SupersededDispatch(
							updates.filter((_, index) => sentIds.has(canonicalUpdates[index].property.id)),
						);
					}
					if (!success) break;
					for (const id of batchIds) sentIds.add(id);
				}
			} else {
				const current = admissionUpdates.every(isLeafCurrent);
				if (current) for (const update of canonicalUpdates) possiblySent.add(update.property.id);
				// Also tracked, so a controller that reserves one of these outputs only now sees the write in flight.
				const endDispatch = current ? this.admissionGuards?.beginDispatch?.(canonicalUpdates) : undefined;
				if (current && platform.processCommandBatch) {
					const result = await this.runPlatform(
						platform,
						updates.length,
						() =>
							platform.processCommandBatch(updates, {
								startedAt: options.startedAt,
								deadlineAt: options.deadlineAt,
								intentId: options.intentId,
								requestId: options.requestId,
								origin: options.origin,
								clientOrder: options.clientOrder,
								platformRequest: options.platformRequest,
								isCurrent: (update) =>
									!this.disposed &&
									isLeafCurrent(update) &&
									!this.isSuperseded(update, options.order) &&
									this.platformRegistryService.get(update.device) === platform,
							}),
						endDispatch,
					);
					if (!result.success) {
						// Resolve aliases from the admitted window. Mappings may change during delivery.
						const confirmed = new Set(result.confirmed);
						for (const handle of handles) {
							const window = this.commandWindowService.get(handle.canonicalPropertyId);
							if (window?.generation !== handle.generation) continue;
							if (!window.requestedTargets.some(({ propertyId }) => confirmed.has(propertyId)))
								this.commandWindowService.fail(handle);
						}
					}
					return result;
				}
				success =
					current &&
					(await this.runPlatform(platform, updates.length, () => platform.processBatch([...updates]), endDispatch));
			}

			if (!success) {
				this.failOwned(handles);
				const superseded = updates.filter(
					(update, index) =>
						!possiblySent.has(canonicalUpdates[index].property.id) && this.isSuperseded(update, options.order),
				);

				return {
					success: false,
					reason: 'Execution failed',
					...(superseded.length ? { superseded: superseded.map((update) => update.property.id) } : {}),
				};
			}

			return { success: true };
		} catch (error) {
			this.failOwned(handles);

			if (error instanceof PlatformSilentError) {
				this.logger.warn(
					`Platform ${platform.getType()} did not finish a command in time for device=${updates[0].device.id} properties=${updates.map((update) => update.property.id).join(',')}`,
				);

				return { success: false, reason: PLATFORM_SILENT_REASON };
			}

			throw error;
		}
	}

	/**
	 * Runs one platform write and stops waiting for it after the platform's budget, so a platform that never settles
	 * can't leave the client without an answer. `onSettled` runs when the write itself ends, also after the limit.
	 */
	private runPlatform<T>(
		platform: IDevicePlatform,
		commandCount: number,
		send: () => Promise<T>,
		onSettled?: () => void,
		spentMs = 0,
	): Promise<T> {
		// The executor turns a synchronous throw into a rejection, so `onSettled` always runs.
		const operation = new Promise<T>((resolve) => resolve(send())).finally(() => onSettled?.());

		return this.withPlatformLimit(operation, platform, commandCount, undefined, spentMs);
	}

	/** The limit is the platform's own. The deadline of the request only decides whether the write still starts. */
	private async withPlatformLimit<T>(
		operation: Promise<T>,
		platform: IDevicePlatform,
		commandCount: number,
		onLateResult?: (result: T) => void,
		spentMs = 0,
	): Promise<T> {
		const limitMs = Math.max(0, platformAnswerLimitMs(platform, commandCount) - spentMs);
		let timer: NodeJS.Timeout;
		let expired = false;

		try {
			return await Promise.race([
				operation.then((result) => {
					if (expired) onLateResult?.(result);

					return result;
				}),
				new Promise<never>((_, reject) => {
					timer = setTimeout(() => {
						expired = true;
						reject(new PlatformSilentError(PLATFORM_SILENT_REASON));
					}, limitMs);
					timer.unref?.();
				}),
			]);
		} finally {
			clearTimeout(timer);
		}
	}

	private async canonicalOrdinaryUpdates(
		updates: readonly IDevicePropertyData[],
	): Promise<IDevicePropertyData[] | null> {
		const result: IDevicePropertyData[] = [];
		for (const update of updates) {
			const current = await this.propertyMetadata.findOne(update.property.id);
			if (!current) return null;
			const id = this.valueSourceRegistry.resolve(current);
			if (id !== this.valueSourceRegistry.resolve(update.property)) return null;
			const property = id === current.id ? current : await this.propertyMetadata.findOne(id);
			if (!property) return null;
			const channel =
				typeof property.channel === 'string' ? await this.channelsService.findOne(property.channel) : property.channel;
			const device =
				typeof channel?.device === 'string' ? await this.devicesService.findOne(channel.device) : channel?.device;
			if (!channel || !device) return null;
			const validation = validatePropertyCommandValue(property, update.value);
			if (!validation.valid || validation.value === undefined) return null;
			result.push({ property, channel, device, value: validation.value });
		}
		return result;
	}

	/** Composite commands reuse physical admission and exact generation readback, never aggregate equality. */
	private async dispatchComposite(
		updates: readonly IDevicePropertyData[],
		options: PropertyCommandDispatchOptions,
		admission?: PropertyCommandAdmissionSnapshot,
	): Promise<PropertyCommandDispatchResult> {
		if (this.disposed || this.activeComposites >= 128)
			return { success: false, reason: 'Composite dispatcher unavailable or at capacity' };
		this.activeComposites++;
		try {
			return await this.executeComposite(updates, options, admission);
		} finally {
			this.activeComposites--;
		}
	}

	private async executeComposite(
		updates: readonly IDevicePropertyData[],
		options: PropertyCommandDispatchOptions,
		admission?: PropertyCommandAdmissionSnapshot,
	): Promise<PropertyCommandDispatchResult> {
		if (options.commandEntry && !options.commandEntry.isActive())
			return { success: false, reason: 'Command entry snapshot expired or exceeded bounds' };
		const id = randomUUID();
		const ownDeadline = Date.now() + Math.min(options.ttlMs ?? 10_000, 30_000);
		const latest = Math.min(
			options.commandEntry?.deadlineAt ?? Infinity,
			options.deadlineAt ?? Infinity,
			ownDeadline + (options.structureWaitMs ?? 0),
		);
		let deadline = Math.min(latest, ownDeadline);
		let waiting = 0;
		let countedTo = 0;
		const countWait = () => {
			if (waiting > 0) deadline = Math.min(latest, deadline + Date.now() - countedTo);
			countedTo = Date.now();
		};
		/**
		 * Runs work under the structure lock. Only the wait for the lock moves the deadline, and time that channels wait
		 * together counts once; the work itself is the command's own and ends with its deadline. When the longest wait is
		 * over, the request leaves the queue and the work never starts.
		 */
		const underStructure = async <T>(
			work: (deadlineAt: number) => Promise<T>,
			onLateResult?: (result: T) => void,
		): Promise<T> => {
			let counted = true;
			const endWait = () => {
				if (!counted) return;
				counted = false;
				countWait();
				waiting--;
			};
			countWait();
			waiting++;
			try {
				return await new Promise<T>((resolve, reject) => {
					this.sharedStructure(Math.max(0, latest - Date.now()), () => {
						endWait();
						const running = work(deadline);
						this.withCompositeDeadline(running, deadline, onLateResult).then(resolve, reject);

						// The caller goes on at the deadline; the structure stays as it is until the work has ended
						return running;
					}).catch(reject);
				});
			} catch (error) {
				if (!(error instanceof DeviceStructureLockWaitTimeoutError)) throw error;
				this.warnStructureBusy(error);
				throw new CompositeDeadlineExceededError('Composite deadline exceeded');
			} finally {
				endWait();
			}
		};
		if (Date.now() >= deadline) return { success: false, reason: 'Composite command deadline exceeded' };
		const planner = updates.map((update) => this.composites?.get(update.property)).find(Boolean);
		let plan: Awaited<ReturnType<typeof planner.plan>>;
		try {
			const metadataGeneration = planner ? 0 : this.propertyMetadata.getGeneration();
			if (!planner) {
				plan = {
					revision: metadataGeneration,
					children: updates.map((update) => ({ memberId: update.channel.id, update })),
					isCurrent: () => Promise.resolve(this.propertyMetadata.getGeneration() === metadataGeneration),
					isDispatchCurrent: () => this.propertyMetadata.getGeneration() === metadataGeneration,
				};
			} else {
				plan = await underStructure(
					() =>
						planner.plan(
							updates.filter((update) => planner.canHandle(update.property)),
							options.commandEntry,
						),
					(late) => late.dispose?.(),
				);
				plan = {
					...plan,
					children: [
						...plan.children,
						...updates
							.filter((update) => !planner.canHandle(update.property))
							.map((update) => ({ memberId: update.channel.id, update })),
					],
				};
			}
		} catch (error) {
			return { success: false, reason: error instanceof Error ? error.message : 'Invalid composite plan' };
		}
		let isWithdrawn: boolean;
		try {
			isWithdrawn =
				options.confirmCurrent !== undefined && !(await this.withCompositeDeadline(options.confirmCurrent(), deadline));
		} catch (error) {
			plan.dispose?.();
			if (error instanceof CompositeDeadlineExceededError) return { success: false, reason: error.message };
			throw error;
		}
		if (isWithdrawn) {
			plan.dispose?.();
			return { success: false, reason: WITHDRAWN_REASON };
		}
		if (!plan.children.length || plan.children.length > 2048) {
			plan.dispose?.();
			return { success: false, reason: 'Composite size exceeds bounds' };
		}
		const outcomes: CompositeChildOutcome[] = plan.children.map((child) => ({
			memberId: child.memberId,
			memberIdentity: child.memberIdentity ?? child.update?.channel.id,
			propertyIdentity: child.propertyIdentity ?? child.update?.property.id ?? null,
			propertyId: child.update?.property.id ?? null,
			status: child.update ? 'accepted' : 'unavailable',
			reason: child.reason,
		}));
		// The client knows the command by everything it asked for, so replaced targets stay part of its outcome.
		const requestedUpdates = [...(options.replacedUpdates ?? []), ...updates];
		for (const update of options.replacedUpdates ?? [])
			outcomes.push({
				memberId: update.channel.id,
				memberIdentity: update.channel.id,
				propertyIdentity: update.property.id,
				propertyId: update.property.id,
				status: 'superseded',
				reason: SUPERSEDED_COMMAND_REASON,
			});
		const leaves = new Map<string, { update: IDevicePropertyData; indexes: number[] }>();
		const requestedValues = new Map<string, PropertyCommandValue>();
		// Resolve/normalize every canonical target before any physical I/O. One invalid leaf does not
		// suppress unrelated valid members, but contradictions reject the entire requested plan.
		for (const [index, child] of plan.children.entries()) {
			if (!child.update) continue;
			const canonical = this.valueSourceRegistry.resolve(child.update.property);
			if (Date.now() >= deadline) {
				Object.assign(outcomes[index], {
					status: 'timed_out',
					reason: 'Composite deadline exceeded during preparation',
				});
				continue;
			}
			let source: ChannelPropertyEntity | null;
			try {
				source = await this.withCompositeDeadline(this.propertyMetadata.findOne(canonical), deadline);
			} catch (error) {
				Object.assign(outcomes[index], {
					status: error instanceof CompositeDeadlineExceededError || Date.now() >= deadline ? 'timed_out' : 'failed',
					reason: error instanceof Error ? error.message : 'Metadata unavailable',
				});
				continue;
			}
			const validation = source ? validatePropertyCommandValue(source, child.update.value) : null;
			const targetValue = validation?.value ?? child.update.value;
			if (requestedValues.has(canonical) && requestedValues.get(canonical) !== targetValue) {
				const reason = 'Contradictory canonical targets in composite command';
				for (const outcome of outcomes)
					if (outcome.status === 'accepted') Object.assign(outcome, { status: 'failed', reason });
				const composite: CompositeCommandOutcome = { id, status: 'failed', children: outcomes };
				this.events?.emit('DevicesModule.CompositeCommand.Completed', {
					epoch: this.eventEpoch,
					sequence: ++this.eventSequence,
					...composite,
					children: composite.children.map(toEventChild),
					intentId: options.intentId,
					requestId: options.requestId,
					targets: requestedUpdates.map(toTarget),
					revision: plan.revision,
				});
				plan.dispose?.();
				return { success: false, reason, composite };
			}
			requestedValues.set(canonical, targetValue);
			if (!validation?.valid || validation.value === undefined) {
				Object.assign(outcomes[index], {
					status: 'unavailable',
					reason: validation?.reason ?? 'Canonical property is missing',
				});
				continue;
			}
			const sourceChannel =
				typeof source.channel === 'string' ? await this.channelsService.findOne(source.channel) : source.channel;
			const sourceDeviceId =
				typeof sourceChannel?.device === 'string' ? sourceChannel.device : sourceChannel?.device?.id;
			const sourceDevice =
				sourceDeviceId === child.update.device.id
					? child.update.device
					: sourceDeviceId
						? await this.devicesService.findOne(sourceDeviceId)
						: null;
			if (!sourceChannel || !sourceDevice) {
				Object.assign(outcomes[index], { status: 'unavailable', reason: 'Canonical device/channel is missing' });
				continue;
			}
			const normalized: IDevicePropertyData = {
				device: sourceDevice,
				channel: sourceDevice.channels?.find((channel) => channel.id === sourceChannel.id) ?? sourceChannel,
				property: source,
				value: validation.value,
			};
			const existing = leaves.get(canonical);
			if (existing && existing.update.value !== normalized.value) {
				plan.dispose?.();
				return { success: false, reason: 'Contradictory canonical targets in composite command' };
			}
			if (existing) existing.indexes.push(index);
			else leaves.set(canonical, { update: normalized, indexes: [index] });
		}
		const channels = new Map<string, Array<{ update: IDevicePropertyData; indexes: number[] }>>();
		for (const leaf of leaves.values()) {
			const key = `${leaf.update.device.id}:${leaf.update.channel.id}`;
			const channel = channels.get(key) ?? [];
			channel.push(leaf);
			channels.set(key, channel);
		}
		const requestedIds = new Set(updates.map((update) => update.property.id));
		const plannedIds = updates
			.filter((update) => planner?.canHandle(update.property))
			.map((update) => update.property.id);
		// A child a planner derived can depend on every property the planner was given.
		const requestedIdsOf = (index: number) => {
			const child = plan.children[index];
			if (child.requestedPropertyId) return [child.requestedPropertyId];
			const propertyId = child.update?.property.id;

			return propertyId && requestedIds.has(propertyId) ? [propertyId] : plannedIds;
		};
		const isRequestSuperseded = (id: string) =>
			updates.some((update) => update.property.id === id && this.isSuperseded(update, options.order));
		const isLeafSuperseded = (leaf: { indexes: readonly number[] }) =>
			leaf.indexes.some((index) => requestedIdsOf(index).some(isRequestSuperseded));
		if (updates.some((update) => this.isSuperseded(update, options.order))) {
			plan.dispose?.();
			throw new CompositeSupersededError();
		}
		const effectEpochs = new Map<string, string>();
		const releaseEffects = () => {
			for (const [scope, epoch] of effectEpochs) this.commandWindowService.releaseCoverEffect(scope, epoch);
		};
		const effectChannels = new Map<string, string>();
		for (const leaf of leaves.values())
			if (isCoverControl(leaf.update)) {
				const scope = this.coverScope(leaf.update);
				if (effectChannels.has(scope) && effectChannels.get(scope) !== leaf.update.channel.id) {
					plan.dispose?.();
					releaseEffects();
					return { success: false, reason: 'Multiple logical channels resolve to one physical cover motor' };
				}
				effectChannels.set(scope, leaf.update.channel.id);
				// An ordered command takes the motor only once its channel is ready to be sent.
				if (options.order || effectEpochs.has(scope)) continue;
				const epoch = this.commandWindowService.beginCoverEffect(scope);
				if (epoch === null) {
					plan.dispose?.();
					releaseEffects();
					return { success: false, reason: 'Cover effect is reserved or capacity exceeded' };
				}
				effectEpochs.set(scope, epoch);
			}

		// An ordered command keeps moving its other covers when one of them got a newer command.
		const effectsCurrent = (channelId: string) =>
			[...effectEpochs].every(
				([scope, epoch]) =>
					(options.order && effectChannels.get(scope) !== channelId) ||
					this.commandWindowService.isCoverEffectCurrent(scope, epoch),
			);
		/** Makes the command the newest one for what this channel was asked for, without any await. */
		const admitChannel = (channel: readonly { update: IDevicePropertyData; indexes: number[] }[]): boolean => {
			for (const [scope, channelId] of effectChannels) {
				if (channelId !== channel[0].update.channel.id) continue;
				const epoch = this.commandWindowService.beginCoverEffect(scope);
				if (epoch === null) return false;
				effectEpochs.set(scope, epoch);
			}
			const ids = new Set(channel.flatMap((leaf) => leaf.indexes.flatMap(requestedIdsOf)));
			options.order?.admit(
				updates.filter((update) => ids.has(update.property.id)).flatMap((update) => this.orderKeys(update)),
			);

			return true;
		};
		const work = [...channels.values()];
		const preparedBatches = new Map<(typeof work)[number], PreparedCompositeDeviceBatch>();
		// Resolve every provider lease/target before any physical command starts. Preparation is
		// bounded independently so one hanging provider does not consume all normal group budget.
		const prepareChannel = async (channel: (typeof work)[number]): Promise<void> => {
			let prepared: PreparedCompositeDeviceBatch | null | undefined;
			try {
				const platform = this.platformRegistryService.get(channel[0].update.device);
				if (!platform) throw new Error('Unsupported physical platform');
				const requested = channel.map((leaf) => leaf.update);
				if (!platform.prepareCompositeBatch)
					throw new Error('Provider does not support the strict composite dispatch profile');
				prepared = await this.withCompositeDeadline(
					platform.prepareCompositeBatch(requested),
					Math.min(deadline, Date.now() + 1_000),
					(late) => late?.dispose?.(),
				);
				if (!prepared || !prepared.isCurrent() || prepared.updates.length !== channel.length) {
					const rejected = prepared;
					prepared = undefined;
					rejected?.dispose?.();
					const readiness = await platform.getCommandReadiness?.(requested[0]);
					throw new Error(
						readiness?.reasons.join(', ') || 'Physical batch preparation is unavailable or changed target cardinality',
					);
				}
				const targets = new Map(
					prepared.updates.map((target) => [this.valueSourceRegistry.resolve(target.property), target]),
				);
				if (targets.size !== channel.length) throw new Error('Prepared physical targets are not distinct');
				for (const leaf of channel) {
					const target = targets.get(this.valueSourceRegistry.resolve(leaf.update.property));
					if (!target || target.device.id !== leaf.update.device.id || target.channel.id !== leaf.update.channel.id)
						throw new Error('Prepared physical target identity changed');
					const validation = validatePropertyCommandValue(target.property, target.value);
					if (!validation.valid || validation.value === undefined)
						throw new Error('Prepared physical target value is invalid');
					leaf.update = { ...target, value: validation.value };
					for (const index of leaf.indexes) outcomes[index].value = validation.value;
				}
				if (
					prepared.coverAction &&
					(!validCoverAction(
						prepared.coverAction,
						channel.map((leaf) => leaf.update),
					) ||
						prepared.coverAction.effectScope !== platform.getCoverEffectScope?.(channel[0].update))
				)
					throw new Error('Invalid cover observation footprint');
				preparedBatches.set(channel, prepared);
				// The dispatch worker now owns the successful batch and its finalizer.
				prepared = undefined;
			} catch (error) {
				for (const leaf of channel)
					for (const index of leaf.indexes)
						Object.assign(outcomes[index], {
							status: 'unavailable',
							reason: error instanceof Error ? error.message : 'Physical preparation failed',
						});
			} finally {
				// Validation failures must not retain provider preparation/recovery leases.
				prepared?.dispose?.();
			}
		};
		let preparing = 0;
		await Promise.all(
			Array.from({ length: Math.min(8, work.length) }, async () => {
				while (preparing < work.length) await prepareChannel(work[preparing++]);
			}),
		);
		let cursor = 0;
		let lastPublished = '';
		const publish = () => {
			const signature = JSON.stringify(outcomes);
			if (signature === lastPublished) return;
			lastPublished = signature;
			this.events?.emit('DevicesModule.CompositeCommand.Progress', {
				epoch: this.eventEpoch,
				sequence: ++this.eventSequence,
				id,
				intentId: options.intentId,
				requestId: options.requestId,
				targets: requestedUpdates.map(toTarget),
				revision: plan.revision,
				deadlineAt: deadline,
				children: outcomes.map(toEventChild),
			});
		};
		const ownedGenerations = new Map<string, { generation: string; indexes: number[] }>();
		const observedConfirmations = new Map<string, string>();
		const channelSettlements = new Map<string, () => void>();
		const stopGenerations = this.commandWindowService.observeGeneration((propertyId, generation) => {
			const owned = ownedGenerations.get(propertyId);
			if (!owned || owned.generation === generation) return;
			for (const index of owned.indexes)
				if (['accepted', 'confirmed'].includes(outcomes[index].status))
					Object.assign(outcomes[index], {
						status: 'superseded',
						reason: 'Physical generation superseded or cancelled',
					});
			channelSettlements.get(propertyId)?.();
			publish();
		});
		const stopConfirmations = this.commandWindowService.observeConfirmation((handle) => {
			if (!leaves.has(handle.canonicalPropertyId)) return;
			observedConfirmations.set(handle.canonicalPropertyId, handle.generation);
			const owned = ownedGenerations.get(handle.canonicalPropertyId);
			if (!owned || owned.generation !== handle.generation) return;
			for (const index of owned.indexes)
				if (outcomes[index].status === 'accepted')
					Object.assign(outcomes[index], {
						status: 'confirmed',
						generation: handle.generation,
						reason: coverConfirmationReason(this.commandWindowService.get(handle.canonicalPropertyId)),
					});
			channelSettlements.get(handle.canonicalPropertyId)?.();
			publish();
		});
		const stopObserving = () => {
			stopGenerations();
			stopConfirmations();
		};
		const cleanup = () => {
			stopObserving();
			releaseEffects();
			for (const child of outcomes)
				if (child.status === 'accepted')
					Object.assign(child, { status: 'superseded', reason: 'Composite dispatcher stopped' });
			for (const [canonicalPropertyId, owned] of ownedGenerations)
				this.commandWindowService.fail({ canonicalPropertyId, generation: owned.generation });
			for (const signal of new Set(channelSettlements.values())) signal();
		};
		this.compositeCleanups.add(cleanup);
		publish();
		const workers = Array.from({ length: Math.min(8, work.length) }, async () => {
			while (cursor < work.length) {
				const channel = work[cursor++];
				const prepared = preparedBatches.get(channel);
				if (!prepared) continue;
				const setLeaf = (
					leaf: (typeof channel)[number],
					status: CompositeChildOutcome['status'],
					reason?: string,
					generation?: string,
				) => {
					if (status === 'confirmed')
						reason ??= coverConfirmationReason(
							this.commandWindowService.get(this.valueSourceRegistry.resolve(leaf.update.property)),
						);
					for (const index of leaf.indexes) Object.assign(outcomes[index], { status, reason, generation });
				};
				const setPending = (status: CompositeChildOutcome['status'], reason?: string) => {
					for (const leaf of channel)
						if (leaf.indexes.some((index) => outcomes[index].status === 'accepted')) setLeaf(leaf, status, reason);
					publish();
				};
				let handles: readonly PropertyCommandWindowHandle[] = [];
				let dispatchActive = true;
				let mayHaveSent = false;
				let unsent: typeof channel = [];
				// Retires the replaced leaves; the others are prepared again while nothing was sent.
				const splitSuperseded = (): boolean => {
					const direct = channel.filter(isLeafSuperseded);
					// A leaf that may have been sent is not replaced; it ends as failed or timed out.
					if (!direct.length || mayHaveSent) return false;
					// The newer command owns the motor, so the other controls of the same cover go with it.
					const motorTaken = direct.some((leaf) => isCoverControl(leaf.update));
					const replaced = channel.filter(
						(leaf) => direct.includes(leaf) || (motorTaken && isCoverControl(leaf.update)),
					);
					for (const leaf of replaced)
						if (leaf.indexes.some((index) => outcomes[index].status === 'accepted'))
							setLeaf(leaf, 'superseded', SUPERSEDED_COMMAND_REASON);
					publish();
					unsent = channel.filter((leaf) => !replaced.includes(leaf));
					return true;
				};
				try {
					if (this.disposed || Date.now() >= deadline) {
						setPending('timed_out');
						continue;
					}
					if (splitSuperseded()) continue;
					if (
						!effectsCurrent(channel[0].update.channel.id) ||
						!prepared.isCurrent() ||
						!(await this.withCompositeDeadline(plan.isCurrent(), deadline))
					) {
						setPending('superseded', 'Binding revision changed');
						continue;
					}
					// Check captured ownership for both requested aliases and prepared canonical leaves.
					const admissionUpdates = channel.flatMap((leaf) => [
						leaf.update,
						...leaf.indexes.flatMap((index) => (plan.children[index].update ? [plan.children[index].update] : [])),
					]);
					const effects: PropertyCommandEffect[] = (prepared.coverAction?.effects ?? []).map((property) => ({
						device: channel[0].update.device,
						channel: channel[0].update.channel,
						property,
						kind: 'cover_action',
						action:
							channel[0].update.property.category === PropertyCategory.COMMAND
								? (channel[0].update.value as 'open' | 'close' | 'stop')
								: (channel[0].update.property.category as 'position' | 'tilt'),
					}));
					for (const effect of effects) {
						await options.commandEntry?.assertEffectAllowed(effect);
						await admission?.assertEffectAllowed?.(effect);
					}

					for (const update of admissionUpdates) {
						await options.commandEntry?.assertAllowed(update);
						await admission?.assertAllowed(update);
					}
					if (splitSuperseded()) continue;
					let motorAvailable = true;
					// Keep compound RGB/HS requests in the same prepared physical channel batch.
					const admitted = await this.admitWindows(
						channel.map((leaf) => leaf.update),
						{
							intentId: options.intentId,
							// Read once the structure is held: until then the wait for it still moves the deadline
							get ttlMs() {
								return deadline - Date.now();
							},
							requiresLiveEvidence: true,
						},
						new Map(
							channel.map((leaf) => [
								this.valueSourceRegistry.resolve(leaf.update.property),
								[
									() => !isLeafSuperseded(leaf),
									...leaf.indexes.flatMap((index) =>
										plan.children[index].admissionCheck ? [plan.children[index].admissionCheck] : [],
									),
								],
							]),
						),
						prepared.coverAction,
						(eligible) => {
							if (!options.order) return true;
							// Only a channel that is ready to be sent counts as a newer command.
							if (eligible !== channel.length || !prepared.isCurrent() || !(options.isRequestCurrent?.() ?? true))
								return false;
							return (motorAvailable = admitChannel(channel));
						},
						underStructure,
					);
					handles = admitted?.map((window) => window.handle) ?? [];
					// A newer command may have taken one leaf while the next one was admitted.
					if (splitSuperseded()) continue;
					if (!admitted || handles.length !== channel.length) {
						setPending(
							'unavailable',
							motorAvailable
								? 'No correlated physical readback admission'
								: 'Cover effect is reserved or capacity exceeded',
						);
						continue;
					}
					if (
						handles.some(
							(handle) => this.commandWindowService.peekGeneration(handle.canonicalPropertyId) !== handle.generation,
						)
					) {
						setPending('superseded', 'Physical command generation replaced during compound admission');
						continue;
					}
					for (const leaf of channel) {
						const handle = handles.find(
							(handle) => handle.canonicalPropertyId === this.valueSourceRegistry.resolve(leaf.update.property),
						);
						ownedGenerations.set(handle.canonicalPropertyId, { generation: handle.generation, indexes: leaf.indexes });
						setLeaf(
							leaf,
							observedConfirmations.get(handle.canonicalPropertyId) === handle.generation ? 'confirmed' : 'accepted',
							undefined,
							handle.generation,
						);
					}
					publish();
					const allTerminal = () =>
						!channel.some((leaf) => leaf.indexes.some((index) => outcomes[index].status === 'accepted'));
					if (allTerminal()) continue;
					const settlement = new Promise<PropertyCommandDispatchResult>((resolve) => {
						const signal = () => {
							if (allTerminal()) resolve({ success: true });
						};
						for (const handle of handles) channelSettlements.set(handle.canonicalPropertyId, signal);
					});
					const dispatched = await this.withCompositeDeadline(
						Promise.race([
							settlement,

							this.dispatchPreparedComposite(
								channel.map((leaf) => leaf.update),
								handles,
								prepared,
								() => {
									const admitted =
										dispatchActive &&
										!channel.some(isLeafSuperseded) &&
										effectsCurrent(channel[0].update.channel.id) &&
										!this.disposed &&
										effects.every(
											(effect) =>
												(options.commandEntry?.isEffectActive(effect) ?? true) &&
												(admission?.isEffectCurrent?.(effect) ?? !admission),
										) &&
										admissionUpdates.every(
											(update) =>
												(options.commandEntry?.isActive(update) ?? true) && (admission?.isCurrent(update) ?? true),
										) &&
										(options.isRequestCurrent?.() ?? true) &&
										Date.now() < deadline &&
										(plan.isDispatchCurrent?.() ?? true) &&
										handles.every(
											(handle) =>
												this.commandWindowService.peekGeneration(handle.canonicalPropertyId) === handle.generation,
										);
									mayHaveSent ||= admitted;
									return admitted;
								},
								options.confirmCurrent,
							),
						]),
						deadline,
					);
					if (!dispatched.success) {
						if (prepared.isCurrent() && (plan.isDispatchCurrent?.() ?? true))
							for (const leaf of channel) {
								const handle = handles.find(
									(handle) => handle.canonicalPropertyId === this.valueSourceRegistry.resolve(leaf.update.property),
								);
								const window = this.commandWindowService.get(handle.canonicalPropertyId);
								if (window?.generation === handle.generation && window.state === 'confirmed_grace')
									setLeaf(leaf, 'confirmed', undefined, handle.generation);
							}
						if (splitSuperseded()) continue;
						setPending(
							!prepared.isCurrent() ? 'superseded' : Date.now() >= deadline ? 'timed_out' : 'failed',
							dispatched.reason,
						);
						continue;
					}
					while (!this.disposed && Date.now() < deadline) {
						if (
							!effectsCurrent(channel[0].update.channel.id) ||
							!prepared.isCurrent() ||
							// The durable check reads the database. It runs before the dispatch and once more before the
							// command completes; repeating it for every channel while a device answers starves everything else.
							!(plan.isDispatchCurrent?.() ?? (await this.withCompositeDeadline(plan.isCurrent(), deadline)))
						) {
							setPending('superseded', 'Binding revision changed');
							break;
						}
						for (const leaf of channel) {
							if (!leaf.indexes.some((index) => outcomes[index].status === 'accepted')) continue;
							const handle = handles.find(
								(handle) => handle.canonicalPropertyId === this.valueSourceRegistry.resolve(leaf.update.property),
							);
							const window = this.commandWindowService.get(handle.canonicalPropertyId);
							if (!window || window.generation !== handle.generation)
								setLeaf(leaf, 'superseded', 'Physical command generation replaced');
							else if (window.state === 'confirmed_grace') setLeaf(leaf, 'confirmed', undefined, handle.generation);
						}
						publish();
						if (!channel.some((leaf) => leaf.indexes.some((index) => outcomes[index].status === 'accepted'))) break;
						// A confirmation or a replaced generation ends the wait at once.
						let recheck: NodeJS.Timeout;
						await Promise.race([
							settlement,
							new Promise<void>((resolve) => {
								recheck = setTimeout(resolve, Math.min(COMPOSITE_RECHECK_MS, Math.max(1, deadline - Date.now())));
							}),
						]);
						clearTimeout(recheck);
					}
					setPending('timed_out');
				} catch (error) {
					if (splitSuperseded()) continue;
					setPending(
						error instanceof CompositeAdmissionSnapshotChangedError
							? 'superseded'
							: error instanceof CompositeDeadlineExceededError || Date.now() >= deadline
								? 'timed_out'
								: 'failed',
						error instanceof Error ? error.message : 'Execution failed',
					);
				} finally {
					dispatchActive = false;
					prepared.dispose?.();
					// Closing their windows below must not settle the leaves that are dispatched again.
					for (const leaf of unsent) ownedGenerations.delete(this.valueSourceRegistry.resolve(leaf.update.property));
					for (const handle of handles) channelSettlements.delete(handle.canonicalPropertyId);
					for (const leaf of channel)
						if (leaf.indexes.some((index) => outcomes[index].status !== 'confirmed'))
							this.failOwned(
								handles.filter(
									(handle) => handle.canonicalPropertyId === this.valueSourceRegistry.resolve(leaf.update.property),
								),
							);
					if (unsent.length) {
						await prepareChannel(unsent);
						work.push(unsent);
					}
				}
			}
		});
		try {
			await Promise.all(workers);
			let validation: 'current' | 'changed' | 'unavailable' = 'unavailable';
			let validationReason = 'Physical confirmation observed; final binding validation unavailable before deadline';
			if (Date.now() < deadline) {
				try {
					const current = await this.withCompositeDeadline(plan.isCurrent(), deadline);
					// Even a fulfilled read cannot qualify after the absolute parent budget.
					if (Date.now() < deadline) {
						if (current === true) validation = 'current';
						else if (current === false) validation = 'changed';
						else validationReason = 'Physical confirmation observed; final binding validation failed';
					}
				} catch (error) {
					if (!(error instanceof CompositeDeadlineExceededError))
						validationReason = 'Physical confirmation observed; final binding validation failed';
				}
			}
			if (validation !== 'current')
				for (const child of outcomes)
					if (child.status === 'confirmed')
						Object.assign(
							child,
							validation === 'changed'
								? { status: 'superseded', reason: 'Binding revision changed before parent completion' }
								: { status: 'unavailable', reason: validationReason },
						);
			const confirmed = outcomes.filter((child) => child.status === 'confirmed').length;
			const composite: CompositeCommandOutcome = {
				id,
				status: confirmed === outcomes.length ? 'confirmed' : confirmed > 0 ? 'partial' : 'failed',
				children: outcomes.map((child) => ({ ...child })),
			};
			this.events?.emit('DevicesModule.CompositeCommand.Completed', {
				epoch: this.eventEpoch,
				sequence: ++this.eventSequence,
				...composite,
				children: composite.children.map(toEventChild),
				intentId: options.intentId,
				requestId: options.requestId,
				targets: requestedUpdates.map(toTarget),
				revision: plan.revision,
			});
			const superseded = [...requestedIds].filter(
				(id) =>
					isRequestSuperseded(id) &&
					plan.children.some(
						(_, index) => outcomes[index].status === 'superseded' && requestedIdsOf(index).includes(id),
					),
			);
			return {
				success: composite.status === 'confirmed',
				composite,
				reason:
					composite.status === 'confirmed'
						? undefined
						: superseded.length === requestedIds.size
							? SUPERSEDED_COMMAND_REASON
							: `Composite command ${composite.status}`,
				...(superseded.length ? { superseded } : {}),
				...(options.order
					? {
							confirmed: [...requestedIds].filter((id) => {
								const own = outcomes.filter(
									(_, index) => index < plan.children.length && requestedIdsOf(index).includes(id),
								);

								return own.length > 0 && own.every((child) => child.status === 'confirmed');
							}),
						}
					: {}),
			};
		} finally {
			stopObserving();
			this.compositeCleanups.delete(cleanup);
			releaseEffects();
			plan.dispose?.();
		}
	}
	private async dispatchPreparedComposite(
		updates: readonly IDevicePropertyData[],
		handles: readonly PropertyCommandWindowHandle[],
		prepared: PreparedCompositeDeviceBatch,
		isAdmitted: () => boolean,
		confirmCurrent?: () => Promise<boolean>,
	): Promise<PropertyCommandDispatchResult> {
		if (
			this.disposed ||
			!prepared.isCurrent() ||
			!(await this.verifyPreopenedWindows(updates, handles, prepared.coverAction))
		)
			return { success: false, reason: 'Prepared provider target changed before dispatch' };
		// The last thing awaited before the send: both the admission and the check above may wait for the structure
		if (confirmCurrent && !(await confirmCurrent())) return { success: false, reason: WITHDRAWN_REASON };
		const action = prepared.coverAction;
		const context =
			action && validCoverAction(action, updates)
				? coverActionContext(
						action,
						updates[0],
						handles[0],
						this.commandWindowService,
						this.propertyValues,
						() => isAdmitted() && prepared.isCurrent(),
					)
				: undefined;
		const success = await prepared.dispatch(isAdmitted, context);
		return success ? { success: true } : { success: false, reason: 'Execution failed' };
	}

	private async withCompositeDeadline<T>(
		operation: Promise<T>,
		deadline: number,
		onLateResult?: (result: T) => void,
	): Promise<T> {
		let timer: NodeJS.Timeout;
		let expired = false;
		try {
			return await Promise.race([
				// Promise.race keeps both settlements handled, including a late rejection or
				// cleanup error. A timed-out provider result never returns to the caller.
				operation.then((result) => {
					if (expired) onLateResult?.(result);
					return result;
				}),
				new Promise<T>((_, reject) => {
					timer = setTimeout(
						() => {
							expired = true;
							reject(new CompositeDeadlineExceededError('Composite deadline exceeded'));
						},
						Math.max(1, deadline - Date.now()),
					);
				}),
			]);
		} finally {
			if (timer) clearTimeout(timer);
		}
	}

	/**
	 * Opens the generation that an API PATCH will later dispatch. The caller uses the returned receipt
	 * only for a direct source with a known baseline; projections and authoritative sources remain
	 * command-only and cannot fabricate source measurements.
	 */
	async prepareApiCommand(update: IDevicePropertyData, ttlMs: number): Promise<PreparedApiPropertyCommand | null> {
		if (isCoverControl(update)) return null;
		// Bounded like a dispatch: a stuck structure holder fails the preparation instead of the request.
		const admitted = await this.admitWindows([update], { ttlMs }, undefined, undefined, undefined, (work) =>
			this.sharedStructure(Math.min(ttlMs, COMMAND_STRUCTURE_WAIT_MS), work),
		);
		const first = admitted?.[0];

		if (first === undefined) {
			return null;
		}

		return {
			handle: first.handle,
			canonicalPropertyId: first.admission.canonicalPropertyId,
			baseline: first.admission.baseline,
			optimisticEligible:
				first.admission.canonicalPropertyId === update.property.id && first.admission.baseline !== null,
		};
	}

	/** The structure lock as a reader, waiting at most `waitMs` when given. */
	private sharedStructure<T>(waitMs: number | undefined, fn: () => Promise<T>): Promise<T> {
		return this.structureLock.runShared(fn, { waitMs });
	}

	/** A command that never got the structure lock was not sent; the warning names who held it. */
	private structureBusy(error: DeviceStructureLockWaitTimeoutError): PropertyCommandDispatchResult {
		this.warnStructureBusy(error);

		return { success: false, reason: STRUCTURE_BUSY_REASON };
	}

	private warnStructureBusy(error: DeviceStructureLockWaitTimeoutError): void {
		this.logger.warn(`Command not sent: ${error.message.charAt(0).toLowerCase()}${error.message.slice(1)}`);
	}

	/**
	 * Opens the command windows of a batch. Every admission is checked first; `admit` and all windows then
	 * follow without an await, so a refused batch opens nothing and no other command gets in between.
	 */
	private async admitWindows(
		updates: readonly IDevicePropertyData[],
		options: PropertyCommandDispatchOptions,
		checks?: ReadonlyMap<string, readonly (() => boolean)[]>,
		cover?: PreparedCoverAction,
		admit?: (eligible: number) => boolean,
		underStructure: UnderStructure = (work) => this.sharedStructure(undefined, work),
	): Promise<readonly AdmittedWindow[] | null> {
		return underStructure(async (deadlineAt = options.deadlineAt) => {
			const requestedByCanonical = new Map<string, IDevicePropertyData[]>();

			for (const update of updates) {
				const canonicalPropertyId = this.valueSourceRegistry.resolve(update.property);
				const requested = requestedByCanonical.get(canonicalPropertyId) ?? [];

				requested.push(update);
				requestedByCanonical.set(canonicalPropertyId, requested);
			}

			const admitted = new Map<string, WindowAdmission>();
			// Every property stays locked until its window is open, so no readback changes a baseline that was
			// already read. Locks are taken in one order; other holders only nest an alias over its source.
			const ids = [...requestedByCanonical.keys()].sort();
			const admitUnderLocks = (index: number): Promise<readonly AdmittedWindow[] | null> => {
				if (index === ids.length) {
					return Promise.resolve(open([...requestedByCanonical.keys()].map((id) => admitted.get(id))));
				}

				return this.propertyStateCoordinator.run(ids[index], async () => {
					if (deadlineAt !== undefined && Date.now() >= deadlineAt) return null;
					const admission = await this.createAdmission(ids[index], requestedByCanonical.get(ids[index]), cover);

					if (admission === null) return null;

					admitted.set(ids[index], admission);

					return admitUnderLocks(index + 1);
				});
			};
			const open = (admissions: WindowAdmission[]): readonly AdmittedWindow[] | null => {
				if (
					this.disposed ||
					!(options.commandEntry?.isActive() ?? true) ||
					!(options.isRequestCurrent?.() ?? true) ||
					(deadlineAt !== undefined && Date.now() >= deadlineAt) ||
					// Opening a window now would take the property back from the newer command.
					updates.some((update) => this.isSuperseded(update, options.order))
				) {
					return null;
				}

				const eligible = admissions.filter((admission) => admission.eligible);

				for (const { canonicalPropertyId } of eligible) {
					if (checks?.get(canonicalPropertyId)?.some((check) => !check())) {
						throw new CompositeAdmissionSnapshotChangedError('Preserved power snapshot changed before admission');
					}
				}

				if (admit && !admit(eligible.length)) return null;

				return eligible.map((admission) => {
					const handle = this.commandWindowService.open({
						canonicalTarget: admission.canonicalTarget,
						requestedTargets: admission.requestedTargets,
						intentId: options.intentId,
						commandedValue: admission.commandedValue,
						requiresLiveEvidence: options.requiresLiveEvidence,
						proofKind: cover ? 'cover_action' : undefined,
						effectScope: admission.effectScope,
						previousValue: admission.previousValue,
						ttlMs: options.ttlMs ?? 3_000,
					});
					this.commandLatencyTraceCollector.bindWindow(
						options.intentId,
						admission.canonicalPropertyId,
						handle.generation,
					);

					return { handle, admission };
				});
			};

			return admitUnderLocks(0);
		});
	}

	private async createAdmission(
		canonicalPropertyId: string,
		requestedUpdates: readonly IDevicePropertyData[],
		cover?: PreparedCoverAction,
	): Promise<WindowAdmission | null> {
		const first = requestedUpdates[0];

		if (first === undefined) {
			return null;
		}

		// Read the invalidation-aware catalog while the lifecycle barrier is held. A remap is never
		// silently authorized as a command to a different source between validation and forwarding.
		for (const requested of requestedUpdates) {
			const currentRequested = await this.propertyMetadata.findOne(requested.property.id);

			if (currentRequested === null || this.valueSourceRegistry.resolve(currentRequested) !== canonicalPropertyId) {
				return null;
			}
		}

		const sourceProperty = await this.propertyMetadata.findOne(canonicalPropertyId);

		if (sourceProperty === null || this.valueSourceRegistry.resolve(sourceProperty) !== sourceProperty.id) {
			return null;
		}

		// Metadata includes the channel and device, invalidated by structural writes and settlement.
		// Admission needs their identities/type, not another full graph and every sibling value.
		const sourceChannel =
			typeof sourceProperty.channel === 'string'
				? await this.channelsService.findOne(sourceProperty.channel)
				: (sourceProperty.channel ?? null);
		const sourceDevice =
			typeof sourceChannel?.device === 'string'
				? await this.devicesService.findOne(sourceChannel.device)
				: (sourceChannel?.device ?? null);

		if (sourceChannel === null || sourceDevice === null) {
			return null;
		}

		let commandedValue: PropertyCommandValue | undefined;

		for (const requested of requestedUpdates) {
			const validation = validatePropertyCommandValue(sourceProperty, requested.value);

			if (!validation.valid || validation.value === undefined) {
				return null;
			}

			if (commandedValue !== undefined && commandedValue !== validation.value) {
				return null;
			}

			commandedValue = validation.value;
		}

		if (commandedValue === undefined) {
			return null;
		}

		for (const requested of requestedUpdates) await this.admissionGuards?.assertAllowed(requested);
		await this.admissionGuards?.assertAllowed({
			device: sourceDevice,
			channel: sourceChannel,
			property: sourceProperty,
			value: commandedValue,
		});

		// Values are runtime state, never part of the structural catalog. Read the current baseline
		// under the source coordinator just as admission previously did through ORM afterLoad.
		const baseline = await this.propertyValues.readLatest(sourceProperty);
		sourceProperty.value = baseline;

		const requestedTargets = requestedUpdates.map(toTarget);
		const canonicalTarget = toTarget({ device: sourceDevice, channel: sourceChannel, property: sourceProperty });
		const writable = sourceProperty.permissions.includes(PermissionType.READ_WRITE);
		const authoritative = this.platformRegistryService.usesAuthoritativePropertyReadback(sourceDevice, sourceProperty);

		return {
			canonicalPropertyId,
			canonicalTarget,
			requestedTargets,
			commandedValue,
			previousValue: baseline?.value ?? null,
			baseline: baseline === null ? null : new PropertyValueState(baseline.value, baseline.lastUpdated, baseline.trend),
			eligible: (writable && !authoritative) || validCoverAction(cover, requestedUpdates),
			effectScope: isCoverControl(first)
				? (this.platformRegistryService.get(sourceDevice)?.getCoverEffectScope?.(first) ?? sourceChannel.id)
				: undefined,
		};
	}

	/** Revalidates a receipt's requested alias/source identity before platform I/O without opening another generation. */
	private async verifyPreopenedWindows(
		updates: readonly IDevicePropertyData[],
		handles: readonly PropertyCommandWindowHandle[],
		cover?: PreparedCoverAction,
		structureWaitMs?: number,
	): Promise<boolean> {
		return this.sharedStructure(structureWaitMs, async () => {
			const requestedByCanonical = new Map<string, IDevicePropertyData[]>();

			for (const update of updates) {
				const current = await this.propertyMetadata.findOne(update.property.id);
				if (current === null) {
					return false;
				}

				const canonicalPropertyId = this.valueSourceRegistry.resolve(current);
				const requested = requestedByCanonical.get(canonicalPropertyId) ?? [];
				requested.push({ ...update, property: current });
				requestedByCanonical.set(canonicalPropertyId, requested);
			}

			if (requestedByCanonical.size !== handles.length) {
				return false;
			}

			for (const [canonicalPropertyId, requestedUpdates] of requestedByCanonical) {
				const handle = handles.find((candidate) => candidate.canonicalPropertyId === canonicalPropertyId);
				if (handle === undefined) {
					return false;
				}

				const admission = await this.propertyStateCoordinator.run(canonicalPropertyId, async () =>
					this.createAdmission(canonicalPropertyId, requestedUpdates, cover),
				);
				const window = this.commandWindowService.get(canonicalPropertyId);

				if (admission === null || !admission.eligible || window === null || window.generation !== handle.generation) {
					return false;
				}
			}

			return true;
		});
	}

	private failOwned(handles: readonly PropertyCommandWindowHandle[]): void {
		for (const handle of handles) {
			this.commandWindowService.fail(handle);
		}
	}
}

const toEventChild = (child: CompositeChildOutcome) => ({
	member_id: child.memberId,
	property_id: child.propertyId,
	member_identity: child.memberIdentity,
	property_identity: child.propertyIdentity,
	status: child.status,
	reason: child.reason,
	value: child.value,
	generation: child.generation,
});

const toTarget = ({
	device,
	channel,
	property,
}: Pick<IDevicePropertyData, 'device' | 'channel' | 'property'>): PropertyCommandWindowTarget => ({
	deviceId: device.id,
	channelId: channel.id,
	propertyId: property.id,
});
