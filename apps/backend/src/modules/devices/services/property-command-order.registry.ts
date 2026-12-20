/** Reason reported for a property whose command was replaced before it was sent to its device. */
export const SUPERSEDED_COMMAND_REASON = 'Superseded by a newer command';

const MAX_SESSIONS = 128;
const MAX_REDUCED_SESSIONS = 10_000;
const MAX_PROPERTIES_PER_SESSION = 1024;

export interface PropertyCommandOrder {
	readonly session: string;
	readonly sequence: number;
}

/** One command among the numbered commands of its client session. Property ids are the canonical ones. */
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

interface Session {
	readonly newest: Map<string, number>;
	/** Highest sequence no longer kept per property; a command that arrives at or below it counts as old. */
	floor: number;
	readonly active: Set<ActiveCommand>;
}

const trim = (entries: Map<string, unknown>, limit: number, isRemovable: (key: string) => boolean): void => {
	for (const key of entries.keys()) {
		if (entries.size <= limit) return;
		if (isRemovable(key)) entries.delete(key);
	}
};

/**
 * Remembers the newest admitted command of each client session for a property.
 *
 * A session is a random id the client picks when it starts, so the sequences of two clients, or of one
 * client before and after a restart, are never compared. A command only counts once it is admitted, so a
 * rejected one never replaces a valid one. Commands in progress keep their own evidence.
 *
 * The history for commands that arrive late is limited. What was used longest ago is reduced to its highest
 * sequence first, so a late command is refused rather than sent over a newer one. Only that single number
 * of the oldest idle sessions is ever forgotten, after thousands of newer client starts.
 */
export class PropertyCommandOrderRegistry {
	/** Insertion order doubles as the order of last use, here and in each session. */
	private readonly sessions = new Map<string, Session>();
	private readonly reducedSessions = new Map<string, number>();

	constructor(
		private readonly maxSessions = MAX_SESSIONS,
		private readonly maxProperties = MAX_PROPERTIES_PER_SESSION,
		private readonly maxReducedSessions = MAX_REDUCED_SESSIONS,
	) {}

	begin(order: PropertyCommandOrder): PropertyCommandTicket {
		const id = order.session.toLowerCase();
		const session: Session = this.sessions.get(id) ?? {
			newest: new Map(),
			floor: this.reducedSessions.get(id) ?? 0,
			active: new Set(),
		};
		// Only what was reduced before this command arrived says something about it.
		const { floor } = session;
		const command: ActiveCommand = { sequence: order.sequence, superseded: new Set() };

		session.active.add(command);
		this.sessions.delete(id);
		this.sessions.set(id, session);
		this.reducedSessions.delete(id);
		trim(this.sessions, this.maxSessions, (key) => {
			const { active, newest, floor: reduced } = this.sessions.get(key);
			if (active.size > 0) return false;

			this.reducedSessions.set(key, Math.max(reduced, ...newest.values()));
			return true;
		});
		trim(this.reducedSessions, this.maxReducedSessions, () => true);

		return {
			isSuperseded: (propertyId) =>
				command.superseded.has(propertyId) || (session.newest.get(propertyId) ?? floor) > command.sequence,
			admit: (propertyIds) => {
				for (const propertyId of propertyIds) this.admit(session, propertyId, command.sequence);
			},
			release: () => {
				session.active.delete(command);
			},
		};
	}

	private admit(session: Session, propertyId: string, sequence: number): void {
		const newest = Math.max(sequence, session.newest.get(propertyId) ?? 0);

		for (const command of session.active) {
			if (command.sequence < newest) command.superseded.add(propertyId);
		}

		session.newest.delete(propertyId);
		session.newest.set(propertyId, newest);
		trim(session.newest, this.maxProperties, (key) => {
			session.floor = Math.max(session.floor, session.newest.get(key));
			return true;
		});
	}
}
