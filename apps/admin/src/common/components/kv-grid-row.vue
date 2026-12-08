<template>
	<div class="flex flex-col gap-0.5 min-w-0">
		<dt class="text-help">{{ props.label }}</dt>
		<dd
			:class="['m-0 break-words', props.mono ? 'text-mono text-default' : 'text-body']"
			data-test-id="kv-grid-value"
		>
			<slot />
		</dd>
	</div>
</template>

<script setup lang="ts">
import type { KvGridRowProps } from './kv-grid.types';

defineOptions({
	name: 'KvGridRow',
});

// One row of a kv-grid whose value needs markup (a tag, a link, a test id); plain values go in the grid's items
const props = defineProps<KvGridRowProps>();
</script>
