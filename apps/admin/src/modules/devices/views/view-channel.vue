<template>
	<template v-if="!notFound">
		<app-breadcrumbs :items="breadcrumbs" />

		<view-header
			v-if="isChannelRoute || inDrawer"
			:title="channel?.name ?? t('devicesModule.subHeadings.channels.detail')"
			:subtitle="t('devicesModule.subHeadings.channels.detail')"
			:icon="channelIcon(channel?.category)"
			:actions="phoneActions"
			@back="onClose"
		>
			<template #actions>
				<div
					v-if="!isManagedDisplay(channel)"
					class="flex items-center gap-2"
				>
					<el-button
						data-test-id="channel-edit"
						@click="onChannelEdit"
					>
						<template #icon>
							<icon icon="mdi:pencil-outline" />
						</template>

						{{ t('devicesModule.buttons.edit.title') }}
					</el-button>

					<el-button
						type="primary"
						class="ml-0!"
						:disabled="!canAddAnotherProperty"
						data-test-id="channel-add-property"
						@click="onPropertyAdd"
					>
						<template #icon>
							<icon icon="mdi:plus" />
						</template>

						{{ t('devicesModule.buttons.addProperty.title') }}
					</el-button>
				</div>
			</template>
		</view-header>
	</template>

	<!-- Channel not found -->
	<state-view
		v-if="notFound"
		kind="not-found"
		icon="mdi:chip"
		:title="t('devicesModule.messages.channels.notFound')"
		:heading-level="1"
	>
		<template #action>
			<el-button
				plain
				@click="onClose"
			>
				{{ t('devicesModule.buttons.back.title') }}
			</el-button>
		</template>
	</state-view>

	<div
		v-else-if="isChannelRoute || inDrawer"
		class="page-pad grow-1 flex flex-col gap-2 box-border overflow-hidden"
	>
		<edit-drawer-layout
			:open="showDrawer"
			:routeless="adjustList"
			:before-close="onCloseDrawer"
			@close="onCloseDrawer()"
		>
			<channel-summary
				v-if="channel"
				:key="channel.id"
				:channel="channel"
				class="mb-4 shrink-0"
			/>

			<list-channels-properties
				v-model:filters="filters"
				v-model:sort-by="sortBy"
				v-model:sort-dir="sortDir"
				v-model:paginate-size="paginateSize"
				v-model:paginate-page="paginatePage"
				:items="propertiesPaginated"
				:all-items="properties"
				:total-rows="totalRows"
				:loading="areLoading"
				:filters-active="filtersActive"
				@edit="onPropertyEdit"
				@remove="onPropertyRemove"
				@adjust-list="onAdjustList"
				@reset-filters="onResetFilters"
			/>

			<template #form>
				<template v-if="showDrawer">
					<list-channels-properties-adjust
						v-if="adjustList"
						v-model:filters="filters"
						:filters-active="filtersActive"
						@reset-filters="onResetFilters"
					/>

					<view-error v-else>
						<template #icon>
							<icon icon="mdi:tune" />
						</template>
						<template #message>
							{{ t('devicesModule.messages.misc.requestError') }}
						</template>

						<suspense>
							<router-view
								:key="route.path"
								v-slot="{ Component }"
							>
								<component
									:is="Component"
									v-model:remote-form-changed="remoteFormChanged"
									:channel="channel"
								/>
							</router-view>
						</suspense>
					</view-error>
				</template>
			</template>
		</edit-drawer-layout>
	</div>

	<router-view
		v-else
		:key="route.path"
		v-slot="{ Component }"
	>
		<component
			:is="Component"
			:channel="channel"
		/>
	</router-view>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeMount, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useMeta } from 'vue-meta';
import { type RouteLocationRaw, type RouteLocationResolvedGeneric, useRoute, useRouter } from 'vue-router';

import { ElButton, ElMessageBox } from 'element-plus';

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
	useUuid,
} from '../../../common';
import { ChannelSummary, ListChannelsProperties, ListChannelsPropertiesAdjust } from '../components/components';
import {
	channelIcon,
	useChannel,
	useChannelSpecification,
	useChannelsActions,
	useChannelsPropertiesActions,
	useChannelsPropertiesDataSource,
	useDiscardGuard,
} from '../composables/composables';
import { RouteNames } from '../devices.constants';
import { DevicesApiException } from '../devices.exceptions';
import { isManagedDisplay } from '../managed-display';
import type { IChannelProperty } from '../store/channels.properties.store.types';
import type { IChannel } from '../store/channels.store.types';

import type { IViewChannelProps } from './view-channel.types';

defineOptions({
	name: 'ViewChannel',
});

const props = defineProps<IViewChannelProps>();

const route = useRoute();
const router = useRouter();
const { t } = useI18n();
const { meta } = useMeta({});
const flashMessage = useFlashMessage();

const { validate: validateUuid } = useUuid();

const { channel, isLoading, fetchChannel } = useChannel({ id: props.id });

// Track if channel was previously loaded to detect deletion
const wasChannelLoaded = ref<boolean>(false);
const notFound = ref<boolean>(false);
const { canAddAnotherProperty } = useChannelSpecification({ id: props.id });
const {
	properties,
	propertiesPaginated,
	totalRows,
	filters,
	filtersActive,
	sortBy,
	sortDir,
	paginateSize,
	paginatePage,
	areLoading,
	loaded: arePropertiesLoaded,
	fetchProperties,
	resetFilter,
} = useChannelsPropertiesDataSource({ channelId: props.id });
const channelsActions = useChannelsActions();
const propertiesActions = useChannelsPropertiesActions();

if (!validateUuid(props.id)) {
	notFound.value = true;
}

const mounted = ref<boolean>(false);

const showDrawer = ref<boolean>(false);
const adjustList = ref<boolean>(false);

const remoteFormChanged = ref<boolean>(false);

const isChannelRoute = computed<boolean>((): boolean => {
	return route.name === RouteNames.CHANNEL;
});

// Template 4: forms open next to this page from tablet portrait up, as their own page on phone. After what its
// getter reads: the provider reads it at once
const { inDrawer } = provideEditDrawer((): boolean => !isChannelRoute.value || showDrawer.value);
const { confirmDiscard } = useDiscardGuard();

const breadcrumbs = computed<{ label: string; route: RouteLocationResolvedGeneric }[]>(
	(): { label: string; route: RouteLocationResolvedGeneric }[] => {
		return [
			{
				label: t('devicesModule.breadcrumbs.devices.list'),
				route: router.resolve({ name: RouteNames.DEVICES }),
			},
			{
				label: t('devicesModule.breadcrumbs.channels.list'),
				route: router.resolve({ name: RouteNames.CHANNELS }),
			},
			{
				label: t('devicesModule.breadcrumbs.channels.detail', { channel: channel.value?.name }),
				route: router.resolve({ name: RouteNames.CHANNEL }),
			},
		];
	}
);

// Next to a docked form the page stays usable: replacing a changed form asks first, as closing it does
const canReplaceOpenForm = async (to?: RouteLocationRaw): Promise<boolean> => {
	// The form asked for is the one already open: nothing to replace, so nothing to ask
	if (to !== undefined && router.resolve(to).path === route.path) {
		return false;
	}

	if (!showDrawer.value || !remoteFormChanged.value || adjustList.value) {
		return true;
	}

	return confirmDiscard();
};

const onCloseDrawer = (done?: () => void): void => {
	if (adjustList.value) {
		showDrawer.value = false;
		adjustList.value = false;

		done?.();
	} else {
		if (remoteFormChanged.value) {
			ElMessageBox.confirm(t('devicesModule.texts.misc.confirmDiscard'), t('devicesModule.headings.misc.discard'), {
				confirmButtonText: t('devicesModule.buttons.yes.title'),
				cancelButtonText: t('devicesModule.buttons.no.title'),
				type: 'warning',
			})
				.then((): void => {
					if (inDrawer.value) {
						router.replace({
							name: RouteNames.CHANNEL,
							params: {
								id: props.id,
							},
						});
					} else {
						router.push({
							name: RouteNames.CHANNEL,
							params: {
								id: props.id,
							},
						});
					}

					done?.();
				})
				.catch((): void => {
					// Just ignore it
				});
		} else {
			if (inDrawer.value) {
				router.replace({
					name: RouteNames.CHANNEL,
					params: {
						id: props.id,
					},
				});
			} else {
				router.push({
					name: RouteNames.CHANNEL,
					params: {
						id: props.id,
					},
				});
			}

			done?.();
		}
	}
};

const onChannelEdit = async (): Promise<void> => {
	if (!(await canReplaceOpenForm({ name: RouteNames.CHANNEL_EDIT, params: { id: props.id } }))) {
		return;
	}

	if (inDrawer.value) {
		router.replace({
			name: RouteNames.CHANNEL_EDIT,
			params: {
				id: props.id,
			},
		});
	} else {
		router.push({
			name: RouteNames.CHANNEL_EDIT,
			params: {
				id: props.id,
			},
		});
	}
};

const onPropertyAdd = async (): Promise<void> => {
	if (!(await canReplaceOpenForm({ name: RouteNames.CHANNEL_ADD_PROPERTY, params: { id: props.id } }))) {
		return;
	}

	if (inDrawer.value) {
		router.replace({
			name: RouteNames.CHANNEL_ADD_PROPERTY,
			params: {
				id: props.id,
			},
		});
	} else {
		router.push({
			name: RouteNames.CHANNEL_ADD_PROPERTY,
			params: {
				id: props.id,
			},
		});
	}
};

const onPropertyEdit = async (id: IChannelProperty['id']): Promise<void> => {
	if (!(await canReplaceOpenForm({ name: RouteNames.CHANNEL_EDIT_PROPERTY, params: { id: props.id, propertyId: id } }))) {
		return;
	}

	if (inDrawer.value) {
		router.replace({
			name: RouteNames.CHANNEL_EDIT_PROPERTY,
			params: {
				id: props.id,
				propertyId: id,
			},
		});
	} else {
		router.push({
			name: RouteNames.CHANNEL_EDIT_PROPERTY,
			params: {
				id: props.id,
				propertyId: id,
			},
		});
	}
};

const onPropertyRemove = (id: IChannelProperty['id']): void => {
	propertiesActions.remove(id);
};

const onResetFilters = (): void => {
	resetFilter();
};

// The store drops the channel before the server answers and brings it back when the server refuses, so the page is left
// only once it is really gone
let removing = false;

// Another page may be open by the time a removal is answered: it is not left for the list then
let left = false;

onBeforeUnmount((): void => {
	left = true;
});

const onChannelRemove = async (): Promise<void> => {
	if (removing) {
		return;
	}

	// A form open next to the page goes with the channel
	if (!(await canReplaceOpenForm())) {
		return;
	}

	removing = true;

	try {
		const removed = await channelsActions.remove(props.id);

		if (!left && (removed || channel.value === null)) {
			void router.push({ name: RouteNames.CHANNELS });
		}
	} finally {
		removing = false;
	}
};

// The app bar takes two actions, so Edit stays on its own and the rest goes to the menu, as on the device
const phoneActions = computed<AppBarAction[]>((): AppBarAction[] =>
	channel.value && !isManagedDisplay(channel.value)
		? [
				{ icon: 'mdi:pencil-outline', label: t('devicesModule.buttons.edit.title'), handler: () => void onChannelEdit() },
				{
					icon: 'mdi:dots-horizontal',
					label: t('devicesModule.buttons.more.title'),
					menu: [
						...(canAddAnotherProperty.value
							? [{ icon: 'mdi:plus', label: t('devicesModule.buttons.addProperty.title'), handler: () => void onPropertyAdd() }]
							: []),
						{ icon: 'mdi:trash-can-outline', label: t('devicesModule.buttons.remove.title'), handler: () => void onChannelRemove() },
					],
				},
			]
		: []
);

const onClose = async (): Promise<void> => {
	if (!(await canReplaceOpenForm({ name: RouteNames.CHANNELS }))) {
		return;
	}

	if (inDrawer.value) {
		router.replace({
			name: RouteNames.CHANNELS,
		});
	} else {
		router.push({
			name: RouteNames.CHANNELS,
		});
	}
};

const onAdjustList = async (): Promise<void> => {
	// A panel without a route: only an open, changed editor needs asking, whatever page is under it
	if (!(await canReplaceOpenForm())) {
		return;
	}

	// Leave an open editor's route first, so closing the adjustment does not leave the URL on a form nobody sees
	if (showDrawer.value && !adjustList.value) {
		// A guard that keeps the editor (or another navigation) leaves the adjustment closed
		if ((await router.replace({ name: RouteNames.CHANNEL, params: { id: props.id } })) !== undefined) {
			return;
		}

		await nextTick();
	}

	showDrawer.value = true;
	adjustList.value = true;
};

onBeforeMount((): void => {
	if (notFound.value) {
		return;
	}

	fetchChannel()
		.then((): void => {
			if (!isLoading.value && channel.value === null && !wasChannelLoaded.value) {
				notFound.value = true;
				return;
			}
			// Mark as loaded if channel was successfully fetched
			if (channel.value !== null) {
				wasChannelLoaded.value = true;
			}

			// The channel response already carries its properties, so they are only asked for when it did not
			if (!arePropertiesLoaded.value) {
				fetchProperties().catch((): void => {
					flashMessage.error(t('devicesModule.messages.channelsProperties.notLoadedForChannel'));
				});
			}
		})
		.catch((error: unknown): void => {
			if (error instanceof DevicesApiException && error.code === 404) {
				notFound.value = true;
			} else {
				flashMessage.error(t('devicesModule.messages.channels.notLoaded'));
				notFound.value = true;
			}
		});

	showDrawer.value =
		route.matched.find(
			(matched) =>
				matched.name === RouteNames.CHANNEL_EDIT ||
				matched.name === RouteNames.CHANNEL_ADD_PROPERTY ||
				matched.name === RouteNames.CHANNEL_EDIT_PROPERTY
		) !== undefined;
});

onMounted((): void => {
	mounted.value = true;
});

watch(
	(): string => route.path,
	(): void => {
		// Another route means another form (the outlet is keyed by it): its changes start from zero. A navigation
		// that does not happen leaves the open form, and what it says about its changes, as it was
		remoteFormChanged.value = false;

		// An Add or Edit picked while the adjustment is open shows its form
		adjustList.value = false;

		showDrawer.value =
			route.matched.find(
				(matched) =>
					matched.name === RouteNames.CHANNEL_EDIT ||
					matched.name === RouteNames.CHANNEL_ADD_PROPERTY ||
					matched.name === RouteNames.CHANNEL_EDIT_PROPERTY
			) !== undefined;
	}
);

watch(
	(): boolean => isLoading.value,
	(val: boolean): void => {
		if (!val && channel.value === null && !wasChannelLoaded.value) {
			notFound.value = true;
		}
	}
);

watch(
	(): IChannel | null => channel.value,
	(val: IChannel | null): void => {
		if (val !== null) {
			wasChannelLoaded.value = true;
			meta.title = t('devicesModule.meta.channels.detail.title', { channel: channel.value?.name });
		} else if (removing) {
			return;
		} else if (wasChannelLoaded.value && !isLoading.value) {
			// Channel was previously loaded but is now null - it was deleted
			flashMessage.warning(t('devicesModule.messages.channels.deletedWhileEditing'), { duration: 0 });
			// Redirect to channels list (we can't access device ID from deleted channel)
			if (inDrawer.value) {
				router.replace({ name: RouteNames.CHANNELS });
			} else {
				router.push({ name: RouteNames.CHANNELS });
			}
		} else if (!isLoading.value && val === null && !wasChannelLoaded.value) {
			notFound.value = true;
		}
	}
);
</script>
