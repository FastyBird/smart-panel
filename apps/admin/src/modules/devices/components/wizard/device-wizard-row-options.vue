<template>
	<div
		class="flex gap-3"
		:class="props.layout === 'card' ? 'flex-col' : 'flex-col items-start'"
	>
		<template
			v-for="option in visible"
			:key="option.key"
		>
			<div
				v-if="option.kind === 'switch'"
				class="flex flex-col gap-1"
				:data-test-id="`wizard-row-option-${option.key}`"
			>
				<div class="flex items-center gap-2 min-w-0">
					<el-switch
						:model-value="rowOptionValue(option, props.values) === true"
						:aria-label="option.label"
						@update:model-value="(value: string | number | boolean) => emit('update', option.key, value === true)"
					/>
					<span class="text-body min-w-0 whitespace-normal break-words">{{ option.label }}</span>
				</div>
				<span
					v-if="option.offHint && rowOptionValue(option, props.values) !== true"
					class="text-help"
					data-test-id="wizard-row-option-hint"
				>
					{{ option.offHint }}
				</span>
			</div>

			<div
				v-else
				class="flex gap-1"
				:class="props.layout === 'card' ? 'flex-col' : 'flex-col w-full'"
				:data-test-id="`wizard-row-option-${option.key}`"
			>
				<span class="text-help">
					{{ option.label }}
				</span>
				<el-select
					:model-value="String(rowOptionValue(option, props.values))"
					:aria-label="option.label"
					:filterable="option.filterable === true"
					@update:model-value="(value: string) => emit('update', option.key, value)"
				>
					<el-option
						v-for="choice in option.choices"
						:key="choice.value"
						:label="choice.label"
						:value="choice.value"
					/>
				</el-select>
			</div>
		</template>
	</div>
</template>

<script setup lang="ts">
import { computed } from 'vue';

import { ElOption, ElSelect, ElSwitch } from 'element-plus';

import { rowOptionValue, visibleRowOptions } from './device-wizard-options';
import type { IWizardOptionValue, IWizardRow } from './device-wizard.types';

defineOptions({
	name: 'DeviceWizardRowOptions',
});

interface IProps {
	row: IWizardRow;
	values: Record<string, IWizardOptionValue>;
	layout: 'table' | 'card';
}

const props = defineProps<IProps>();

const emit = defineEmits<{
	(e: 'update', optionKey: string, value: IWizardOptionValue): void;
}>();

const visible = computed(() => visibleRowOptions(props.row, props.values));
</script>
