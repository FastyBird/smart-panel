import { describe, expect, it } from 'vitest';

import { STALE_MS } from './stats.constants';
import { formatDuration, isStaleSince, releaseChannel } from './stats.utils';

describe('stats utils', () => {
	it.each([
		[525_720, '6 d 2 h'],
		[4_320, '1 h 12 min'],
		[720, '12 min'],
		[0, '0 min'],
		[null, '—'],
	])('formats %s seconds as %s', (seconds, text) => {
		expect(formatDuration(seconds)).toBe(text);
	});

	it.each([
		['1.0.0', 'stable'],
		['1.0.0+build-alpha', 'stable'],
		['1.1.0-beta.2', 'beta'],
		['1.1.0-alpha.74', 'alpha'],
	])('reads the channel of %s as %s', (version, channel) => {
		expect(releaseChannel(version)).toBe(channel);
	});

	it('calls a figure stale once it is old, or was never measured', () => {
		expect(isStaleSince(new Date())).toBe(false);
		expect(isStaleSince(new Date(Date.now() - STALE_MS - 1000))).toBe(true);
		expect(isStaleSince(null)).toBe(true);
	});
});
