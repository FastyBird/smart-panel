import type { IWeatherDay } from '../store/weather-day.store.types';

export interface ILocationDetailProps {
	current: IWeatherDay;
	/** The location the displays use unless they pick another one */
	primary?: boolean;
}
