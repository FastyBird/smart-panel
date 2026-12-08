<template>
	<dl
		:class="['grid gap-x-6 gap-y-4 m-0', COLUMNS[props.cols]]"
		data-test-id="kv-grid"
	>
		<kv-grid-row
			v-for="(item, index) in props.items"
			:key="`${index}-${item.label}`"
			:label="item.label"
			:mono="item.mono"
		>
			<template v-if="isEmpty(item.value)">
				<span class="text-secondary">{{ t('application.value.notAvailable') }}</span>
			</template>
			<a
				v-else-if="item.href"
				:href="item.href"
				:target="isExternal(item.href) ? '_blank' : undefined"
				:rel="isExternal(item.href) ? 'noopener noreferrer' : undefined"
				class="text-link no-underline hover:underline"
			>
				{{ item.value }}
			</a>
			<template v-else>{{ item.value }}</template>
		</kv-grid-row>
		<slot />
	</dl>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n';

import KvGridRow from './kv-grid-row.vue';
import type { KvGridItem, KvGridProps } from './kv-grid.types';

defineOptions({
	name: 'KvGrid',
});

const props = withDefaults(defineProps<KvGridProps>(), {
	items: () => [],
	cols: 2,
});

const { t } = useI18n();

// Labels and N/A use the secondary text colour, which keeps 4.5:1 on cards and on the page background

// One column on phones; the requested count from tablet landscape up (spec section 6)
const COLUMNS: Record<NonNullable<KvGridProps['cols']>, string> = {
	2: 'grid-cols-1 tp:grid-cols-2',
	3: 'grid-cols-1 tp:grid-cols-2 tl:grid-cols-3',
	4: 'grid-cols-1 tp:grid-cols-2 tl:grid-cols-4',
};

const isEmpty = (value: KvGridItem['value']): boolean => value === null || value === undefined || value === '';

const isExternal = (href: string): boolean => /^https?:\/\//i.test(href);
</script>
