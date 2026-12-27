<template>
	<!-- Template 3: the summary card above the tabs -->
	<el-card
		shadow="never"
		body-class="flex flex-wrap items-center gap-4 p-4!"
		data-test-id="device-summary"
	>
		<div
			class="flex items-center justify-center shrink-0 w-14 h-14 rounded-lg bg-fill-light text-regular"
			aria-hidden="true"
		>
			<icon
				:icon="deviceIcon"
				width="32"
				height="32"
			/>
		</div>

		<div class="flex flex-col gap-1 min-w-[200px]">
			<div class="flex flex-wrap items-center gap-2">
				<span class="text-section">{{ props.device.name }}</span>
				<status-tag
					:status="deviceStatusTag(props.device.status?.status)"
					:label="t(`devicesModule.states.${String(props.device.status?.status ?? DevicesModuleDeviceConnectionStatus.unknown).toLowerCase()}`)"
				/>
			</div>
			<span
				v-if="identity"
				class="text-help"
				data-test-id="device-identity"
			>
				{{ identity }}
			</span>
			<span
				v-if="props.device.description"
				class="text-help"
			>
				{{ props.device.description }}
			</span>
		</div>

		<!-- As many columns as fit: a form docked next to the page leaves room for two -->
		<kv-grid
			:items="items"
			class="flex-1 min-w-[260px] gap-x-4! grid-cols-[repeat(auto-fit,minmax(145px,1fr))]!"
		>
			<kv-grid-row :label="t('devicesModule.fields.devices.room.title')">
				<router-link
					v-if="room && roomRoute"
					:to="roomRoute"
					class="text-link no-underline hover:underline"
				>
					{{ room.name }}
				</router-link>
				<span
					v-else
					class="text-secondary"
				>
					{{ props.device.roomId ? '—' : t('devicesModule.texts.devices.notInRoom') }}
				</span>
			</kv-grid-row>
			<kv-grid-row
				v-if="serialNumber"
				:label="categoryLabel(DevicesModuleChannelPropertyCategory.serial_number)"
				mono
			>
				{{ serialNumber }}
			</kv-grid-row>
		</kv-grid>
	</el-card>
</template>

<script setup lang="ts">
import { computed, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import type { RouteLocationRaw } from 'vue-router';

import { ElCard } from 'element-plus';

import { Icon } from '@iconify/vue';

import { KvGrid, type KvGridItem, KvGridRow, StatusTag } from '../../../../common';
import {
	DevicesModuleChannelCategory,
	DevicesModuleChannelPropertyCategory,
	DevicesModuleDeviceConnectionStatus,
} from '../../../../openapi.constants';
import { useSpaceConfigureRoute } from '../../../spaces/composables/useSpaceConfigureRoute';
import { useSpaces } from '../../../spaces/composables/useSpaces';
import { RouteNames as SpacesRouteNames } from '../../../spaces/spaces.constants';
import { useChannelPropertyLabel, useChannels, useChannelsProperties, useDeviceIcon, useDevicesPlugin } from '../../composables/composables';
import { deviceStatusTag } from '../../devices.status';
import type { IChannel } from '../../store/channels.store.types';

import type { IDeviceDetailProps } from './device-detail.types';

defineOptions({
	name: 'DeviceDetail',
});

const props = defineProps<IDeviceDetailProps>();

const { t } = useI18n();
const { categoryLabel } = useChannelPropertyLabel();

const { icon: deviceIcon } = useDeviceIcon({ id: props.device.id });

const { plugin } = useDevicesPlugin({ type: props.device.type });

const { channels } = useChannels({ deviceId: props.device.id });

const deviceInfoChannel = computed<IChannel | undefined>((): IChannel | undefined => {
	return channels.value.find((channel) => channel.category === DevicesModuleChannelCategory.device_information);
});

const { properties: deviceInfoProperties } = useChannelsProperties({
	channelId: computed(() => deviceInfoChannel.value?.id),
});

const propertyValue = (value: unknown): string | number | null => {
	if (value !== null && typeof value === 'object' && 'value' in value) {
		return propertyValue((value as { value: unknown }).value);
	}

	if (typeof value === 'string' || typeof value === 'number') {
		return value;
	}

	return value === null || value === undefined ? null : String(value);
};

const information = (category: DevicesModuleChannelPropertyCategory): string | number | null =>
	// Without the device information channel the property list is not limited to a channel at all
	deviceInfoChannel.value ? propertyValue(deviceInfoProperties.value.find((property) => property.category === category)?.value) : null;

const serialNumber = computed(() => information(DevicesModuleChannelPropertyCategory.serial_number));

// "Shelly Plus 1PM · firmware 1.4.4"
const identity = computed<string>((): string => {
	const manufacturer = information(DevicesModuleChannelPropertyCategory.manufacturer);
	const model = information(DevicesModuleChannelPropertyCategory.model);
	const firmware = information(DevicesModuleChannelPropertyCategory.firmware_revision);

	const product = String(model ?? '').startsWith(String(manufacturer ?? '')) ? [model] : [manufacturer, model];

	return [product.filter(Boolean).join(' '), firmware ? t('devicesModule.texts.devices.firmware', { version: firmware }) : '']
		.filter(Boolean)
		.join(' · ');
});

const { configureRoute } = useSpaceConfigureRoute();
const { firstLoadFinished: spacesLoaded, fetchSpaces, findById: findSpace } = useSpaces();

const room = computed(() => (props.device.roomId ? findSpace(props.device.roomId) : null));

// A room opens its configure page, as its row in the list of spaces does
const roomRoute = computed<RouteLocationRaw | null>((): RouteLocationRaw | null =>
	room.value ? (configureRoute(room.value) ?? { name: SpacesRouteNames.SPACES_EDIT, params: { id: room.value.id } }) : null
);

const items = computed<KvGridItem[]>((): KvGridItem[] => [
	{ label: t('devicesModule.texts.devices.category'), value: t(`devicesModule.categories.devices.${props.device.category}`) },
	{ label: t('devicesModule.table.devices.columns.type.title'), value: plugin.value?.name ?? props.device.type },
]);

// The device may get its first room while its page is open
watch(
	(): string | null => props.device.roomId,
	(roomId): void => {
		if (roomId && !spacesLoaded.value) {
			fetchSpaces().catch((): void => {
				// The room is then shown as a dash; the rest of the page does not need it
			});
		}
	},
	{ immediate: true }
);
</script>
