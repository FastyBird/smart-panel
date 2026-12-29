import { nextTick } from 'vue';

import { afterEach, describe, expect, it, vi } from 'vitest';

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
	afterEach(() => {
		vi.useRealTimers();
	});

	it('starts with the current hour, and leaves out the hours that are over', () => {
		expect(hours([hour(-2), hour(-0.5), hour(0.5)])).toEqual(['weatherModule.texts.now-0.5°', '10:000.5°']);
	});

	it('shows nothing when all of the hours are over', () => {
		expect(hours([hour(-3), hour(-2)])).toEqual([]);
	});

	it('moves on with the clock while the page stays open', async () => {
		vi.useFakeTimers();

		const wrapper = mount(LocationHourlyForecast, {
			props: { hourlyForecast: [hour(-0.5), hour(0.5)] } as never,
			global: { stubs: { Icon: true } },
		});

		expect(wrapper.findAll('[data-test-id="location-hour"]')).toHaveLength(2);

		vi.advanceTimersByTime(45 * 60 * 1000);
		await nextTick();

		expect(wrapper.findAll('[data-test-id="location-hour"]').map((item) => item.text())).toEqual(['weatherModule.texts.now0.5°']);

		wrapper.unmount();
	});
});
