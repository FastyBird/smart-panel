<template>
	<!-- Spec section 7, sceneActionCard: the host owns the list and its editor; each plugin's card is the value chip
	     inside a row, and its form is what the editor shows -->
	<el-card
		shadow="never"
		body-class="flex flex-col gap-3"
		data-test-id="scene-actions-list"
	>
		<template #header>
			<div class="flex items-center justify-between gap-3">
				<h2 class="text-card-title m-0">{{ t('scenes.edit.sections.actions.titleCount', { count: props.actions.length }) }}</h2>
				<span class="text-help truncate">{{ t('scenes.edit.sections.actions.order') }}</span>
			</div>
		</template>

		<state-view
			v-if="props.actions.length === 0 && editor === null"
			kind="empty"
			icon="mdi:playlist-plus"
			:title="t('scenes.edit.sections.actions.emptyTitle')"
			:description="t('scenes.edit.sections.actions.emptyDescription')"
		/>

		<ul
			v-if="props.actions.length > 0"
			class="flex flex-col gap-2 m-0 p-0 list-none"
		>
			<template
				v-for="(action, index) in props.actions"
				:key="action.id || index"
			>
				<li v-if="editor && editor.index === index">
					<scene-action-editor
						:title="t('scenes.form.editAction')"
						:submit-label="t('scenes.form.applyAction')"
						:form="editor.form"
						:form-props="editor.formProps"
						@submit="onSubmit"
						@cancel="close"
					/>
				</li>
				<scene-action-row
					v-else
					:action="action"
					:card="props.cardFor(action.type)"
					:label="props.labelFor(action.type)"
					:disabled="editor !== null"
					@edit="onEdit(index)"
					@remove="emit('remove', index)"
				/>
			</template>
		</ul>

		<scene-action-editor
			v-if="editor && editor.index === null"
			:key="editor.id"
			:title="t('scenes.form.newAction')"
			:submit-label="t('scenes.form.addAction')"
			:form="editor.form"
			:form-props="editor.formProps"
			@submit="onSubmit"
			@cancel="close"
		/>

		<!-- One plugin adds straight away; several ask which kind first; none enabled leaves the button disabled -->
		<div
			v-else-if="editor === null"
			class="flex"
		>
			<el-button
				v-if="enabledOptions.length <= 1"
				:disabled="enabledOptions.length === 0"
				plain
				data-test-id="add-scene-action"
				@click="onAddOne"
			>
				<template #icon>
					<icon icon="mdi:plus" />
				</template>
				{{ t('scenes.form.addAction') }}
			</el-button>

			<el-dropdown
				v-else
				trigger="click"
				placement="bottom-start"
				@command="onAdd"
			>
				<el-button
					plain
					data-test-id="add-scene-action"
				>
					<template #icon>
						<icon icon="mdi:plus" />
					</template>
					{{ t('scenes.form.addAction') }}
					<icon
						icon="mdi:chevron-down"
						class="ml-1"
					/>
				</el-button>

				<template #dropdown>
					<el-dropdown-menu>
						<el-dropdown-item
							v-for="option in enabledOptions"
							:key="option.value"
							:command="option.value"
						>
							{{ option.label }}
						</el-dropdown-item>
					</el-dropdown-menu>
				</template>
			</el-dropdown>
		</div>
	</el-card>
</template>

<script setup lang="ts">
import { type Component, computed, shallowRef, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElButton, ElCard, ElDropdown, ElDropdownItem, ElDropdownMenu } from 'element-plus';
import { v4 as uuid } from 'uuid';

import { Icon } from '@iconify/vue';

import { StateView } from '../../../../common';
import type { SceneCategory } from '../../scenes.constants';
import type { ISceneActionAddForm } from '../../schemas/scenes.types';

import SceneActionEditor from './scene-action-editor.vue';
import SceneActionRow from './scene-action-row.vue';

defineOptions({
	name: 'SceneActionsList',
});

type SceneAction = ISceneActionAddForm & { type: string };

const props = withDefaults(
	defineProps<{
		actions: SceneAction[];
		/** The action plugins a new action can come from */
		options: { value: string; label: string; disabled?: boolean }[];
		cardFor: (type: string) => Component | null;
		labelFor: (type: string) => string;
		addFormFor: (type: string) => Component | null;
		editFormFor: (type: string) => Component | null;
		/** False when the scene does not take the action; the editor then stays open */
		add: (action: SceneAction) => boolean;
		sceneId?: string;
		sceneCategory?: SceneCategory;
	}>(),
	{
		sceneId: '',
		sceneCategory: undefined,
	}
);

const emit = defineEmits<{
	(e: 'update', index: number, action: SceneAction): void;
	(e: 'remove', index: number): void;
	// An action is open and what it holds is not part of the scene yet
	(e: 'editing', editing: boolean): void;
}>();

const { t } = useI18n();

// `index` is null for a new action
const editor = shallowRef<{ id: string; index: number | null; type: string; form: Component; formProps: Record<string, unknown> } | null>(null);

const enabledOptions = computed(() => props.options.filter((option) => !option.disabled));

const close = (): void => {
	editor.value = null;
};

const onAdd = (type: string): void => {
	const form = props.addFormFor(type);

	if (form) {
		const id = uuid();

		editor.value = { id, index: null, type, form, formProps: { id, sceneId: props.sceneId, sceneCategory: props.sceneCategory } };
	}
};

const onAddOne = (): void => {
	const [option] = enabledOptions.value;

	if (option) {
		onAdd(option.value);
	}
};

const onEdit = (index: number): void => {
	const action = props.actions[index];
	const form = action ? props.editFormFor(action.type) : null;

	if (action && form) {
		editor.value = {
			id: action.id ?? String(index),
			index,
			type: action.type,
			form,
			formProps: { action: { ...action }, sceneId: props.sceneId },
		};
	}
};

const onSubmit = (data: SceneAction): void => {
	if (editor.value === null) {
		return;
	}

	const { index, type } = editor.value;

	if (index !== null) {
		emit('update', index, data);
	} else if (!props.add({ ...data, type })) {
		return;
	}

	close();
};

watch(
	(): boolean => editor.value !== null,
	(editing: boolean): void => emit('editing', editing)
);
</script>
