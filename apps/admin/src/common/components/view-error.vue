<template>
	<div
		v-if="error"
		class="flex flex-col items-center justify-center w-full h-full"
	>
		<state-view
			:kind="isNotFound ? 'not-found' : 'error'"
			:title="isNotFound ? t('application.headings.notFound') : t('application.headings.loadingFailed')"
		>
			<template #icon>
				<slot name="icon" />
			</template>

			<template #description>
				<slot name="message" />
			</template>
		</state-view>
	</div>

	<template v-else>
		<slot />
	</template>
</template>

<script setup lang="ts">
import { computed, onErrorCaptured, ref } from 'vue';
import type { ComponentPublicInstance } from 'vue';
import { useI18n } from 'vue-i18n';

import { useLogger } from '../composables/useLogger';

import StateView from './state-view.vue';

defineOptions({
	name: 'ViewError',
});

const { t } = useI18n();

const logger = useLogger();

const error = ref<unknown | null>(null);

const isNotFound = computed<boolean>((): boolean => {
	if (error.value instanceof Error) {
		return /not found/i.test(error.value.message);
	}
	return false;
});

onErrorCaptured((err: unknown, _vm: ComponentPublicInstance | null, info: string): boolean => {
	error.value = err;

	logger.error(err as Error, info);

	return false; // prevent further propagation
});
</script>
