<template>
	<el-form-item
		:label="t('dashboardModule.fields.dataSources.plugin.title')"
		label-position="top"
	>
		<el-select
			v-model="selectedType"
			:placeholder="t('dashboardModule.fields.dataSources.plugin.placeholder')"
			name="plugin"
			filterable
		>
			<el-option
				v-for="item in typesOptions"
				:key="item.value"
				:label="item.label"
				:value="item.value"
				:disabled="item.disabled"
			/>
		</el-select>

		<!-- What the chosen integration does, or what to do first -->
		<div class="text-help mt-1">
			{{ element ? (element.description ?? plugin?.description) : t('dashboardModule.texts.dataSources.selectPlugin') }}
		</div>
	</el-form-item>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElFormItem, ElOption, ElSelect } from 'element-plus';

import type { IPlugin, IPluginElement } from '../../../../common';
import { useDataSourcesPlugins } from '../../composables/useDataSourcesPlugins';
import type { IDataSourcePluginsComponents, IDataSourcePluginsSchemas } from '../../dashboard.types';

import type { ISelectDataSourcePluginProps } from './select-data-source-plugin.types';

defineOptions({
	name: 'SelectDataSourcePlugin',
});

const props = defineProps<ISelectDataSourcePluginProps>();

const emit = defineEmits<{
	(e: 'update:modelValue', type: IPluginElement['type'] | undefined): void;
}>();

const { t } = useI18n();

const { plugins, options: typesOptions } = useDataSourcesPlugins();

const selectedType = ref<IPluginElement['type'] | undefined>(props.modelValue);

const plugin = computed<IPlugin<IDataSourcePluginsComponents, IDataSourcePluginsSchemas> | undefined>(() => {
	return plugins.value.find((plugin) => (plugin.elements ?? []).some((element) => element.type === selectedType.value));
});

const element = computed<IPluginElement<IDataSourcePluginsComponents, IDataSourcePluginsSchemas> | undefined>(() => {
	return (plugin.value?.elements ?? []).find((element) => element.type === selectedType.value);
});

watch(
	(): IPluginElement['type'] | undefined => selectedType.value,
	(val: IPluginElement['type'] | undefined) => {
		emit('update:modelValue', val);
	}
);
</script>
