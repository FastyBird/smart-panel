<template>
	<el-form-item
		:label="t('dashboardModule.fields.tiles.plugin.title')"
		label-position="top"
	>
		<el-select
			v-model="selectedType"
			:placeholder="t('dashboardModule.fields.tiles.plugin.placeholder')"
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
			{{ element ? (element.description ?? plugin?.description) : t('dashboardModule.texts.tiles.selectPlugin') }}
		</div>
	</el-form-item>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElFormItem, ElOption, ElSelect } from 'element-plus';

import type { IPlugin, IPluginElement } from '../../../../common';
import { useTilesPlugins } from '../../composables/useTilesPlugins';
import type { ITilePluginsComponents, ITilePluginsSchemas } from '../../dashboard.types';

import type { ISelectTilePluginProps } from './select-tile-plugin.types';

defineOptions({
	name: 'SelectTilePlugin',
});

const props = defineProps<ISelectTilePluginProps>();

const emit = defineEmits<{
	(e: 'update:modelValue', type: IPluginElement['type'] | undefined): void;
}>();

const { t } = useI18n();

const { plugins, options: typesOptions } = useTilesPlugins();

const selectedType = ref<IPluginElement['type'] | undefined>(props.modelValue);

const plugin = computed<IPlugin<ITilePluginsComponents, ITilePluginsSchemas> | undefined>(() => {
	return plugins.value.find((plugin) => (plugin.elements ?? []).some((element) => element.type === selectedType.value));
});

const element = computed<IPluginElement<ITilePluginsComponents, ITilePluginsSchemas> | undefined>(() => {
	return (plugin.value?.elements ?? []).find((element) => element.type === selectedType.value);
});

watch(
	(): IPluginElement['type'] | undefined => selectedType.value,
	(val: IPluginElement['type'] | undefined) => {
		emit('update:modelValue', val);
	}
);
</script>
