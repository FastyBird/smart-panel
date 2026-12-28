<template>
	<!-- Template 3: where the weather is read from and who shows it -->
	<el-card
		shadow="never"
		body-class="p-4!"
		data-test-id="location-info-card"
	>
		<template #header>
			<h2 class="text-card-title m-0">{{ t('weatherModule.headings.location') }}</h2>
		</template>

		<kv-grid
			:items="items"
			class="gap-y-3.5!"
		/>
	</el-card>
</template>

<script setup lang="ts">
import { computed, onBeforeMount, ref } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElCard } from 'element-plus';

import { KvGrid, type KvGridItem } from '../../../common';
import { useDisplays } from '../../displays';

import type { ILocationInfoProps } from './location-info.types';

defineOptions({
	name: 'LocationInfo',
});

const props = defineProps<ILocationInfoProps>();

const { t } = useI18n();

const { displays, isLoaded, fetchDisplays } = useDisplays();

const displaysFailed = ref<boolean>(false);

// Four decimals are some ten metres. A location of a provider that finds the place by its name has no coordinates
const coordinates = computed<string | null>((): string | null => {
	const { latitude, longitude } = props.location as { latitude?: unknown; longitude?: unknown };

	return typeof latitude === 'number' && typeof longitude === 'number'
		? [latitude, longitude].map((degrees) => Number(degrees.toFixed(4))).join(', ')
		: null;
});

// The primary location serves every display without a location of its own
const usedBy = computed<number>(
	(): number =>
		displays.value.filter((display) => display.weatherLocationId === props.location.id || (props.primary && display.weatherLocationId === null))
			.length
);

const items = computed<KvGridItem[]>((): KvGridItem[] => [
	{ label: t('weatherModule.texts.locationDetail.provider'), value: props.providerName },
	...(coordinates.value !== null ? [{ label: t('weatherModule.texts.locationDetail.coordinates'), value: coordinates.value, mono: true }] : []),
	{
		label: t('weatherModule.texts.locationDetail.usedBy'),
		value: isLoaded.value && !displaysFailed.value ? t('weatherModule.texts.locationDetail.displays', { count: usedBy.value }, usedBy.value) : null,
	},
]);

onBeforeMount((): void => {
	// Only one row needs the displays: without them, or with only those of an earlier read, it says N/A
	fetchDisplays().catch((): void => {
		displaysFailed.value = true;
	});
});
</script>
