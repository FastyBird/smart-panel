<template>
	<span
		class="inline-flex items-center max-w-40 h-6 px-2.5 box-border border border-solid border-light rounded bg-fill-light text-[13px] font-600 text-default truncate"
		:title="formattedValue"
		data-test-id="local-scene-action-value"
	>
		{{ formattedValue }}
	</span>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

import { useChannelPropertyValue, useChannelsProperties } from '../../../modules/devices';
import type { ISceneActionCardProps } from '../../../modules/scenes/components/actions/scene-action-card.types';

/*
 * Spec section 7, sceneActionCard: the scene's action list draws the row, the domain icon and the device → channel →
 * property path; this plugin adds only the value the action sets
 */

defineOptions({
	name: 'LocalSceneActionCard',
});

const props = defineProps<ISceneActionCardProps>();

const { t } = useI18n();

// The value at the root (camelCase), older actions keep it in the configuration
const value = computed<unknown>((): unknown => props.action.value ?? props.action.configuration?.value);

// The row loads the property; its unit goes with the value
const { displayValue } = useChannelPropertyValue();
const { properties } = useChannelsProperties({
	channelId: computed<string | undefined>((): string | undefined => {
		const id = props.action.channelId ?? props.action.configuration?.channel_id;

		return typeof id === 'string' ? id : undefined;
	}),
});
const property = computed(() => {
	const id = props.action.propertyId ?? props.action.configuration?.property_id;

	return properties.value.find((item) => item.id === id);
});

const formattedValue = computed<string>((): string => {
	if (typeof value.value === 'boolean') {
		return value.value ? t('scenesLocalPlugin.actionCard.on') : t('scenesLocalPlugin.actionCard.off');
	}

	if (value.value === null || value.value === undefined) {
		return '';
	}

	return property.value ? displayValue(property.value, value.value as string | number) : String(value.value);
});
</script>
