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
});
