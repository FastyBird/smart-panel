<template>
	<!-- The current values of the device, in the order of its channels; a plain on/off can be switched from here -->
	<el-card
		shadow="never"
		body-class="p-0!"
		data-test-id="device-live-state"
	>
		<template #header>
			<div class="flex items-center justify-between gap-3">
				<h2 class="text-card-title m-0">
					{{ byChannel ? t('devicesModule.headings.devices.channels') : t('devicesModule.headings.devices.liveState') }}
				</h2>
				<span
					v-if="updated"
					class="text-help truncate"
				>
					{{ t('devicesModule.texts.devices.updated', { time: updated }) }}
				</span>
			</div>
		</template>

		<ul
			v-if="rows.length > 0"
			class="flex flex-col m-0 p-0 list-none"
		>
			<li
				v-for="{ property, channel } in visibleRows"
				:key="property.id"
				class="flex items-center gap-3 px-4 py-2 min-h-14 box-border border-0 border-b border-solid border-light last:border-b-0"
				data-test-id="device-live-state-row"
			>
				<span
					class="icon-tile"
					aria-hidden="true"
				>
					<icon
						:icon="byChannel ? channelIcon(channel.category) : channelPropertyIcon(property.category)"
						width="18"
						height="18"
					/>
				</span>

				<span class="flex flex-col flex-1 min-w-0">
					<span class="text-row-title truncate">{{ byChannel ? channel.name : propertyLabel(property) }}</span>
					<span
						v-if="!byChannel"
						class="text-help truncate"
					>
						{{ channel.name }}
					</span>
					<!-- What kind of channel it is, unless its name says just that -->
					<span
						v-else-if="channelCategoryLabel(channel) !== channel.name"
						class="text-help truncate"
					>
						{{ channelCategoryLabel(channel) }}
					</span>
				</span>

				<el-switch
					v-if="isSwitch(property, channel) && getPropertyValue(property.id) !== null"
					:model-value="isOn(getPropertyValue(property.id))"
					:loading="isPropertyLoading(property.id)"
					:aria-label="`${channel.name}: ${propertyLabel(property)}`"
					@change="(value: string | number | boolean) => onSwitch(property, Boolean(value))"
				/>
				<span
					v-else
					class="text-[16px] leading-[24px] font-600 text-default tabular-nums truncate max-w-1/2"
					:title="exactValue(property, getPropertyValue(property.id))"
				>
					{{ rowValue(property) }}
				</span>
			</li>
		</ul>

		<state-view
			v-else
			kind="empty"
			icon="mdi:chart-box-outline"
			:title="t('devicesModule.texts.devices.liveStateEmpty')"
			:description="t('devicesModule.texts.devices.liveStateEmptyHint')"
		/>

		<div
			v-if="rows.length > visibleRows.length"
			class="flex justify-center p-2 border-0 border-t border-solid border-light"
		>
			<el-button
				text
				type="primary"
				data-test-id="device-live-state-all"
				@click="emit('show-properties')"
			>
				{{ t('devicesModule.buttons.showAllProperties.title', { count: rows.length }) }}
			</el-button>
		</div>
	</el-card>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElButton, ElCard, ElSwitch } from 'element-plus';

import { Icon } from '@iconify/vue';
import { useNow } from '@vueuse/core';

import { StateView } from '../../../../common';
import {
	DevicesModuleChannelCategory,
	DevicesModuleChannelPropertyCategory,
	DevicesModuleChannelPropertyDataType,
	DevicesModuleChannelPropertyPermissions,
} from '../../../../openapi.constants';
import { formatRelativeTime } from '../../../notifications/notifications.utils';
import {
	channelIcon,
	channelPropertyIcon,
	useChannelPropertyLabel,
	useChannelPropertyValue,
	useDeviceControl,
	usePropertyCommandReport,
} from '../../composables/composables';
import type { IChannelProperty } from '../../store/channels.properties.store.types';
import type { IChannel } from '../../store/channels.store.types';

import type { IDeviceLiveStateProps } from './device-live-state.types';

defineOptions({
	name: 'DeviceLiveState',
});

// Enough for an ordinary device; the rest is one click away on the Properties tab
const MAX_ROWS = 8;

// What a stray click here would do is not harmless: these are switched from the control form
const GUARDED_CHANNELS: DevicesModuleChannelCategory[] = [
	DevicesModuleChannelCategory.lock,
	DevicesModuleChannelCategory.alarm,
	DevicesModuleChannelCategory.door,
	DevicesModuleChannelCategory.valve,
];

const props = withDefaults(defineProps<IDeviceLiveStateProps>(), {
	byChannel: false,
});

const emit = defineEmits<{
	(e: 'show-properties'): void;
}>();

const { t, locale } = useI18n();
const { displayValue, exactValue, isOn } = useChannelPropertyValue();
const { propertyLabel } = useChannelPropertyLabel();
const { reportResult } = usePropertyCommandReport();

// Keyed by the device in the view, so the id never changes under it
const { getPropertiesForChannel, getPropertyValue, isPropertyLoading, isPropertyWritable, setPropertyValue } = useDeviceControl({
	id: props.device.id,
});

const now = useNow({ interval: 30_000 });

const isReadable = (property: IChannelProperty): boolean =>
	property.permissions.some((permission) =>
		[DevicesModuleChannelPropertyPermissions.ro, DevicesModuleChannelPropertyPermissions.rw].includes(permission)
	);

const rows = computed<{ property: IChannelProperty; channel: IChannel }[]>(() =>
	props.channels.flatMap((channel) =>
		getPropertiesForChannel(channel.id)
			.filter((property) => !property.draft && isReadable(property))
			// What the device is stands in the summary card; of its information only the signal is a state
			.filter(
				(property) =>
					channel.category !== DevicesModuleChannelCategory.device_information ||
					property.category === DevicesModuleChannelPropertyCategory.link_quality
			)
			// The camera card shows the stream itself
			.filter(() => channel.category !== DevicesModuleChannelCategory.camera)
			.map((property) => ({ property, channel }))
	)
);

// The value a channel is there for; without one of these, its first
const MAIN_PROPERTIES: DevicesModuleChannelPropertyCategory[] = [
	DevicesModuleChannelPropertyCategory.detected,
	DevicesModuleChannelPropertyCategory.event,
	DevicesModuleChannelPropertyCategory.on,
];

const visibleRows = computed(() => {
	if (!props.byChannel) {
		return rows.value.slice(0, MAX_ROWS);
	}

	return props.channels.flatMap((channel) => {
		const own = rows.value.filter((row) => row.channel.id === channel.id);

		return own.find(({ property }) => MAIN_PROPERTIES.includes(property.category)) ?? own[0] ?? [];
	});
});

const channelCategoryLabel = (channel: IChannel): string => t(`devicesModule.categories.channels.${channel.category}`);

const rowValue = (property: IChannelProperty): string => {
	const value = getPropertyValue(property.id);

	const isKnown = value !== null && value !== undefined && value !== '';

	// "Motion: Clear" says more than "Motion: No", once the row no longer names the property
	if (props.byChannel && property.dataType === DevicesModuleChannelPropertyDataType.bool && isKnown) {
		const [yes, no] = property.category === DevicesModuleChannelPropertyCategory.detected ? ['detected', 'clear'] : ['on', 'off'];

		return t(`devicesModule.texts.devices.${isOn(value) ? yes : no}`);
	}

	return displayValue(property, value);
};

const updated = computed<string | null>((): string | null => {
	const latest = Math.max(0, ...rows.value.map(({ property }) => (property.value?.lastUpdated ? new Date(property.value.lastUpdated).getTime() : 0)));

	return latest > 0 ? formatRelativeTime(new Date(latest), locale.value, now.value) : null;
});

// Only the on/off itself: a child lock or another setting of the channel is changed in the control form as well
const isSwitch = (property: IChannelProperty, channel: IChannel): boolean =>
	property.category === DevicesModuleChannelPropertyCategory.on &&
	property.dataType === DevicesModuleChannelPropertyDataType.bool &&
	isPropertyWritable(property) &&
	!GUARDED_CHANNELS.includes(channel.category);

const onSwitch = async (property: IChannelProperty, value: boolean): Promise<void> => {
	reportResult(property, await setPropertyValue(property.channel, property.id, value));
};
</script>
