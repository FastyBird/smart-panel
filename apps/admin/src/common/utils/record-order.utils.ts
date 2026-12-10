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
 * back and a pending create or edit must not be overwritten. Its settlement is recorded apart from the record's
 * writes: a read sent before it settled is still older than it, but the result of another write request that
 * began while it was pending is not, so overlapping writes never reject each other's response or rollback just
 * because the older one settled first.
 *
 * A read of the whole collection records which records it returned with `collection`. A single read sent before
 * it is then refused for a record the collection did not have, even one that was never cached, so an older detail
 * read cannot bring back a record a newer list says is gone.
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
	/**
	 * Starts one write request on each distinct record of a bulk operation and returns each one's mark. A record
	 * named twice is begun once, so the single `settle` per record that follows always ends it
	 */
	beginAll: (ids: Iterable<Id>) => Map<Id, number>;
	/**
	 * Ends a write request started with `begin`. Reads sent before now are refused from then on; the results of
	 * other write requests are unaffected
	 */
	settle: (id: Id) => void;
	/**
	 * Records that a read of the whole collection started at `mark` returned exactly `ids`. From then on a read
	 * started before `mark` is refused for any record not in `ids`. Call it once the response is applied
	 */
	collection: (mark: number, ids: Iterable<Id>) => void;
	/** Whether a write request is on its way for the record */
	pending: (id: Id) => boolean;
	/**
	 * Whether a write request is on its way, or anything (a write, an applied read, a write request's settlement)
	 * touched the record after the read `mark`
	 */
	newer: (id: Id, mark: number) => boolean;
	/** Whether the record was deleted after `mark` and nothing has written it since */
	removedSince: (id: Id, mark: number) => boolean;
	/**
	 * Whether the newest applied read of the whole collection started after `mark`, did not have the record, and
	 * nothing has touched the record since that read started: it was gone then and nothing brought it back
	 */
	omittedSince: (id: Id, mark: number) => boolean;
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

	// When the record was deleted, while it stays deleted. A later touch that is not a write (a request start, a
	// settlement) leaves it, so it is the deletion itself that `removedSince` compares with a mark
	const removedAt = new Map<Id, number>();

	const pendingWrites = new Map<Id, number>();

	// When a write request on the record last settled. Only reads compare against it: a read sent before then may
	// hold the state from before that write, while another write request's own result is no older for it
	const settledAt = new Map<Id, number>();

	// The newest applied read of the whole collection: its start and the records it returned
	let lastCollection: { mark: number; ids: Set<Id> } | null = null;

	const missingFromCollection = (id: Id, mark: number): boolean =>
		lastCollection !== null && lastCollection.mark > mark && !lastCollection.ids.has(id);

	// `removal` says whether the record is gone after this touch; left out, it stays as it was
	const touch = (id: Id, mark: number, removal?: boolean): number => {
		touchedAt.set(id, mark);

		if (removal === true) {
			removedAt.set(id, mark);
		} else if (removal === false) {
			removedAt.delete(id);
		}

		return mark;
	};

	const after = (id: Id, mark: number): boolean => (touchedAt.get(id) ?? 0) > mark;

	const pending = (id: Id): boolean => (pendingWrites.get(id) ?? 0) > 0;

	const staleRead = (id: Id, mark: number): boolean =>
		pending(id) || after(id, mark) || (settledAt.get(id) ?? 0) > mark || missingFromCollection(id, mark);

	const begin = (id: Id): number => {
		pendingWrites.set(id, (pendingWrites.get(id) ?? 0) + 1);

		return touch(id, ++seq);
	};

	return {
		mark: (): number => ++seq,
		write: (id: Id): number => touch(id, ++seq, false),
		remove: (id: Id): number => touch(id, ++seq, true),
		begin,
		beginAll: (ids: Iterable<Id>): Map<Id, number> => new Map(uniqueIds(ids).map((id) => [id, begin(id)])),
		settle: (id: Id): void => {
			const count = pendingWrites.get(id) ?? 0;

			if (count <= 1) {
				pendingWrites.delete(id);
			} else {
				pendingWrites.set(id, count - 1);
			}

			settledAt.set(id, ++seq);
		},
		collection: (mark: number, ids: Iterable<Id>): void => {
			if (lastCollection === null || mark > lastCollection.mark) {
				lastCollection = { mark, ids: new Set(ids) };
			}
		},
		pending,
		newer: staleRead,
		removedSince: (id: Id, mark: number): boolean => (removedAt.get(id) ?? 0) > mark,
		omittedSince: (id: Id, mark: number): boolean =>
			lastCollection !== null && missingFromCollection(id, mark) && !after(id, lastCollection.mark),
		read: (id: Id, mark: number, removal = false): boolean => {
			if (staleRead(id, mark)) {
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
 * The distinct IDs of a selection, in their first order. A bulk operation reduces its selection with it before it
 * takes locks or starts writes: an ID named twice would otherwise be locked or begun twice and released once.
 */
export const uniqueIds = <Id extends string = string>(ids: Iterable<Id>): Id[] => [...new Set(ids)];

/**
 * Exclusive per-record locks owned by the operation that took them: releasing with another operation's token
 * does nothing, so one operation's cleanup never frees a lock it does not hold.
 *
 * A store keeps one lock per record for every write request on it - create, update, save and remove alike - so no
 * two of them ever overlap on a record and each one's rollback restores what it took. The operation names itself
 * with `kind` when it takes the lock, so a refused one can say what the record is busy with.
 */
export interface IRecordLocks<Id extends string = string, Kind extends string = string> {
	/** Takes the lock for an operation of `kind`, or returns null when another operation holds it */
	acquire: (id: Id, kind?: Kind) => symbol | null;
	/**
	 * Takes the lock of each distinct record of a bulk operation, or none of them when another operation holds
	 * any: returns the tokens by record, or null. A record named twice is locked once
	 */
	acquireAll: (ids: Iterable<Id>, kind?: Kind) => Map<Id, symbol> | null;
	/** Frees the lock if `token` owns it; returns whether it did */
	release: (id: Id, token: symbol) => boolean;
	held: (id: Id) => boolean;
	/** The kind of operation holding the lock, or null when it is free or its holder named no kind */
	holder: (id: Id) => Kind | null;
}

export const createRecordLocks = <Id extends string = string, Kind extends string = string>(): IRecordLocks<Id, Kind> => {
	const owners = new Map<Id, { token: symbol; kind: Kind | null }>();

	const acquire = (id: Id, kind?: Kind): symbol | null => {
		if (owners.has(id)) {
			return null;
		}

		const token = Symbol(id);

		owners.set(id, { token, kind: kind ?? null });

		return token;
	};

	const release = (id: Id, token: symbol): boolean => {
		if (owners.get(id)?.token !== token) {
			return false;
		}

		owners.delete(id);

		return true;
	};

	return {
		acquire,
		acquireAll: (ids: Iterable<Id>, kind?: Kind): Map<Id, symbol> | null => {
			const tokens = new Map<Id, symbol>();

			for (const id of uniqueIds(ids)) {
				const token = acquire(id, kind);

				if (token === null) {
					for (const [taken, owned] of tokens) {
						release(taken, owned);
					}

					return null;
				}

				tokens.set(id, token);
			}

			return tokens;
		},
		release,
		held: (id: Id): boolean => owners.has(id),
		holder: (id: Id): Kind | null => owners.get(id)?.kind ?? null,
	};
};

/**
 * Reads back records whose cached state a confirmed write left unresolved, such as a deletion the server confirmed
 * whose eviction an event made during the request blocked. The first read of each record is awaited. When it fails
 * (a 5xx, a lost connection) the record stays pending and is read again later, with a doubling delay, up to
 * `attempts` reads in all, so one failed read-back does not leave a deleted record cached. `readBack` resolves true
 * once the record is settled: its response was applied or refused for something newer, or a 404 dropped it.
 * Asking again for a pending record cancels its scheduled retry and reads it now.
 */
export interface IReadBackRetry<Id extends string = string> {
	confirm: (ids: Iterable<Id>) => Promise<void>;
	/** Whether a failed read-back of the record waits for its retry */
	pending: (id: Id) => boolean;
}

export const createReadBackRetry = <Id extends string = string>(
	readBack: (id: Id) => Promise<boolean>,
	options: { attempts?: number; delayMs?: number } = {}
): IReadBackRetry<Id> => {
	const attempts = options.attempts ?? 4;
	const delayMs = options.delayMs ?? 1000;

	const timers = new Map<Id, ReturnType<typeof setTimeout>>();

	const attempt = async (id: Id, made: number): Promise<void> => {
		let settled = false;

		try {
			settled = await readBack(id);
		} catch {
			settled = false;
		}

		if (settled || made + 1 >= attempts) {
			return;
		}

		timers.set(
			id,
			setTimeout(() => {
				timers.delete(id);

				void attempt(id, made + 1);
			}, delayMs * 2 ** made)
		);
	};

	return {
		confirm: async (ids: Iterable<Id>): Promise<void> => {
			await Promise.all(
				uniqueIds(ids).map((id) => {
					const timer = timers.get(id);

					if (timer !== undefined) {
						clearTimeout(timer);
						timers.delete(id);
					}

					return attempt(id, 0);
				})
			);
		},
		pending: (id: Id): boolean => timers.has(id),
	};
};
