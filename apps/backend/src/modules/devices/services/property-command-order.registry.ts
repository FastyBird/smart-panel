/** Reason reported for a property whose command was replaced before it was sent to its device. */
export const SUPERSEDED_COMMAND_REASON = 'Superseded by a newer command';

const MAX_TRACKED_PROPERTIES = 4096;

export interface PropertyCommandOrder {
	readonly session: string;
	readonly sequence: number;
}

/** Tells whether a newer command of the same client session has arrived for a property. */
export type PropertyCommandSupersededCheck = (propertyId: string) => boolean;

/**
 * Remembers the newest command each client session has sent for a property.
 *
 * A session is a random id the client picks when it starts, so the sequences of two clients, or of one
 * client before and after a restart, are never compared. The least recently commanded properties are
 * forgotten first once the limit is reached; a forgotten command runs as one without order information.
 */
export class PropertyCommandOrderRegistry {
	private readonly newest = new Map<string, number>();

	constructor(private readonly limit = MAX_TRACKED_PROPERTIES) {}

	register(order: PropertyCommandOrder, propertyIds: readonly string[]): PropertyCommandSupersededCheck {
		const session = order.session.toLowerCase();
		const toKey = (propertyId: string) => `${session}:${propertyId.toLowerCase()}`;

		for (const propertyId of propertyIds) {
			const key = toKey(propertyId);
			const sequence = Math.max(order.sequence, this.newest.get(key) ?? order.sequence);

			// Insertion order doubles as the order of last use.
			this.newest.delete(key);
			this.newest.set(key, sequence);
		}

		for (const key of this.newest.keys()) {
			if (this.newest.size <= this.limit) break;

			this.newest.delete(key);
		}

		return (propertyId) => (this.newest.get(toKey(propertyId)) ?? order.sequence) > order.sequence;
	}
}
