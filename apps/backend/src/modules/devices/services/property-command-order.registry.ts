/** Reason reported for a property whose command was replaced before it was sent to its device. */
export const SUPERSEDED_COMMAND_REASON = 'Superseded by a newer command';

/**
 * How long the newest command is remembered per property. It is also the longest a command may be on its way:
 * once a command is this old, every earlier one of its session that still arrives is refused.
 */
export const COMMAND_ORDER_RETENTION_MS = 15 * 60_000;

/**
 * How long the floor of a session is kept after its last expiry. Only a client that holds a request back on
 * purpose for a day could get past it, and it would only overwrite its own commands.
 */
export const COMMAND_ORDER_FLOOR_RETENTION_MS = 24 * 60 * 60_000;

export interface PropertyCommandOrder {
	readonly session: string;
	readonly sequence: number;
}

/** One command among the numbered commands of its client session. Keys name what a command replaces. */
export interface PropertyCommandTicket {
	/** Whether a newer command of the same session has been admitted for the key. */
	isSuperseded(key: string): boolean;
	/** Makes this command the newest one for the keys; older commands stop being current at once. */
	admit(keys: Iterable<string>): void;
	/** Ends the command; its ticket must not be used afterwards. */
	release(): void;
}

interface ActiveCommand {
	readonly sequence: number;
	readonly superseded: Set<string>;
}

interface AdmittedCommand {
	readonly session: string;
	readonly sequence: number;
	readonly admittedAt: number;
}

/**
 * Remembers the newest admitted command of each client session for a property.
 *
 * A session is a random id the client picks when it starts, so the sequences of two clients, or of one
 * client before and after a restart, are never compared. A command only counts once it is admitted, so a
 * rejected one never replaces a valid one. Commands in progress keep their own evidence.
 *
 * What is remembered per property is dropped by age only. Its sequence then becomes the floor of the session:
 * a command below it was sent before a command that was admitted that long ago, so it is too old for any
 * property. A floor is dropped a day after it last rose.
 */
export class PropertyCommandOrderRegistry {
	/** Oldest admission first. */
	private readonly newest = new Map<string, AdmittedCommand>();
	/** Oldest change first. */
	private readonly floors = new Map<string, AdmittedCommand>();
	private readonly active = new Map<string, Set<ActiveCommand>>();
	private timer?: NodeJS.Timeout;

	begin(order: PropertyCommandOrder): PropertyCommandTicket {
		const session = order.session.toLowerCase();
		const command: ActiveCommand = { sequence: order.sequence, superseded: new Set() };
		const commands = this.active.get(session) ?? new Set();
		// A command already in progress was in time, so only the floor at its arrival counts.
		const floor = this.floors.get(session)?.sequence ?? 0;

		commands.add(command);
		this.active.set(session, commands);

		return {
			isSuperseded: (key) =>
				command.superseded.has(key) ||
				Math.max(floor, this.newest.get(`${session}:${key}`)?.sequence ?? 0) > command.sequence,
			admit: (keys) => {
				for (const key of keys) this.admit(session, key, command.sequence);
			},
			release: () => {
				commands.delete(command);
				if (commands.size === 0 && this.active.get(session) === commands) this.active.delete(session);
			},
		};
	}

	dispose(): void {
		clearTimeout(this.timer);
		this.timer = undefined;
		this.newest.clear();
		this.floors.clear();
	}

	private admit(session: string, key: string, sequence: number): void {
		const id = `${session}:${key}`;
		const newest = Math.max(sequence, this.newest.get(id)?.sequence ?? 0);

		for (const command of this.active.get(session) ?? []) {
			if (command.sequence < newest) command.superseded.add(key);
		}

		this.newest.delete(id);
		this.newest.set(id, { session, sequence: newest, admittedAt: Date.now() });
		this.scheduleCleanup();
	}

	private scheduleCleanup(): void {
		if (this.timer || (this.newest.size === 0 && this.floors.size === 0)) return;

		this.timer = setTimeout(() => {
			this.timer = undefined;
			const now = Date.now();

			for (const [session, { admittedAt }] of this.floors) {
				if (admittedAt > now - COMMAND_ORDER_FLOOR_RETENTION_MS) break;
				this.floors.delete(session);
			}
			for (const [id, { session, sequence, admittedAt }] of this.newest) {
				if (admittedAt > now - COMMAND_ORDER_RETENTION_MS) break;
				this.newest.delete(id);
				// Commands in progress keep what they lose here, for this key only.
				const key = id.slice(session.length + 1);
				for (const command of this.active.get(session) ?? []) {
					if (command.sequence < sequence) command.superseded.add(key);
				}
				if (sequence > (this.floors.get(session)?.sequence ?? 0)) {
					this.floors.delete(session);
					this.floors.set(session, { session, sequence, admittedAt: now });
				}
			}
			this.scheduleCleanup();
		}, COMMAND_ORDER_RETENTION_MS);
		this.timer.unref();
	}
}
