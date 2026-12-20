/** Reason reported for a property whose command was replaced before it was sent to its device. */
export const SUPERSEDED_COMMAND_REASON = 'Superseded by a newer command';

const MAX_TRACKED_PROPERTIES = 4096;

export interface PropertyCommandOrder {
	readonly session: string;
	readonly sequence: number;
}

/** One command among the numbered commands of its client session. */
export interface PropertyCommandTicket {
	/** Whether a newer command of the same session has been admitted for the property. */
	isSuperseded(propertyId: string): boolean;
	/** Makes this command the newest one for the properties; older commands stop being current at once. */
	admit(propertyIds: Iterable<string>): void;
	/** Ends the command; its ticket must not be used afterwards. */
	release(): void;
}

interface ActiveCommand {
	readonly sequence: number;
	readonly superseded: Set<string>;
}

/**
 * Remembers the newest admitted command of each client session for a property.
 *
 * A session is a random id the client picks when it starts, so the sequences of two clients, or of one
 * client before and after a restart, are never compared. A command only counts once it is admitted, so a
 * rejected one never replaces a valid one. Commands in progress keep their own evidence; the history for
 * commands that arrive late is limited and forgets the least recently commanded properties first.
 */
export class PropertyCommandOrderRegistry {
	private readonly newest = new Map<string, number>();
	private readonly active = new Map<string, Set<ActiveCommand>>();

	constructor(private readonly limit = MAX_TRACKED_PROPERTIES) {}

	begin(order: PropertyCommandOrder, propertyIds: readonly string[]): PropertyCommandTicket {
		const toKey = (propertyId: string) => `${order.session}:${propertyId}`.toLowerCase();
		const keys = new Set(propertyIds.map(toKey));
		const command: ActiveCommand = {
			sequence: order.sequence,
			superseded: new Set([...keys].filter((key) => (this.newest.get(key) ?? 0) > order.sequence)),
		};

		for (const key of keys) {
			const commands = this.active.get(key) ?? new Set();

			commands.add(command);
			this.active.set(key, commands);
		}

		return {
			isSuperseded: (propertyId) => command.superseded.has(toKey(propertyId)),
			admit: (ids) => {
				for (const id of ids) this.admit(toKey(id), command.sequence);
			},
			release: () => {
				for (const key of keys) {
					const commands = this.active.get(key);

					commands?.delete(command);
					if (commands?.size === 0) this.active.delete(key);
				}
			},
		};
	}

	private admit(key: string, sequence: number): void {
		const newest = Math.max(sequence, this.newest.get(key) ?? 0);

		for (const command of this.active.get(key) ?? []) {
			if (command.sequence < newest) command.superseded.add(key);
		}

		// Insertion order doubles as the order of last use.
		this.newest.delete(key);
		this.newest.set(key, newest);

		for (const oldest of this.newest.keys()) {
			if (this.newest.size <= this.limit) break;

			this.newest.delete(oldest);
		}
	}
}
