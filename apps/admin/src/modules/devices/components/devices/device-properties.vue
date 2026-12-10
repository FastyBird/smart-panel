<template>
	<!-- The device detail Properties tab: every property of the device in one table, with the channel it belongs to -->
	<el-card
		shadow="never"
		body-class="p-0!"
		data-test-id="device-properties"
	>
		<state-view
			v-if="loadFailed"
			kind="error"
			:title="t('devicesModule.messages.channelsProperties.notLoadedForDevice')"
			data-test-id="device-properties-error"
		>
			<template #action>
				<el-button
					size="small"
					data-test-id="device-properties-retry"
					@click="loadProperties"
				>
					{{ t('devicesModule.buttons.retry.title') }}
				</el-button>
			</template>
		</state-view>

		<channels-properties-table
			v-else
			v-model:filters="filters"
			v-model:sort-by="sortBy"
			v-model:sort-dir="sortDir"
			:items="properties"
			:total-rows="properties.length"
			:loading="areLoading"
			:filters-active="false"
			:with-filters="false"
			:with-selection="false"
			with-channel-column
			@edit="onEdit"
			@remove="onRemove"
		/>
	</el-card>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElButton, ElCard } from 'element-plus';

import { storeToRefs } from 'pinia';

import { orderBy } from 'natural-orderby';

import { StateView, injectStoresManager } from '../../../../common';
import {
	channelPropertySortValue,
	defaultChannelsPropertiesFilter,
	defaultChannelsPropertiesSort,
} from '../../composables/useChannelsPropertiesDataSource';
import type { IChannelsPropertiesFilter } from '../../composables/types';
import type { IChannelProperty } from '../../store/channels.properties.store.types';
import type { IChannel } from '../../store/channels.store.types';
import { channelsPropertiesStoreKey } from '../../store/keys';
import ChannelsPropertiesTable from '../channels/channels-properties-table.vue';

import type { IDevicePropertiesProps } from './device-properties.types';

defineOptions({
	name: 'DeviceProperties',
});

const props = defineProps<IDevicePropertiesProps>();

const emit = defineEmits<{
	(e: 'edit', channelId: IChannel['id'], id: IChannelProperty['id']): void;
	(e: 'remove', channelId: IChannel['id'], id: IChannelProperty['id']): void;
}>();

const { t } = useI18n();

const storesManager = injectStoresManager();
const propertiesStore = storesManager.getStore(channelsPropertiesStoreKey);

const { firstLoad, semaphore } = storeToRefs(propertiesStore);

// The table has no filter controls here; it only takes a filter model
const filters = ref<IChannelsPropertiesFilter>({ ...defaultChannelsPropertiesFilter });
const sortBy = ref<'name' | 'category' | undefined>(defaultChannelsPropertiesSort.by as 'category');
const sortDir = ref<'asc' | 'desc' | null>(defaultChannelsPropertiesSort.dir ?? 'asc');

const channelIds = computed<Set<IChannel['id']>>(() => new Set(props.channels.map((channel) => channel.id)));

const properties = computed<IChannelProperty[]>((): IChannelProperty[] => {
	const items = propertiesStore.findAll().filter((property) => !property.draft && channelIds.value.has(property.channel));

	if (typeof sortBy.value === 'undefined' || sortDir.value === null) {
		return items;
	}

	return orderBy<IChannelProperty>(items, [(property: IChannelProperty) => channelPropertySortValue(property, sortBy.value)], [sortDir.value]);
});

const areLoading = computed<boolean>((): boolean => props.channels.some((channel) => semaphore.value.fetching.items.includes(channel.id)));

const loadFailed = ref<boolean>(false);

// Each load supersedes the one before: a slower answer for an older channel list must not set the current state
let loadGeneration = 0;

// Channel lists already carry their properties: only channels that came without them are asked for
const loadProperties = async (): Promise<void> => {
	const generation = ++loadGeneration;

	loadFailed.value = false;

	const missing = props.channels.filter((channel) => !firstLoad.value.includes(channel.id));

	const results = await Promise.allSettled(missing.map((channel) => propertiesStore.fetch({ channelId: channel.id })));

	if (generation !== loadGeneration) {
		return;
	}

	loadFailed.value = results.some((result) => result.status === 'rejected');
};

const findChannel = (id: IChannelProperty['id']): IChannel['id'] | undefined => propertiesStore.findById(id)?.channel;

const onEdit = (id: IChannelProperty['id']): void => {
	const channelId = findChannel(id);

	if (channelId) {
		emit('edit', channelId, id);
	}
};

const onRemove = (id: IChannelProperty['id']): void => {
	const channelId = findChannel(id);

	if (channelId) {
		emit('remove', channelId, id);
	}
};

onMounted((): void => {
	void loadProperties();
});

watch(
	(): string => props.channels.map((channel) => channel.id).join(','),
	(): void => {
		void loadProperties();
	}
);
</script>
