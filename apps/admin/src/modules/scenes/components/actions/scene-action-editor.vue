<template>
	<!-- The plugin's form of one action, opened in its place in the list -->
	<div
		class="plugin-form-section__body flex flex-col gap-3 p-3 rounded-lg border-2 border-solid border-primary"
		data-test-id="scene-action-editor"
	>
		<h3 class="text-card-title m-0">{{ props.title }}</h3>

		<component
			:is="props.form"
			v-bind="props.formProps"
			v-model:remote-form-submit="submitting"
			@submit="(data: ISceneActionAddForm & { type: string }) => emit('submit', data)"
		/>

		<div class="flex items-center justify-end gap-2">
			<el-button
				text
				type="primary"
				data-test-id="scene-action-editor-cancel"
				@click="emit('cancel')"
			>
				{{ t('scenes.buttons.cancel.title') }}
			</el-button>
			<el-button
				type="primary"
				data-test-id="scene-action-editor-submit"
				@click="submitting = true"
			>
				{{ props.submitLabel }}
			</el-button>
		</div>
	</div>
</template>

<script setup lang="ts">
import { type Component, ref } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElButton } from 'element-plus';

import type { ISceneActionAddForm } from '../../schemas/scenes.types';

defineOptions({
	name: 'SceneActionEditor',
});

const props = defineProps<{
	title: string;
	submitLabel: string;
	/** The plugin's add or edit form */
	form: Component;
	formProps: Record<string, unknown>;
}>();

const emit = defineEmits<{
	(e: 'submit', data: ISceneActionAddForm & { type: string }): void;
	(e: 'cancel'): void;
}>();

const { t } = useI18n();

const submitting = ref<boolean>(false);
</script>
