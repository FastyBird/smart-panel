<template>
	<!-- Adoption can take tens of seconds per device, so the step says which one it is on rather than only spinning -->
	<div
		class="flex min-w-0 flex-col gap-1"
		role="status"
		aria-live="polite"
		data-test-id="wizard-adoption-progress"
	>
		<span
			class="text-body"
			data-test-id="wizard-adoption-progress-label"
		>
			{{ label }}
		</span>
		<el-progress
			:percentage="percentage"
			:show-text="false"
		/>
		<span class="text-help">{{ t('devicesModule.wizard.texts.adoptingHint') }}</span>
	</div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElProgress } from 'element-plus';

import type { IWizardAdoptionProgress } from './device-wizard.types';

defineOptions({
	name: 'DeviceWizardAdoptionProgress',
});

interface IProps {
	progress: IWizardAdoptionProgress;
}

const props = defineProps<IProps>();

const { t } = useI18n();

const percentage = computed<number>(() =>
	props.progress.total === 0 ? 0 : Math.round((Math.min(props.progress.completed, props.progress.total) / props.progress.total) * 100)
);

const label = computed<string>(() => {
	const position = Math.min(props.progress.completed + 1, props.progress.total);

	return props.progress.current === null
		? t('devicesModule.wizard.texts.adoptingCount', { done: props.progress.completed, total: props.progress.total })
		: t('devicesModule.wizard.texts.adoptingDevice', { position, total: props.progress.total, name: props.progress.current });
});
</script>
