import type { IWeatherLocation } from '../store/locations.store.types';

export interface ILocationInfoProps {
	location: IWeatherLocation;
	primary: boolean;
	providerName: string;
}
