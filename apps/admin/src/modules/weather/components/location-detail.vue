<template>
	<!-- Template 3: the current conditions, the card at the top of the location -->
	<el-card
		shadow="never"
		body-class="flex flex-wrap items-center gap-x-7 gap-y-4 p-4!"
		data-test-id="location-current-card"
	>
		<template #header>
			<div class="flex items-center justify-between gap-3">
				<h2 class="text-card-title m-0">{{ t('weatherModule.headings.current') }}</h2>
				<status-tag
					v-if="props.primary"
					status="primary"
					:label="t('weatherModule.texts.primaryLocation')"
					data-test-id="location-primary"
				/>
			</div>
		</template>

		<div class="flex items-center gap-4 min-w-0">
			<icon
				:icon="getWeatherIcon(props.current.weather.code, props.current.sunrise, props.current.sunset)"
				width="56"
				height="56"
				class="shrink-0 text-secondary"
				aria-hidden="true"
			/>
			<div class="flex flex-col gap-1 min-w-0">
				<span
					class="location-detail__temperature"
					data-test-id="location-temperature"
				>
					{{ formatTemperature(props.current.temperature) }}
				</span>
				<span class="text-secondary">
					{{
						t('weatherModule.texts.locationDetail.condition', {
							condition: formatCondition(props.current.weather),
							temperature: formatTemperature(props.current.feelsLike),
						})
					}}
				</span>
			</div>
		</div>

		<kv-grid
			:items="items"
			:cols="3"
			class="flex-1 min-w-[260px] grid-cols-2! tp:grid-cols-3! gap-x-5! gap-y-3.5!"
		/>
	</el-card>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElCard } from 'element-plus';

import { Icon } from '@iconify/vue';

import { KvGrid, type KvGridItem, StatusTag, useDayTime, useNumberFormat } from '../../../common';
import { useWeatherFormat } from '../composables/useWeatherFormat';
import { getWeatherIcon, windDirection } from '../utils/utils';

import type { ILocationDetailProps } from './location-detail.types';

defineOptions({
	name: 'LocationDetail',
});

const props = withDefaults(defineProps<ILocationDetailProps>(), {
	primary: false,
});

const { t } = useI18n();

const { format } = useNumberFormat();
const { formatDayTime, formatTime } = useDayTime();
const { formatCondition, formatTemperature } = useWeatherFormat();

const items = computed<KvGridItem[]>((): KvGridItem[] => [
	{ label: t('weatherModule.texts.locationDetail.humidity'), value: `${format(props.current.humidity, { maximumFractionDigits: 0 })} %` },
	{
		label: t('weatherModule.texts.locationDetail.wind'),
		value: `${format(props.current.wind.speed, { maximumFractionDigits: 1 })} m/s ${t(`weatherModule.wind.${windDirection(props.current.wind.deg)}`)}`,
	},
	{ label: t('weatherModule.texts.locationDetail.pressure'), value: `${format(props.current.pressure, { maximumFractionDigits: 0 })} hPa` },
	{ label: t('weatherModule.texts.locationDetail.sunrise'), value: formatTime(props.current.sunrise) },
	{ label: t('weatherModule.texts.locationDetail.sunset'), value: formatTime(props.current.sunset) },
	{ label: t('weatherModule.texts.locationDetail.updated'), value: formatDayTime(props.current.dayTime) },
]);
</script>

<style scoped>
.location-detail__temperature {
	font-size: 44px;
	line-height: 1;
	font-weight: 300;
	font-variant-numeric: tabular-nums;
	color: var(--el-text-color-primary);
}
</style>
