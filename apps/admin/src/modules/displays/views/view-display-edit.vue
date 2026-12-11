<template>
	<view-header
		:title="shownDisplay?.name || shownDisplay?.macAddress || ''"
		:subtitle="t('displaysModule.breadcrumbs.displays.edit')"
		icon="mdi:monitor"
		left="close"
		:primary="{ label: t('displaysModule.buttons.save.title'), handler: onSubmit }"
		@back="() => (remoteFormChanged ? onDiscard() : onClose())"
	/>

	<app-breadcrumbs :items="breadcrumbs" />

	<div
		v-loading="isLoading || shownDisplay === null"
		:element-loading-text="t('displaysModule.texts.loadingDisplay')"
		class="flex flex-col overflow-hidden h-full"
	>
		<el-scrollbar
			v-if="shownDisplay !== null"
			class="grow-1 p-2 tp:px-4"
		>
			<display-edit-form
				:key="shownDisplay.id"
				v-model:remote-form-submit="remoteFormSubmit"
				v-model:remote-form-result="remoteFormResult"
				v-model:remote-form-reset="remoteFormReset"
				v-model:remote-form-changed="remoteFormChanged"
				:display="shownDisplay"
			/>
		</el-scrollbar>

		<!-- Wherever the phone app bar is not there to carry Save: in the drawer, and on a page kept open past 720 px -->
		<form-footer
			v-if="shownDisplay !== null"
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
import { computed, inject, onBeforeMount, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useMeta } from 'vue-meta';
import { type RouteLocationResolvedGeneric, useRoute, useRouter } from 'vue-router';

import { ElMessageBox, ElScrollbar, vLoading } from 'element-plus';

import { AppBreadcrumbs, FormFooter, ViewHeader, useEditDrawer, useFlashMessage, useSizeClass, useUuid } from '../../../common';
import { usePages } from '../../dashboard/composables/composables';
import { useSpaces } from '../../spaces/composables';
import { useLocations as useWeatherLocations } from '../../weather/composables/composables';
import { DisplayEditForm } from '../components/components';
import { useDisplay } from '../composables/composables';
import { DISPLAY_OWN_REMOVAL_KEY, FormResult, type FormResultType, RouteNames } from '../displays.constants';
import { DisplaysApiException, DisplaysException } from '../displays.exceptions';
import type { IDisplay } from '../store/displays.store.types';

import type { IViewDisplayEditProps } from './view-display-edit.types';

defineOptions({
	name: 'ViewDisplayEdit',
});

const props = defineProps<IViewDisplayEditProps>();

const emit = defineEmits<{
	(e: 'update:remote-form-changed', formChanged: boolean): void;
}>();

const route = useRoute();
const router = useRouter();
const { t } = useI18n();
const { meta } = useMeta({});
const flashMessage = useFlashMessage();

const { validate: validateUuid } = useUuid();

// Template 4: in the drawer from tablet portrait up, its own page on phone
const { inDrawer } = useEditDrawer();
const { isPhone } = useSizeClass();

// Track if display was previously loaded to detect deletion
const wasDisplayLoaded = ref<boolean>(false);

const displayId = computed(() => props.id);
const { display, isLoading, isRemoving, wasRemovedHere, fetchDisplay } = useDisplay(displayId);

// The detail page this form is open in removes the display itself: from its confirmation until it has left for the
// list, so a removal that settles before the form closes is not reported as a deletion made elsewhere
const isOwnRemoval = inject(DISPLAY_OWN_REMOVAL_KEY, (): boolean => false);

const isRemovedFromPage = computed<boolean>((): boolean => isOwnRemoval(props.id));

// The display the form edits. While a removal started elsewhere is on its way the store has already dropped the
// display, so the last one seen stays here and the form keeps its unsaved input; if the removal fails the store
// puts the display back, and once it is confirmed the watcher below discards the form. It is used only under the
// route of the display it was taken from
const lastDisplay = ref<IDisplay | null>(display.value);

const shownDisplay = computed<IDisplay | null>(
	() => display.value ?? (isRemoving.value && lastDisplay.value?.id === props.id ? lastDisplay.value : null)
);

// Cross-module data needed by display edit form
const { fetchSpaces, firstLoadFinished: spacesLoaded } = useSpaces();
const { fetchPages, loaded: pagesLoaded } = usePages();
const { fetchLocations: fetchWeatherLocations, loaded: weatherLoaded } = useWeatherLocations();

if (!validateUuid(props.id)) {
	throw new Error('Display identifier is not valid');
}

const remoteFormSubmit = ref<boolean>(false);
const remoteFormResult = ref<FormResultType>(FormResult.NONE);
const remoteFormReset = ref<boolean>(false);
const remoteFormChanged = ref<boolean>(false);

// The router keeps this view mounted when it moves to another display: nothing kept for the previous one carries
// over - neither its retained record, its loaded flag (which would read the new one as deleted) nor its form state.
// Declared before the display watcher, so that one already sees the new display's state
watch(
	(): string => props.id,
	(): void => {
		lastDisplay.value = display.value;
		wasDisplayLoaded.value = display.value !== null;
		remoteFormChanged.value = false;
		remoteFormResult.value = FormResult.NONE;
	}
);

const isDetailRoute = computed<boolean>(
	(): boolean =>
		route.matched.find((matched) => {
			return matched.name === RouteNames.DISPLAY;
		}) !== undefined
);

const breadcrumbs = computed<{ label: string; route: RouteLocationResolvedGeneric }[]>(
	(): { label: string; route: RouteLocationResolvedGeneric }[] => {
		const items = [
			{
				label: t('displaysModule.breadcrumbs.displays.list'),
				route: router.resolve({ name: RouteNames.DISPLAYS }),
			},
		];

		if (isDetailRoute.value) {
			items.push({
				label: t('displaysModule.breadcrumbs.displays.detail', { display: display.value?.name || display.value?.macAddress }),
				route: router.resolve({ name: RouteNames.DISPLAY, params: { id: props.id } }),
			});
			items.push({
				label: t('displaysModule.breadcrumbs.displays.edit'),
				route: router.resolve({ name: RouteNames.DISPLAY_EDIT, params: { id: props.id } }),
			});
		} else {
			items.push({
				label: t('displaysModule.breadcrumbs.displays.edit'),
				route: router.resolve({ name: RouteNames.DISPLAYS_EDIT, params: { id: props.id } }),
			});
		}

		return items;
	}
);

// Back to where the form opened from: the display's detail page or the list
const leave = (): void => {
	const to = isDetailRoute.value ? { name: RouteNames.DISPLAY, params: { id: props.id } } : { name: RouteNames.DISPLAYS };

	if (inDrawer.value) {
		router.replace(to);
	} else {
		router.push(to);
	}
};

const onDiscard = (): void => {
	ElMessageBox.confirm(t('displaysModule.texts.confirmDiscard'), t('displaysModule.headings.discard'), {
		confirmButtonText: t('displaysModule.buttons.discard.title'),
		cancelButtonText: t('displaysModule.buttons.keepEditing.title'),
		type: 'warning',
	})
		.then((): void => {
			leave();
		})
		.catch((): void => {
			// Just ignore it
		});
};

const onSubmit = (): void => {
	remoteFormSubmit.value = true;
};

const onClose = (): void => {
	leave();
};

onBeforeMount(async (): Promise<void> => {
	// Eagerly fetch cross-module data so edit form has it when it mounts
	if (!spacesLoaded.value) {
		fetchSpaces();
	}
	if (!pagesLoaded.value) {
		fetchPages();
	}
	if (!weatherLoaded.value) {
		fetchWeatherLocations();
	}

	fetchDisplay()
		.then((): void => {
			if (!isLoading.value && display.value === null && !wasDisplayLoaded.value) {
				throw new DisplaysException('Display not found');
			}
			// Mark as loaded if display was successfully fetched
			if (display.value !== null) {
				wasDisplayLoaded.value = true;
			}
		})
		.catch((error: unknown): void => {
			const err = error as Error;

			if (err instanceof DisplaysApiException && err.code === 404) {
				throw new DisplaysException('Display not found');
			} else {
				throw new DisplaysException('Something went wrong', err);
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
			leave();
		}
	}
);

watch(
	(): boolean => isLoading.value,
	(val: boolean): void => {
		// Only throw error if display was never loaded (initial load failed)
		if (!val && display.value === null && !wasDisplayLoaded.value) {
			throw new DisplaysException('Display not found');
		}
	}
);

// Also follows the removal state: a display that went missing while a removal was pending is checked again once
// that removal settles, so one confirmed gone by the refresh after a failed removal still warns and leaves. And the
// loading state: a display that went missing while a list was loading is checked again once that list settles
watch(
	(): [IDisplay | null, boolean, boolean] => [display.value, isRemoving.value || isRemovedFromPage.value, isLoading.value],
	([val, , loading]: [IDisplay | null, boolean, boolean], previous?: [IDisplay | null, boolean, boolean]): void => {
		// A load ending on a display that never loaded is the loading watcher's to report
		if (val === null && !wasDisplayLoaded.value && previous !== undefined && previous[2] !== loading) {
			return;
		}

		if (val !== null) {
			wasDisplayLoaded.value = true;
			lastDisplay.value = val;
			meta.title = t('displaysModule.meta.displays.edit.title', { display: display.value?.name || display.value?.macAddress });
		} else if (isRemoving.value || isRemovedFromPage.value) {
			// Removed from here: the store drops the display while the request is on its way and puts it back if it
			// fails, and the detail page leaves once it succeeds - so this form neither warns nor leaves
			return;
		} else if (wasDisplayLoaded.value && !isLoading.value) {
			// Display was previously loaded but is now null - it was deleted. A removal made here that was reported as
			// failed, yet went through after all, is no deletion made elsewhere; the detail page says so itself
			if (!wasRemovedHere()) {
				flashMessage.warning(t('displaysModule.messages.deletedWhileEditing'), { duration: 0 });
			} else if (!isDetailRoute.value) {
				flashMessage.success(t('displaysModule.messages.removed'));
			}
			// Redirect to displays list
			if (inDrawer.value) {
				router.replace({ name: RouteNames.DISPLAYS });
			} else {
				router.push({ name: RouteNames.DISPLAYS });
			}
		} else if (!isLoading.value && val === null && !wasDisplayLoaded.value) {
			// Display was never loaded - initial load failed
			throw new DisplaysException('Display not found');
		}
	},
	{ immediate: true }
);

watch(
	(): boolean => remoteFormChanged.value,
	(val: boolean): void => {
		emit('update:remote-form-changed', val);
	}
);
</script>
