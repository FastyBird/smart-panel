<template>
	<app-breadcrumbs :items="breadcrumbs" />

	<view-header
		v-if="isLocationRoute || inDrawer"
		:title="location?.name ?? t('weatherModule.meta.locations.detail.title')"
		:subtitle="t('weatherModule.subHeadings.locationDetail', { location: location?.name ?? '' })"
		icon="mdi:map-marker-outline"
		:actions="appBarActions"
		@back="onBack"
	>
		<!-- Labelled Edit; Remove (destructive) lives in the more menu (spec section 4) -->
		<template #actions>
			<template v-if="location">
				<el-button
					:aria-label="t('weatherModule.aria.edit', { location: location.name })"
					:disabled="isRemoving"
					plain
					data-test-id="location-edit"
					@click="onEdit"
				>
					<template #icon>
						<icon icon="mdi:pencil-outline" />
					</template>
					{{ t('weatherModule.buttons.edit.title') }}
				</el-button>

				<el-tooltip
					:content="t('weatherModule.buttons.more.title')"
					placement="top"
				>
					<el-dropdown
						trigger="click"
						placement="bottom-end"
						@command="onMoreCommand"
					>
						<el-button
							:aria-label="t('weatherModule.aria.more', { location: location.name })"
							plain
							data-test-id="location-more"
						>
							<template #icon>
								<icon icon="mdi:dots-horizontal" />
							</template>
						</el-button>

						<template #dropdown>
							<el-dropdown-menu>
								<!-- The backend keeps the primary location: another one has to become primary first -->
								<el-dropdown-item
									command="remove"
									:disabled="isPrimary"
									class="text-danger!"
									data-test-id="location-remove"
								>
									{{ t('weatherModule.buttons.remove.title') }}
								</el-dropdown-item>
							</el-dropdown-menu>
						</template>
					</el-dropdown>
				</el-tooltip>
			</template>
		</template>
	</view-header>

	<div
		v-if="isLocationRoute || inDrawer"
		class="page-pad flex flex-col flex-1 min-h-0 box-border"
	>
		<!-- Template 4: edit opens next to the detail from tablet portrait up, as its own page on phone -->
		<edit-drawer-layout
			:open="showDrawer"
			:before-close="onCloseDrawer"
			@close="onCloseDrawer()"
		>
			<!-- Template 3: the summary card, then a card per part of the weather; the page scrolls as one -->
			<div
				v-if="location"
				class="flex flex-col gap-4 flex-1 min-h-0 overflow-y-auto [&>*]:shrink-0"
			>
				<location-summary
					:location="location"
					:primary="isPrimary"
					:provider-name="providerName"
				/>

				<state-view
					v-if="isWeatherLoading && !weather"
					kind="loading"
					icon="mdi:weather-partly-cloudy"
					:title="t('weatherModule.texts.misc.loadingWeather')"
				/>

				<!-- The location stays editable when its weather does not load: a wrong place or key is fixed in Edit -->
				<state-view
					v-else-if="hasWeatherError || !weather"
					kind="error"
					icon="mdi:weather-cloudy-alert"
					:title="t('weatherModule.texts.weatherError')"
					:description="t('weatherModule.texts.weatherErrorDescription')"
				>
					<template #action>
						<el-button
							plain
							data-test-id="location-weather-retry"
							@click="onRetry"
						>
							{{ t('weatherModule.buttons.retry.title') }}
						</el-button>
					</template>
				</state-view>

				<div
					v-else
					class="grid grid-cols-1 tl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-4 items-start"
				>
					<el-card
						shadow="never"
						body-class="flex flex-col gap-3 p-4!"
						data-test-id="location-current-card"
					>
						<span class="text-card-title">{{ t('weatherModule.headings.weather') }}</span>

						<location-detail :current="weather.current" />
					</el-card>

					<div class="flex flex-col gap-4 min-w-0">
						<el-card
							v-if="weather.hourlyForecast && weather.hourlyForecast.length > 0"
							shadow="never"
							body-class="flex flex-col gap-3 p-4!"
							data-test-id="location-hourly-card"
						>
							<span class="text-card-title">{{ t('weatherModule.headings.hourlyForecast') }}</span>

							<location-hourly-forecast
								:hourly-forecast="weather.hourlyForecast"
								:sunrise="weather.current?.sunrise"
								:sunset="weather.current?.sunset"
							/>
						</el-card>

						<el-card
							shadow="never"
							body-class="flex flex-col gap-3 p-4!"
							data-test-id="location-forecast-card"
						>
							<span class="text-card-title">{{ t('weatherModule.headings.forecast') }}</span>

							<location-forecast :forecast="weather.forecast" />
						</el-card>
					</div>
				</div>
			</div>

			<state-view
				v-else-if="isLocationLoading || isRemoving || isStoreRemoving"
				kind="loading"
				icon="mdi:map-marker-outline"
				:title="t('weatherModule.texts.misc.loadingLocation')"
			/>

			<state-view
				v-else
				kind="not-found"
				icon="mdi:map-marker-outline"
				:title="t('weatherModule.messages.locations.notFound')"
			>
				<template #action>
					<el-button
						plain
						@click="onBack"
					>
						{{ t('weatherModule.buttons.back.title') }}
					</el-button>
				</template>
			</state-view>

			<template #form>
				<view-error>
					<template #icon>
						<icon icon="mdi:map-marker-outline" />
					</template>
					<template #message>
						{{ t('weatherModule.messages.requestError') }}
					</template>

					<suspense>
						<!-- Keyed by the location: another location's edit URL remounts the editor and its provider form -->
						<router-view
							:key="props.id"
							v-slot="{ Component }"
						>
							<component
								:is="Component"
								v-model:remote-form-changed="remoteFormChanged"
							/>
						</router-view>
					</suspense>
				</view-error>
			</template>
		</edit-drawer-layout>
	</div>

	<!-- Phone: the edit form is its own page -->
	<router-view
		v-else
		:key="props.id"
		v-slot="{ Component }"
	>
		<component :is="Component" />
	</router-view>
</template>

<script setup lang="ts">
import { computed, onBeforeMount, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useMeta } from 'vue-meta';
import { type RouteLocationResolvedGeneric, useRoute, useRouter } from 'vue-router';

import { ElButton, ElCard, ElDropdown, ElDropdownItem, ElDropdownMenu, ElMessageBox, ElTooltip } from 'element-plus';

import { Icon } from '@iconify/vue';

import { type AppBarAction, AppBreadcrumbs, EditDrawerLayout, StateView, ViewError, ViewHeader, provideEditDrawer } from '../../../common';
import { useConfigModule } from '../../config';
import LocationDetail from '../components/location-detail.vue';
import LocationForecast from '../components/location-forecast.vue';
import LocationHourlyForecast from '../components/location-hourly-forecast.vue';
import LocationSummary from '../components/location-summary.vue';
import { useLocation } from '../composables/useLocation';
import { useLocationWeather } from '../composables/useLocationWeather';
import { useLocationsActions } from '../composables/useLocationsActions';
import { useWeatherLocationsPlugins } from '../composables/useWeatherLocationsPlugins';
import { RouteNames, WEATHER_MODULE_NAME } from '../weather.constants';

import type { IViewLocationProps } from './view-location.types';

defineOptions({
	name: 'ViewLocation',
});

const props = defineProps<IViewLocationProps>();

const route = useRoute();
const router = useRouter();
const { t } = useI18n();

const { meta } = useMeta({
	title: t('weatherModule.meta.locations.detail.title'),
});

const locationId = computed(() => props.id);

// `isRemoving` is the store's: a removal of this location started anywhere is on its way
const { location, isLoading: isLocationLoading, isRemoving: isStoreRemoving, fetchLocation } = useLocation({ id: locationId });
const { weather, isLoading: isWeatherLoading, hasError: hasWeatherError, fetchLocationWeather } = useLocationWeather();
const { configModule: weatherConfig } = useConfigModule({ type: WEATHER_MODULE_NAME });
const { options: providerOptions } = useWeatherLocationsPlugins();
const locationsActions = useLocationsActions();

const remoteFormChanged = ref<boolean>(false);

// The locations whose removal this page confirmed. Edit stays off until the request settles, so nothing typed
// meanwhile is lost when the page leaves. The router reuses this page across location IDs: only the shown one counts
const removingIds = ref<string[]>([]);

const isRemoving = computed<boolean>((): boolean => removingIds.value.includes(props.id));

// The locations with a removal under way, from its first dialog until its request settles. A second Remove of one of them
// is ignored, so it cannot open another confirmation whose ending would clear the first removal's state early
const removalsInFlight = new Set<string>();

const isLocationRoute = computed<boolean>((): boolean => route.name === RouteNames.WEATHER_LOCATION);

const showDrawer = computed<boolean>((): boolean => route.name === RouteNames.WEATHER_LOCATION_DETAIL_EDIT);

// Template 4: the edit form opens next to the detail from tablet portrait up, as its own page on phone
const { inDrawer } = provideEditDrawer((): boolean => showDrawer.value);

const primaryLocationId = computed<string | null>((): string | null => {
	const config = weatherConfig.value as { primaryLocationId?: string | null } | null;

	return config?.primaryLocationId ?? null;
});

const isPrimary = computed<boolean>((): boolean => location.value !== null && location.value.id === primaryLocationId.value);

const providerName = computed<string>((): string => {
	const type = location.value?.type ?? '';

	return providerOptions.value.find((option) => option.value === type)?.label ?? type;
});

const breadcrumbs = computed<{ label: string; route: RouteLocationResolvedGeneric }[]>(
	(): { label: string; route: RouteLocationResolvedGeneric }[] => {
		return [
			{
				label: t('weatherModule.breadcrumbs.locations'),
				route: router.resolve({ name: RouteNames.WEATHER_LOCATIONS }),
			},
			{
				label: t('weatherModule.breadcrumbs.locationDetail', { location: location.value?.name }),
				route: router.resolve({ name: RouteNames.WEATHER_LOCATION, params: { id: props.id } }),
			},
		];
	}
);

const confirmDiscard = async (): Promise<boolean> => {
	try {
		await ElMessageBox.confirm(t('weatherModule.messages.confirmDiscard'), t('weatherModule.headings.discard'), {
			confirmButtonText: t('weatherModule.buttons.discard.title'),
			cancelButtonText: t('weatherModule.buttons.keepEditing.title'),
			type: 'warning',
		});

		return true;
	} catch {
		return false;
	}
};

const onCloseDrawer = async (done?: () => void): Promise<void> => {
	if (remoteFormChanged.value && !(await confirmDiscard())) {
		return;
	}

	router.replace({ name: RouteNames.WEATHER_LOCATION, params: { id: props.id } });

	done?.();
};

const onEdit = (): void => {
	if (showDrawer.value || isRemoving.value) {
		return;
	}

	const to = { name: RouteNames.WEATHER_LOCATION_DETAIL_EDIT, params: { id: props.id } };

	if (inDrawer.value) {
		router.replace(to);
	} else {
		router.push(to);
	}
};

const onBack = async (): Promise<void> => {
	if (showDrawer.value && remoteFormChanged.value && !(await confirmDiscard())) {
		return;
	}

	router.push({ name: RouteNames.WEATHER_LOCATIONS });
};

const onMoreCommand = async (command: 'remove'): Promise<void> => {
	if (command !== 'remove' || isPrimary.value) {
		return;
	}

	// Taken before any dialog: the page can move on to another location while one is open
	const removedId = props.id;

	if (removalsInFlight.has(removedId)) {
		return;
	}

	removalsInFlight.add(removedId);

	try {
		await removeFlow(removedId);
	} finally {
		removalsInFlight.delete(removedId);
	}
};

const removeFlow = async (removedId: string): Promise<void> => {
	// Removing leaves the page: unsaved changes in the open edit form are confirmed first, as on Back
	if (showDrawer.value && remoteFormChanged.value && !(await confirmDiscard())) {
		return;
	}

	// The page moved on to another location while the discard dialog was open: Remove was meant for this one
	if (props.id !== removedId) {
		return;
	}

	// The form closes before the removal is confirmed, so nothing can be typed into it that would then be lost
	if (showDrawer.value) {
		await router.replace({ name: RouteNames.WEATHER_LOCATION, params: { id: removedId } });

		if (props.id !== removedId || showDrawer.value) {
			return;
		}
	}

	// Confirms first; a cancel or a failure leaves the location in the store and the page where it is. Once confirmed
	// the edit form closes (it holds nothing unsaved by now) and Edit stays off until the request settles
	const removed = await locationsActions.remove(removedId, {
		onConfirmed: (): void => {
			removingIds.value = [...removingIds.value, removedId];

			// Only this location's own form: the page may have moved on while the confirmation was open
			if (showDrawer.value && props.id === removedId) {
				router.replace({ name: RouteNames.WEATHER_LOCATION, params: { id: removedId } });
			}
		},
	});

	removingIds.value = removingIds.value.filter((id) => id !== removedId);

	// The request can take a while and Back and the breadcrumbs stay usable: leave only from this location's own page
	const current = router.currentRoute.value;

	if (removed && current.params.id === removedId && current.matched.some((record) => record.name === RouteNames.WEATHER_LOCATION)) {
		router.replace({ name: RouteNames.WEATHER_LOCATIONS });
	}
};

// The phone bar holds two icons and no menu: Edit and Remove, which stays off for the primary location
const appBarActions = computed<AppBarAction[]>((): AppBarAction[] =>
	location.value
		? [
				{ icon: 'mdi:pencil-outline', label: t('weatherModule.buttons.edit.title'), handler: onEdit, disabled: isRemoving.value },
				{
					icon: 'mdi:trash-can-outline',
					label: t('weatherModule.buttons.remove.title'),
					handler: (): void => void onMoreCommand('remove'),
					disabled: isPrimary.value,
				},
			]
		: []
);

const onRetry = async (): Promise<void> => {
	await fetchLocationWeather(props.id).catch(() => {
		// The error state shows it
	});
};

const load = async (id: string): Promise<void> => {
	await fetchLocation().catch(() => {
		// The not-found state shows it
	});

	// The page moved on to another location while this one's record loaded: that load fetches its own weather
	if (id !== props.id) {
		return;
	}

	await fetchLocationWeather(id).catch(() => {
		// The error state shows it
	});
};

onBeforeMount((): void => {
	void load(props.id);
});

// Another location on the same route (the breadcrumb or a link): load its record and its weather
watch(
	(): string => props.id,
	(newId: string, oldId: string): void => {
		if (newId !== oldId) {
			void load(newId);
		}
	}
);

watch(
	(): string | undefined => location.value?.name,
	(name: string | undefined): void => {
		meta.title = name ?? t('weatherModule.meta.locations.detail.title');
	},
	{ immediate: true }
);

// The changed flag belongs to the form that is open; closing it clears the flag
watch(showDrawer, (open: boolean): void => {
	if (!open) {
		remoteFormChanged.value = false;
	}
});
</script>
