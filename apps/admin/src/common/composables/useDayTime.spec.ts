import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useDayTime } from './useDayTime';

const mocks = vi.hoisted(() => ({ config: null as { timeFormat?: string } | null }));

vi.mock('vue-i18n', () => ({
	useI18n: () => ({ t: (_: string, params: { time: string }) => `Today ${params.time}`, locale: { value: 'en-US' } }),
}));

vi.mock('../services/store', () => ({
	injectStoresManager: () => ({ getStore: () => ({ findByType: () => mocks.config }) }),
}));

const at = (hours: number, day = new Date()): Date => new Date(day.getFullYear(), day.getMonth(), day.getDate(), hours, 5);

describe('useDayTime', () => {
	beforeEach(() => {
		mocks.config = null;
	});

	it('uses the clock of the system configuration, or the one of the language until it is known', () => {
		expect(useDayTime().formatTime(at(15))).toMatch(/^03:05\sPM$/);

		mocks.config = { timeFormat: '24h' };
		expect(useDayTime().formatTime(at(15))).toBe('15:05');
		expect(useDayTime().formatTime(at(0))).toBe('00:05');

		mocks.config = { timeFormat: '12h' };
		expect(useDayTime().formatTime(at(0))).toMatch(/^12:05\sAM$/);
	});

	it('names today, and gives the date of another day', () => {
		mocks.config = { timeFormat: '24h' };

		expect(useDayTime().formatDayTime(at(9))).toBe('Today 09:05');
		expect(useDayTime().formatDayTime(at(9, new Date(2026, 0, 2)))).toBe('Jan 2, 2026, 09:05');
	});
});
