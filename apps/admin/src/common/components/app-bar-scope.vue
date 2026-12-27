<template>
	<div
		class="app-bar-scope flex flex-col h-full"
		data-test-id="app-bar-scope"
	>
		<app-bar
			variant="drawer"
			:icon="heading?.icon"
			:title="heading?.title"
			:subtitle="heading?.subtitle"
			:left="heading?.left ?? null"
			:left-disabled="heading?.leftDisabled"
			:actions="heading?.actions"
			:primary="heading?.primary"
			@left="heading?.onLeft?.()"
		>
			<template #end>
				<button
					v-if="props.closable"
					:aria-label="t('application.appBar.close')"
					class="flex items-center justify-center shrink-0 w-11 h-11 tl:w-9 tl:h-9 p-0 border-0 rounded-[var(--el-border-radius-base)] bg-transparent text-secondary cursor-pointer hover:bg-fill-light"
					type="button"
					data-test-id="app-bar-scope-close"
					@click="emit('close')"
				>
					<icon
						icon="mdi:close"
						width="20"
						height="20"
						aria-hidden="true"
					/>
				</button>
			</template>
		</app-bar>

		<slot />
	</div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n';

import { Icon } from '@iconify/vue';

import { provideAppBarHost } from '../composables/useAppBarHost';

import type { AppBarScopeProps } from './app-bar-scope.types';
import AppBar from './app-bar.vue';

defineOptions({
	name: 'AppBarScope',
});

const props = withDefaults(defineProps<AppBarScopeProps>(), {
	closable: true,
});

const emit = defineEmits<{
	(e: 'close'): void;
}>();

const { t } = useI18n();

// A drawer is its own app bar host: the view headers inside it always draw into this bar, at every size
const { heading } = provideAppBarHost(() => true, 'drawer');
</script>
