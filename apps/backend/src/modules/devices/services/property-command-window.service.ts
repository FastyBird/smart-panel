import { randomUUID } from 'node:crypto';

import { Injectable } from '@nestjs/common';

import { PropertySampleEvidence } from '../models/property-sample.model';
import { PropertyValueState } from '../models/property-value-state.model';
import { PropertyCommandValue } from '../utils/property-command-value.utils';

export const PROPERTY_COMMAND_CONFIRMATION_GRACE_MS = 1_500;

/** A held report stays recoverable at least this long, also when the store or a structure change is slow. */
export const PROPERTY_COMMAND_RECOVERY_MIN_MS = 30_000;

export type PropertyCommandWindowState = 'pending' | 'confirmed_grace';

export interface PropertyCommandWindowTarget {
	readonly deviceId: string;
	readonly channelId: string;
	readonly propertyId: string;
}

/**
 * An opaque, generation-scoped reference to one command window. Consumers must not infer ordering
 * from its value: only an exact generation match can mutate or close a window.
 */
export interface PropertyCommandWindowHandle {
	readonly canonicalPropertyId: string;
	readonly generation: string;
}

/** A timestamped value received while a generation is active. #1009 consumes this contract. */
export interface PropertyCommandReceipt {
	readonly value: PropertyCommandValue;
	readonly receivedAt: number;
	/** When the device measured it, if the report says so. */
	readonly sampledAt?: number;
	/** What the report proves. It is recovered with it, so that an older report cannot overwrite it later. */
	readonly evidence?: PropertySampleEvidence;
}

/** Internal optimistic PATCH state. It never crosses a transport or event boundary. */
export interface PropertyCommandPatchReceipt {
	readonly baseline: PropertyValueState;
	readonly optimisticState: PropertyValueState;
}

export interface PropertyCommandWindow {
	readonly canonicalTarget: PropertyCommandWindowTarget;
	readonly requestedTargets: readonly PropertyCommandWindowTarget[];
	readonly generation: string;
	readonly intentId: string | null;
	readonly commandedValue: PropertyCommandValue;
	readonly requiresLiveEvidence: boolean;
	readonly proofKind?: 'cover_action';
	readonly effectScope?: string;
	readonly previousValue: PropertyCommandValue | null;
	readonly lastReceipt: PropertyCommandReceipt | null;
	readonly heldReceipt: PropertyCommandReceipt | null;
	readonly recoveryReceipt: PropertyCommandReceipt | null;
	/** Last accepted provider baseline inherited by a replacement generation; not recovery authority on its own. */
	readonly rollbackBaseline: PropertyValueState | null;
	readonly patchReceipt: PropertyCommandPatchReceipt | null;
	readonly openedAt: number;
	readonly expiresAt: number;
	readonly state: PropertyCommandWindowState;
	readonly confirmedAt: number | null;
	readonly confirmationExpiresAt: number | null;
}

export interface OpenPropertyCommandWindowInput {
	readonly canonicalTarget: PropertyCommandWindowTarget;
	readonly requestedTargets: readonly PropertyCommandWindowTarget[];
	readonly intentId?: string;
	readonly commandedValue: PropertyCommandValue;
	/** Internal composite/controller proof policy; ordinary windows retain their existing contract. */
	readonly requiresLiveEvidence?: boolean;
	readonly proofKind?: 'cover_action';
	readonly effectScope?: string;
	readonly previousValue: PropertyCommandValue | null;
	readonly ttlMs: number;
}

type MutablePropertyCommandWindow = {
	-readonly [Key in keyof PropertyCommandWindow]: PropertyCommandWindow[Key];
} & {
	requestedTargets: PropertyCommandWindowTarget[];
};

interface RecoveryWindow {
	readonly window: MutablePropertyCommandWindow;
	readonly deadlineAt: number;
}

/**
 * Holds command generations only. It intentionally has no dependency on device/property services:
 * callers admit and validate targets before publishing a window, and #1009 consumes its immutable
 * snapshots at the value-commit boundary.
 */
@Injectable()
export class PropertyCommandWindowService {
	private readonly windows = new Map<string, MutablePropertyCommandWindow>();
	private readonly recoveries = new Map<string, RecoveryWindow>();
	private readonly confirmationObservers = new Set<(handle: PropertyCommandWindowHandle) => void>();
	private readonly coverEffects = new Map<string, string>();
	private readonly reservedCoverEffects = new Map<string, string>();
	/** Internal exclusive maintenance fence. It cancels old motor windows without granting command proof. */
	reserveCoverEffect(scope: string): string | null {
		if (this.reservedCoverEffects.has(scope)) return null;
		const epoch = this.beginCoverEffect(scope);
		if (epoch !== null) this.reservedCoverEffects.set(scope, epoch);
		return epoch;
	}
	releaseCoverEffectReservation(scope: string, epoch: string): void {
		if (this.reservedCoverEffects.get(scope) !== epoch) return;
		this.reservedCoverEffects.delete(scope);
		this.releaseCoverEffect(scope, epoch);
	}
	/** One physical motor scope across direct/group COMMAND, POSITION and shared-drive TILT. */
	beginCoverEffect(channelId: string): string | null {
		if (this.reservedCoverEffects.has(channelId)) return null;
		if (!this.coverEffects.has(channelId) && this.coverEffects.size >= 4096) return null;
		const epoch = randomUUID();
		this.coverEffects.set(channelId, epoch);
		for (const [id, window] of this.windows) {
			if (window.effectScope === channelId) this.cancel(id);
		}
		return epoch;
	}
	releaseCoverEffect(channelId: string, epoch: string): void {
		if (this.coverEffects.get(channelId) === epoch) this.coverEffects.delete(channelId);
	}
	isCoverEffectCurrent(channelId: string, epoch: string): boolean {
		return this.coverEffects.get(channelId) === epoch;
	}
	/** Internal bounded snapshot before any asynchronous target resolution. */
	snapshotPendingProperties(limit: number): { ids: ReadonlySet<string>; overflow: boolean } {
		const ids = new Set<string>();
		for (const [id, window] of this.windows) {
			if (window.state !== 'pending' || this.isExpired(window, Date.now())) continue;
			if (ids.size >= limit) return { ids, overflow: true };
			ids.add(id);
		}
		return { ids, overflow: false };
	}
	/** Captures actual convergence while a provider acknowledgement is still in flight. */
	observeConfirmation(observer: (handle: PropertyCommandWindowHandle) => void): () => void {
		this.confirmationObservers.add(observer);
		return () => this.confirmationObservers.delete(observer);
	}
	private readonly generationObservers = new Set<(propertyId: string, generation: string | null) => void>();

	/** Internal composite lifecycle fencing; observation does not own or extend a window. */
	observeGeneration(observer: (propertyId: string, generation: string | null) => void): () => void {
		this.generationObservers.add(observer);
		return () => this.generationObservers.delete(observer);
	}

	private notifyGeneration(propertyId: string, generation: string | null): void {
		for (const observer of this.generationObservers) {
			try {
				observer(propertyId, generation);
			} catch {
				/* Observers cannot alter command admission. */
			}
		}
	}

	open(input: OpenPropertyCommandWindowInput): PropertyCommandWindowHandle {
		const now = Date.now();
		const canonicalPropertyId = input.canonicalTarget.propertyId;
		const current = this.getCurrent(canonicalPropertyId, now);
		const ttlMs = Number.isFinite(input.ttlMs) && input.ttlMs > 0 ? input.ttlMs : 3_000;
		const generation = randomUUID();
		const previousValue = current?.commandedValue ?? input.previousValue;
		this.recoveries.delete(canonicalPropertyId);

		this.windows.set(canonicalPropertyId, {
			canonicalTarget: freezeTarget(input.canonicalTarget),
			requestedTargets: input.requestedTargets.map(freezeTarget),
			generation,
			intentId: input.intentId ?? null,
			commandedValue: input.commandedValue,
			requiresLiveEvidence: input.requiresLiveEvidence ?? false,
			proofKind: input.proofKind,
			effectScope: input.effectScope,
			previousValue,
			lastReceipt: null,
			heldReceipt: null,
			recoveryReceipt: null,
			// A replacement keeps the oldest unconfirmed provider baseline, but never inherits another
			// operation's persisted receipt. Only its own successful optimistic write gains recovery authority.
			rollbackBaseline: current?.rollbackBaseline ?? current?.patchReceipt?.baseline ?? null,
			patchReceipt: null,
			openedAt: now,
			expiresAt: now + ttlMs,
			state: 'pending',
			confirmedAt: null,
			confirmationExpiresAt: null,
		});

		this.notifyGeneration(canonicalPropertyId, generation);

		return Object.freeze({ canonicalPropertyId, generation });
	}

	get(canonicalPropertyId: string): PropertyCommandWindow | null {
		return this.toSnapshot(this.getCurrent(canonicalPropertyId, Date.now()));
	}

	/**
	 * Read-only generation lookup for bounded diagnostics. Unlike `get()`, it never expires or
	 * detaches a command window; lifecycle ownership remains at the existing commit boundary.
	 */
	peekGeneration(canonicalPropertyId: string): string | undefined {
		const current = this.windows.get(canonicalPropertyId);
		return current !== undefined && current.expiresAt > Date.now() ? current.generation : undefined;
	}

	confirm(handle: PropertyCommandWindowHandle, receipt: PropertyCommandReceipt): PropertyCommandWindow | null {
		const current = this.getCurrent(handle.canonicalPropertyId, Date.now());

		if (current === undefined || current.generation !== handle.generation) {
			return null;
		}

		if (current.state === 'pending') {
			current.state = 'confirmed_grace';
			current.confirmedAt = receipt.receivedAt;
			current.confirmationExpiresAt = receipt.receivedAt + PROPERTY_COMMAND_CONFIRMATION_GRACE_MS;
			current.lastReceipt = freezeReceipt(receipt);
			current.rollbackBaseline = null;
			current.patchReceipt = null;
			for (const observer of this.confirmationObservers) {
				try {
					observer(Object.freeze({ ...handle }));
				} catch {
					/* Observation cannot alter convergence. */
				}
			}
		}

		// The contradicting report before it was only an echo. One measured after it is a real change: it stays held.
		if (!isMeasuredLater(current.heldReceipt, receipt.sampledAt)) {
			current.heldReceipt = null;
		}

		return this.toSnapshot(current);
	}

	/** Associates a successfully persisted API PATCH revision with its owning generation. */
	attachPatchReceipt(handle: PropertyCommandWindowHandle, receipt: PropertyCommandPatchReceipt): boolean {
		const current = this.getCurrent(handle.canonicalPropertyId, Date.now());

		if (current === undefined || current.generation !== handle.generation || current.state !== 'pending') {
			return false;
		}

		const baseline = current.rollbackBaseline ?? receipt.baseline;
		current.rollbackBaseline = freezeValueState(baseline);
		current.patchReceipt = freezePatchReceipt({
			baseline,
			optimisticState: receipt.optimisticState,
		});

		return true;
	}

	/**
	 * Retains only the newest report that contradicts the command. A pending window keeps it until it expires, a
	 * confirmed one until its grace ends: a late echo is then followed by the commanded value, a real change is not.
	 */
	hold(handle: PropertyCommandWindowHandle, receipt: PropertyCommandReceipt): PropertyCommandWindow | null {
		const current = this.getCurrent(handle.canonicalPropertyId, Date.now());

		if (current === undefined || current.generation !== handle.generation) {
			return null;
		}

		// Reports can arrive out of order.
		if (!isMeasuredLater(current.heldReceipt, receipt.sampledAt)) {
			current.heldReceipt = freezeReceipt(receipt);
		}

		return this.toSnapshot(current);
	}

	/**
	 * Forgets a held report because a newer one was stored; the window itself stays open. `sampledAt` is when the
	 * stored one was measured, if it says so: a report held since then stays.
	 */
	discardHeld(canonicalPropertyId: string, sampledAt?: number): void {
		const current = this.windows.get(canonicalPropertyId);

		if (current !== undefined && !isMeasuredLater(current.heldReceipt, sampledAt)) {
			current.heldReceipt = null;
		}

		const held = this.recoveries.get(canonicalPropertyId)?.window.heldReceipt ?? null;

		if (held !== null && !isMeasuredLater(held, sampledAt)) {
			this.recoveries.delete(canonicalPropertyId);
		}
	}

	/** Removes a generation after a distinct external report becomes the source of truth. */
	close(handle: PropertyCommandWindowHandle): boolean {
		const current = this.windows.get(handle.canonicalPropertyId);

		if (current !== undefined && current.generation === handle.generation) {
			this.windows.delete(handle.canonicalPropertyId);
			this.notifyGeneration(handle.canonicalPropertyId, null);

			return true;
		}

		return false;
	}

	/** Closes only an unconfirmed window that this invocation still owns. */
	fail(handle: PropertyCommandWindowHandle): boolean {
		const current = this.getCurrent(handle.canonicalPropertyId, Date.now());

		if (current === undefined || current.generation !== handle.generation || current.state !== 'pending') {
			return false;
		}

		this.detach(handle.canonicalPropertyId, current);

		return true;
	}

	/**
	 * Detaches expired windows and returns recovery generations with a held provider report or a
	 * generation-fenced optimistic PATCH fallback. ChannelsPropertiesService owns their commit.
	 */
	sweep(): readonly PropertyCommandWindowHandle[] {
		const now = Date.now();

		for (const [canonicalPropertyId, window] of this.windows) {
			if (!this.isExpired(window, now)) {
				continue;
			}

			this.detach(canonicalPropertyId, window);
		}
		this.pruneRecoveries(now);

		return Object.freeze(
			[...this.recoveries.entries()].map(([canonicalPropertyId, recovery]) =>
				Object.freeze({ canonicalPropertyId, generation: recovery.window.generation }),
			),
		);
	}

	/** Detaches an elapsed active generation before a fresh report is classified. */
	expire(canonicalPropertyId: string): PropertyCommandWindowHandle | null {
		const current = this.windows.get(canonicalPropertyId);

		if (current === undefined || !this.isExpired(current, Date.now())) {
			return null;
		}

		this.detach(canonicalPropertyId, current);

		return Object.freeze({ canonicalPropertyId, generation: current.generation });
	}

	getRecovery(handle: PropertyCommandWindowHandle): PropertyCommandWindow | null {
		this.pruneRecoveries(Date.now());
		const recovery = this.recoveries.get(handle.canonicalPropertyId);

		return recovery?.window.generation === handle.generation ? this.toSnapshot(recovery.window) : null;
	}

	completeRecovery(handle: PropertyCommandWindowHandle): boolean {
		const recovery = this.recoveries.get(handle.canonicalPropertyId);

		if (recovery === undefined || recovery.window.generation !== handle.generation) {
			return false;
		}

		this.recoveries.delete(handle.canonicalPropertyId);

		return true;
	}

	/** Whether a reconciliation is still pending for the property, without cancelling it. */
	hasRecovery(canonicalPropertyId: string): boolean {
		this.pruneRecoveries(Date.now());

		return this.recoveries.has(canonicalPropertyId);
	}

	/** Whether the pending reconciliation will store a report measured after the given time, from a source still there. */
	hasNewerRecovery(canonicalPropertyId: string, sampledAt: number | undefined): boolean {
		this.pruneRecoveries(Date.now());
		const held = this.recoveries.get(canonicalPropertyId)?.window.heldReceipt ?? null;

		return isMeasuredLater(held, sampledAt) && isSourceCurrent(held);
	}

	/** Returns whether a fresh report supersedes a still-pending reconciliation. */
	cancelRecovery(canonicalPropertyId: string): boolean {
		const recovery = this.recoveries.get(canonicalPropertyId);
		this.recoveries.delete(canonicalPropertyId);

		return recovery !== undefined && recovery.deadlineAt > Date.now();
	}

	cancel(canonicalPropertyId: string): void {
		this.notifyGeneration(canonicalPropertyId, null);
		this.windows.delete(canonicalPropertyId);
		this.recoveries.delete(canonicalPropertyId);
	}

	clear(): void {
		for (const id of this.windows.keys()) this.notifyGeneration(id, null);
		this.windows.clear();
		this.recoveries.clear();
	}

	private getCurrent(canonicalPropertyId: string, now: number): MutablePropertyCommandWindow | undefined {
		const current = this.windows.get(canonicalPropertyId);

		if (current !== undefined && this.isExpired(current, now)) {
			this.detach(canonicalPropertyId, current);

			return undefined;
		}

		return current;
	}

	private isExpired(window: MutablePropertyCommandWindow, now: number): boolean {
		return now >= (window.confirmationExpiresAt ?? window.expiresAt);
	}

	private detach(canonicalPropertyId: string, window: MutablePropertyCommandWindow, now = Date.now()): void {
		this.windows.delete(canonicalPropertyId);

		if (window.heldReceipt !== null || (window.state === 'pending' && window.patchReceipt !== null)) {
			this.recoveries.set(canonicalPropertyId, {
				window,
				deadlineAt: now + Math.max(window.expiresAt - window.openedAt, PROPERTY_COMMAND_RECOVERY_MIN_MS),
			});
		}
	}

	private pruneRecoveries(now: number): void {
		for (const [canonicalPropertyId, recovery] of this.recoveries) {
			if (now >= recovery.deadlineAt) {
				this.recoveries.delete(canonicalPropertyId);
			}
		}
	}

	private toSnapshot(window: MutablePropertyCommandWindow | undefined): PropertyCommandWindow | null {
		if (window === undefined) {
			return null;
		}

		return Object.freeze({
			...window,
			canonicalTarget: freezeTarget(window.canonicalTarget),
			requestedTargets: Object.freeze(window.requestedTargets.map(freezeTarget)),
			lastReceipt: window.lastReceipt === null ? null : freezeReceipt(window.lastReceipt),
			heldReceipt: window.heldReceipt === null ? null : freezeReceipt(window.heldReceipt),
			recoveryReceipt: window.recoveryReceipt === null ? null : freezeReceipt(window.recoveryReceipt),
			rollbackBaseline: window.rollbackBaseline === null ? null : freezeValueState(window.rollbackBaseline),
			patchReceipt: window.patchReceipt === null ? null : freezePatchReceipt(window.patchReceipt),
		});
	}
}

/** Whether the held report is known to be measured after the given time. Without both times the order of arrival counts. */
export const isMeasuredLater = (held: PropertyCommandReceipt | null, sampledAt: number | undefined): boolean =>
	held?.sampledAt !== undefined && sampledAt !== undefined && held.sampledAt > sampledAt;

/**
 * Whether the source of a report still vouches for it: a device that went away or was replaced does not. `isCurrent`
 * alone does not tell, because for some devices it ends as soon as a newer request starts.
 */
export const isSourceCurrent = ({ evidence }: PropertyCommandReceipt): boolean =>
	(evidence?.sourceIsCurrent ?? evidence?.isCurrent)?.() !== false;

const freezeTarget = (target: PropertyCommandWindowTarget): PropertyCommandWindowTarget => Object.freeze({ ...target });

const freezeReceipt = (receipt: PropertyCommandReceipt): PropertyCommandReceipt => Object.freeze({ ...receipt });

const freezePatchReceipt = (receipt: PropertyCommandPatchReceipt): PropertyCommandPatchReceipt =>
	Object.freeze({
		baseline: freezeValueState(receipt.baseline),
		optimisticState: freezeValueState(receipt.optimisticState),
	});

const freezeValueState = (state: PropertyValueState): PropertyValueState =>
	Object.freeze(new PropertyValueState(state.value, state.lastUpdated, state.trend));
