<template>
	<section
		ref="sectionEl"
		:aria-labelledby="headingId"
		class="plugin-form-section flex flex-col gap-4"
		data-test-id="plugin-form-section"
	>
		<!-- An advanced section keeps its heading: the toggle is a button inside the h3 (disclosure pattern) -->
		<div
			v-if="props.advanced"
			class="flex flex-col"
		>
			<h3
				:id="headingId"
				class="m-0"
			>
				<button
					:aria-expanded="isExpanded ? 'true' : 'false'"
					:aria-controls="bodyId"
					class="flex items-start gap-2 p-0 border-0 bg-transparent text-left font-inherit cursor-pointer"
					type="button"
					data-test-id="plugin-form-section-toggle"
					@click="toggle"
				>
					<icon
						:icon="isExpanded ? 'mdi:chevron-down' : 'mdi:chevron-right'"
						width="20"
						height="20"
						class="shrink-0 mt-0.5 text-secondary"
						aria-hidden="true"
					/>
					<span class="text-section">{{ props.title }}</span>
				</button>
			</h3>
			<span
				v-if="props.description"
				class="pl-7 text-help"
			>
				{{ props.description }}
			</span>
		</div>

		<div
			v-else
			class="flex flex-col"
		>
			<h3
				:id="headingId"
				class="m-0 text-section"
			>
				{{ props.title }}
			</h3>
			<span
				v-if="props.description"
				class="text-help"
			>
				{{ props.description }}
			</span>
		</div>

		<div
			v-show="!props.advanced || isExpanded"
			:id="bodyId"
			ref="bodyEl"
			class="plugin-form-section__body flex flex-col gap-5"
			data-test-id="plugin-form-section-body"
		>
			<slot />
		</div>
	</section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useId } from 'vue';

import { Icon } from '@iconify/vue';

import { useFormSection } from '../composables/useFormSections';

import type { PluginFormSectionProps } from './plugin-form-section.types';

defineOptions({
	name: 'PluginFormSection',
});

const props = withDefaults(defineProps<PluginFormSectionProps>(), {
	description: undefined,
	advanced: false,
	expanded: undefined,
});

const emit = defineEmits<{
	(e: 'update:expanded', expanded: boolean): void;
}>();

const id = useId();

const headingId = `plugin-form-section-${id}-heading`;
const bodyId = `plugin-form-section-${id}-body`;

const sectionEl = ref<HTMLElement | null>(null);

useFormSection(id, (): string => props.title, sectionEl);

// Advanced options start collapsed (spec section 7). A parent that passes `expanded` owns the state: a click only asks
// it to change through `update:expanded`. Without it the section keeps its own
const localExpanded = ref<boolean>(false);

const isExpanded = computed<boolean>((): boolean => props.expanded ?? localExpanded.value);

const toggle = (): void => {
	const next = !isExpanded.value;

	if (props.expanded === undefined) {
		localExpanded.value = next;
	}

	emit('update:expanded', next);
};

const bodyEl = ref<HTMLElement | null>(null);

let observer: MutationObserver | null = null;

const isFailedItem = (node: Node): boolean => node instanceof Element && node.matches('.el-form-item.is-error');

// An item fails anew when its class gains is-error: every validation run passes through is-validating first, so a field
// that fails again on the next save counts too, not only the first error in the section
const failedAnew = (record: MutationRecord): boolean => {
	if (record.type === 'attributes') {
		return isFailedItem(record.target) && !(record.oldValue ?? '').split(/\s+/).includes('is-error');
	}

	return Array.from(record.addedNodes).some(
		(node: Node): boolean => isFailedItem(node) || (node instanceof Element && node.querySelector('.el-form-item.is-error') !== null)
	);
};

// A collapsed section keeps its fields mounted, so the form still validates them. When one of them fails, the section
// opens to show the message; closing it again is left to the user until the next failed validation
const revealErrors = (records: MutationRecord[]): void => {
	if (isExpanded.value || !records.some(failedAnew)) {
		return;
	}

	if (props.expanded === undefined) {
		localExpanded.value = true;
	}

	emit('update:expanded', true);
};

onMounted((): void => {
	if (!props.advanced || bodyEl.value === null || typeof MutationObserver === 'undefined') {
		return;
	}

	observer = new MutationObserver(revealErrors);
	observer.observe(bodyEl.value, { subtree: true, childList: true, attributes: true, attributeOldValue: true, attributeFilter: ['class'] });
});

onBeforeUnmount((): void => {
	observer?.disconnect();
});
</script>

<style scoped>
/* Space, not a rule, divides the sections of one form, so a plugin never draws cards of its own */
.plugin-form-section + .plugin-form-section {
	margin-top: 32px;
}
</style>
