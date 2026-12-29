import { type ComputedRef, computed } from 'vue';
import { useI18n } from 'vue-i18n';

import { useNumberFormat } from '../../../common';
import { useConfigModule } from '../../config';
import { weatherConditionKey } from '../utils/utils';
import { WEATHER_MODULE_NAME } from '../weather.constants';

export interface IUseWeatherFormat {
	temperatureUnit: ComputedRef<string>;
	/** Whole degrees without the unit, "7°"; a dash when there is no value */
	formatDegrees: (temperature: number | null | undefined) => string;
	/** Whole degrees with the unit, "7 °C" */
	formatTemperature: (temperature: number) => string;
	/** The condition in the language of the admin; a code it does not know keeps the provider's text */
	formatCondition: (weather: { code: number; description: string }) => string;
}

export const useWeatherFormat = (): IUseWeatherFormat => {
	const { t } = useI18n();
	const { format } = useNumberFormat();
	const { configModule } = useConfigModule({ type: WEATHER_MODULE_NAME });

	const temperatureUnit = computed<string>((): string => ((configModule.value as { unit?: string } | null)?.unit === 'fahrenheit' ? '°F' : '°C'));

	// Rounded first and `|| 0`: a value just below zero would read "-0"
	const whole = (temperature: number): string => format(Math.round(temperature) || 0);

	const formatDegrees = (temperature: number | null | undefined): string =>
		temperature === null || temperature === undefined ? '—' : `${whole(temperature)}°`;

	const formatTemperature = (temperature: number): string => `${whole(temperature)} ${temperatureUnit.value}`;

	const formatCondition = (weather: { code: number; description: string }): string => {
		const key = weatherConditionKey(weather.code);

		return key ? t(key) : weather.description;
	};

	return { temperatureUnit, formatDegrees, formatTemperature, formatCondition };
};
