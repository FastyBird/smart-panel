import { describe, expect, it, vi } from 'vitest';

import { mount } from '@vue/test-utils';

import type { IWeatherForecast } from '../store/weather-forecast.store.types';

import LocationForecast from './location-forecast.vue';

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key, locale: { value: 'en-US' } }) }));

vi.mock('../../../common', () => ({
	useDayTime: () => ({ isToday: (date: Date) => date.toDateString() === new Date().toDateString() }),
	useNumberFormat: () => ({ format: (value: number) => String(value) }),
}));

vi.mock('../composables/useWeatherFormat', () => ({
	useWeatherFormat: () => ({ formatCondition: () => 'Clear', formatDegrees: (value?: number) => (value === undefined ? '—' : `${value}°`) }),
}));

const day = (
	min: number | undefined,
	max: number | undefined,
	rain: number | null = null,
	dayTime = new Date(2026, 0, 2)
): IWeatherForecast[number] => ({ dayTime, temperature: { min, max }, rain, weather: { code: 800 } }) as unknown as IWeatherForecast[number];

const render = (forecast: IWeatherForecast) =>
	mount(LocationForecast, { props: { forecast }, global: { stubs: { ElTooltip: { template: '<div><slot /></div>' }, Icon: true } } });

describe('LocationForecast', () => {
	it('names the days and draws each on the scale of the whole forecast', () => {
		const wrapper = render([day(0, 10, null, new Date()), day(5, 20)]);

		expect(wrapper.findAll('[data-test-id="location-forecast-day"]').map((row) => row.text())).toEqual([
			expect.stringContaining('weatherModule.texts.today'),
			expect.stringContaining('Fri'),
		]);
		expect(
			wrapper.findAll<HTMLElement>('[data-test-id="location-forecast-bar"]').map(({ element }) => [element.style.left, element.style.width])
		).toEqual([
			['0%', '50%'],
			['25%', '75%'],
		]);
	});

	it('draws no bar for a day without its low or high', () => {
		expect(render([day(undefined, 10), day(5, 20)]).findAll('[data-test-id="location-forecast-bar"]')).toHaveLength(1);
	});

	it('has a column for the rain only when some is coming', () => {
		expect(
			render([day(0, 10, 0)])
				.find('[data-test-id="location-forecast-rain"]')
				.exists()
		).toBe(false);
		expect(
			render([day(0, 10, 0), day(0, 10, 2.4)])
				.findAll('[data-test-id="location-forecast-rain"]')
				.map((rain) => rain.text())
		).toEqual(['', '2.4 mm']);
	});
});
