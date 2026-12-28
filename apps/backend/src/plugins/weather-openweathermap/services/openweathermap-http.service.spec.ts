import { ConfigService } from '../../../modules/config/services/config.service';
import { OpenWeatherMapLocationEntity } from '../entities/locations-openweathermap.entity';
import { OpenWeatherMapLocationType } from '../weather-openweathermap.constants';

import { OpenWeatherMapHttpService } from './openweathermap-http.service';

const entry = (time: string, volumes: { rain?: number; snow?: number } = {}) => ({
	dt: Date.parse(time) / 1000,
	main: {
		temp: 5,
		feels_like: 3,
		temp_min: 4,
		temp_max: 6,
		pressure: 1010,
		sea_level: 1010,
		grnd_level: 990,
		humidity: 80,
		temp_kf: 0,
	},
	weather: [{ id: 500, main: 'Rain', description: 'light rain', icon: '10d' }],
	clouds: { all: 90 },
	wind: { speed: 2, deg: 180, gust: 4 },
	visibility: 10000,
	pop: 0.5,
	...(volumes.rain !== undefined ? { rain: { '3h': volumes.rain } } : {}),
	...(volumes.snow !== undefined ? { snow: { '3h': volumes.snow } } : {}),
	sys: { pod: 'd' },
	dt_txt: time,
});

describe('OpenWeatherMapHttpService', () => {
	const location = {
		locationType: OpenWeatherMapLocationType.CITY_ID,
		cityId: 1,
	} as OpenWeatherMapLocationEntity;

	let service: OpenWeatherMapHttpService;

	beforeEach(() => {
		service = new OpenWeatherMapHttpService({
			getPluginConfig: jest.fn().mockReturnValue({ apiKey: 'key' }),
			getModuleConfig: jest.fn().mockReturnValue({}),
		} as unknown as ConfigService);
	});

	afterEach(() => {
		jest.restoreAllMocks();
	});

	it('sums the rain and the snow of all entries of a day', async () => {
		const list = [
			// The day starts dry
			entry('2026-12-28T06:00:00Z'),
			entry('2026-12-28T09:00:00Z', { rain: 1.5, snow: 0.25 }),
			entry('2026-12-28T12:00:00Z', { rain: 2, snow: 0.5 }),
			entry('2026-12-29T09:00:00Z'),
		];

		jest.spyOn(global, 'fetch').mockResolvedValue({
			ok: true,
			status: 200,
			json: () =>
				Promise.resolve({
					cod: '200',
					message: 0,
					cnt: list.length,
					list,
					city: {
						id: 1,
						name: 'City',
						coord: { lat: 50, lon: 14 },
						country: 'CZ',
						population: 1000,
						timezone: 3600,
						sunrise: 1,
						sunset: 2,
					},
				}),
		} as Response);

		const forecast = await service.fetchForecastWeather(location);

		expect(forecast?.map((day) => [day.rain, day.snow])).toEqual([
			[3.5, 0.75],
			[null, null],
		]);
	});
});
