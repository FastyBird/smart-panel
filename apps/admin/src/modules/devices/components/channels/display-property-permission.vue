<template>
	<span class="block text-help truncate">{{ mode ? t(`devicesModule.permissions.${mode}`) : '—' }}</span>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

import { useChannel } from '../../composables/useChannel';
import { displayPermission } from '../../devices.mapping';
import { isManagedDisplay } from '../../managed-display';
import type { IChannelProperty } from '../../store/channels.properties.store.types';

const props = defineProps<{ property: IChannelProperty }>();
const { t } = useI18n();
const { channel } = useChannel({ id: props.property.channel });

// This column describes the reconciled property. Only live grants in the hardware view can enable controls.
const mode = computed(() =>
	channel.value && isManagedDisplay(channel.value)
		? displayPermission(channel.value.category, props.property.category, props.property.permissions)
		: null
);
</script>
