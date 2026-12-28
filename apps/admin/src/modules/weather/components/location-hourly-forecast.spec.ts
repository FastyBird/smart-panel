import { describe, expect, it, vi } from 'vitest';

import { mount } from '@vue/test-utils';

import type { IWeatherHourlyForecast } from '../store/weather-hourly-forecast.store.types';

import LocationHourlyForecast from './location-hourly-forecast.vue';

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));

vi.mock('../../../common', () => ({ useDayTime: () => ({ formatTime: () => '10:00' }) }));

vi.mock('../composables/useWeatherFormat', () => ({
	useWeatherFormat: () => ({ formatCondition: () => 'Clear', formatDegrees: (value?: number) => (value === undefined ? '—' : `${value}°`) }),
}));

const hour = (offset: number): IWeatherHourlyForecast[number] =>
	({
		dateTime: new Date(Date.now() + offset * 60 * 60 * 1000),
		temperature: offset,
		weather: { code: 800 },
	}) as unknown as IWeatherHourlyForecast[number];

const hours = (hourlyForecast: IWeatherHourlyForecast): string[] =>
	mount(LocationHourlyForecast, { props: { hourlyForecast } as never, global: { stubs: { Icon: true } } })
		.findAll('[data-test-id="location-hour"]')
		.map((item) => item.text());

describe('LocationHourlyForecast', () => {
	it('starts with the current hour, and leaves out the hours that are over', () => {
		expect(hours([hour(-2), hour(-0.5), hour(0.5)])).toEqual(['weatherModule.texts.now-0.5°', '10:000.5°']);
	});

	it('shows an old forecast as it is when all of its hours are over', () => {
		expect(hours([hour(-3), hour(-2)])).toHaveLength(2);
	});
});
