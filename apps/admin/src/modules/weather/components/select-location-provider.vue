<template>
	<el-form-item
		:label="t('weatherModule.fields.locations.provider.title')"
		label-position="top"
	>
		<el-select
			v-model="selectedType"
			:placeholder="t('weatherModule.fields.locations.provider.placeholder')"
			name="provider"
			filterable
		>
			<el-option
				v-for="item in options"
				:key="item.value"
				:label="item.label"
				:value="item.value"
				:disabled="item.disabled"
			/>
		</el-select>

		<!-- What the chosen integration does, or what to do first -->
		<div class="text-help mt-1">
			{{ selectedPlugin ? selectedPlugin.description : t('weatherModule.texts.selectProvider') }}
		</div>
	</el-form-item>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElFormItem, ElOption, ElSelect } from 'element-plus';

import { useWeatherLocationsPlugins } from '../composables/composables';

import type { ISelectLocationProviderProps } from './select-location-provider.types';

defineOptions({
	name: 'SelectLocationProvider',
});

const props = defineProps<ISelectLocationProviderProps>();

const emit = defineEmits<{
	(e: 'update:modelValue', type: string | undefined): void;
}>();

const { t } = useI18n();

const { options, getByType } = useWeatherLocationsPlugins();

const selectedType = ref<string | undefined>(props.modelValue);

const selectedPlugin = computed(() => {
	if (!selectedType.value) {
		return undefined;
	}

	return getByType(selectedType.value);
});

watch(
	(): string | undefined => selectedType.value,
	(val: string | undefined) => {
		emit('update:modelValue', val);
	}
);

watch(
	() => props.modelValue,
	(val) => {
		selectedType.value = val;
	}
);
</script>
