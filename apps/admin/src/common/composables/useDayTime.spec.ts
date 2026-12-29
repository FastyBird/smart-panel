import { computed, effectScope } from 'vue';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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

	afterEach(() => {
		vi.useRealTimers();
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

	it('tells the lines of a log apart to the millisecond and earlier days by their date', () => {
		mocks.config = { timeFormat: '24h' };

		const now = new Date();

		now.setHours(9, 5, 7, 42);

		expect(useDayTime().formatExactTime(now)).toBe('09:05:07.042');
		expect(useDayTime().formatExactTime(new Date(2026, 0, 2, 9, 5, 7, 42))).toBe('Jan 2, 09:05:07.042');
	});

	it('stops calling the day today once it is over', () => {
		vi.useFakeTimers({ now: new Date(2026, 0, 2, 23, 59, 45) });
		mocks.config = { timeFormat: '24h' };

		const scope = effectScope();
		const label = scope.run(() => {
			const { formatDayTime } = useDayTime();

			return computed(() => formatDayTime(at(9, new Date(2026, 0, 2))));
		})!;

		expect(label.value).toBe('Today 09:05');

		vi.advanceTimersByTime(30_000);

		expect(label.value).toBe('Jan 2, 2026, 09:05');

		scope.stop();
	});
});
