import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { startProtectDeadline } from './protect.deadline';

describe('startProtectDeadline', (): void => {
	beforeEach((): void => {
		vi.useFakeTimers();
	});

	afterEach((): void => {
		vi.useRealTimers();
	});

	it('reports expiry when the deadline aborts', (): void => {
		const deadline = startProtectDeadline(1_000);

		vi.advanceTimersByTime(1_000);

		expect(deadline.signal.aborted).toBe(true);
		expect(deadline.expired()).toBe(true);
	});

	it('aborts when the parent signal aborts without reporting expiry', (): void => {
		const parent = new AbortController();
		const deadline = startProtectDeadline(1_000, parent.signal);

		parent.abort();

		expect(deadline.signal.aborted).toBe(true);
		expect(deadline.expired()).toBe(false);

		deadline.clear();
	});

	it('is aborted from the start when the parent already aborted', (): void => {
		const parent = new AbortController();

		parent.abort();

		const deadline = startProtectDeadline(1_000, parent.signal);

		expect(deadline.signal.aborted).toBe(true);
		expect(deadline.expired()).toBe(false);

		deadline.clear();
	});

	it('does not abort after it was cleared', (): void => {
		const deadline = startProtectDeadline(1_000);

		deadline.clear();
		vi.advanceTimersByTime(2_000);

		expect(deadline.signal.aborted).toBe(false);
	});
});
