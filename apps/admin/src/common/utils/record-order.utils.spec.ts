import { describe, expect, it } from 'vitest';

import { createRecordLocks, createRecordOrder } from './record-order.utils';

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
});
