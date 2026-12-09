/**
 * Orders the writes and reads of a store's records, so a slow response never undoes something newer.
 *
 * Every write to a record takes the next mark: a local change or a socket event when it is applied, a write
 * request (create, edit, delete) when it is sent and again when it settles. A read takes a mark when it is sent.
 * A response is applied to a record only when nothing with a later mark touched the record since its request
 * started, and an applied read marks the record too, so an older read landing afterwards changes nothing.
 * Deletions are writes like any other: an older read cannot bring a deleted record back.
 *
 * While a write request is on its way the record counts as newer than any read: a pending delete must not come
 * back and a pending create or edit must not be overwritten. Once it settles it is marked again, so a read sent
 * while it was pending is still older than it.
 */
export interface IRecordOrder<Id extends string = string> {
	/** Takes the mark of a read that is about to be sent */
	mark: () => number;
	/** Records a write applied now: a local change, a socket event, a deletion */
	write: (id: Id) => number;
	/** Records a deletion applied now. Like `write`, and `removedSince` reports it */
	remove: (id: Id) => number;
	/** Starts a write request on the record and returns its mark. Pair every call with `settle` */
	begin: (id: Id) => number;
	/** Ends a write request started with `begin` and marks the record written */
	settle: (id: Id) => void;
	/** Whether a write request is on its way for the record */
	pending: (id: Id) => boolean;
	/** Whether a write request is on its way, or anything (a write or an applied read) touched the record after `mark` */
	newer: (id: Id, mark: number) => boolean;
	/** Whether the record's last touch after `mark` was a deletion */
	removedSince: (id: Id, mark: number) => boolean;
	/**
	 * Asks to apply a read's response to the record. Refused while a write is pending or when anything touched
	 * the record after the read started; when allowed, the record is marked with the read's start. Pass
	 * `removal` when the response drops the record (a list that no longer has it)
	 */
	read: (id: Id, mark: number, removal?: boolean) => boolean;
	/**
	 * Asks to apply the response of the record's own write request, started at `mark`. Refused when anything
	 * touched the record after the request started (an event, a newer write); when allowed, it counts as a write.
	 * Pass `removal` when applying it drops the record
	 */
	result: (id: Id, mark: number, removal?: boolean) => boolean;
}

export const createRecordOrder = <Id extends string = string>(): IRecordOrder<Id> => {
	let seq = 0;

	const touchedAt = new Map<Id, number>();

	const removed = new Set<Id>();

	const pendingWrites = new Map<Id, number>();

	// `removal` says whether the record is gone after this touch; left out, it stays as it was
	const touch = (id: Id, mark: number, removal?: boolean): number => {
		touchedAt.set(id, mark);

		if (removal === true) {
			removed.add(id);
		} else if (removal === false) {
			removed.delete(id);
		}

		return mark;
	};

	const after = (id: Id, mark: number): boolean => (touchedAt.get(id) ?? 0) > mark;

	const pending = (id: Id): boolean => (pendingWrites.get(id) ?? 0) > 0;

	return {
		mark: (): number => ++seq,
		write: (id: Id): number => touch(id, ++seq, false),
		remove: (id: Id): number => touch(id, ++seq, true),
		begin: (id: Id): number => {
			pendingWrites.set(id, (pendingWrites.get(id) ?? 0) + 1);

			return touch(id, ++seq);
		},
		settle: (id: Id): void => {
			const count = pendingWrites.get(id) ?? 0;

			if (count <= 1) {
				pendingWrites.delete(id);
			} else {
				pendingWrites.set(id, count - 1);
			}

			touch(id, ++seq);
		},
		pending,
		newer: (id: Id, mark: number): boolean => pending(id) || after(id, mark),
		removedSince: (id: Id, mark: number): boolean => after(id, mark) && removed.has(id),
		read: (id: Id, mark: number, removal = false): boolean => {
			if (pending(id) || after(id, mark)) {
				return false;
			}

			touch(id, mark, removal);

			return true;
		},
		result: (id: Id, mark: number, removal = false): boolean => {
			if (after(id, mark)) {
				return false;
			}

			touch(id, ++seq, removal);

			return true;
		},
	};
};

/**
 * Exclusive per-record locks owned by the operation that took them: releasing with another operation's token
 * does nothing, so one operation's cleanup never frees a lock it does not hold.
 */
export interface IRecordLocks<Id extends string = string> {
	/** Takes the lock, or returns null when another operation holds it */
	acquire: (id: Id) => symbol | null;
	/** Frees the lock if `token` owns it; returns whether it did */
	release: (id: Id, token: symbol) => boolean;
	held: (id: Id) => boolean;
}

export const createRecordLocks = <Id extends string = string>(): IRecordLocks<Id> => {
	const owners = new Map<Id, symbol>();

	return {
		acquire: (id: Id): symbol | null => {
			if (owners.has(id)) {
				return null;
			}

			const token = Symbol(id);

			owners.set(id, token);

			return token;
		},
		release: (id: Id, token: symbol): boolean => {
			if (owners.get(id) !== token) {
				return false;
			}

			owners.delete(id);

			return true;
		},
		held: (id: Id): boolean => owners.has(id),
	};
};
