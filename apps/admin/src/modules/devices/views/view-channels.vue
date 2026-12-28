<template>
	<app-breadcrumbs :items="breadcrumbs" />

	<view-header
		v-if="isChannelsListRoute || inDrawer"
		:title="t('devicesModule.headings.channels.list')"
		:subtitle="subtitle"
		icon="mdi:chip"
		:actions="[
			{ icon: 'mdi:magnify', label: t('devicesModule.fields.channels.search.placeholder'), handler: onSearch },
			{ icon: 'mdi:plus', label: t('devicesModule.buttons.addChannel.title'), handler: onChannelCreate },
		]"
	>
		<template #actions>
			<el-button
				type="primary"
				data-test-id="channels-add"
				@click="onChannelCreate"
			>
				<template #icon>
					<icon icon="mdi:plus" />
				</template>

				{{ t('devicesModule.buttons.addChannel.title') }}
			</el-button>
		</template>
	</view-header>

	<div
		v-if="isChannelsListRoute || inDrawer"
		class="page-pad grow-1 flex flex-col box-border overflow-hidden"
	>
		<edit-drawer-layout
			:open="showDrawer"
			:before-close="onCloseDrawer"
			@close="onCloseDrawer()"
		>
			<el-alert
				v-if="devicesFailed"
				type="warning"
				:title="t('devicesModule.messages.channels.devicesNotLoaded')"
				:closable="false"
				show-icon
				class="mb-4 shrink-0"
				data-test-id="channels-devices-error"
			>
				<el-button
					size="small"
					class="mt-2"
					@click="loadDevices"
				>
					{{ t('devicesModule.buttons.retry.title') }}
				</el-button>
			</el-alert>

			<list-channels
				ref="list"
				v-model:filters="filters"
				v-model:sort-by="sortBy"
				v-model:sort-dir="sortDir"
				v-model:paginate-size="paginateSize"
				v-model:paginate-page="paginatePage"
				:items="channelsPaginated"
				:all-items="channels"
				:devices="devices"
				:properties-count="propertiesCount"
				:categories="categories"
				:total-rows="totalRows"
				:loading="areLoading"
				:filters-active="filtersActive"
				@detail="onChannelDetail"
				@edit="onChannelEdit"
				@remove="onChannelRemove"
				@reset-filters="onResetFilters"
			/>

			<template #form>
				<view-error v-if="showDrawer">
					<template #icon>
						<icon icon="mdi:chip" />
					</template>
					<template #message>
						{{ t('devicesModule.messages.misc.requestError') }}
					</template>

					<suspense>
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
import { type RouteLocationRaw, type RouteLocationResolvedGeneric, onBeforeRouteLeave, useRoute, useRouter } from 'vue-router';

import { ElAlert, ElButton } from 'element-plus';

import { Icon } from '@iconify/vue';

import { AppBreadcrumbs, EditDrawerLayout, ViewError, ViewHeader, injectStoresManager, provideEditDrawer } from '../../../common';
import { ListChannels } from '../components/components';
import { useChannelsActions, useChannelsDataSource, useDiscardGuard } from '../composables/composables';
import { RouteNames } from '../devices.constants';
import { DevicesException } from '../devices.exceptions';
import type { IChannel } from '../store/channels.store.types';
import type { IDevice } from '../store/devices.store.types';
import { channelsPropertiesStoreKey, channelsStoreKey, devicesStoreKey } from '../store/keys';

import type { IViewChannelsProps } from './view-channels.types';

defineOptions({
	name: 'ViewChannels',
});

const props = defineProps<IViewChannelsProps>();

const route = useRoute();
const router = useRouter();
const { t } = useI18n();

useMeta({
	title: t('devicesModule.meta.channels.list.title'),
});

const {
	fetchChannels,
	channels,
	channelsPaginated,
	totalRows,
	filters,
	filtersActive,
	sortBy,
	sortDir,
	paginateSize,
	paginatePage,
	areLoading,
	resetFilter,
} = useChannelsDataSource();
const channelsActions = useChannelsActions();

const storesManager = injectStoresManager();

const channelsStore = storesManager.getStore(channelsStoreKey);
const channelsPropertiesStore = storesManager.getStore(channelsPropertiesStoreKey);
const devicesStore = storesManager.getStore(devicesStoreKey);

// Read from the store, not `useDevices()`: a channel of a hidden device is listed too, and says whose it is
const devices = computed<IDevice[]>((): IDevice[] => devicesStore.findAll().filter((device) => !device.draft));

// The channels list brings the properties along; one pass over them serves every row
const propertiesCount = computed<Record<IChannel['id'], number>>((): Record<IChannel['id'], number> => {
	const counts: Record<IChannel['id'], number> = {};

	for (const property of channelsPropertiesStore.findAll()) {
		if (!property.draft) {
			counts[property.channel] = (counts[property.channel] ?? 0) + 1;
		}
	}

	return counts;
});

const allChannels = computed<IChannel[]>((): IChannel[] => channelsStore.findAll().filter((channel) => !channel.draft));

const categories = computed<IChannel['category'][]>((): IChannel['category'][] => [
	...new Set([...allChannels.value.map((channel) => channel.category), ...filters.value.categories]),
]);

const subtitle = computed<string>((): string => {
	if (allChannels.value.length === 0) {
		return t('devicesModule.subHeadings.channels.list');
	}

	const devicesCount = new Set(allChannels.value.map((channel) => channel.device)).size;

	return t('devicesModule.subHeadings.channels.counts', {
		channels: t('devicesModule.texts.channels.countChannels', { count: allChannels.value.length }, allChannels.value.length),
		devices: t('devicesModule.texts.channels.countDevices', { count: devicesCount }, devicesCount),
	});
});

const list = ref<InstanceType<typeof ListChannels> | null>(null);

const showDrawer = ref<boolean>(false);

const remoteFormChanged = ref<boolean>(false);

const isChannelsListRoute = computed<boolean>((): boolean => {
	return route.name === RouteNames.CHANNELS;
});

// Template 4: forms open next to this page from tablet portrait up, as their own page on phone. After what its
// getter reads: the provider reads it at once
const { inDrawer } = provideEditDrawer((): boolean => !isChannelsListRoute.value || showDrawer.value);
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
		];
	}
);

// Next to a docked form the page stays usable: replacing a changed form asks first, as closing it does
const canReplaceOpenForm = async (to?: RouteLocationRaw): Promise<boolean> => {
	// The form asked for is the one already open: nothing to replace, so nothing to ask
	if (to !== undefined && router.resolve(to).path === route.path) {
		return false;
	}

	if (!showDrawer.value || !remoteFormChanged.value) {
		return true;
	}

	return confirmDiscard();
};

// Every way out of the list (the detail or the device of a row, a breadcrumb, the menu) drops the docked form as well
onBeforeRouteLeave((): Promise<boolean> => canReplaceOpenForm());

const closeDrawer = (done?: () => void): void => {
	if (inDrawer.value) {
		router.replace({ name: RouteNames.CHANNELS });
	} else {
		router.push({ name: RouteNames.CHANNELS });
	}

	done?.();
};

const onCloseDrawer = async (done?: () => void): Promise<void> => {
	if (!remoteFormChanged.value || (await confirmDiscard())) {
		closeDrawer(done);
	}
};

const onChannelDetail = (id: IChannel['id']): void => {
	router.push({
		name: RouteNames.CHANNEL,
		params: {
			id,
		},
	});
};

const onChannelEdit = async (id: IChannel['id']): Promise<void> => {
	if (!(await canReplaceOpenForm({ name: RouteNames.CHANNELS_EDIT, params: { id } }))) {
		return;
	}

	if (inDrawer.value) {
		router.replace({
			name: RouteNames.CHANNELS_EDIT,
			params: {
				id,
			},
		});
	} else {
		router.push({
			name: RouteNames.CHANNELS_EDIT,
			params: {
				id,
			},
		});
	}
};

const onChannelRemove = (id: IChannel['id']): void => {
	channelsActions.remove(id);
};

const onResetFilters = (): void => {
	resetFilter();
};

const onChannelCreate = async (): Promise<void> => {
	if (!(await canReplaceOpenForm({ name: RouteNames.CHANNELS_ADD }))) {
		return;
	}

	if (inDrawer.value) {
		router.replace({
			name: RouteNames.CHANNELS_ADD,
		});
	} else {
		router.push({
			name: RouteNames.CHANNELS_ADD,
		});
	}
};

// The phone app bar's Search action moves focus to the search field
const onSearch = (): void => {
	list.value?.focusSearch();
};

// The names of the devices and the Device filter: the list works without them, but says that they are missing
const devicesFailed = ref<boolean>(false);

const loadDevices = async (): Promise<void> => {
	try {
		await devicesStore.fetch();

		devicesFailed.value = false;
	} catch {
		devicesFailed.value = true;
	}
};

onBeforeMount((): void => {
	fetchChannels().catch((error: unknown): void => {
		const err = error as Error;

		throw new DevicesException('Something went wrong', err);
	});

	void loadDevices();

	showDrawer.value =
		route.matched.find((matched) => matched.name === RouteNames.CHANNELS_ADD || matched.name === RouteNames.CHANNELS_EDIT) !== undefined;
});

watch(
	(): string => route.path,
	(): void => {
		// Another route means another form (the outlet is keyed by it): its changes start from zero. A navigation
		// that does not happen leaves the open form, and what it says about its changes, as it was
		remoteFormChanged.value = false;

		showDrawer.value =
			route.matched.find((matched) => matched.name === RouteNames.CHANNELS_ADD || matched.name === RouteNames.CHANNELS_EDIT) !== undefined;
	}
);
</script>
