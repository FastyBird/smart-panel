<template>
	<!-- A level in percent: its name and value over the slider -->
	<div class="flex flex-col gap-1.5 w-full">
		<div class="flex items-baseline justify-between gap-3">
			<span class="text-label">{{ props.label }}</span>
			<span class="text-[13px] leading-[20px] text-default tabular-nums">{{ props.modelValue }} %</span>
		</div>
		<!-- 12 px on both sides keep the handle inside at 0 and 100 %; the rest of its touch area is cut, so it cannot
		     widen what holds the slider -->
		<div class="px-3 overflow-x-clip">
			<el-slider
				:model-value="props.modelValue"
				:min="0"
				:max="100"
				:disabled="props.disabled"
				:aria-label="props.label"
				:show-tooltip="false"
				class="h-5! touch-action-none"
				@update:model-value="(value: number | number[]) => emit('update:modelValue', Number(value))"
				@change="(value: number | number[]) => emit('change', Number(value))"
			/>
		</div>
	</div>
</template>

<script setup lang="ts">
import { ElSlider } from 'element-plus';

defineOptions({
	name: 'PercentSlider',
});

const props = defineProps<{ modelValue: number; label: string; disabled?: boolean }>();

const emit = defineEmits<{
	// While the handle moves
	(e: 'update:modelValue', value: number): void;
	// Once it is let go
	(e: 'change', value: number): void;
}>();
</script>
