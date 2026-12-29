<template>
	<!-- The actions are not part of the form: their editor brings a form of its own, and forms do not nest -->
	<div class="grid grid-cols-1 tl:grid-cols-[minmax(320px,400px)_minmax(0,1fr)] gap-3 tp:gap-4 items-start">
		<el-form
			ref="formEl"
			:model="model"
			:rules="rules"
			label-position="top"
			status-icon
		>
			<scene-general-card
				:model="model"
				:categories-options="categoriesOptions"
				:spaces-options="spacesOptionsGrouped"
				:loading-spaces="loadingSpaces"
			/>
		</el-form>

		<scene-actions-list
			:actions="model.actions"
			:options="actionPluginOptions"
			:card-for="getActionCardComponent"
			:label-for="getPluginLabel"
			:add-form-for="getActionFormComponent"
			:edit-form-for="getActionEditFormComponent"
			:add="addAction"
			:scene-id="model.id"
			:scene-category="model.category"
			@update="updateAction"
			@remove="removeAction"
			@editing="(value: boolean) => (editingAction = value)"
		/>
	</div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElForm, type FormRules } from 'element-plus';

import { useFlashMessage } from '../../../../common';
import { useSceneEditForm } from '../../composables/composables';
import { FormResult, type FormResultType } from '../../scenes.constants';
import type { ISceneEditForm } from '../../schemas/scenes.types';
import SceneActionsList from '../actions/scene-actions-list.vue';

import type { ISceneEditFormProps } from './scene-edit-form.types';
import SceneGeneralCard from './scene-general-card.vue';

defineOptions({
	name: 'SceneEditForm',
});

const props = withDefaults(defineProps<ISceneEditFormProps>(), {
	remoteFormResult: FormResult.NONE,
	remoteFormReset: false,
	remoteFormChanged: false,
});

const emit = defineEmits<{
	(e: 'update:remote-form-submit', remoteFormSubmit: boolean): void;
	(e: 'update:remote-form-result', remoteFormResult: FormResultType): void;
	(e: 'update:remote-form-reset', remoteFormReset: boolean): void;
	(e: 'update:remote-form-changed', formChanged: boolean): void;
}>();

const { t } = useI18n();

const flashMessage = useFlashMessage();

const {
	categoriesOptions,
	spacesOptionsGrouped,
	model,
	formEl,
	formChanged,
	submit,
	formResult,
	loadingSpaces,
	fetchSpaces,
	actionPluginOptions,
	addAction,
	removeAction,
	updateAction,
	getActionCardComponent,
	getActionFormComponent,
	getActionEditFormComponent,
	getPluginLabel,
} = useSceneEditForm({
	scene: props.scene,
});

const editingAction = ref<boolean>(false);

// An open action counts as a change: leaving the page would lose what it holds
const changed = computed<boolean>((): boolean => formChanged.value || editingAction.value);

const rules = reactive<FormRules<ISceneEditForm>>({
	name: [{ required: true, message: t('scenes.form.nameRequired'), trigger: 'change' }],
	category: [{ required: true, message: t('scenes.form.categoryRequired'), trigger: 'change' }],
});

const refuse = (message: string): never => {
	formResult.value = FormResult.ERROR;
	flashMessage.error(message);

	throw new Error(message);
};

const validateAndSubmit = async (): Promise<void> => {
	if (editingAction.value) {
		refuse(t('scenes.form.actionOpen'));
	}

	if (model.actions.length === 0) {
		refuse(t('scenes.form.actionsRequired'));
	}

	await submit();
};

watch(
	(): FormResultType => formResult.value,
	(val: FormResultType): void => {
		emit('update:remote-form-result', val);
	}
);

watch(
	(): boolean => props.remoteFormSubmit,
	(val: boolean): void => {
		if (val) {
			emit('update:remote-form-submit', false);

			validateAndSubmit().catch((error) => {
				// Ensure form result is set to ERROR if it's still WORKING
				if (formResult.value === FormResult.WORKING) {
					formResult.value = FormResult.ERROR;
				}
				// Log the error for debugging
				console.error('Scene edit form submission error:', error);
			});
		}
	}
);

watch(
	(): boolean => props.remoteFormReset,
	(val: boolean): void => {
		emit('update:remote-form-reset', false);

		if (val) {
			if (!formEl.value) return;

			formEl.value.resetFields();
		}
	}
);

watch(
	(): boolean => changed.value,
	(val: boolean): void => {
		emit('update:remote-form-changed', val);
	}
);

onMounted((): void => {
	fetchSpaces().catch((): void => undefined);
});
</script>
