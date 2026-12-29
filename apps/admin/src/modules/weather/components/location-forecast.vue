<template>
	<!-- The daily forecast: a row per day, its bar spans the day's low to its high on the scale of the whole forecast -->
	<el-card
		shadow="never"
		body-class="px-4! py-2!"
		data-test-id="location-forecast-card"
	>
		<template #header>
			<div class="flex items-center justify-between gap-3">
				<h2 class="text-card-title m-0">
					{{ t('weatherModule.headings.forecastDays', { count: props.forecast.length }, props.forecast.length) }}
				</h2>
				<span
					v-if="hasRain"
					class="text-help truncate"
				>
					{{ t('weatherModule.texts.rainInBlue') }}
				</span>
			</div>
		</template>

		<ul class="m-0 p-0 list-none">
			<li
				v-for="(day, index) in props.forecast"
				:key="index"
				:class="[
					'grid items-center gap-2.5 py-2 border-0 border-b border-solid border-light last:border-b-0 tabular-nums',
					hasRain ? 'grid-cols-[52px_22px_60px_36px_1fr_36px]' : 'grid-cols-[52px_22px_36px_1fr_36px]',
				]"
				data-test-id="location-forecast-day"
			>
				<span class="font-medium truncate">{{ dayName(day.dayTime) }}</span>
				<el-tooltip
					:content="formatCondition(day.weather)"
					placement="top"
				>
					<icon
						:icon="getWeatherIcon(day.weather.code)"
						:aria-label="formatCondition(day.weather)"
						width="22"
						height="22"
						class="text-secondary"
						role="img"
					/>
				</el-tooltip>
				<span
					v-if="hasRain"
					class="location-forecast__rain text-help whitespace-nowrap"
					data-test-id="location-forecast-rain"
				>
					{{ day.rain ? `${format(day.rain, { maximumFractionDigits: 1 })} mm` : '' }}
				</span>
				<span class="text-right text-secondary">{{ formatDegrees(day.temperature.min) }}</span>
				<span
					class="location-forecast__track"
					aria-hidden="true"
				>
					<span
						v-if="barOf(day) !== null"
						class="location-forecast__bar"
						:style="barOf(day) ?? undefined"
						data-test-id="location-forecast-bar"
					/>
				</span>
				<span class="text-right font-medium">{{ formatDegrees(day.temperature.max) }}</span>
			</li>
		</ul>
	</el-card>
</template>

<script setup lang="ts">
import { type StyleValue, computed } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElCard, ElTooltip } from 'element-plus';

import { Icon } from '@iconify/vue';

import { useDayTime, useNumberFormat } from '../../../common';
import { useWeatherFormat } from '../composables/useWeatherFormat';
import type { IWeatherForecast } from '../store/weather-forecast.store.types';
import { getWeatherIcon } from '../utils/utils';

import type { ILocationForecastProps } from './location-forecast.types';

defineOptions({
	name: 'LocationForecast',
});

const props = defineProps<ILocationForecastProps>();

const { t, locale } = useI18n();

const { isToday } = useDayTime();
const { format } = useNumberFormat();
const { formatCondition, formatDegrees } = useWeatherFormat();

// A dry forecast needs no column for the rain
const hasRain = computed<boolean>((): boolean => props.forecast.some((day) => !!day.rain));

const scale = computed<{ min: number; span: number }>((): { min: number; span: number } => {
	const values = props.forecast
		.flatMap((day) => [day.temperature.min, day.temperature.max])
		.filter((value): value is number => typeof value === 'number');

	const min = Math.min(...values);

	return { min, span: Math.max(...values) - min || 1 };
});

const barOf = (day: IWeatherForecast[number]): StyleValue | null => {
	const { min, max } = day.temperature;

	if (typeof min !== 'number' || typeof max !== 'number') {
		return null;
	}

	return {
		left: `${((min - scale.value.min) / scale.value.span) * 100}%`,
		width: `${((max - min) / scale.value.span) * 100}%`,
	};
};

const dayName = (date: Date): string =>
	isToday(date) ? t('weatherModule.texts.today') : new Intl.DateTimeFormat(locale.value, { weekday: 'short' }).format(date);
</script>

<style scoped>
.location-forecast__rain {
	color: var(--fb-domain-climate);
}

.location-forecast__track {
	position: relative;
	height: 6px;
	border-radius: 3px;
	background-color: var(--el-fill-color);
}

/* The minimum keeps a day of one temperature visible */
.location-forecast__bar {
	position: absolute;
	height: 6px;
	min-width: 6px;
	border-radius: 3px;
	background-color: var(--fb-domain-climate);
}
</style>
