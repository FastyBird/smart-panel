<template>
	<component
		:is="element?.components?.spaceWizard"
		v-if="element?.components?.spaceWizard"
	/>

	<state-view
		v-else
		kind="not-found"
		icon="mdi:wizard-hat"
		:title="t('spacesModule.texts.noWizardForSpaceType', { type })"
		:heading-level="1"
	>
		<template #action>
			<el-button
				plain
				@click="router.push({ name: RouteNames.SPACES })"
			>
				{{ t('spacesModule.buttons.back.title') }}
			</el-button>
		</template>
	</state-view>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';

import { ElButton } from 'element-plus';

import { StateView } from '../../../common';
import { useSpacesPlugins } from '../composables';
import { RouteNames, SPACES_MODULE_NAME } from '../spaces.constants';

const props = defineProps<{
	type: string;
}>();

const { t } = useI18n();
const router = useRouter();
const { getByPluginType } = useSpacesPlugins();

const plugin = computed(() => getByPluginType(props.type));
const element = computed(() =>
	plugin.value?.elements.find(
		(el) =>
			(el.modules === undefined || el.modules.includes(SPACES_MODULE_NAME)) &&
			!!el.components?.spaceWizard
	)
);
</script>
