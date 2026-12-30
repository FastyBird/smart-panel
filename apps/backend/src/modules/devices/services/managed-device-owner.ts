import { EntityManager, RemoveEvent } from 'typeorm';

import { DevicesNotAllowedException } from '../devices.exceptions';

/** Integration-owned graph. Neither the marker nor its capability can be supplied by a request DTO. */
export const MANAGED_DEVICE_OWNER = Symbol('managed-device-owner');

export interface ManagedDeviceRemoval {
	owner: symbol;
	identifier: string;
	removeRegistration(manager: EntityManager): Promise<void>;
}

export function assertDeviceOwner(row: object, owner?: symbol): void {
	if (MANAGED_DEVICE_OWNER in row.constructor && row.constructor[MANAGED_DEVICE_OWNER] !== owner) {
		throw new DevicesNotAllowedException('This device is managed by its registration. Change it there.');
	}
}

type Cleanup = () => Promise<void> | void;
const removals = new WeakMap<EntityManager, ManagedDeviceCleanup>();

/** Only the owner's actual deletion transaction may remove descendants. Invalidation and storage
 * cleanup must wait for that transaction to commit, including the climate ledger's final check. */
export class ManagedDeviceCleanup {
	private readonly effects: Cleanup[] = [];

	constructor(readonly owner: symbol) {}

	static current(manager: EntityManager): ManagedDeviceCleanup | undefined {
		return removals.get(manager);
	}

	static async afterRemoval<T extends object>(
		event: RemoveEvent<T>,
		clear: (entity: T) => Promise<void>,
	): Promise<void> {
		const cleanup = this.current(event.manager);
		if (!cleanup) return clear(event.entity);

		// TypeORM clears the original primary key when remove() returns.
		const entity = event.entity;
		const snapshot = Object.assign(Object.create(Object.getPrototypeOf(entity) as object) as T, entity);
		cleanup.defer(() => clear(snapshot));
	}

	async run(manager: EntityManager, remove: () => Promise<void>): Promise<void> {
		removals.set(manager, this);
		try {
			await remove();
		} finally {
			removals.delete(manager);
		}
	}

	defer(effect: Cleanup): void {
		this.effects.push(effect);
	}

	async publish(): Promise<void> {
		for (const effect of this.effects) await effect();
	}
}
