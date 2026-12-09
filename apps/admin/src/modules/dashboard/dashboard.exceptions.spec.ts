import { describe, expect, it } from 'vitest';

import { DashboardApiException, parseRetryAfter } from './dashboard.exceptions';

describe('DashboardApiException', () => {
	it.each([
		['1', 1],
		['42', 42],
		['3600', 3600],
		['3601', 3601],
		['86400', 86400],
		['0', 0],
	])('keeps the Retry-After of %s seconds, however long, for the caller to bound', (value, seconds) => {
		expect(new DashboardApiException('throttled', 429, null, value).retryAfterSeconds).toBe(seconds);
	});

	it.each([null, '', 'soon', '-5', '1.5', '12abc'])('reads no Retry-After from %s', (value) => {
		expect(new DashboardApiException('throttled', 429, null, value).retryAfterSeconds).toBeNull();
	});

	it('ignores the Retry-After of an answer that is not throttled', () => {
		expect(new DashboardApiException('busy', 503, null, '60').retryAfterSeconds).toBeNull();
	});

	it('reads an HTTP-date Retry-After as the seconds until then', () => {
		const now = Date.parse('Wed, 09 Dec 2026 12:00:00 GMT');

		expect(parseRetryAfter('Wed, 09 Dec 2026 12:02:00 GMT', now)).toBe(120);
		expect(parseRetryAfter('Wed, 09 Dec 2026 14:00:00 GMT', now)).toBe(7200);
		expect(parseRetryAfter('Wed, 09 Dec 2026 11:00:00 GMT', now)).toBe(0);
	});

	it('reads an HTTP-date Retry-After on a throttled answer', () => {
		const later = new Date(Date.now() + 10 * 60 * 1000).toUTCString();

		const seconds = new DashboardApiException('throttled', 429, null, later).retryAfterSeconds;

		expect(seconds).toBeGreaterThan(500);
		expect(seconds).toBeLessThanOrEqual(600);
	});

	it('reads the obsolete RFC 850 and asctime HTTP-dates a Retry-After may carry, asctime as UTC', () => {
		const now = Date.parse('Wed, 09 Dec 2026 12:00:00 GMT');

		expect(parseRetryAfter('Wednesday, 09-Dec-26 12:02:00 GMT', now)).toBe(120);
		expect(parseRetryAfter('Wed Dec  9 12:02:00 2026', now)).toBe(120);
		expect(parseRetryAfter('Wed Dec 09 12:02:00 2026', now)).toBe(120);
		expect(parseRetryAfter('Wednesday, 09-Dec-26 11:00:00 GMT', now)).toBe(0);
	});

	it('takes a two-digit RFC 850 year more than 50 years ahead as the last century', () => {
		const now = Date.parse('Wed, 09 Dec 2026 12:00:00 GMT');

		// 2094 would be more than 50 years ahead, so it is 1994: long passed
		expect(parseRetryAfter('Sunday, 06-Nov-94 08:49:37 GMT', now)).toBe(0);
		expect(parseRetryAfter('Thursday, 10-Dec-26 12:00:00 GMT', now)).toBe(86400);
	});

	it.each([
		'Wed, 09 Dec 2026 12:02:00 UTC',
		'Wed, 31 Feb 2026 12:00:00 GMT',
		'Wed, 09 Dec 2026 25:00:00 GMT',
		'Wednesday, 09-Dec-2026 12:02:00 GMT',
		'Wed Dec  9 12:02:00 2026 GMT',
		'2026-12-09T12:02:00Z',
	])('reads no Retry-After from the malformed date %s', (value) => {
		expect(parseRetryAfter(value, Date.parse('Wed, 09 Dec 2026 12:00:00 GMT'))).toBeNull();
	});
});
