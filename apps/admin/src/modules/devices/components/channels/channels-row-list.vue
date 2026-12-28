<template>
	<!-- Phone (template 1): a list of rows instead of the table; a row opens the channel -->
	<state-view
		v-if="props.loading && props.items.length === 0"
		kind="loading"
		:title="t('devicesModule.texts.channels.loadingChannels')"
		icon="mdi:chip"
	/>

	<state-view
		v-else-if="props.items.length === 0 && props.filtersActive"
		kind="empty"
		:title="t('devicesModule.texts.channels.noFilteredChannels')"
		icon="mdi:filter-multiple-outline"
	>
		<template #action>
			<el-button
				plain
				@click="emit('reset-filters')"
			>
				{{ t('devicesModule.buttons.resetFilters.title') }}
			</el-button>
		</template>
	</state-view>

	<state-view
		v-else-if="props.items.length === 0"
		kind="empty"
		:title="t('devicesModule.texts.channels.noChannels')"
		icon="mdi:chip"
	/>

	<ul
		v-else
		class="m-0 p-0 list-none"
		data-test-id="channels-row-list"
	>
		<li
			v-for="channel in props.items"
			:key="channel.id"
			class="border-b border-b-solid border-light last:border-b-0"
		>
			<button
				class="flex items-center gap-3 w-full min-h-14 px-3 py-2 border-0 bg-transparent text-left font-inherit cursor-pointer hover:bg-fill-light"
				type="button"
				data-test-id="channels-row"
				@click="emit('detail', channel.id)"
			>
				<channels-table-column-icon :channel="channel" />
				<span class="flex flex-col flex-1 min-w-0">
					<span class="text-row-title truncate">{{ channel.name }}</span>
					<span class="text-help truncate">{{ secondary(channel) }}</span>
				</span>
			</button>
		</li>
	</ul>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n';

import { ElButton } from 'element-plus';

import { StateView } from '../../../../common';
import type { IChannel } from '../../store/channels.store.types';

import type { IChannelsRowListProps } from './channels-row-list.types';
import ChannelsTableColumnIcon from './channels-table-column-icon.vue';

defineOptions({
	name: 'ChannelsRowList',
});

const props = defineProps<IChannelsRowListProps>();

const emit = defineEmits<{
	(e: 'detail', id: IChannel['id']): void;
	(e: 'reset-filters'): void;
}>();

const { t } = useI18n();

// The device first: many devices have a channel of the same name
const secondary = (channel: IChannel): string =>
	[props.devices.find((device) => device.id === channel.device)?.name, t(`devicesModule.categories.channels.${channel.category}`)]
		.filter(Boolean)
		.join(' · ');
</script>
