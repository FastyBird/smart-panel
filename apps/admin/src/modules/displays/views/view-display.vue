<template>
	<app-breadcrumbs :items="breadcrumbs" />

	<view-header
		v-if="isDetailRoute || inDrawer"
		:title="display?.name || display?.macAddress || t('displaysModule.detail.title')"
		:subtitle="t('displaysModule.detail.title')"
		icon="mdi:monitor"
		:actions="appBarActions"
		@back="onBack"
	>
		<!-- Labelled Edit and Manage tokens; Remove (destructive) lives in the more menu (spec section 4) -->
		<template #actions>
			<template v-if="display">
				<el-button
					:aria-label="t('displaysModule.aria.edit', { display: display.name || display.macAddress })"
					:disabled="isRemoving"
					plain
					data-test-id="display-edit"
					@click="onEdit"
				>
					<template #icon>
						<icon icon="mdi:pencil-outline" />
					</template>
					{{ t('displaysModule.buttons.edit.title') }}
				</el-button>

				<el-button
					plain
					data-test-id="display-manage-tokens"
					@click="onManageTokens"
				>
					<template #icon>
						<icon icon="mdi:key-outline" />
					</template>
					{{ t('displaysModule.buttons.manageTokens.title') }}
				</el-button>

				<el-tooltip
					:content="t('displaysModule.buttons.more.title')"
					placement="top"
				>
					<el-dropdown
						trigger="click"
						placement="bottom-end"
						@command="onMoreCommand"
					>
						<el-button
							:aria-label="t('displaysModule.aria.more', { display: display.name || display.macAddress })"
							plain
							data-test-id="display-more"
						>
							<template #icon>
								<icon icon="mdi:dots-horizontal" />
							</template>
						</el-button>

						<template #dropdown>
							<el-dropdown-menu>
								<el-dropdown-item
									command="remove"
									class="text-danger!"
									data-test-id="display-remove"
								>
									{{ t('displaysModule.buttons.remove.title') }}
								</el-dropdown-item>
							</el-dropdown-menu>
						</template>
					</el-dropdown>
				</el-tooltip>
			</template>
		</template>
	</view-header>

	<div
		v-if="isDetailRoute || inDrawer"
		class="page-pad flex flex-col flex-1 min-h-0 box-border"
	>
		<!-- Template 4: edit opens next to the detail from tablet portrait up, as its own page on phone -->
		<edit-drawer-layout
			:open="showDrawer"
			:before-close="onCloseDrawer"
			@close="onCloseDrawer()"
		>
			<!-- Template 3: the summary card, then the tabs; the page scrolls as one -->
			<div
				v-if="display"
				class="flex flex-col gap-4 flex-1 min-h-0 overflow-y-auto"
			>
				<display-summary :display="display" />

				<el-tabs
					:model-value="activeTab"
					@tab-change="onTabChange"
				>
					<el-tab-pane name="overview">
						<template #label>
							<span class="inline-flex items-center gap-2">
								<icon icon="mdi:monitor-dashboard" />
								{{ t('displaysModule.detail.tabs.overview') }}
							</span>
						</template>

						<display-overview
							ref="overview"
							:key="display.id"
							:active="activeTab === 'overview' && !showDrawer"
							:display="display"
							:disabled="showDrawer || openingEdit"
						/>
					</el-tab-pane>

					<el-tab-pane name="tokens">
						<template #label>
							<span class="inline-flex items-center gap-2">
								<icon icon="mdi:key-outline" />
								{{
									tokensCount === null ? t('displaysModule.detail.tabs.tokens') : t('displaysModule.detail.tabs.tokensCount', { count: tokensCount })
								}}
							</span>
						</template>

						<display-tokens
							:key="display.id"
							:display="display"
							@count="(count: number | null) => (tokensCount = count)"
						/>
					</el-tab-pane>
				</el-tabs>
			</div>

			<state-view
				v-else-if="isLoading || isRemoving || isStoreRemoving"
				kind="loading"
				icon="mdi:monitor"
				:title="t('displaysModule.texts.loadingDisplay')"
			/>

			<state-view
				v-else
				kind="not-found"
				icon="mdi:monitor"
				:title="t('displaysModule.messages.notFound')"
			>
				<template #action>
					<el-button
						plain
						@click="onBack"
					>
						{{ t('displaysModule.buttons.back.title') }}
					</el-button>
				</template>
			</state-view>

			<template #form>
				<view-error>
					<template #icon>
						<icon icon="mdi:monitor" />
					</template>
					<template #message>
						{{ t('displaysModule.messages.loadError') }}
					</template>

					<suspense>
						<router-view v-slot="{ Component }">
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
		v-else
		v-slot="{ Component }"
	>
		<component :is="Component" />
	</router-view>
</template>

<script setup lang="ts">
import { computed, onBeforeMount, onBeforeUnmount, provide, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useMeta } from 'vue-meta';
import { type RouteLocationResolvedGeneric, useRoute, useRouter } from 'vue-router';

import { ElButton, ElDropdown, ElDropdownItem, ElDropdownMenu, ElMessageBox, ElTabPane, ElTabs, ElTooltip } from 'element-plus';

import { Icon } from '@iconify/vue';

import {
	type AppBarAction,
	AppBreadcrumbs,
	EditDrawerLayout,
	StateView,
	ViewError,
	ViewHeader,
	provideEditDrawer,
	useFlashMessage,
} from '../../../common';
import { usePages } from '../../dashboard/composables/composables';
import { useSpaces } from '../../spaces/composables';
import DisplayOverview from '../components/display-overview.vue';
import DisplaySummary from '../components/display-summary.vue';
import DisplayTokens from '../components/display-tokens.vue';
import { useDisplay, useDisplaysActions } from '../composables/composables';
import { DISPLAY_OWN_REMOVAL_KEY, RouteNames } from '../displays.constants';
import type { IDisplay } from '../store/displays.store.types';

import type { IViewDisplayProps } from './view-display.types';

defineOptions({
	name: 'ViewDisplay',
});

const props = defineProps<IViewDisplayProps>();

const route = useRoute();
const router = useRouter();
const { t } = useI18n();
const { meta } = useMeta({});
const flashMessage = useFlashMessage();

const displayId = computed(() => props.id);
// `isRemoving` is the store's: a removal of this display started anywhere (the list, the edit form) is on its way
const { display, isLoading, isRemoving: isStoreRemoving } = useDisplay(displayId);
const displayActions = useDisplaysActions();

const overview = ref<InstanceType<typeof DisplayOverview> | null>(null);

const tokensCount = ref<number | null>(null);

// The summary names the assigned space and the home page
const { fetchSpaces, firstLoadFinished: spacesLoaded } = useSpaces();
const { fetchPages, loaded: pagesLoaded } = usePages();

// Track which display was loaded, to detect its deletion. The router reuses this page across display IDs: a display
// loaded under another ID says nothing about the shown one, so a missing ID shows the not-found state, not a deletion
const loadedDisplayId = ref<IDisplay['id'] | null>(null);

const wasDisplayLoaded = computed<boolean>((): boolean => loadedDisplayId.value === props.id);

// The displays whose removal this page confirmed: leaving for the list then is no surprise to warn about. The
// router reuses this page across display IDs, so only the shown display's own removal counts
const removingIds = ref<IDisplay['id'][]>([]);

const isRemoving = computed<boolean>((): boolean => removingIds.value.includes(props.id));

provide(DISPLAY_OWN_REMOVAL_KEY, (id: string): boolean => removingIds.value.includes(id));

// The displays with a removal under way, from its first dialog until its request settles. A second Remove of one of them
// is ignored, so it cannot open another confirmation whose ending would clear the first removal's state early
const removalsInFlight = new Set<IDisplay['id']>();

const remoteFormChanged = ref<boolean>(false);

// The tabs are routes, so a link can open Access tokens straight away
const isDetailRoute = computed<boolean>((): boolean => route.name === RouteNames.DISPLAY || route.name === RouteNames.DISPLAY_TOKENS);

const showDrawer = computed<boolean>((): boolean => route.name === RouteNames.DISPLAY_EDIT);

// Template 4: the edit form opens next to this page from tablet portrait up, as its own page on phone
const { inDrawer } = provideEditDrawer((): boolean => showDrawer.value);

const tabRoute = (tab: 'overview' | 'tokens') => ({
	name: tab === 'tokens' ? RouteNames.DISPLAY_TOKENS : RouteNames.DISPLAY,
	params: { id: props.id },
});

// The tab stays as it was while the edit form is open over it
const activeTab = ref<'overview' | 'tokens'>(route.name === RouteNames.DISPLAY_TOKENS ? 'tokens' : 'overview');

watch(
	(): unknown => route.name,
	(name: unknown, previous: unknown): void => {
		// The edit form leaves for the display's base route on save, Close and Discard, wherever it was opened from
		// (drawer or phone page). Coming back from it keeps the tab that was open, and the route follows that tab
		if (previous === RouteNames.DISPLAY_EDIT && name === RouteNames.DISPLAY && activeTab.value === 'tokens') {
			remoteFormChanged.value = false;

			router.replace(tabRoute('tokens'));

			return;
		}

		if (name === RouteNames.DISPLAY) {
			activeTab.value = 'overview';
		} else if (name === RouteNames.DISPLAY_TOKENS) {
			activeTab.value = 'tokens';
		}

		// The changed flag belongs to the open edit form; once it is gone, the next one starts clean
		if (name !== RouteNames.DISPLAY_EDIT) {
			remoteFormChanged.value = false;
		}
	}
);

const breadcrumbs = computed<{ label: string; route: RouteLocationResolvedGeneric }[]>(
	(): { label: string; route: RouteLocationResolvedGeneric }[] => {
		const items = [
			{
				label: t('displaysModule.breadcrumbs.displays.list'),
				route: router.resolve({ name: RouteNames.DISPLAYS }),
			},
			{
				label: t('displaysModule.breadcrumbs.displays.detail', { display: display.value?.name || display.value?.macAddress }),
				route: router.resolve({ name: RouteNames.DISPLAY, params: { id: props.id } }),
			},
		];

		if (activeTab.value === 'tokens') {
			items.push({
				label: t('displaysModule.breadcrumbs.displays.tokens'),
				route: router.resolve({ name: RouteNames.DISPLAY_TOKENS, params: { id: props.id } }),
			});
		}

		return items;
	}
);

const onTabChange = (tab: string | number): void => {
	activeTab.value = tab === 'tokens' ? 'tokens' : 'overview';

	// With the edit form open the route belongs to it; the tab follows when it closes
	if (!showDrawer.value) {
		router.replace(tabRoute(activeTab.value));
	}
};

const confirmDiscard = async (): Promise<boolean> => {
	try {
		await ElMessageBox.confirm(t('displaysModule.texts.confirmDiscard'), t('displaysModule.headings.discard'), {
			confirmButtonText: t('displaysModule.buttons.discard.title'),
			cancelButtonText: t('displaysModule.buttons.keepEditing.title'),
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

	router.replace(tabRoute(activeTab.value));

	done?.();
};

// The live settings take no changes from Edit until the form is open
const openingEdit = ref<boolean>(false);

// The user can be on another page by the time the live settings are saved
let left = false;

onBeforeUnmount((): void => {
	left = true;
});

const onEdit = async (): Promise<void> => {
	// A second click would end the lock of the first one early
	if (openingEdit.value) {
		return;
	}

	const { id } = props;

	openingEdit.value = true;

	try {
		// The form sends all settings back: opened before a live change is saved, it would undo that change
		await overview.value?.settled();

		if (left || showDrawer.value || isRemoving.value || props.id !== id || !isDetailRoute.value) {
			return;
		}

		const to = { name: RouteNames.DISPLAY_EDIT, params: { id: props.id } };

		await (inDrawer.value ? router.replace(to) : router.push(to));
	} finally {
		openingEdit.value = false;
	}
};

// The phone bar holds two icons and no menu: Edit and Remove. Manage tokens is the Access tokens tab under it
const appBarActions = computed<AppBarAction[]>((): AppBarAction[] =>
	display.value
		? [
				{ icon: 'mdi:pencil-outline', label: t('displaysModule.buttons.edit.title'), handler: onEdit, disabled: isRemoving.value },
				{ icon: 'mdi:trash-can-outline', label: t('displaysModule.buttons.remove.title'), handler: (): void => void onMoreCommand('remove') },
			]
		: []
);

const onManageTokens = (): void => {
	onTabChange('tokens');
};

const onMoreCommand = async (command: 'remove'): Promise<void> => {
	if (command !== 'remove') {
		return;
	}

	// Taken before any dialog: the page can move on to another display while one is open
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

const removeFlow = async (removedId: IDisplay['id']): Promise<void> => {
	// Removing leaves the page: unsaved changes in the open edit form are confirmed first, as on Back
	if (showDrawer.value && remoteFormChanged.value && !(await confirmDiscard())) {
		return;
	}

	// The page moved on to another display while the discard dialog was open: Remove was meant for this one
	if (props.id !== removedId) {
		return;
	}

	// The form closes before the removal is confirmed, so nothing can be typed into it that would then be lost
	if (showDrawer.value) {
		await router.replace(tabRoute(activeTab.value));

		if (props.id !== removedId || showDrawer.value) {
			return;
		}
	}

	// Confirms first; a cancel or a failure leaves the display in the store. The flag is set only once the user
	// confirms, so a deletion from elsewhere while the dialog is open still warns. The store drops the display before
	// the request ends and puts it back when the request fails, so the page leaves only once the request succeeded.
	// Once confirmed the edit form closes (it holds nothing unsaved by now) and Edit stays off until the request settles
	const removed = await displayActions.remove(removedId, {
		onConfirmed: (): void => {
			removingIds.value = [...removingIds.value, removedId];

			// Only this display's own form: the page may have moved on while the confirmation was open
			if (showDrawer.value && props.id === removedId) {
				router.replace({ name: RouteNames.DISPLAY, params: { id: removedId } });
			}
		},
	});

	// The request can take a while and Back and the breadcrumbs stay usable: leave only from this display's own page
	const current = router.currentRoute.value;
	const onOwnPage = current.params.id === removedId && current.matched.some((record) => record.name === RouteNames.DISPLAY);

	if (removed && onOwnPage) {
		// The removal stays this page's own until the list is shown: an edit form still open on the display (the
		// request settled before it closed) must not report it as a deletion made elsewhere
		try {
			await router.replace({ name: RouteNames.DISPLAYS });
		} finally {
			removingIds.value = removingIds.value.filter((id) => id !== removedId);
		}

		return;
	}

	removingIds.value = removingIds.value.filter((id) => id !== removedId);

	if (!onOwnPage) {
		return;
	}

	if (!removed && display.value === null) {
		// The removal failed, yet the refresh after it found the display gone: the watcher kept quiet while the
		// request was pending, so this is the deletion it would have reported
		onDisplayGone();
	}
};

const onDisplayGone = (): void => {
	if (!wasDisplayLoaded.value || isLoading.value) {
		return;
	}

	flashMessage.warning(t('displaysModule.messages.deletedWhileEditing'), { duration: 0 });

	router.replace({ name: RouteNames.DISPLAYS });
};

const onBack = async (): Promise<void> => {
	if (showDrawer.value && remoteFormChanged.value && !(await confirmDiscard())) {
		return;
	}

	router.push({ name: RouteNames.DISPLAYS });
};

onBeforeMount((): void => {
	if (display.value !== null) {
		loadedDisplayId.value = display.value.id;
	}

	if (!spacesLoaded.value) {
		fetchSpaces().catch((): void => undefined);
	}

	if (!pagesLoaded.value) {
		fetchPages();
	}
});

// Also follows the store's removal state: the store drops a display while its removal is on its way and puts it back
// when that fails, so a missing display is checked again once a removal started elsewhere settles. And the loading
// state: a display that went missing while its read was on its way is checked again once that read settles
watch(
	(): [IDisplay | null, boolean, boolean] => [display.value, isStoreRemoving.value, isLoading.value],
	([val]: [IDisplay | null, boolean, boolean]): void => {
		if (val !== null) {
			loadedDisplayId.value = val.id;
			meta.title = t('displaysModule.meta.displays.detail.title', { display: val.name || val.macAddress });
		} else if (isRemoving.value || isStoreRemoving.value) {
			// A removal is on its way: this page's own leaves once the request succeeded, and one started elsewhere is
			// checked again when it settles
			return;
		} else {
			// The display was deleted while it was open
			onDisplayGone();
		}
	},
	{ immediate: true }
);
</script>
