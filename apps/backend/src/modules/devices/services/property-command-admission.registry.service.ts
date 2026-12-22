import { Injectable } from '@nestjs/common';

import { IDevicePropertyData } from '../platforms/device.platform';

/** A physical side effect reservation check, never a sibling write or guessed numeric target. */
export interface PropertyCommandEffect extends Pick<IDevicePropertyData, 'device' | 'channel' | 'property'> {
	readonly kind: 'cover_action';
	readonly action: 'open' | 'close' | 'stop' | 'position' | 'tilt';
}

export interface PropertyCommandAdmissionSnapshot {
	/** Checks captured ownership for one leaf, or all guard state when no leaf is supplied. */
	isCurrent(update?: IDevicePropertyData): boolean;
	isEffectCurrent?(effect: PropertyCommandEffect): boolean;
	assertEffectAllowed?(effect: PropertyCommandEffect): Promise<void>;
	/** Checks request-wide fences before canonical leaves are known. */
	isRequestCurrent?(): boolean;
	assertAllowed(update: IDevicePropertyData): Promise<void>;
}

export interface PropertyCommandAdmissionGuard {
	capture?(): PropertyCommandAdmissionSnapshot;
	isEffectCurrent?(effect: PropertyCommandEffect): boolean;
	assertEffectAllowed?(effect: PropertyCommandEffect): Promise<void>;
	requiresGuardedDispatch?(update: IDevicePropertyData): boolean;
	/**
	 * The guard refuses a new reservation while `isDispatching` reports an ordinary write to the same output, so a
	 * platform without a prepared batch can send a guarded command outside the structure lock.
	 */
	readonly tracksOrdinaryDispatch?: boolean;
	/** Internal policy hook: ordinary user/group/scene commands all consult the same canonical leaf. */
	assertAllowed(update: IDevicePropertyData): Promise<void>;
}

/** Controller ownership can register here without core depending on a virtual-device plugin. */
@Injectable()
export class PropertyCommandAdmissionRegistryService {
	private readonly guards = new Set<PropertyCommandAdmissionGuard>();
	private readonly dispatches = new Set<readonly IDevicePropertyData[]>();
	private revision = 0;
	/** Registers a policy guard and invalidates captures whenever membership changes. */
	register(guard: PropertyCommandAdmissionGuard): () => void {
		if (!this.guards.has(guard)) this.revision++;
		this.guards.add(guard);
		return () => {
			if (this.guards.delete(guard)) this.revision++;
		};
	}
	hasGuards(): boolean {
		return this.guards.size > 0;
	}
	requiresGuardedDispatch(update: IDevicePropertyData): boolean {
		return [...this.guards].some((guard) => guard.requiresGuardedDispatch?.(update));
	}
	allowsTrackedDispatch(update: IDevicePropertyData): boolean {
		return [...this.guards].every(
			(guard) => !guard.requiresGuardedDispatch?.(update) || guard.tracksOrdinaryDispatch === true,
		);
	}
	/**
	 * Registers writes that may reach a device until the returned function is called. Must be called without an await
	 * after the last admission check. A guarded unprepared write registers under the shared structure lock, so a
	 * reservation made under the exclusive lock either sees the write or is seen by its admission check. An ordinary
	 * write takes no lock: a guard that reserves such outputs has to refuse them before it calls `isDispatching`.
	 */
	beginDispatch(updates: readonly IDevicePropertyData[]): () => void {
		const dispatch = [...updates];
		this.dispatches.add(dispatch);
		return () => {
			this.dispatches.delete(dispatch);
		};
	}
	isDispatching(matches: (update: IDevicePropertyData) => boolean): boolean {
		return [...this.dispatches].some((updates) => updates.some(matches));
	}
	/** Captures guard membership and per-leaf policy before asynchronous preparation. */
	capture(): PropertyCommandAdmissionSnapshot {
		const guards = [...this.guards];
		const snapshots = guards.map((guard) => guard.capture?.());
		const revision = this.revision;
		const hasCurrentMembership = () => revision === this.revision;
		const effectsCurrent = (effect: PropertyCommandEffect) =>
			hasCurrentMembership() &&
			guards.every((guard, index) => (snapshots[index] ?? guard).isEffectCurrent?.(effect) === true);

		return {
			isEffectCurrent: effectsCurrent,
			assertEffectAllowed: async (effect) => {
				if (!effectsCurrent(effect)) throw new Error('Cover effect admission changed or is unsupported');
				for (const [index, guard] of guards.entries()) {
					const policy = snapshots[index] ?? guard;
					if (!policy.assertEffectAllowed) throw new Error('Guard does not support cover effect admission');
					await policy.assertEffectAllowed(effect);
				}
			},
			isCurrent: (update) =>
				hasCurrentMembership() && snapshots.every((snapshot) => snapshot?.isCurrent(update) ?? true),
			isRequestCurrent: () =>
				hasCurrentMembership() &&
				snapshots.every((snapshot) => snapshot?.isRequestCurrent?.() ?? snapshot?.isCurrent() ?? true),
			assertAllowed: async (update) => {
				if (!hasCurrentMembership()) throw new Error('Command admission guard membership changed');
				for (const [index, guard] of guards.entries()) await (snapshots[index] ?? guard).assertAllowed(update);
			},
		};
	}
	async assertAllowed(update: IDevicePropertyData): Promise<void> {
		for (const guard of this.guards) await guard.assertAllowed(update);
	}
}
