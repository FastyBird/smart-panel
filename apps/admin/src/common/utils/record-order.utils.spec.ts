import { afterEach, describe, expect, it, vi } from 'vitest';

import {
	createListReadBack,
	createReadBackRetry,
	createReadPacer,
	createRecordLocks,
	createRecordOrder,
	createWriteRequest,
	retryAfterSeconds,
	uniqueIds,
} from './record-order.utils';

describe('createRecordOrder', () => {
	it('applies a read only when nothing touched the record after it was sent', () => {
		const order = createRecordOrder();

		const older = order.mark();
		const newer = order.mark();

		order.write('a');

		expect(order.read('a', newer)).toBe(false);

		const fresh = order.mark();

		expect(order.read('a', fresh)).toBe(true);
		// The applied read marks the record, so an older one changes nothing afterwards
		expect(order.read('a', older)).toBe(false);
	});

	it('refuses reads while a write is pending and orders them before it once it settles', () => {
		const order = createRecordOrder();

		const mark = order.begin('a');
		const during = order.mark();

		expect(order.read('a', during)).toBe(false);

		order.settle('a');

		expect(order.read('a', during)).toBe(false);
		expect(order.read('a', order.mark())).toBe(true);
		expect(order.result('a', mark)).toBe(false);
	});

	it('keeps a newer overlapping write result valid when an older write settles first', () => {
		const order = createRecordOrder();

		order.begin('a');

		const readDuringOlder = order.mark();
		const newer = order.begin('a');
		const readDuringNewer = order.mark();

		// The older request fails and settles while the newer one is still on its way
		order.settle('a');

		expect(order.read('a', readDuringOlder)).toBe(false);
		// Its settlement is not a newer change for the request that began after it
		expect(order.result('a', newer)).toBe(true);

		order.settle('a');

		// Reads sent while either request was pending stay older than both
		expect(order.read('a', readDuringOlder)).toBe(false);
		expect(order.read('a', readDuringNewer)).toBe(false);
		expect(order.newer('a', readDuringNewer)).toBe(true);
		expect(order.read('a', order.mark())).toBe(true);
	});

	it('refuses a read sent before a collection read for a record the collection did not have', () => {
		const order = createRecordOrder();

		const detail = order.mark();
		const list = order.mark();

		order.collection(list, ['b']);

		// Never cached, so nothing touched it: only the collection says it is gone
		expect(order.read('a', detail)).toBe(false);
		expect(order.read('b', detail)).toBe(true);
		// An older collection landing afterwards does not replace the newer one
		order.collection(detail, ['a', 'b']);
		expect(order.read('a', detail)).toBe(false);
		// A read sent after the collection is not affected
		expect(order.read('a', order.mark())).toBe(true);
	});

	it('applies a write request result unless something touched the record after it was sent', () => {
		const order = createRecordOrder();

		const first = order.begin('a');

		expect(order.result('a', first)).toBe(true);

		order.settle('a');

		const second = order.begin('a');

		order.write('a');

		expect(order.result('a', second)).toBe(false);

		order.settle('a');
	});

	it('reports a deletion made after a mark until something writes the record again', () => {
		const order = createRecordOrder();

		const mark = order.begin('a');

		expect(order.removedSince('a', mark)).toBe(false);

		order.remove('a');

		expect(order.removedSince('a', mark)).toBe(true);

		order.settle('a');

		expect(order.removedSince('a', mark)).toBe(true);

		order.write('a');

		expect(order.removedSince('a', mark)).toBe(false);
	});

	it('does not report a deletion made before a mark when a write request starts after it', () => {
		const order = createRecordOrder();

		order.remove('a');

		const mark = order.mark();

		order.begin('a');

		expect(order.removedSince('a', mark)).toBe(false);

		order.settle('a');

		expect(order.removedSince('a', mark)).toBe(false);
	});

	it('begins a record named twice in a bulk write only once, so one settle ends it', () => {
		const order = createRecordOrder();

		const marks = order.beginAll(['a', 'b', 'a']);

		expect([...marks.keys()]).toEqual(['a', 'b']);
		expect(order.pending('a')).toBe(true);

		for (const id of marks.keys()) {
			order.settle(id);
		}

		expect(order.pending('a')).toBe(false);
		expect(order.pending('b')).toBe(false);
	});
});

describe('createRecordOrder omittedSince', () => {
	it('reports a record a newer whole-collection read did not have, until something writes it again', () => {
		const order = createRecordOrder();

		const mark = order.begin('a');

		order.collection(order.mark(), ['b']);

		expect(order.omittedSince('a', mark)).toBe(true);
		expect(order.omittedSince('b', mark)).toBe(false);

		order.write('a');

		expect(order.omittedSince('a', mark)).toBe(false);
		// Still worth reading back: the list may tell of a deletion newer than that write
		expect(order.missingSince('a', mark)).toBe(true);

		order.collection(order.mark(), ['a']);

		expect(order.missingSince('a', mark)).toBe(false);
	});

	it('does not report a record an older collection read did not have', () => {
		const order = createRecordOrder();

		const listMark = order.mark();
		const mark = order.begin('a');

		order.collection(listMark, []);

		expect(order.omittedSince('a', mark)).toBe(false);
	});
});

describe('uniqueIds', () => {
	it('keeps the first occurrence of every ID in order', () => {
		expect(uniqueIds(['b', 'a', 'b', 'c', 'a'])).toEqual(['b', 'a', 'c']);
	});
});

describe('createRecordLocks', () => {
	it('is exclusive and freed only by the operation that holds it', () => {
		const locks = createRecordLocks();

		const token = locks.acquire('a');

		expect(token).not.toBeNull();
		expect(locks.acquire('a')).toBeNull();
		expect(locks.release('a', Symbol('a'))).toBe(false);
		expect(locks.held('a')).toBe(true);
		expect(locks.release('a', token as symbol)).toBe(true);
		expect(locks.held('a')).toBe(false);
	});

	it('tells which kind of operation holds the lock', () => {
		const locks = createRecordLocks<string, 'create' | 'remove'>();

		expect(locks.holder('a')).toBeNull();

		const token = locks.acquire('a', 'create') as symbol;

		expect(locks.acquire('a', 'remove')).toBeNull();
		expect(locks.holder('a')).toBe('create');

		locks.release('a', token);

		expect(locks.holder('a')).toBeNull();
	});

	it('locks a record named twice in a bulk operation once, so releasing its token frees it', () => {
		const locks = createRecordLocks();

		const tokens = locks.acquireAll(['a', 'b', 'a'], 'remove');

		expect(tokens).not.toBeNull();
		expect([...(tokens as Map<string, symbol>).keys()]).toEqual(['a', 'b']);

		for (const [id, token] of tokens as Map<string, symbol>) {
			locks.release(id, token);
		}

		expect(locks.held('a')).toBe(false);
		expect(locks.held('b')).toBe(false);
	});

	it('takes none of the bulk locks when another operation holds one', () => {
		const locks = createRecordLocks();

		locks.acquire('b');

		expect(locks.acquireAll(['a', 'b'])).toBeNull();
		expect(locks.held('a')).toBe(false);
	});
});

describe('createReadBackRetry', () => {
	afterEach(() => {
		vi.useRealTimers();
	});

	it('keeps a failed read-back pending and retries it until it settles', async () => {
		vi.useFakeTimers();

		const readBack = vi.fn<(id: string) => Promise<boolean>>().mockResolvedValueOnce(false).mockRejectedValueOnce(new Error('503')).mockResolvedValue(true);
		const retry = createReadBackRetry(readBack, { attempts: 4, delayMs: 100 });

		await retry.confirm(['a', 'a']);

		expect(readBack).toHaveBeenCalledTimes(1);
		expect(retry.pending('a')).toBe(true);

		await vi.advanceTimersByTimeAsync(100);

		expect(readBack).toHaveBeenCalledTimes(2);
		expect(retry.pending('a')).toBe(true);

		await vi.advanceTimersByTimeAsync(200);

		expect(readBack).toHaveBeenCalledTimes(3);
		expect(retry.pending('a')).toBe(false);
	});

	it('gives up after the bounded number of reads', async () => {
		vi.useFakeTimers();

		const readBack = vi.fn<(id: string) => Promise<boolean>>().mockResolvedValue(false);
		const retry = createReadBackRetry(readBack, { attempts: 2, delayMs: 100 });

		await retry.confirm(['a']);
		await vi.advanceTimersByTimeAsync(10_000);

		expect(readBack).toHaveBeenCalledTimes(2);
		expect(retry.pending('a')).toBe(false);
	});

	it('leaves one retry chain when a record is confirmed again while its read is on its way', async () => {
		vi.useFakeTimers();

		const answers: ((settled: boolean) => void)[] = [];
		const readBack = vi.fn<(id: string) => Promise<boolean>>(() => new Promise((resolve) => answers.push(resolve)));
		const retry = createReadBackRetry(readBack, { attempts: 4, delayMs: 100 });

		const first = retry.confirm(['a']);
		const second = retry.confirm(['a']);

		// Both reads fail: only the newer chain schedules a retry, whichever of them fails last
		answers[1](false);
		await second;

		expect(retry.pending('a')).toBe(true);

		answers[0](false);
		await first;

		await vi.advanceTimersByTimeAsync(100);

		expect(readBack).toHaveBeenCalledTimes(3);
		expect(retry.pending('a')).toBe(false);

		// Settled by the newer chain: nothing is left of the replaced one
		answers[2](true);
		await vi.advanceTimersByTimeAsync(10_000);

		expect(readBack).toHaveBeenCalledTimes(3);
		expect(retry.pending('a')).toBe(false);
	});

	it('cancels a scheduled retry when the record is confirmed again and settles', async () => {
		vi.useFakeTimers();

		const readBack = vi.fn<(id: string) => Promise<boolean>>().mockResolvedValueOnce(false).mockResolvedValue(true);
		const retry = createReadBackRetry(readBack, { attempts: 4, delayMs: 100 });

		await expect(retry.confirm(['a'])).resolves.toBe(false);
		await expect(retry.confirm(['a'])).resolves.toBe(true);
		await vi.advanceTimersByTimeAsync(10_000);

		expect(readBack).toHaveBeenCalledTimes(2);
	});

	it('settles a record that is no longer needed without reading it again', async () => {
		vi.useFakeTimers();

		let needed = true;

		const readBack = vi.fn<(id: string) => Promise<boolean>>().mockResolvedValue(false);
		const retry = createReadBackRetry(readBack, { attempts: 4, delayMs: 100, needed: () => needed });

		await retry.confirm(['a']);

		expect(retry.pending('a')).toBe(true);

		needed = false;

		await vi.advanceTimersByTimeAsync(10_000);

		expect(readBack).toHaveBeenCalledTimes(1);
		expect(retry.pending('a')).toBe(false);
	});
});

describe('createReadBackRetry with a rule of its own', () => {
	afterEach(() => {
		vi.useRealTimers();
	});

	it('keeps retrying by the rule the records were confirmed with', async () => {
		vi.useFakeTimers();

		const readBack = vi.fn<(id: string) => Promise<boolean>>().mockResolvedValueOnce(false).mockResolvedValueOnce(false).mockResolvedValue(true);
		const retry = createReadBackRetry(readBack, { attempts: 4, delayMs: 100, needed: () => false });

		await expect(retry.confirm(['a'], () => true)).resolves.toBe(false);
		await vi.advanceTimersByTimeAsync(10_000);

		expect(readBack).toHaveBeenCalledTimes(3);
	});
});

describe('createWriteRequest', () => {
	it('leaves a request that was never sent resolved', () => {
		expect(createWriteRequest().unresolved()).toBe(false);
	});

	it('is unresolved when the request gets no response', async () => {
		const request = createWriteRequest();

		await expect(request.send(Promise.reject(new TypeError('Failed to fetch')))).rejects.toThrow('Failed to fetch');

		expect(request.unresolved()).toBe(true);
	});

	it.each([
		[200, true],
		[404, true],
		[500, true],
		[503, true],
		[400, false],
		[403, false],
		[422, false],
		[429, false],
	])('tells from a %i whether the outcome is unknown: %s', async (status, unresolved) => {
		const request = createWriteRequest();

		await request.send(Promise.resolve({ response: { status } }));

		expect(request.unresolved()).toBe(unresolved);
	});
});

describe('createListReadBack', () => {
	afterEach(() => {
		vi.useRealTimers();
	});

	it('reads the list once for all records and only the ones it refused on their own', async () => {
		const readOne = vi.fn<(id: string) => Promise<boolean>>().mockResolvedValue(true);
		const readList = vi.fn<() => Promise<Set<string> | null>>().mockResolvedValue(new Set(['b', 'gone']));
		const readBack = createListReadBack(readList, createReadBackRetry(readOne), { needed: (id) => id !== 'gone' });

		await readBack.confirm(['a', 'b', 'gone']);

		expect(readList).toHaveBeenCalledTimes(1);
		expect(readOne.mock.calls).toEqual([['b']]);
	});

	it('retries a list that does not load, up to the bounded number of reads', async () => {
		vi.useFakeTimers();

		const readOne = vi.fn<(id: string) => Promise<boolean>>().mockResolvedValue(true);
		const readList = vi.fn<() => Promise<Set<string> | null>>().mockRejectedValue(new Error('503'));
		const readBack = createListReadBack(readList, createReadBackRetry(readOne), { attempts: 3, delayMs: 100 });

		await expect(readBack.confirm(['a'])).resolves.toBe(false);

		expect(readOne).not.toHaveBeenCalled();

		await vi.advanceTimersByTimeAsync(10_000);

		expect(readList).toHaveBeenCalledTimes(3);
	});

	it('reads the records on their own, paced, once every list read failed', async () => {
		vi.useFakeTimers();

		const readOne = vi.fn<(id: string) => Promise<boolean>>().mockResolvedValue(true);
		const readList = vi.fn<() => Promise<Set<string> | null>>().mockRejectedValue(new Error('503'));
		const readBack = createListReadBack(readList, createReadBackRetry(readOne), {
			attempts: 2,
			delayMs: 100,
			paceMs: 1000,
			needed: (id) => id !== 'gone',
		});

		await readBack.confirm(['a', 'gone', 'b']);

		// The second list read fails too: the first record is read at once, the next one after the pause
		await vi.advanceTimersByTimeAsync(100);

		expect(readList).toHaveBeenCalledTimes(2);
		expect(readOne.mock.calls).toEqual([['a']]);

		await vi.advanceTimersByTimeAsync(999);

		expect(readOne.mock.calls).toEqual([['a']]);

		await vi.advanceTimersByTimeAsync(1);

		expect(readOne.mock.calls).toEqual([['a'], ['b']]);
	});

	it('paces the reads of records the list refused', async () => {
		vi.useFakeTimers();

		const readOne = vi.fn<(id: string) => Promise<boolean>>().mockResolvedValue(true);
		const readList = vi.fn<() => Promise<Set<string> | null>>().mockResolvedValue(new Set(['a', 'b', 'c']));
		const readBack = createListReadBack(readList, createReadBackRetry(readOne), { paceMs: 1000 });

		const confirmed = readBack.confirm(['a', 'b', 'c']);

		await vi.advanceTimersByTimeAsync(0);

		expect(readOne.mock.calls).toEqual([['a']]);

		await vi.advanceTimersByTimeAsync(1000);

		expect(readOne.mock.calls).toEqual([['a'], ['b']]);

		await vi.advanceTimersByTimeAsync(1000);

		await expect(confirmed).resolves.toBe(true);
		expect(readOne.mock.calls).toEqual([['a'], ['b'], ['c']]);
	});

	it('keeps a newer confirmation of a record waiting when an older list read finishes', async () => {
		vi.useFakeTimers();

		const lists: { resolve: (refused: Set<string>) => void; reject: (reason: Error) => void }[] = [];
		const readList = vi.fn(() => new Promise<Set<string>>((resolve, reject) => lists.push({ resolve, reject })));
		const readBack = createListReadBack(readList, createReadBackRetry(() => Promise.resolve(true)), { attempts: 3, delayMs: 100 });

		const older = readBack.confirm(['a']);
		const newer = readBack.confirm(['a']);

		lists[0]!.resolve(new Set());
		await older;

		lists[1]!.reject(new Error('503'));
		await expect(newer).resolves.toBe(false);

		await vi.advanceTimersByTimeAsync(100);

		expect(readList).toHaveBeenCalledTimes(3);

		// The newer confirmation's own read settles it
		lists[2]!.resolve(new Set());
		await vi.advanceTimersByTimeAsync(10_000);

		expect(readList).toHaveBeenCalledTimes(3);
	});

	it('reads every record on its own when the list cannot be read', async () => {
		const readOne = vi.fn<(id: string) => Promise<boolean>>().mockResolvedValue(true);
		const readBack = createListReadBack(() => Promise.resolve(null), createReadBackRetry(readOne), { paceMs: 0 });

		await readBack.confirm(['a', 'b']);

		expect(readOne.mock.calls).toEqual([['a'], ['b']]);
	});

	it('resolves false while the own read-back of a refused record has not settled it, without reading the list again', async () => {
		vi.useFakeTimers();

		const readOne = vi.fn<(id: string) => Promise<boolean>>().mockResolvedValueOnce(false).mockResolvedValue(true);
		const readList = vi.fn<() => Promise<Set<string> | null>>().mockResolvedValue(new Set(['a']));
		const readBack = createListReadBack(readList, createReadBackRetry(readOne, { delayMs: 100 }));

		await expect(readBack.confirm(['a', 'b'])).resolves.toBe(false);

		await vi.advanceTimersByTimeAsync(10_000);

		// The record's own chain went on
		expect(readOne.mock.calls).toEqual([['a'], ['a']]);
		expect(readList).toHaveBeenCalledTimes(1);

		await expect(readBack.confirm(['a', 'b'])).resolves.toBe(true);
	});

	it('reads nothing when there is nothing to confirm', async () => {
		const readList = vi.fn<() => Promise<Set<string> | null>>().mockResolvedValue(new Set());

		await expect(createListReadBack(readList, createReadBackRetry(() => Promise.resolve(true))).confirm([])).resolves.toBe(true);

		expect(readList).not.toHaveBeenCalled();
	});
});

describe('detail read pacing and throttling', () => {
	afterEach(() => {
		vi.useRealTimers();
	});

	const throttled = (retryAfterSeconds: number | null = null): Error & { code: number; retryAfterSeconds: number | null } =>
		Object.assign(new Error('Too Many Requests'), { code: 429, retryAfterSeconds });

	it('queues the retry of a failed record read with the other paced reads', async () => {
		vi.useFakeTimers();

		const readOne = vi.fn<(id: string) => Promise<boolean>>().mockRejectedValueOnce(new Error('503')).mockResolvedValue(true);
		const readList = vi.fn<() => Promise<Set<string> | null>>().mockResolvedValue(new Set(['a', 'b']));
		const pacer = createReadPacer(2000);
		const readBack = createListReadBack(readList, createReadBackRetry(readOne, { pacer }), { pacer });

		void readBack.confirm(['a', 'b']);

		await vi.advanceTimersByTimeAsync(0);

		expect(readOne.mock.calls).toEqual([['a']]);

		// The retry of 'a' is due, but 'b' was queued first, two seconds after 'a'
		await vi.advanceTimersByTimeAsync(1999);

		expect(readOne.mock.calls).toEqual([['a']]);

		await vi.advanceTimersByTimeAsync(1);

		expect(readOne.mock.calls).toEqual([['a'], ['b']]);

		// Two seconds after 'b', never two reads in one pause
		await vi.advanceTimersByTimeAsync(1999);

		expect(readOne.mock.calls).toEqual([['a'], ['b']]);

		await vi.advanceTimersByTimeAsync(1);

		expect(readOne.mock.calls).toEqual([['a'], ['b'], ['a']]);
	});

	it('retries a throttled read no sooner than its Retry-After, and holds the queued reads as long', async () => {
		vi.useFakeTimers();

		const readOne = vi.fn<(id: string) => Promise<boolean>>().mockRejectedValueOnce(throttled(30)).mockResolvedValue(true);
		const readList = vi.fn<() => Promise<Set<string> | null>>().mockResolvedValue(new Set(['a', 'b']));
		const pacer = createReadPacer(2000);
		const records = createReadBackRetry(readOne, { pacer });
		const readBack = createListReadBack(readList, records, { pacer });

		void readBack.confirm(['a', 'b']);

		await vi.advanceTimersByTimeAsync(29_999);

		// Neither the retry of 'a' nor the read of 'b' within the wait the server asked for
		expect(readOne.mock.calls).toEqual([['a']]);
		expect(records.pending('a')).toBe(true);

		await vi.advanceTimersByTimeAsync(1);

		expect(readOne.mock.calls).toEqual([['a'], ['b']]);

		await vi.advanceTimersByTimeAsync(2000);

		expect(readOne.mock.calls).toEqual([['a'], ['b'], ['a']]);
		expect(records.pending('a')).toBe(false);
	});

	it('does not run out of retries inside the throttling window', async () => {
		vi.useFakeTimers();

		const readOne = vi.fn<(id: string) => Promise<boolean>>().mockRejectedValue(throttled(20));
		const exhausted = vi.fn();
		const records = createReadBackRetry(readOne, { exhausted, pacer: createReadPacer(2000) });

		await records.confirm(['a']);

		await vi.advanceTimersByTimeAsync(59_999);

		expect(readOne).toHaveBeenCalledTimes(3);
		expect(exhausted).not.toHaveBeenCalled();

		await vi.advanceTimersByTimeAsync(1);

		expect(readOne).toHaveBeenCalledTimes(4);
		expect(exhausted).toHaveBeenCalledWith('a');
	});

	it('waits the whole limit window for a 429 without a usable Retry-After', async () => {
		vi.useFakeTimers();

		const readOne = vi.fn<(id: string) => Promise<boolean>>().mockRejectedValueOnce(throttled()).mockResolvedValue(true);
		const records = createReadBackRetry(readOne);

		await records.confirm(['a']);

		await vi.advanceTimersByTimeAsync(59_999);

		expect(readOne).toHaveBeenCalledTimes(1);

		await vi.advanceTimersByTimeAsync(1);

		expect(readOne).toHaveBeenCalledTimes(2);
		expect(records.pending('a')).toBe(false);
	});

	it('honours a Retry-After longer than the limit window in full, for the retry and the queued reads', async () => {
		vi.useFakeTimers();

		const readOne = vi.fn<(id: string) => Promise<boolean>>().mockRejectedValueOnce(throttled(240)).mockResolvedValue(true);
		const pacer = createReadPacer(2000);
		const records = createReadBackRetry(readOne, { pacer });

		await records.confirm(['a']);

		void records.confirm(['b']);

		await vi.advanceTimersByTimeAsync(239_999);

		expect(readOne.mock.calls).toEqual([['a']]);

		await vi.advanceTimersByTimeAsync(1);

		expect(readOne.mock.calls).toEqual([['a'], ['b']]);

		await vi.advanceTimersByTimeAsync(2000);

		expect(readOne.mock.calls).toEqual([['a'], ['b'], ['a']]);
		expect(records.pending('a')).toBe(false);
	});

	it('gives a record up when the backend asks to wait longer than five minutes, and still holds the queue as long', async () => {
		vi.useFakeTimers();

		const readOne = vi.fn<(id: string) => Promise<boolean>>().mockRejectedValueOnce(throttled(600)).mockResolvedValue(true);
		const exhausted = vi.fn();
		const pacer = createReadPacer(2000);
		const records = createReadBackRetry(readOne, { exhausted, pacer });

		await expect(records.confirm(['a'])).resolves.toBe(false);

		expect(exhausted).toHaveBeenCalledWith('a');
		expect(records.pending('a')).toBe(false);

		void records.confirm(['b']);

		await vi.advanceTimersByTimeAsync(599_999);

		expect(readOne.mock.calls).toEqual([['a']]);

		await vi.advanceTimersByTimeAsync(1);

		expect(readOne.mock.calls).toEqual([['a'], ['b']]);

		await vi.advanceTimersByTimeAsync(600_000);

		// 'a' is never read again: a retry could not go sooner than the server allows
		expect(readOne.mock.calls).toEqual([['a'], ['b']]);
	});

	it('sends the first read of an idle pacer at once', async () => {
		vi.useFakeTimers();

		const readOne = vi.fn<(id: string) => Promise<boolean>>().mockResolvedValue(true);
		const records = createReadBackRetry(readOne, { pacer: createReadPacer(2000) });

		await expect(records.confirm(['a'])).resolves.toBe(true);

		expect(readOne.mock.calls).toEqual([['a']]);
	});

	it('queues the first read of a confirmation with the other paced reads, and holds it while throttled', async () => {
		vi.useFakeTimers();

		const readOne = vi.fn<(id: string) => Promise<boolean>>().mockRejectedValueOnce(throttled(30)).mockResolvedValue(true);
		const pacer = createReadPacer(2000);
		const records = createReadBackRetry(readOne, { pacer });

		await records.confirm(['a']);

		// An edit made while the queue is held: its read-back waits for the hold like every other read
		let settled: boolean | null = null;

		void records.confirm(['b']).then((result) => {
			settled = result;
		});

		await vi.advanceTimersByTimeAsync(29_999);

		expect(readOne.mock.calls).toEqual([['a']]);
		expect(settled).toBeNull();

		await vi.advanceTimersByTimeAsync(1);

		expect(readOne.mock.calls).toEqual([['a'], ['b']]);
		expect(settled).toBe(true);

		// The retry of 'a' follows a pause later, never alongside 'b'
		await vi.advanceTimersByTimeAsync(1999);

		expect(readOne.mock.calls).toEqual([['a'], ['b']]);

		await vi.advanceTimersByTimeAsync(1);

		expect(readOne.mock.calls).toEqual([['a'], ['b'], ['a']]);
	});

	it('drops a queued retry whose record a newer confirmation took over', async () => {
		vi.useFakeTimers();

		const pacer = createReadPacer(2000);
		const readOne = vi.fn<(id: string) => Promise<boolean>>().mockRejectedValueOnce(new Error('503')).mockResolvedValue(true);
		const records = createReadBackRetry(readOne, { pacer });

		await records.confirm(['a']);

		// Something else keeps the queue busy past the retry's due time
		void pacer.queue(() => Promise.resolve(true));

		await vi.advanceTimersByTimeAsync(1000);

		expect(records.pending('a')).toBe(true);

		void records.confirm(['a']);

		expect(records.pending('a')).toBe(false);

		await vi.advanceTimersByTimeAsync(10_000);

		expect(readOne).toHaveBeenCalledTimes(2);
	});

	it('skips a queued first read a newer confirmation replaced, and answers with the newer one', async () => {
		vi.useFakeTimers();

		const pacer = createReadPacer(2000);
		const readOne = vi.fn<(id: string) => Promise<boolean>>().mockResolvedValue(true);
		const records = createReadBackRetry(readOne, { pacer });

		// Something else keeps the queue busy, so both confirmations wait in it
		void pacer.queue(() => Promise.resolve(true));

		const first = records.confirm(['a']);
		const second = records.confirm(['a']);

		await vi.advanceTimersByTimeAsync(10_000);

		await expect(first).resolves.toBe(true);
		await expect(second).resolves.toBe(true);

		// Only the newer confirmation's read is sent, with no pause spent on the replaced one
		expect(readOne).toHaveBeenCalledTimes(1);
	});

	it('answers a replaced first read with the read of the last confirmation that replaced it', async () => {
		vi.useFakeTimers();

		const pacer = createReadPacer(2000);
		const readOne = vi.fn<(id: string) => Promise<boolean>>().mockResolvedValue(true);
		const records = createReadBackRetry(readOne, { pacer });

		let releaseOther: (sent: boolean) => void = () => undefined;

		void pacer.queue(() => Promise.resolve(true));

		const first = records.confirm(['a']);

		// Another read keeps the second confirmation queued after the first one was skipped
		void pacer.queue(() => new Promise<boolean>((resolve) => (releaseOther = resolve)));

		const second = records.confirm(['a']);

		await vi.advanceTimersByTimeAsync(2000);

		// The first was skipped and follows the second, which a third now replaces while it is still queued
		const third = records.confirm(['a']);

		releaseOther(true);

		await vi.advanceTimersByTimeAsync(10_000);

		await expect(first).resolves.toBe(true);
		await expect(second).resolves.toBe(true);
		await expect(third).resolves.toBe(true);

		expect(readOne).toHaveBeenCalledTimes(1);
	});

	it('answers a queued first read an in-turn read replaced with the outcome of that read', async () => {
		vi.useFakeTimers();

		const pacer = createReadPacer(2000);
		const readOne = vi.fn<(id: string) => Promise<boolean>>().mockResolvedValue(true);
		const records = createReadBackRetry(readOne, { pacer });

		let inTurn: () => void = () => undefined;

		// A bulk fallback holds the pacer's turn when an edit asks for the same record
		void pacer.queue(async () => {
			await new Promise<void>((resolve) => (inTurn = resolve));
			await records.confirm(['a'], undefined, true);

			return true;
		});

		await vi.advanceTimersByTimeAsync(0);

		const queued = records.confirm(['a']);

		inTurn();

		await vi.advanceTimersByTimeAsync(10_000);

		await expect(queued).resolves.toBe(true);
		expect(readOne).toHaveBeenCalledTimes(1);
	});

	it('waits out a hold longer than a timer can wait in steps', async () => {
		vi.useFakeTimers();

		const pacer = createReadPacer(2000);
		const read = vi.fn<() => Promise<boolean>>().mockResolvedValue(true);

		pacer.hold(30 * 24 * 60 * 60 * 1000);

		void pacer.queue(read);

		const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');

		await vi.advanceTimersByTimeAsync(10_000);

		// One long wait, not a timer firing over and over
		expect(setTimeoutSpy.mock.calls.length).toBeLessThanOrEqual(1);
		expect(read).not.toHaveBeenCalled();

		await vi.advanceTimersByTimeAsync(30 * 24 * 60 * 60 * 1000);

		expect(read).toHaveBeenCalledTimes(1);

		setTimeoutSpy.mockRestore();
	});

	it('reads the Retry-After of a 429 response only', () => {
		const response = (status: number, value?: string): { status: number; headers: Headers } => ({
			status,
			headers: new Headers(typeof value === 'undefined' ? {} : { 'Retry-After': value }),
		});

		expect(retryAfterSeconds(response(429, '42'))).toBe(42);
		expect(retryAfterSeconds(response(429, ' 7 '))).toBe(7);
		expect(retryAfterSeconds(response(429))).toBeNull();
		expect(retryAfterSeconds(response(429, 'soon'))).toBeNull();
		expect(retryAfterSeconds(response(503, '42'))).toBeNull();
		expect(retryAfterSeconds({ status: 429 })).toBeNull();
		expect(retryAfterSeconds(null)).toBeNull();
		expect(retryAfterSeconds(response(429, new Date(Date.now() + 10_000).toUTCString()))).toBeGreaterThanOrEqual(9);
	});
});
