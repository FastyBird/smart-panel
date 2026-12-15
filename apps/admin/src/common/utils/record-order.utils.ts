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
	 * Whether the newest applied read of the whole collection started after `mark` and did not have the record, whatever
	 * touched the record since. The list may tell of a deletion newer than an event that arrived while it was on its
	 * way, so this does not say the record is gone, only that it is worth reading back
	 */
	missingSince: (id: Id, mark: number) => boolean;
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
		missingSince: missingFromCollection,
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
 * Paces the detail reads of one store: they go one at a time, `paceMs` apart (2 s by default), so many of them stay
 * within the backend's limit of 30 requests a minute. A read the backend throttled anyway holds the reads not yet
 * started for as long as it asked.
 */
export interface IReadPacer {
	/**
	 * Runs `read` once the reads queued before it are done and the pause after the last one sent, and any hold, have
	 * passed. `read` resolves whether it sent a request: one that did not leaves no pause behind
	 */
	queue: (read: () => Promise<boolean>) => Promise<void>;
	/** Holds the reads not yet started for at least `ms`: the backend throttled one and asked to wait */
	hold: (ms: number) => void;
}

// The longest delay a timer can wait for
const MAX_TIMER_DELAY_MS = 2_147_483_647;

export const createReadPacer = (paceMs: number = 2000): IReadPacer => {
	const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

	// The end of the last read queued, with the pause after it
	let tail: Promise<unknown> = Promise.resolve();

	let heldUntil = 0;

	return {
		queue: (read: () => Promise<boolean>): Promise<void> => {
			const run = tail.then(async () => {
				// A hold may grow while this read waits for it
				while (Date.now() < heldUntil) {
					// A timer cannot wait longer than this: a longer delay fires almost at once
					await wait(Math.min(heldUntil - Date.now(), MAX_TIMER_DELAY_MS));
				}

				return read();
			});

			tail = run.then(
				(sent) => (sent ? wait(paceMs) : undefined),
				() => undefined
			);

			return run.then(
				() => undefined,
				() => undefined
			);
		},
		hold: (ms: number): void => {
			heldUntil = Math.max(heldUntil, Date.now() + ms);
		},
	};
};

// The wait for a 429 without a usable Retry-After: the backend's rate limit window
const DEFAULT_RETRY_AFTER_MS = 60_000;

// The longest Retry-After a read-back waits out. A record throttled for longer is given up: it is not read again sooner
// than the server allows, and a retry that far off would no longer follow the write it confirms
const MAX_RETRY_AFTER_MS = 300_000;

// How long a read that failed with `error` must wait before the next one, or null when the backend did not throttle
// it. A store's API exception carries the status as `code` and, on a 429, the Retry-After as `retryAfterSeconds`.
// The whole Retry-After is returned, never shortened
const throttledFor = (error: unknown): number | null => {
	if (typeof error !== 'object' || error === null) {
		return null;
	}

	const { code, status, retryAfterSeconds } = error as { code?: unknown; status?: unknown; retryAfterSeconds?: unknown };

	if (code !== 429 && status !== 429) {
		return null;
	}

	return typeof retryAfterSeconds === 'number' && Number.isFinite(retryAfterSeconds) && retryAfterSeconds >= 0
		? retryAfterSeconds * 1000
		: DEFAULT_RETRY_AFTER_MS;
};

/**
 * The seconds a 429 response's Retry-After asks to wait: delay-seconds or an HTTP-date. Null for any other response,
 * or when the header is missing or unreadable
 */
export const retryAfterSeconds = (response?: { status: number; headers?: Headers } | null): number | null => {
	if (response?.status !== 429) {
		return null;
	}

	const value = response.headers?.get('Retry-After')?.trim() ?? '';

	if (/^[0-9]+$/.test(value)) {
		return Number(value);
	}

	const date = value === '' ? Number.NaN : Date.parse(value);

	return Number.isNaN(date) ? null : Math.max(0, Math.ceil((date - Date.now()) / 1000));
};

/**
 * Reads back records whose cached state a write left unresolved: the server confirmed a create, an edit or a deletion
 * whose result an event made during the request blocked, or a failed write's outcome is unknown. The first read of each
 * record is awaited. When it does not settle the record it stays pending and is read again later, with a doubling
 * delay, up to `attempts` reads in all, so one lost read-back does not keep a stale or deleted record cached.
 *
 * `readBack` resolves true only when its response was applied. A read that failed (a 5xx, a lost connection) and a
 * response refused for something that touched the record during the read (an event, which may itself be older than
 * the confirmed write) both leave the record unsettled. `needed` says whether the record is still worth reading: once
 * it is not - a 404 or a deletion event dropped it - it is settled whatever the read said.
 *
 * A read the backend throttled (it threw an error with `code` 429, and `retryAfterSeconds` when the response said how
 * long to wait, a minute when it did not) is sent again no sooner than it asked. When it asked for more than five
 * minutes the record is given up like one out of reads. With `pacer`, every read goes through the store's queue of
 * detail reads, the first one too (an idle queue sends it at once), and a throttled read holds them all for as long
 * as the backend asked.
 *
 * Asking again for a record replaces its chain: a scheduled retry is cancelled, and a read still on its way schedules
 * none, so a record never has more than one chain. `exhausted` is called for a record whose chain ran out of reads
 * while the record still needed one.
 */
export interface IReadBackRetry<Id extends string = string> {
	/**
	 * Reads each record back now, or with `pacer` once its turn in the queue comes. Resolves whether the first read
	 * settled all of them. Pass `needed` to judge these records by another rule than the store's: a failed create is
	 * worth reading while nothing is cached for it. Pass `inTurn` when called from a read the pacer is running already:
	 * the first reads are then sent at once, as queueing them behind that read would never let them start
	 */
	confirm: (ids: Iterable<Id>, needed?: (id: Id) => boolean, inTurn?: boolean) => Promise<boolean>;
	/** Whether an unsettled read-back of the record waits for its retry */
	pending: (id: Id) => boolean;
}

/** One confirmation's reads of one record: the first read and its retries */
interface IReadBackChain {
	/** Whether the first read settled the record, or that of the chain that replaced this one before it did */
	outcome?: Promise<boolean>;
	/** The outcome of the chain that replaced this one, which follows its own replacement the same way */
	replacement?: Promise<boolean>;
}

export const createReadBackRetry = <Id extends string = string>(
	readBack: (id: Id) => Promise<boolean>,
	options: { attempts?: number; delayMs?: number; needed?: (id: Id) => boolean; exhausted?: (id: Id) => void; pacer?: IReadPacer } = {}
): IReadBackRetry<Id> => {
	const attempts = options.attempts ?? 4;
	const delayMs = options.delayMs ?? 1000;
	const neededByDefault = options.needed ?? ((): boolean => true);

	const timers = new Map<Id, ReturnType<typeof setTimeout>>();

	// The chain each record is on. Only it may schedule a retry: a read of a replaced chain that fails late does not
	const chains = new Map<Id, IReadBackChain>();

	// The chain of each retry waiting in the pacer's queue
	const queued = new Map<Id, IReadBackChain>();

	// Whether the read settled the record, and how long the next one must wait when the backend throttled it
	const settles = async (id: Id, needed: (id: Id) => boolean): Promise<{ settled: boolean; throttled: number | null }> => {
		try {
			return { settled: (await readBack(id)) || !needed(id), throttled: null };
		} catch (e) {
			const throttled = throttledFor(e);

			if (throttled !== null) {
				options.pacer?.hold(throttled);
			}

			return { settled: !needed(id), throttled };
		}
	};

	const attempt = async (id: Id, made: number, chain: IReadBackChain, needed: (id: Id) => boolean): Promise<boolean> => {
		// Asked for, the first read is always sent; a retry only while the record still needs it
		const outcome = made > 0 && !needed(id) ? { settled: true, throttled: null } : await settles(id, needed);
		const settled = outcome.settled;

		if (chains.get(id) !== chain) {
			return settled;
		}

		// Throttled for longer than worth waiting: a retry may not go sooner, so the record is given up
		if (settled || made + 1 >= attempts || (outcome.throttled ?? 0) > MAX_RETRY_AFTER_MS) {
			chains.delete(id);

			if (!settled) {
				options.exhausted?.(id);
			}

			return settled;
		}

		const retry = (): void => {
			const pacer = options.pacer;

			if (typeof pacer === 'undefined') {
				void attempt(id, made + 1, chain, needed);

				return;
			}

			queued.set(id, chain);

			void pacer.queue(async () => {
				// Replaced meanwhile: the newer chain reads the record
				if (chains.get(id) !== chain) {
					return false;
				}

				queued.delete(id);

				const sent = needed(id);

				await attempt(id, made + 1, chain, needed);

				return sent;
			});
		};

		timers.set(
			id,
			setTimeout(
				() => {
					timers.delete(id);

					retry();
				},
				Math.max(delayMs * 2 ** made, outcome.throttled ?? 0)
			)
		);

		return false;
	};

	return {
		confirm: async (ids: Iterable<Id>, needed = neededByDefault, inTurn = false): Promise<boolean> => {
			const pacer = inTurn ? undefined : options.pacer;

			const outcomes = await Promise.all(
				uniqueIds(ids).map(async (id) => {
					clearTimeout(timers.get(id));
					timers.delete(id);
					queued.delete(id);

					const chain: IReadBackChain = {};
					const replaced = chains.get(id);

					chains.set(id, chain);

					if (typeof pacer === 'undefined') {
						chain.outcome = attempt(id, 0, chain, needed);
					} else {
						chain.outcome = (async (): Promise<boolean> => {
							let settled = false;

							await pacer.queue(async () => {
								// Replaced while queued: the newer chain reads the record, so this read is not sent
								if (chains.get(id) !== chain) {
									return false;
								}

								settled = await attempt(id, 0, chain, needed);

								return true;
							});

							return settled || (chain.replacement ?? false);
						})();
					}

					// A chain still on the record is unfinished: whoever waits for its first read gets this one's outcome
					if (typeof replaced !== 'undefined') {
						replaced.replacement = chain.outcome;
					}

					return chain.outcome;
				})
			);

			return outcomes.every((settled) => settled);
		},
		pending: (id: Id): boolean => timers.has(id) || (queued.has(id) && queued.get(id) === chains.get(id)),
	};
};

/**
 * Follows one write request, to tell after a failure whether the server certainly refused the write.
 *
 * Every store recovers from a failed create, edit, removal or bulk write the same way: it takes its optimistic change
 * back (unless something newer touched the record), and when `unresolved` it settles the write and reads the record
 * back, so the cache ends with what the server holds. The caller still gets the original error. A draft keeps
 * its data for the next try; a draft action is also read back, and a save found to have gone through succeeded.
 */
export interface IWriteRequest {
	/** Passes the request through and notes that it was sent and how it was answered */
	send: <Result extends { response?: { status: number } }>(request: Promise<Result>) => Promise<Result>;
	/**
	 * Whether the request was sent and its failure does not tell what the server holds now: no response (a lost
	 * connection), a server error, a success whose response could not be used, or a 404 (the record is gone elsewhere).
	 * Any other client error means the server refused the write, and an unsent request (invalid data) changed nothing
	 */
	unresolved: () => boolean;
}

export const createWriteRequest = (): IWriteRequest => {
	let sent = false;
	let status: number | null = null;

	return {
		send: async <Result extends { response?: { status: number } }>(request: Promise<Result>): Promise<Result> => {
			sent = true;

			const result = await request;

			status = result.response?.status ?? null;

			return result;
		},
		unresolved: (): boolean => sent && (status === null || status < 400 || status >= 500 || status === 404 || status === 408),
	};
};

/**
 * Reads the records of a bulk write back with one read of the whole collection, instead of one request each that the
 * backend would throttle. A list that does not load is read again later like any read-back; a record whose entry the
 * list could not apply (something touched it meanwhile) is handed to `records` and read back on its own. `confirm`
 * resolves true only when the list loaded and settled every record it was asked for, or their own reads did.
 *
 * `readList` sends a list request of its own and resolves with the records it could not apply, or with null when the
 * list loaded but could not be read, so every record is read back on its own. When the list never loads, the records
 * still waiting for it are read back on their own too.
 *
 * The reads of records on their own go through `pacer`, one at a time and `paceMs` apart (2 s by default), so many of
 * them stay within the backend's limit of 30 requests a minute. Give `records` the same pacer, so their retries after a
 * failed or throttled read queue with them.
 */
export const createListReadBack = <Id extends string = string>(
	readList: () => Promise<Set<Id> | null>,
	records: IReadBackRetry<Id>,
	options: { attempts?: number; delayMs?: number; paceMs?: number; pacer?: IReadPacer; needed?: (id: Id) => boolean } = {}
): Pick<IReadBackRetry<Id>, 'confirm'> => {
	const needed = options.needed ?? ((): boolean => true);
	const pacer = options.pacer ?? createReadPacer(options.paceMs);

	// The records waiting for a list read, each with its newest confirmation: an older read that finishes after a newer
	// confirmation asked for the same record leaves it waiting, so the newer one still reads the list until it loads
	const awaiting = new Map<Id, number>();

	// The records whose own read-back did not settle them. It retries on its own, so the list is not read again for them
	const unsettled = new Set<Id>();

	let confirmations = 0;

	// Reads the record on its own once the reads queued before it are done. A record no longer worth reading is skipped
	// without a pause
	const readOnItsOwn = (id: Id): Promise<void> =>
		pacer.queue(async () => {
			if (!needed(id)) {
				return false;
			}

			// This read holds the pacer's turn already
			if (!(await records.confirm([id], undefined, true))) {
				unsettled.add(id);
			}

			return true;
		});

	const list = createReadBackRetry<'list'>(
		async () => {
			const asked = [...awaiting];

			const refused = await readList();

			const settled = asked.filter(([id, confirmation]) => awaiting.get(id) === confirmation).map(([id]) => id);

			for (const id of settled) {
				awaiting.delete(id);
			}

			await Promise.all(settled.filter((id) => refused === null || refused.has(id)).map(readOnItsOwn));

			return true;
		},
		{
			attempts: options.attempts,
			delayMs: options.delayMs,
			needed: () => awaiting.size > 0,
			// Every list read failed: the records still waiting for one are read back on their own instead
			exhausted: () => {
				const left = [...awaiting.keys()];

				awaiting.clear();

				for (const id of left) {
					void readOnItsOwn(id);
				}
			},
		}
	);

	return {
		confirm: async (ids: Iterable<Id>): Promise<boolean> => {
			const asked = uniqueIds(ids);

			if (asked.length === 0) {
				return true;
			}

			confirmations++;

			for (const id of asked) {
				awaiting.set(id, confirmations);
				unsettled.delete(id);
			}

			const loaded = await list.confirm(['list']);

			return loaded && asked.every((id) => !unsettled.has(id));
		},
	};
};
