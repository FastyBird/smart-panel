import { describe, expect, it } from 'vitest';

import { pageDisplayIds } from './dashboard.utils';

describe('pageDisplayIds', () => {
	it('keeps only the chosen displays that still exist', () => {
		expect(pageDisplayIds({ displays: ['d1', 'gone'] }, ['d1', 'd2'])).toEqual(['d1']);
	});

	it('reads a page whose chosen displays were all removed as shown on every display', () => {
		expect(pageDisplayIds({ displays: ['gone'] }, ['d1'])).toEqual([]);
	});

	it('keeps the chosen displays as they are while the displays are not loaded', () => {
		expect(pageDisplayIds({ displays: ['d1'] }, null)).toEqual(['d1']);
		expect(pageDisplayIds({ displays: null }, null)).toEqual([]);
	});
});
