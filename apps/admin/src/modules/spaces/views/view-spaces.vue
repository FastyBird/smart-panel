<template>
	<app-breadcrumbs
		v-if="!isWizardRoute"
		:items="breadcrumbs"
	/>

	<view-header
		v-if="(isSpacesListRoute || inDrawer) && !isWizardRoute"
		:title="t('spacesModule.headings.list')"
		:subtitle="t('spacesModule.subHeadings.list')"
		icon="mdi:home-group"
		:actions="[
			{ icon: 'mdi:magnify', label: t('spacesModule.fields.search.placeholder'), handler: onSearch },
			{ icon: 'mdi:plus', label: t('spacesModule.buttons.add.title'), handler: onAddSpace },
		]"
	>
		<template #actions>
			<div class="flex items-center gap-2">
				<el-button
					v-if="enabledWizardOptions.length > 0"
					data-test-id="spaces-wizard"
					@click="onWizard"
				>
					<template #icon>
						<icon icon="mdi:wizard-hat" />
					</template>

					{{ t('spacesModule.buttons.wizard.title') }}
				</el-button>
				<el-button
					type="primary"
					plain
					class="ml-0!"
					data-test-id="spaces-add"
					@click="onAddSpace"
				>
					<template #icon>
						<icon icon="mdi:plus" />
					</template>

					{{ t('spacesModule.buttons.add.title') }}
				</el-button>
			</div>
		</template>
	</view-header>

	<!-- On phone the header's buttons give way to the app bar's search and add; the wizard keeps a row of its own -->
	<div
		v-if="isPhone && isSpacesListRoute && enabledWizardOptions.length > 0"
		class="flex px-3 pt-3"
	>
		<el-button
			class="flex-1"
			data-test-id="spaces-wizard-small"
			@click="onWizard"
		>
			<template #icon>
				<icon icon="mdi:wizard-hat" />
			</template>

			{{ t('spacesModule.buttons.wizard.title') }}
		</el-button>
	</div>

	<div
		v-if="(isSpacesListRoute || inDrawer) && !isWizardRoute"
		class="page-pad flex flex-col flex-1 min-h-0 box-border"
	>
		<!-- Template 4: add and edit open next to the list from tablet portrait up, as their own page on phone -->
		<edit-drawer-layout
			:open="showDrawer"
			:before-close="onCloseDrawer"
			@close="onCloseDrawer()"
		>
			<list-spaces
				ref="list"
				v-model:filters="filters"
				v-model:sort-by="sortBy"
				v-model:sort-dir="sortDir"
				v-model:paginate-size="paginateSize"
				v-model:paginate-page="paginatePage"
				v-model:view-mode="viewMode"
				:items="spacesPaginated"
				:all-items="spaces"
				:groups="spaceGroups"
				:page-count="spacesPageCount"
				:total-rows="totalRows"
				:loading="areLoading"
				:filters-active="filtersActive"
				@edit="onSpaceEdit"
				@remove="onSpaceRemove"
				@configure="onSpaceConfigure"
				@reset-filters="onResetFilters"
				@bulk-action="onBulkAction"
			/>

			<template #form>
				<view-error>
					<template #icon>
						<icon icon="mdi:home-group" />
					</template>
					<template #message>
						{{ t('spacesModule.messages.loadError') }}
					</template>

					<!-- Keyed by the space: switching from one space to another remounts the editor, so its save goes to the
					     space now shown and not to the one opened first -->
					<suspense>
						<router-view
							:key="formKey"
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

	<router-view
		v-if="isWizardRoute || (!isSpacesListRoute && !inDrawer)"
		:key="formKey"
		v-slot="{ Component }"
	>
		<component :is="Component" />
	</router-view>

	<!-- The space types with a setup wizard; skipped when there is only one -->
	<type-picker
		v-if="wizardPluginDialogVisible"
		:options="wizardPickerOptions"
		:model-value="null"
		:visible="wizardPluginDialogVisible"
		:title="t('spacesModule.headings.selectPlugin')"
		@update:model-value="onStartWizard"
		@update:visible="(visible: boolean) => (wizardPluginDialogVisible = visible)"
	/>
</template>

<script setup lang="ts">
import { computed, onBeforeMount, onBeforeUnmount, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useMeta } from 'vue-meta';
import { type RouteLocationRaw, type RouteLocationResolvedGeneric, useRoute, useRouter } from 'vue-router';

import { ElButton, ElMessageBox } from 'element-plus';

import { Icon } from '@iconify/vue';

import {
	AppBreadcrumbs,
	EditDrawerLayout,
	type IFlashMessageHandle,
	TypePicker,
	type TypePickerOption,
	ViewError,
	ViewHeader,
	provideEditDrawer,
	useFlashMessage,
	useLogger,
	useSizeClass,
} from '../../../common';
import { ListSpaces } from '../components/components';
import { useSpacesActions, useSpacesDataSource, useSpacesListCounts, useSpacesPlugins } from '../composables';
import { RouteNames } from '../spaces.constants';
import type { ISpace } from '../store/spaces.store.types';

defineOptions({
	name: 'ViewSpaces',
});

const route = useRoute();
const router = useRouter();
const { t } = useI18n();
const flashMessage = useFlashMessage();
const logger = useLogger();

useMeta({
	title: t('spacesModule.meta.spaces.list.title'),
});

const { isPhone } = useSizeClass();

const {
	fetchSpaces,
	spaces,
	spacesPaginated,
	spacesPageCount,
	spaceGroups,
	viewMode,
	totalRows,
	filters,
	filtersActive,
	sortBy,
	sortDir,
	paginateSize,
	paginatePage,
	areLoading,
	resetFilter,
} = useSpacesDataSource();
const spacesActions = useSpacesActions();
const { fetchCounts } = useSpacesListCounts();
const { wizardOptions } = useSpacesPlugins();
const enabledWizardOptions = computed(() => wizardOptions.value.filter((item) => !item.disabled));

const showDrawer = ref<boolean>(false);
const wizardPluginDialogVisible = ref<boolean>(false);

const list = ref<InstanceType<typeof ListSpaces> | null>(null);

const wizardPickerOptions = computed<TypePickerOption[]>((): TypePickerOption[] =>
	wizardOptions.value.map((item) => ({
		id: item.value,
		icon: 'mdi:puzzle-outline',
		name: item.label,
		description: item.description || undefined,
		disabled: item.disabled,
	}))
);

const remoteFormChanged = ref<boolean>(false);

const isSpacesListRoute = computed<boolean>((): boolean => {
	return route.name === RouteNames.SPACES;
});

// Template 4: forms open next to this page from tablet portrait up, as their own page on phone
const { inDrawer } = provideEditDrawer((): boolean => !isSpacesListRoute.value && route.name !== RouteNames.SPACES_WIZARD);

// One editor per space (and one for Add): a new key remounts the routed form
const formKey = computed<string>((): string => `${String(route.name)}:${typeof route.params?.id === 'string' ? route.params.id : ''}`);

const isWizardRoute = computed<boolean>((): boolean => {
	return route.name === RouteNames.SPACES_WIZARD;
});

const breadcrumbs = computed<{ label: string; route: RouteLocationResolvedGeneric }[]>(
	(): { label: string; route: RouteLocationResolvedGeneric }[] => {
		return [
			{
				label: t('spacesModule.breadcrumbs.spaces.list'),
				route: router.resolve({ name: RouteNames.SPACES }),
			},
		];
	}
);

const leaveForm = (): void => {
	if (inDrawer.value) {
		router.replace({ name: RouteNames.SPACES });
	} else {
		router.push({ name: RouteNames.SPACES });
	}
};

const onCloseDrawer = (done?: () => void): void => {
	if (!remoteFormChanged.value) {
		leaveForm();

		done?.();

		return;
	}

	ElMessageBox.confirm(t('spacesModule.texts.confirmDiscard'), t('spacesModule.headings.discard'), {
		confirmButtonText: t('spacesModule.buttons.yes.title'),
		cancelButtonText: t('spacesModule.buttons.no.title'),
		type: 'warning',
	})
		.then((): void => {
			leaveForm();

			done?.();
		})
		.catch((): void => {
			// Just ignore it
		});
};

// Next to a docked form the page stays usable: replacing a changed form asks first, as closing it does
const canReplaceOpenForm = async (): Promise<boolean> => {
	if (!showDrawer.value || !remoteFormChanged.value) {
		return true;
	}

	try {
		await ElMessageBox.confirm(t('spacesModule.texts.confirmDiscard'), t('spacesModule.headings.discard'), {
			confirmButtonText: t('spacesModule.buttons.yes.title'),
			cancelButtonText: t('spacesModule.buttons.no.title'),
			type: 'warning',
		});

		return true;
	} catch {
		return false;
	}
};

const onSpaceEdit = async (id: ISpace['id']): Promise<void> => {
	if (route.name === RouteNames.SPACES_EDIT && route.params.id === id) {
		return;
	}

	if (!(await canReplaceOpenForm())) {
		return;
	}

	if (inDrawer.value) {
		router.replace({
			name: RouteNames.SPACES_EDIT,
			params: {
				id,
			},
		});
	} else {
		router.push({
			name: RouteNames.SPACES_EDIT,
			params: {
				id,
			},
		});
	}
};

// Leaving for the configure page closes a docked form too, so a changed one asks first
const onSpaceConfigure = async (to: RouteLocationRaw): Promise<void> => {
	if (!(await canReplaceOpenForm())) {
		return;
	}

	router.push(to);
};

const onSpaceRemove = (id: ISpace['id']): void => {
	spacesActions.remove(id);
};

const onBulkAction = (action: string, items: ISpace[]): void => {
	switch (action) {
		case 'delete':
			spacesActions.bulkRemove(items);
			break;
	}
};

const onAddSpace = async (): Promise<void> => {
	if (route.name === RouteNames.SPACES_ADD || !(await canReplaceOpenForm())) {
		return;
	}

	if (inDrawer.value) {
		router.replace({
			name: RouteNames.SPACES_ADD,
		});
	} else {
		router.push({
			name: RouteNames.SPACES_ADD,
		});
	}
};

const onResetFilters = (): void => {
	resetFilter();
};

// The phone app bar's Search action
const onSearch = (): void => {
	list.value?.focusSearch();
};

const onWizard = async (): Promise<void> => {
	if (!(await canReplaceOpenForm())) {
		return;
	}

	if (enabledWizardOptions.value.length === 1 && enabledWizardOptions.value[0]) {
		onStartWizard(enabledWizardOptions.value[0].value);
		return;
	}

	wizardPluginDialogVisible.value = true;
};

const onStartWizard = (type: string): void => {
	wizardPluginDialogVisible.value = false;

	router.push({
		name: RouteNames.SPACES_WIZARD,
		params: {
			type,
		},
	});
};

/*
 * The Devices and Displays columns stay a dash while their devices or displays are not loaded; the list itself still
 * works. A failed load says so, with a button to try again in place, and is also tried again each time the list comes
 * back (a form or the wizard closed, the view entered again). Stores already loaded are not fetched again. Only one
 * failure message is shown: a later failure replaces it, a load that succeeds closes it, and so does leaving the list
 * (for the wizard, a phone form or another view). Only the latest load decides the message, and a load that answers
 * while the list is not shown opens none; the list tries again when it comes back. The list can also come back beside a
 * docked form without its own route (the wizard or a phone form going straight to an edit drawer): it then tries
 * again only when the counts are not loaded yet, so going back to the list route does not load them twice.
 */
let countsError: IFlashMessageHandle | null = null;
let countsLoad = 0;
let countsLoaded = false;
let unmounted = false;

// The list stays shown next to a docked form, not behind the wizard or a phone form
const isListShown = computed<boolean>((): boolean => (isSpacesListRoute.value || inDrawer.value) && !isWizardRoute.value);

const closeCountsError = (): void => {
	countsError?.close();

	countsError = null;
};

const loadCounts = (): void => {
	const load = ++countsLoad;

	fetchCounts()
		.then((): void => {
			if (load !== countsLoad) {
				return;
			}

			countsLoaded = true;

			closeCountsError();
		})
		.catch((error: unknown): void => {
			logger.warn('[SPACES] Failed to load devices or displays for the spaces list counts', error);

			if (load !== countsLoad) {
				return;
			}

			countsLoaded = false;

			closeCountsError();

			if (unmounted || !isListShown.value) {
				return;
			}

			countsError = flashMessage.error(t('spacesModule.messages.countsNotLoaded'), {
				action: { label: t('spacesModule.buttons.retry.title'), onClick: loadCounts },
			});
		});
};

onBeforeUnmount((): void => {
	unmounted = true;

	closeCountsError();
});

watch(isSpacesListRoute, (value: boolean): void => {
	if (value) {
		loadCounts();
	}
});

watch(isListShown, (value: boolean): void => {
	if (!value) {
		closeCountsError();

		return;
	}

	// The list route watcher already loads them when the list comes back on its own route
	if (!isSpacesListRoute.value && !countsLoaded) {
		loadCounts();
	}
});

onBeforeMount((): void => {
	fetchSpaces().catch((): void => {
		flashMessage.error(t('spacesModule.messages.loadError'));
	});

	loadCounts();

	showDrawer.value = route.matched.find((matched) => matched.name === RouteNames.SPACES_ADD || matched.name === RouteNames.SPACES_EDIT) !== undefined;
});

watch(
	(): string => route.path,
	(): void => {
		showDrawer.value =
			route.matched.find((matched) => matched.name === RouteNames.SPACES_ADD || matched.name === RouteNames.SPACES_EDIT) !== undefined;
	}
);
</script>
