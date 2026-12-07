<template>
	<div class="space-y-4">
		<el-card
			shadow="never"
			body-class="p-0!"
		>
			<template #header>
				<div class="flex flex-row items-center">
					<div class="flex-grow flex flex-row items-center">
						<div>
							<el-avatar :size="32">
								<icon
									icon="mdi:chip"
									class="w[20px] h[20px]"
								/>
							</el-avatar>
						</div>
						<div class="ml-3">
							<strong>{{ channel.name }}</strong>
							<el-text class="block">
								{{ t(`devicesModule.categories.channels.${channel.category}`) }}
							</el-text>
						</div>
					</div>

					<div class="flex-grow flex flex-row items-center justify-end">
						<el-button
							type="primary"
							plain
							size="small"
							:disabled="!canAddAnotherProperty"
							data-test-id="add-property"
							@click="emit('property-add', props.channel.id)"
						>
							<template #icon>
								<icon icon="mdi:plus" />
							</template>

							{{ t('devicesModule.buttons.addProperty.title') }}
						</el-button>
						<el-button
							:aria-label="t('application.aria.edit', { name: props.channel.name })"
							plain
							class="ml-2!"
							size="small"
							data-test-id="edit-channel"
							@click="emit('channel-edit', props.channel.id)"
						>
							<template #icon>
								<icon icon="mdi:pencil" />
							</template>
						</el-button>
						<el-button
							:aria-label="t('application.aria.remove', { name: props.channel.name })"
							type="warning"
							plain
							class="ml-2!"
							size="small"
							data-test-id="remove-channel"
							@click="emit('channel-remove', props.channel.id)"
						>
							<template #icon>
								<icon icon="mdi:trash" />
							</template>
						</el-button>
					</div>
				</div>
			</template>

			<state-view
				v-if="loadFailed"
				kind="error"
				:title="t('devicesModule.messages.channelsProperties.notLoadedForChannel')"
				data-test-id="channel-properties-error"
			>
				<template #action>
					<el-button
						size="small"
						data-test-id="channel-properties-retry"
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
				:total-rows="totalRows"
				:loading="areLoading"
				:filters-active="filtersActive"
				:with-filters="false"
				@edit="(id: IChannelProperty['id']) => emit('property-edit', props.channel.id, id)"
				@remove="(id: IChannelProperty['id']) => emit('property-remove', props.channel.id, id)"
				@reset-filters="onResetFilters"
			/>
		</el-card>

		<!-- Hardware Input Diagnostics Card -->
		<el-card
			v-if="isInputChannel"
			shadow="never"
			class="channel-input-card"
		>
			<template #header>
				<div class="flex items-center justify-between">
					<h4 class="text-base font-semibold text-default">
						{{ t('devicesModule.diagnostics.title') }}
					</h4>
				</div>
			</template>

			<channel-input-diagnostics :channel="channel" />
		</el-card>
	</div>
</template>

<script setup lang="ts">
import { computed, onMounted } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElAvatar, ElButton, ElCard, ElText } from 'element-plus';

import { Icon } from '@iconify/vue';

import { StateView } from '../../../../common';
import { DevicesModuleChannelCategory } from '../../../../openapi.constants';
import { useChannelSpecification, useChannelsPropertiesDataSource } from '../../composables/composables';
import type { IChannelProperty } from '../../store/channels.properties.store.types';
import type { IChannel } from '../../store/channels.store.types';

import type { IChannelDetailProps } from './channel-detail.types';
import ChannelInputDiagnostics from './channel-input-diagnostics.vue';
import ChannelsPropertiesTable from './channels-properties-table.vue';

defineOptions({
	name: 'ChannelDetail',
});

const props = defineProps<IChannelDetailProps>();

const emit = defineEmits<{
	(e: 'channel-edit', id: IChannel['id']): void;
	(e: 'channel-remove', id: IChannel['id']): void;
	(e: 'property-add', channelId: IChannel['id']): void;
	(e: 'property-edit', channelId: IChannel['id'], id: IChannelProperty['id']): void;
	(e: 'property-remove', channelId: IChannel['id'], id: IChannelProperty['id']): void;
}>();

const { t } = useI18n();

const isInputChannel = computed<boolean>(() => {
	return (
		props.channel.category === DevicesModuleChannelCategory.button ||
		props.channel.category === DevicesModuleChannelCategory.binary_input ||
		props.channel.category === DevicesModuleChannelCategory.analog_input
	);
});

const { properties, totalRows, sortBy, sortDir, filters, filtersActive, loadProperties, loadFailed, areLoading, resetFilter } =
	useChannelsPropertiesDataSource({
		channelId: props.channel.id,
		key: `channel-detail-${props.channel.id}`,
	});
const { canAddAnotherProperty } = useChannelSpecification({ id: props.channel.id });

const onResetFilters = (): void => {
	resetFilter();
};

onMounted(() => {
	// Only channels whose properties did not come with the channel list are fetched, so a device
	// page no longer sends one request per channel
	void loadProperties();
});
</script>
