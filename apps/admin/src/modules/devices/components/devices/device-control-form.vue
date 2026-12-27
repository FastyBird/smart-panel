<template>
	<el-scrollbar class="form-body grow-1 p-3 tp:p-6">
		<div
			v-if="controllableChannels.length > 0"
			class="flex flex-col gap-3"
		>
			<el-card
				v-for="channel in controllableChannels"
				:key="channel.id"
				shadow="never"
				body-class="p-0!"
			>
				<template #header>
					<div class="flex items-center gap-2.5">
						<span
							class="icon-tile"
							aria-hidden="true"
						>
							<icon
								:icon="channelIcon(channel.category)"
								width="18"
								height="18"
							/>
						</span>
						<h3 class="text-card-title m-0 truncate flex-1">{{ channel.name }}</h3>
						<span class="text-help shrink-0">{{ t(`devicesModule.categories.channels.${channel.category}`) }}</span>
					</div>
				</template>

				<!-- What can be set and, next to it, what the channel only reports -->
				<div
					v-for="property in getPropertiesForChannel(channel.id)"
					:key="property.id"
					class="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-4 py-2.5 min-h-12 box-border border-0 border-b border-solid border-light last:border-b-0"
					data-test-id="device-control-row"
				>
					<span class="flex flex-col flex-[1_1_140px] min-w-0">
						<span class="text-row-title">{{ propertyLabel(property) }}</span>
						<span
							v-if="updated(property)"
							class="text-caption"
						>
							{{ updated(property) }}
						</span>
					</span>

					<div class="flex items-center flex-[2_1_220px] gap-3 min-w-0">
						<!-- Read-only: the value -->
						<span
							v-if="!isPropertyWritable(property)"
							class="text-[14px] leading-[22px] font-600 text-default tabular-nums min-w-0 break-words"
						>
							{{ displayValue(property, getPropertyValue(property.id)) }}
							<span class="text-help">{{ t('devicesModule.texts.channelsProperties.readOnly') }}</span>
						</span>

						<!-- Boolean: Switch -->
						<el-switch
							v-else-if="property.dataType === DevicesModuleChannelPropertyDataType.bool"
							:model-value="isOn(getPropertyValue(property.id))"
							:loading="isPropertyLoading(property.id)"
							:aria-label="propertyLabel(property)"
							@change="(val: string | number | boolean) => onPropertyChange(channel.id, property, Boolean(val))"
						/>

						<template v-else-if="property.dataType === DevicesModuleChannelPropertyDataType.enum">
							<!-- A short enumeration: buttons next to each other -->
							<el-segmented
								v-if="isShortEnum(property)"
								:model-value="String(getPropertyValue(property.id) ?? '')"
								:options="getEnumOptions(property)"
								:aria-label="propertyLabel(property)"
								@change="(val: string | number | boolean) => onPropertyChange(channel.id, property, String(val))"
							/>

							<!-- A longer one: Select -->
							<el-select
								v-else
								:model-value="String(getPropertyValue(property.id) ?? '')"
								:loading="isPropertyLoading(property.id)"
								:aria-label="propertyLabel(property)"
								class="w-full"
								@change="(val: string) => onPropertyChange(channel.id, property, val)"
							>
								<el-option
									v-for="option in getEnumOptions(property)"
									:key="option"
									:label="option"
									:value="option"
								/>
							</el-select>
						</template>

						<!-- Number with min/max: Slider -->
						<template v-else-if="isNumericType(property.dataType) && hasMinMax(property)">
							<el-slider
								:model-value="getSliderValue(property)"
								:min="getMinValue(property)"
								:max="getMaxValue(property)"
								:step="property.step ?? 1"
								:disabled="isPropertyLoading(property.id)"
								:aria-label="propertyLabel(property)"
								class="flex-1 ml-2 touch-action-none"
								@input="(val: number | number[]) => onPropertyChange(channel.id, property, Array.isArray(val) ? (val[0] ?? 0) : val)"
							/>
							<span class="text-[14px] leading-[22px] font-600 text-default tabular-nums text-right min-w-[60px]">
								{{ displayValue(property, getPropertyValue(property.id)) }}
							</span>
						</template>

						<!-- Number without min/max: Input Number -->
						<template v-else-if="isNumericType(property.dataType)">
							<el-input-number
								:key="`${property.id}-${clearedInputs[property.id] ?? 0}`"
								:model-value="Number(getPropertyValue(property.id) ?? 0)"
								:step="property.step ?? 1"
								:disabled="isPropertyLoading(property.id)"
								:aria-label="propertyLabel(property)"
								@change="(val: number | null | undefined) => onNumberChange(channel.id, property, val)"
							/>
							<span
								v-if="property.unit"
								class="text-help"
							>
								{{ property.unit }}
							</span>
						</template>

						<!-- String: Text Input -->
						<el-input
							v-else
							:model-value="String(getPropertyValue(property.id) ?? '')"
							:disabled="isPropertyLoading(property.id)"
							:aria-label="propertyLabel(property)"
							@change="(val: string) => onPropertyChange(channel.id, property, val)"
						/>
					</div>
				</div>
			</el-card>
		</div>

		<state-view
			v-else
			kind="empty"
			icon="mdi:tune-variant"
			:title="t('devicesModule.texts.devices.noControllableProperties')"
		/>
	</el-scrollbar>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElCard, ElInput, ElInputNumber, ElOption, ElScrollbar, ElSegmented, ElSelect, ElSlider, ElSwitch } from 'element-plus';

import { Icon } from '@iconify/vue';
import { useNow } from '@vueuse/core';

import { StateView } from '../../../../common';
import { DevicesModuleChannelPropertyDataType } from '../../../../openapi.constants';
import { formatRelativeTime } from '../../../notifications/notifications.utils';
import { channelIcon, useChannelPropertyLabel, useChannelPropertyValue, usePropertyCommandReport } from '../../composables/composables';
import type { IChannelProperty } from '../../store/channels.properties.store.types';
import type { IChannel } from '../../store/channels.store.types';

import type { IDeviceControlFormProps } from './device-control-form.types';

defineOptions({
	name: 'DeviceControlForm',
});

const props = defineProps<IDeviceControlFormProps>();

const { t, locale } = useI18n();
const { propertyLabel } = useChannelPropertyLabel();
const { displayValue, isOn } = useChannelPropertyValue();
const { reportResult } = usePropertyCommandReport();

const { controllableChannels, getPropertiesForChannel, isPropertyWritable, getPropertyValue, isPropertyLoading, setPropertyValue } =
	props.deviceControl;

// More options than this do not fit next to each other
const MAX_SEGMENTS = 4;

const now = useNow({ interval: 30_000 });

const updated = (property: IChannelProperty): string | null =>
	property.value?.lastUpdated ? formatRelativeTime(new Date(property.value.lastUpdated), locale.value, now.value) : null;

const isNumericType = (dataType: DevicesModuleChannelPropertyDataType): boolean => {
	return [
		DevicesModuleChannelPropertyDataType.char,
		DevicesModuleChannelPropertyDataType.uchar,
		DevicesModuleChannelPropertyDataType.short,
		DevicesModuleChannelPropertyDataType.ushort,
		DevicesModuleChannelPropertyDataType.int,
		DevicesModuleChannelPropertyDataType.uint,
		DevicesModuleChannelPropertyDataType.float,
	].includes(dataType);
};

const hasMinMax = (property: IChannelProperty): boolean => {
	if (!property.format || !Array.isArray(property.format)) {
		return false;
	}

	// Format for numeric types: [min, max] or [min, max, null, null]
	return property.format.length >= 2 && typeof property.format[0] === 'number' && typeof property.format[1] === 'number';
};

const getMinValue = (property: IChannelProperty): number => {
	if (property.format && Array.isArray(property.format) && typeof property.format[0] === 'number') {
		return property.format[0];
	}

	return 0;
};

const getMaxValue = (property: IChannelProperty): number => {
	if (property.format && Array.isArray(property.format) && typeof property.format[1] === 'number') {
		return property.format[1];
	}

	return 100;
};

// The slider emits `input` by itself when its value is outside of its limits, which would send a command
const getSliderValue = (property: IChannelProperty): number => {
	const min = getMinValue(property);

	return Math.min(Math.max(Number(getPropertyValue(property.id) ?? min), min), getMaxValue(property));
};

const getEnumOptions = (property: IChannelProperty): string[] => {
	if (!property.format || !Array.isArray(property.format)) {
		return [];
	}

	return property.format.filter((item): item is string => typeof item === 'string');
};

const isShortEnum = (property: IChannelProperty): boolean => {
	const options = getEnumOptions(property);

	return options.length > 0 && options.length <= MAX_SEGMENTS && options.join('').length <= 32;
};

const onPropertyChange = async (channelId: IChannel['id'], property: IChannelProperty, value: string | number | boolean): Promise<void> => {
	reportResult(property, await setPropertyValue(channelId, property.id, value));
};

// How many times each number field was cleared
const clearedInputs = ref<Record<IChannelProperty['id'], number>>({});

const onNumberChange = async (channelId: IChannel['id'], property: IChannelProperty, value: number | null | undefined): Promise<void> => {
	if (typeof value !== 'number') {
		// An empty field is no command. A new key renders the field again with the current value.
		clearedInputs.value[property.id] = (clearedInputs.value[property.id] ?? 0) + 1;

		return;
	}

	await onPropertyChange(channelId, property, value);
};
</script>
