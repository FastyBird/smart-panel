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
});
