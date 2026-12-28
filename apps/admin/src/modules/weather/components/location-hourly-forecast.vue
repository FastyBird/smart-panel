<template>
	<!-- Without an hour still to come there is nothing to forecast -->
	<el-card
		v-if="hours.length > 0"
		shadow="never"
		body-class="p-4!"
		data-test-id="location-hourly-card"
	>
		<template #header>
			<h2 class="text-card-title m-0">{{ t('weatherModule.headings.hourlyForecast') }}</h2>
		</template>

		<!-- The hours hold nothing focusable, so the scrolling row is a Tab stop of its own (spec section 6) -->
		<div
			class="overflow-x-auto"
			:aria-label="t('weatherModule.headings.hourlyForecast')"
			role="region"
			data-scroll-region
		>
			<ul class="flex gap-1 m-0 p-0 list-none">
				<li
					v-for="hour in hours"
					:key="hour.dateTime.getTime()"
					:class="[
						'flex flex-col items-center gap-1.5 flex-[0_0_64px] py-2 rounded-[var(--el-border-radius-base)]',
						{ 'bg-primary-soft': isNow(hour.dateTime) },
					]"
					data-test-id="location-hour"
				>
					<span class="text-help">{{ isNow(hour.dateTime) ? t('weatherModule.texts.now') : formatTime(hour.dateTime) }}</span>
					<icon
						:icon="getWeatherIcon(hour.weather.code, props.sunrise, props.sunset, hour.dateTime)"
						:aria-label="formatCondition(hour.weather)"
						width="24"
						height="24"
						class="text-secondary"
						role="img"
					/>
					<span class="font-semibold tabular-nums">{{ formatDegrees(hour.temperature) }}</span>
				</li>
			</ul>
		</div>
	</el-card>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElCard } from 'element-plus';

import { Icon } from '@iconify/vue';
import { useNow } from '@vueuse/core';

import { useDayTime } from '../../../common';
import { useWeatherFormat } from '../composables/useWeatherFormat';
import type { IWeatherHourlyForecast } from '../store/weather-hourly-forecast.store.types';
import { getWeatherIcon } from '../utils/utils';

import type { ILocationHourlyForecastProps } from './location-hourly-forecast.types';

defineOptions({
	name: 'LocationHourlyForecast',
});

const props = defineProps<ILocationHourlyForecastProps>();

const { t } = useI18n();

const { formatTime } = useDayTime();
const { formatCondition, formatDegrees } = useWeatherFormat();

const HOUR_MS = 60 * 60 * 1000;

// The page can stay open for hours: the current hour moves on with the clock
const now = useNow({ interval: 30_000 });

const isNow = (date: Date): boolean => {
	const age = now.value.getTime() - date.getTime();

	return age >= 0 && age < HOUR_MS;
};

// A forecast read a while ago starts with hours that are over
const hours = computed<IWeatherHourlyForecast>(
	(): IWeatherHourlyForecast => props.hourlyForecast.filter((hour) => now.value.getTime() - hour.dateTime.getTime() < HOUR_MS)
);
</script>
