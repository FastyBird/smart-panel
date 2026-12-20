/** Reason reported for a property whose command was replaced before it was sent to its device. */
export const SUPERSEDED_COMMAND_REASON = 'Superseded by a newer command';

/**
 * How long an admitted command is remembered for older ones that arrive late. A request can't be on its way
 * that long: a WebSocket connection and an HTTP request are given up within minutes.
 */
export const COMMAND_ORDER_RETENTION_MS = 15 * 60_000;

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
	readonly sequence: number;
	readonly admittedAt: number;
}

/**
 * Remembers the newest admitted command of each client session for a property.
 *
 * A session is a random id the client picks when it starts, so the sequences of two clients, or of one
 * client before and after a restart, are never compared. A command only counts once it is admitted, so a
 * rejected one never replaces a valid one. Commands in progress keep their own evidence; what is remembered
 * for late commands is dropped by age only, never because of other properties or sessions.
 */
export class PropertyCommandOrderRegistry {
	/** Oldest admission first. */
	private readonly newest = new Map<string, AdmittedCommand>();
	private readonly active = new Map<string, Set<ActiveCommand>>();
	private timer?: NodeJS.Timeout;

	begin(order: PropertyCommandOrder): PropertyCommandTicket {
		const session = order.session.toLowerCase();
		const command: ActiveCommand = { sequence: order.sequence, superseded: new Set() };
		const commands = this.active.get(session) ?? new Set();

		commands.add(command);
		this.active.set(session, commands);

		return {
			isSuperseded: (key) =>
				command.superseded.has(key) || (this.newest.get(`${session}:${key}`)?.sequence ?? 0) > command.sequence,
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
	}

	private admit(session: string, key: string, sequence: number): void {
		const id = `${session}:${key}`;
		const newest = Math.max(sequence, this.newest.get(id)?.sequence ?? 0);

		for (const command of this.active.get(session) ?? []) {
			if (command.sequence < newest) command.superseded.add(key);
		}

		this.newest.delete(id);
		this.newest.set(id, { sequence: newest, admittedAt: Date.now() });
		this.scheduleCleanup();
	}

	private scheduleCleanup(): void {
		if (this.timer || this.newest.size === 0) return;

		this.timer = setTimeout(() => {
			this.timer = undefined;
			const expired = Date.now() - COMMAND_ORDER_RETENTION_MS;

			for (const [id, { admittedAt }] of this.newest) {
				if (admittedAt > expired) break;
				this.newest.delete(id);
			}
			this.scheduleCleanup();
		}, COMMAND_ORDER_RETENTION_MS);
		this.timer.unref();
	}
}
