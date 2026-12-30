<template>
	<space-assignments-card
		id="scenes"
		:title="t('spacesModule.detail.scenes.title')"
		:items="items"
		:empty-text="t('spacesHomeControlPlugin.detail.scenes.empty')"
		:add-label="t('spacesModule.detail.scenes.add')"
		:reassign-label="t('spacesHomeControlPlugin.detail.scenes.reassign')"
		:remove-label="t('spacesHomeControlPlugin.detail.scenes.remove')"
		:loading="loading"
		@add="openAddDialog"
		@reassign="(id) => withScene(id, onReassignScene)"
		@remove="(id) => withScene(id, onRemoveScene)"
	/>

	<!-- Reassign Scene Dialog -->
	<el-dialog
		v-model="showReassignDialog"
		:title="t('spacesHomeControlPlugin.detail.scenes.reassign')"
		width="400px"
	>
		<p class="mb-4">{{ t('spacesHomeControlPlugin.detail.scenes.selectSpace') }}</p>

		<el-select
			v-model="selectedTargetSpace"
			:placeholder="t('spacesModule.wizard.selectSpace')"
			clearable
			class="w-full"
		>
			<el-option
				v-for="space in allSpaces"
				:key="space.id"
				:label="space.name"
				:value="space.id"
				:disabled="space.id === props.spaceId"
			/>
		</el-select>

		<template #footer>
			<el-button @click="showReassignDialog = false">
				{{ t('spacesModule.buttons.cancel.title') }}
			</el-button>
			<el-button
				type="primary"
				:loading="isReassigning"
				@click="confirmReassign"
			>
				{{ t('spacesModule.buttons.save.title') }}
			</el-button>
		</template>
	</el-dialog>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, toRef } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElButton, ElDialog, ElMessageBox, ElOption, ElSelect } from 'element-plus';

import { useFlashMessage } from '../../../common';
import { SCENE_CATEGORY_ICONS, SceneCategory, RouteNames as ScenesRouteNames } from '../../../modules/scenes/scenes.constants';
import type { IScene } from '../../../modules/scenes/store/scenes.store.types';
import { useSpaces } from '../../../modules/spaces/composables';
import { useSpaceScenes } from '../composables';

import type { ISpaceAssignment } from './space-assignments-card.types';
import SpaceAssignmentsCard from './space-assignments-card.vue';
import type { ISpaceScenesSectionProps } from './space-scenes-section.types';

defineOptions({
	name: 'SpaceScenesSection',
});

const props = defineProps<ISpaceScenesSectionProps>();

const emit = defineEmits<{
	(e: 'open-add-dialog'): void;
}>();

const { t } = useI18n();
const flashMessage = useFlashMessage();

const { spaces: allSpaces } = useSpaces();

const spaceIdRef = toRef(props, 'spaceId');

const { scenes, loading, firstLoadFinished, fetchScenes, reassignScene, removeScene } = useSpaceScenes(spaceIdRef);

const showReassignDialog = ref(false);
const selectedScene = ref<IScene | null>(null);
const selectedTargetSpace = ref<string | null>(null);
const isReassigning = ref(false);

const getSceneIcon = (scene: IScene): string => {
	if (scene.icon) {
		return scene.icon;
	}
	return SCENE_CATEGORY_ICONS[scene.category] || SCENE_CATEGORY_ICONS[SceneCategory.generic];
};

// A scene that is turned off says so instead of its category
const items = computed<ISpaceAssignment[]>((): ISpaceAssignment[] =>
	scenes.value.map((scene) => ({
		id: scene.id,
		name: scene.name,
		icon: getSceneIcon(scene),
		meta: scene.enabled ? t(`scenes.categories.${scene.category}`) : t('spacesHomeControlPlugin.detail.scenes.disabled'),
		route: { name: ScenesRouteNames.SCENES_EDIT, params: { id: scene.id } },
	}))
);

const withScene = (id: IScene['id'], action: (scene: IScene) => void): void => {
	const scene = scenes.value.find((row) => row.id === id);

	if (scene) {
		action(scene);
	}
};

const openAddDialog = (): void => {
	emit('open-add-dialog');
};

const onReassignScene = (scene: IScene): void => {
	selectedScene.value = scene;
	selectedTargetSpace.value = null;
	showReassignDialog.value = true;
};

const confirmReassign = async (): Promise<void> => {
	if (!selectedScene.value) return;

	isReassigning.value = true;

	try {
		await reassignScene(selectedScene.value.id, selectedTargetSpace.value);
		showReassignDialog.value = false;
		flashMessage.success(t('spacesHomeControlPlugin.detail.scenes.reassigned', { name: selectedScene.value.name }));
	} catch {
		flashMessage.error(t('spacesModule.messages.saveError'));
	} finally {
		isReassigning.value = false;
	}
};

const onRemoveScene = (scene: IScene): void => {
	ElMessageBox.confirm(
		t('spacesHomeControlPlugin.detail.scenes.confirmRemove', { name: scene.name }),
		t('spacesHomeControlPlugin.detail.scenes.removeHeading'),
		{
			confirmButtonText: t('spacesModule.buttons.yes.title'),
			cancelButtonText: t('spacesModule.buttons.no.title'),
			type: 'warning',
		}
	)
		.then(async (): Promise<void> => {
			try {
				await removeScene(scene.id);
				flashMessage.success(t('spacesHomeControlPlugin.detail.scenes.removed', { name: scene.name }));
			} catch {
				flashMessage.error(t('spacesModule.messages.saveError'));
			}
		})
		.catch((): void => {
			flashMessage.info(t('spacesHomeControlPlugin.detail.scenes.removeCanceled'));
		});
};

onMounted(async () => {
	// Only fetch if scenes haven't been loaded yet
	if (!firstLoadFinished.value) {
		await fetchScenes();
	}
});

// Expose methods for parent component
defineExpose({
	openAddDialog,
	fetchScenes,
});
</script>
