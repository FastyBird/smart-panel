<template>
	<view-header
		:title="t('weatherModule.headings.editLocation')"
		:subtitle="shownLocation?.name ?? t('weatherModule.subHeadings.editLocation')"
		icon="mdi:map-marker"
		left="close"
		:primary="{ label: t('weatherModule.buttons.save.title'), handler: onSubmit }"
		@back="() => (remoteFormChanged ? onDiscard() : onClose())"
	/>

	<app-breadcrumbs :items="breadcrumbs" />

	<div class="flex flex-col overflow-hidden h-full">
		<el-scrollbar class="grow-1 p-2 tp:px-4">
			<template v-if="shownLocation">
				<!-- Plugin-provided form component -->
				<component
					:is="locationEditFormComponent"
					v-if="hasPluginForm"
					:key="shownLocation.id"
					v-model:remote-form-submit="remoteFormSubmit"
					v-model:remote-form-result="remoteFormResult"
					v-model:remote-form-reset="remoteFormReset"
					v-model:remote-form-changed="remoteFormChanged"
					:location="shownLocation"
				/>

				<!-- Fallback for unknown providers -->
				<el-alert
					v-else
					:title="t('weatherModule.headings.unsupportedProvider')"
					:description="t('weatherModule.texts.unsupportedProvider', { provider: shownLocation.type })"
					:closable="false"
					show-icon
					type="warning"
				/>
			</template>

			<el-skeleton
				v-else-if="isLoading"
				:rows="5"
			/>
		</el-scrollbar>

		<!-- Wherever the phone app bar is not there to carry Save: in the drawer, and on a page kept open past 720 px -->
		<form-footer
			v-if="shownLocation !== null"
			v-show="inDrawer || !isPhone"
			:dirty="remoteFormChanged"
			:saving="remoteFormResult === FormResult.WORKING"
			:can-save="remoteFormChanged && remoteFormResult === FormResult.NONE"
			@save="onSubmit"
			@discard="onDiscard"
			@close="onClose"
		/>
	</div>
</template>

<script setup lang="ts">
import { computed, onBeforeMount, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useMeta } from 'vue-meta';
import { type RouteLocationResolvedGeneric, useRoute, useRouter } from 'vue-router';

import { ElAlert, ElMessageBox, ElScrollbar, ElSkeleton } from 'element-plus';

import { AppBreadcrumbs, FormFooter, ViewHeader, useEditDrawer, useFlashMessage, useSizeClass } from '../../../common';
import { useLocation } from '../composables';
import { useWeatherLocationsPlugins } from '../composables/useWeatherLocationsPlugins';
import type { IWeatherLocation } from '../store/locations.store.types';
import { FormResult, type FormResultType, RouteNames } from '../weather.constants';
import { WeatherApiException, WeatherException } from '../weather.exceptions';

import type { IViewLocationEditProps } from './view-location-edit.types';

defineOptions({
	name: 'ViewLocationEdit',
});

const props = defineProps<IViewLocationEditProps>();

const emit = defineEmits<{
	(e: 'update:remote-form-changed', formChanged: boolean): void;
}>();

const route = useRoute();
const router = useRouter();
const { t } = useI18n();
const flashMessage = useFlashMessage();

useMeta({
	title: t('weatherModule.meta.locations.edit.title'),
});

// Template 4: in the drawer from tablet portrait up, its own page on phone
const { inDrawer } = useEditDrawer();
const { isPhone } = useSizeClass();

const isDetailRoute = computed<boolean>(
	(): boolean =>
		route.matched.find((matched) => {
			return matched.name === RouteNames.WEATHER_LOCATION;
		}) !== undefined
);

const locationId = computed(() => props.id);
const { location, isLoading, isRemoving, wasRemovedHere, fetchLocation } = useLocation({ id: locationId });

// Track if location was previously loaded to detect deletion vs not found
const wasLocationLoaded = ref<boolean>(false);

// The location the form edits. While a removal started elsewhere is on its way the store has already dropped the
// location, so the last one seen stays here and the form keeps its unsaved input; if the removal fails the store
// puts the location back, and once it is confirmed the watcher below discards the form. It is used only under the
// route of the location it was taken from
const lastLocation = ref<IWeatherLocation | null>(location.value);

const shownLocation = computed<IWeatherLocation | null>(
	() => location.value ?? (isRemoving.value && lastLocation.value?.id === props.id ? lastLocation.value : null)
);

const { getElement } = useWeatherLocationsPlugins();

const locationEditFormComponent = computed(() => {
	if (!shownLocation.value) return undefined;
	const element = getElement(shownLocation.value.type);
	return element?.components?.locationEditForm;
});

const hasPluginForm = computed(() => !!locationEditFormComponent.value);

const remoteFormSubmit = ref<boolean>(false);
const remoteFormResult = ref<FormResultType>(FormResult.NONE);
const remoteFormReset = ref<boolean>(false);
const remoteFormChanged = ref<boolean>(false);

// The router keeps this view mounted when it moves to another location: nothing kept for the previous one carries
// over - neither its retained record, its loaded flag (which would read the new one as deleted) nor its form state.
// Declared before the location watcher, so that one already sees the new location's state
watch(
	(): string => props.id,
	(): void => {
		lastLocation.value = location.value;
		wasLocationLoaded.value = location.value !== null;
		remoteFormChanged.value = false;
		remoteFormResult.value = FormResult.NONE;
	}
);

const breadcrumbs = computed<{ label: string; route: RouteLocationResolvedGeneric }[]>(
	(): { label: string; route: RouteLocationResolvedGeneric }[] => {
		const items: { label: string; route: RouteLocationResolvedGeneric }[] = [
			{
				label: t('weatherModule.breadcrumbs.locations'),
				route: router.resolve({ name: RouteNames.WEATHER_LOCATIONS }),
			},
		];

		if (isDetailRoute.value) {
			items.push({
				label: t('weatherModule.breadcrumbs.locationDetail', { location: location.value?.name }),
				route: router.resolve({ name: RouteNames.WEATHER_LOCATION, params: { id: props.id } }),
			});
			items.push({
				label: t('weatherModule.breadcrumbs.editLocation'),
				route: router.resolve({ name: RouteNames.WEATHER_LOCATION_DETAIL_EDIT, params: { id: props.id } }),
			});
		} else {
			items.push({
				label: t('weatherModule.breadcrumbs.editLocation'),
				route: router.resolve({ name: RouteNames.WEATHER_LOCATION_EDIT, params: { id: props.id } }),
			});
		}

		return items;
	}
);

// The editor asks before a changed form is left; a confirmed discard, a save or a deleted record lets it go
const releaseForm = (): void => {
	remoteFormChanged.value = false;

	emit('update:remote-form-changed', false);
};

const onDiscard = (): void => {
	ElMessageBox.confirm(t('weatherModule.messages.confirmDiscard'), t('weatherModule.headings.discard'), {
		confirmButtonText: t('weatherModule.buttons.discard.title'),
		cancelButtonText: t('weatherModule.buttons.keepEditing.title'),
		type: 'warning',
	})
		.then((): void => {
			releaseForm();

			if (isDetailRoute.value) {
				if (inDrawer.value) {
					router.replace({ name: RouteNames.WEATHER_LOCATION, params: { id: props.id } });
				} else {
					router.push({ name: RouteNames.WEATHER_LOCATION, params: { id: props.id } });
				}
			} else {
				if (inDrawer.value) {
					router.replace({ name: RouteNames.WEATHER_LOCATIONS });
				} else {
					router.push({ name: RouteNames.WEATHER_LOCATIONS });
				}
			}
		})
		.catch((): void => {
			// Just ignore it
		});
};

const onSubmit = (): void => {
	remoteFormSubmit.value = true;
};

const onClose = (): void => {
	if (isDetailRoute.value) {
		if (inDrawer.value) {
			router.replace({ name: RouteNames.WEATHER_LOCATION, params: { id: props.id } });
		} else {
			router.push({ name: RouteNames.WEATHER_LOCATION, params: { id: props.id } });
		}
	} else {
		if (inDrawer.value) {
			router.replace({ name: RouteNames.WEATHER_LOCATIONS });
		} else {
			router.push({ name: RouteNames.WEATHER_LOCATIONS });
		}
	}
};

onBeforeMount((): void => {
	fetchLocation()
		.then((): void => {
			// Mark as loaded if location was successfully fetched
			if (location.value !== null) {
				wasLocationLoaded.value = true;
			}
			if (!isLoading.value && location.value === null && !wasLocationLoaded.value) {
				throw new WeatherException('Location not found');
			}
		})
		.catch((error: unknown): void => {
			const err = error as Error;

			if (err instanceof WeatherApiException && err.code === 404) {
				throw new WeatherException('Location not found');
			} else if (err instanceof WeatherException) {
				throw err;
			} else {
				throw new WeatherException('Something went wrong', err);
			}
		});
});

onMounted((): void => {
	emit('update:remote-form-changed', remoteFormChanged.value);
});

watch(
	(): FormResultType => remoteFormResult.value,
	(val: FormResultType): void => {
		if (val === FormResult.OK) {
			releaseForm();

			if (isDetailRoute.value) {
				if (inDrawer.value) {
					router.replace({ name: RouteNames.WEATHER_LOCATION, params: { id: props.id } });
				} else {
					router.push({ name: RouteNames.WEATHER_LOCATION, params: { id: props.id } });
				}
			} else {
				if (inDrawer.value) {
					router.replace({ name: RouteNames.WEATHER_LOCATIONS });
				} else {
					router.push({ name: RouteNames.WEATHER_LOCATIONS });
				}
			}
		}
	}
);

watch(
	(): boolean => remoteFormChanged.value,
	(val: boolean): void => {
		emit('update:remote-form-changed', val);
	}
);

watch(
	(): boolean => isLoading.value,
	(val: boolean): void => {
		// Only throw error if location was never loaded (initial load failed)
		if (!val && location.value === null && !wasLocationLoaded.value) {
			throw new WeatherException('Location not found');
		}
	}
);

// Also follows the removal state: a location that went missing while a removal was pending is checked again once
// that removal settles, so one confirmed gone by the refresh after a failed removal still warns and leaves. And the
// loading state: a location that went missing while a list was loading is checked again once that list settles
watch(
	(): [IWeatherLocation | null, boolean, boolean] => [location.value, isRemoving.value, isLoading.value],
	([val, , loading]: [IWeatherLocation | null, boolean, boolean], previous?: [IWeatherLocation | null, boolean, boolean]): void => {
		// A load ending on a location that never loaded is the loading watcher's to report
		if (val === null && !wasLocationLoaded.value && previous !== undefined && previous[2] !== loading) {
			return;
		}

		if (val !== null) {
			wasLocationLoaded.value = true;
			lastLocation.value = val;
		} else if (isRemoving.value) {
			// Removed from here: the store drops the location while the request is on its way and puts it back if it
			// fails, and the detail page leaves once it succeeds - so this form neither warns nor leaves
			return;
		} else if (wasLocationLoaded.value && !isLoading.value) {
			// Location was previously loaded but is now null - it was deleted
			releaseForm();

			// A removal made here that was reported as failed, yet went through after all, is no deletion made elsewhere
			if (wasRemovedHere()) {
				flashMessage.success(t('weatherModule.messages.locations.deleted'));
			} else {
				flashMessage.warning(t('weatherModule.messages.locations.deletedWhileEditing'), { duration: 0 });
			}
			// Redirect to locations list
			if (inDrawer.value) {
				router.replace({ name: RouteNames.WEATHER_LOCATIONS });
			} else {
				router.push({ name: RouteNames.WEATHER_LOCATIONS });
			}
		} else if (!isLoading.value && val === null && !wasLocationLoaded.value) {
			// Location was never loaded - initial load failed
			throw new WeatherException('Location not found');
		}
	}
);
</script>
