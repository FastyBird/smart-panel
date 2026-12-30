import { describe, expect, it } from 'vitest';

import { formatRelativeTime, notificationPeriod, notificationSourceIcon } from './notifications.utils';

const now = new Date('2026-11-23T12:00:00.000Z');
const ago = (seconds: number): Date => new Date(now.getTime() - seconds * 1000);

describe('formatRelativeTime', () => {
	it('speaks the language of the application', () => {
		expect(formatRelativeTime(ago(5 * 60), 'en-US', now)).toBe('5 minutes ago');
		expect(formatRelativeTime(ago(5 * 60), 'de-DE', now)).toBe('vor 5 Minuten');
		expect(formatRelativeTime(ago(2 * 60 * 60), 'cs-CZ', now)).toBe('před 2 hodinami');
	});

	it('picks the largest whole unit', () => {
		expect(formatRelativeTime(ago(3 * 24 * 60 * 60), 'en-US', now)).toBe('3 days ago');
		expect(formatRelativeTime(ago(24 * 60 * 60), 'en-US', now)).toBe('yesterday');
		expect(formatRelativeTime(ago(40 * 24 * 60 * 60), 'en-US', now)).toBe('last month');
	});

	it('says now for anything under a minute', () => {
		expect(formatRelativeTime(ago(10), 'en-US', now)).toBe('now');
	});
});

describe('notificationPeriod', () => {
	const now = new Date(2026, 5, 17, 0, 30);

	it.each([
		['today', new Date(2026, 5, 17, 0, 5)],
		['today', new Date(2026, 5, 17, 9, 0)],
		['yesterday', new Date(2026, 5, 16, 0, 0)],
		['week', new Date(2026, 5, 15, 23, 59)],
		['week', new Date(2026, 5, 11, 0, 0)],
		['older', new Date(2026, 5, 10, 23, 59)],
	])('puts a notification under %s by the day of the reader', (period, date) => {
		expect(notificationPeriod(date, now)).toBe(period);
	});
});

describe('notificationSourceIcon', () => {
	it('gives a plugin the icon of its module, and a bell to a source it does not know', () => {
		expect(notificationSourceIcon('devices-shelly-ng-plugin')).toBe(notificationSourceIcon('devices-module'));
		expect(notificationSourceIcon('something-else')).toBe('mdi:bell-outline');
	});
});
