<template>
	<view-error>
		<template #icon>
			<icon icon="mdi:cog-outline" />
		</template>
		<template #message>
			{{ t('configModule.messages.loadError') }}
		</template>

		<!-- Keyed by the module or plugin: another one gets a form of its own, so a save goes to the one now shown -->
		<router-view
			:key="props.formKey"
			v-slot="{ Component }"
		>
			<component :is="Component" />
		</router-view>
	</view-error>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n';

import { Icon } from '@iconify/vue';

import { ViewError } from '../../../common';

defineOptions({
	name: 'ConfigFormOutlet',
});

const props = defineProps<{ formKey: string }>();

const { t } = useI18n();
</script>
