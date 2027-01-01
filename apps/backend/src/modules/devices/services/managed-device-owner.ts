import { EntityManager, RemoveEvent } from 'typeorm';

import { createExtensionLogger } from '../../../common/logger/extension-logger.service';
import { DEVICES_MODULE_NAME } from '../devices.constants';
import { DevicesNotAllowedException, DevicesValidationException } from '../devices.exceptions';
import { ChannelEntity, ChannelPropertyEntity, DeviceEntity } from '../entities/devices.entity';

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

/** Only an admitted creation of the same integration's child may extend a managed graph. */
function assertParentOwner(parent: object, child: object): void {
	const owner = MANAGED_DEVICE_OWNER in child.constructor ? child.constructor[MANAGED_DEVICE_OWNER] : undefined;
	assertDeviceOwner(parent, typeof owner === 'symbol' ? owner : undefined);
}

/** Read only the STI identities under the insert's structure lock, without loading state or history. */
export async function assertDeviceParent(manager: EntityManager, id: string, child: ChannelEntity): Promise<void> {
	const device = await manager
		.createQueryBuilder(DeviceEntity, 'device')
		.select(['device.id', 'device.type'])
		.where('device.id = :id', { id })
		.callListeners(false)
		.getOne();
	if (!device) throw new DevicesValidationException('The specified device does not exist.');
	assertParentOwner(device, child);
}

export async function assertChannelParent(
	manager: EntityManager,
	id: string,
	child: ChannelPropertyEntity,
): Promise<void> {
	// Check both owners, including an ordinary channel already attached to a managed device.
	const channel = await manager
		.createQueryBuilder(ChannelEntity, 'channel')
		.innerJoin('channel.device', 'device')
		.select(['channel.id', 'channel.type', 'device.id', 'device.type'])
		.where('channel.id = :id', { id })
		.callListeners(false)
		.getOne();
	if (!channel || !channel.device || typeof channel.device === 'string')
		throw new DevicesValidationException('The specified channel or device does not exist.');
	assertParentOwner(channel, child);
	assertParentOwner(channel.device, child);
}

type Cleanup = () => Promise<void> | void;
const removals = new WeakMap<EntityManager, ManagedDeviceCleanup>();
const logger = createExtensionLogger(DEVICES_MODULE_NAME, 'ManagedDeviceCleanup');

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
		for (const effect of this.effects) {
			try {
				await effect();
			} catch (error) {
				logger.error(
					'Managed device removal committed, but a post-commit effect failed',
					error instanceof Error ? error : new Error('Removal effect rejected', { cause: error }),
				);
			}
		}
		this.effects.length = 0;
	}
}
