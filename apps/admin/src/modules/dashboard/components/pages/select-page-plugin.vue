<template>
	<el-form-item
		:label="t('dashboardModule.fields.pages.plugin.title')"
		label-position="top"
	>
		<el-select
			v-model="selectedType"
			:placeholder="t('dashboardModule.fields.pages.plugin.placeholder')"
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
			{{ element ? (element.description ?? plugin?.description) : t('dashboardModule.texts.pages.selectPlugin') }}
		</div>
	</el-form-item>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElFormItem, ElOption, ElSelect } from 'element-plus';

import type { IPlugin, IPluginElement } from '../../../../common';
import { usePagesPlugins } from '../../composables/usePagesPlugins';
import type { IPagePluginRoutes, IPagePluginsComponents, IPagePluginsSchemas } from '../../dashboard.types';

import type { ISelectPagePluginProps } from './select-page-plugin.types';

defineOptions({
	name: 'SelectPagePlugin',
});

const props = defineProps<ISelectPagePluginProps>();

const emit = defineEmits<{
	(e: 'update:modelValue', type: IPluginElement['type'] | undefined): void;
}>();

const { t } = useI18n();

const { plugins, options: typesOptions } = usePagesPlugins();

const selectedType = ref<IPluginElement['type'] | undefined>(props.modelValue);

const plugin = computed<IPlugin<IPagePluginsComponents, IPagePluginsSchemas, IPagePluginRoutes> | undefined>(() => {
	return plugins.value.find((plugin) => (plugin?.elements ?? []).some((element) => element.type === selectedType.value));
});

const element = computed<IPluginElement<IPagePluginsComponents, IPagePluginsSchemas> | undefined>(() => {
	return (plugin.value?.elements ?? []).find((element) => element.type === selectedType.value);
});

watch(
	(): IPluginElement['type'] | undefined => selectedType.value,
	(val: IPluginElement['type'] | undefined) => {
		emit('update:modelValue', val);
	}
);
</script>
