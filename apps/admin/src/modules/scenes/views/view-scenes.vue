<template>
	<app-breadcrumbs :items="breadcrumbs" />

	<view-header
		v-if="isScenesListRoute"
		:title="t('scenes.headings.list')"
		:subtitle="t('scenes.subHeadings.list')"
		icon="mdi:play-box-multiple-outline"
		:actions="[
			{ icon: 'mdi:magnify', label: t('scenes.fields.search.placeholder'), handler: onSearch },
			{ icon: 'mdi:plus', label: t('scenes.buttons.add.title'), handler: onSceneCreate },
		]"
	>
		<template #actions>
			<el-button
				type="primary"
				data-test-id="scenes-add"
				@click="onSceneCreate"
			>
				<template #icon>
					<icon icon="mdi:plus" />
				</template>

				{{ t('scenes.buttons.add.title') }}
			</el-button>
		</template>
	</view-header>

	<div
		v-if="isScenesListRoute"
		class="page-pad flex flex-col flex-1 min-h-0 box-border"
	>
		<list-scenes
			ref="list"
			v-model:filters="filters"
			v-model:sort-by="sortBy"
			v-model:sort-dir="sortDir"
			v-model:paginate-size="paginateSize"
			v-model:paginate-page="paginatePage"
			:items="scenesPaginated"
			:all-items="scenes"
			:total-rows="totalRows"
			:loading="areLoading"
			:filters-active="filtersActive"
			:triggering="running"
			@edit="onSceneEdit"
			@remove="onSceneRemove"
			@trigger="onSceneTrigger"
			@reset-filters="onResetFilters"
			@bulk-action="onBulkAction"
		/>
	</div>

	<!-- A scene is added and edited on a page of its own. Keyed by the scene: another one remounts the editor, so its save
	     goes to the scene now shown and not to the one opened first -->
	<router-view
		v-else
		:key="editorKey"
	/>
</template>

<script setup lang="ts">
import { computed, onBeforeMount, provide, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useMeta } from 'vue-meta';
import { type RouteLocationResolvedGeneric, useRoute, useRouter } from 'vue-router';

import { ElButton, ElMessageBox } from 'element-plus';

import { Icon } from '@iconify/vue';

import { AppBreadcrumbs, ViewHeader, useFlashMessage } from '../../../common';
import { useSpaces } from '../../spaces/composables';
import { ListScenes } from '../components/components';
import { useSceneRun, useScenes, useScenesActions, useScenesDataSource } from '../composables/composables';
import { RouteNames } from '../scenes.constants';
import { ScenesException } from '../scenes.exceptions';
import type { IScene } from '../store/scenes.store.types';

import type { IViewScenesProps } from './view-scenes.types';

defineOptions({
	name: 'ViewScenes',
});

defineProps<IViewScenesProps>();

const route = useRoute();
const router = useRouter();
const { t } = useI18n();

const flashMessage = useFlashMessage();

useMeta({
	title: t('scenes.headings.list'),
});

const {
	fetchScenes,
	scenes,
	scenesPaginated,
	totalRows,
	filters,
	filtersActive,
	sortBy,
	sortDir,
	paginateSize,
	paginatePage,
	areLoading,
	resetFilter,
} = useScenesDataSource();

const { removeScene } = useScenes();
const { running, run } = useSceneRun();
const { spaces, fetchSpaces } = useSpaces();

const sceneActions = useScenesActions();

// Provide spaces to child components (for table space display)
const allSpaces = computed(() => {
	return spaces.value.map((space) => ({ id: space.id, name: space.name })).sort((a, b) => a.name.localeCompare(b.name));
});
provide('spaces', allSpaces);

const list = ref<InstanceType<typeof ListScenes> | null>(null);

const isScenesListRoute = computed<boolean>((): boolean => {
	return route.name === RouteNames.SCENES;
});

const editorKey = computed<string>((): string => `${String(route.name)}:${typeof route.params?.id === 'string' ? route.params.id : ''}`);

const breadcrumbs = computed<{ label: string; route: RouteLocationResolvedGeneric }[]>(
	(): { label: string; route: RouteLocationResolvedGeneric }[] => {
		return [
			{
				label: t('scenes.breadcrumbs.scenes'),
				route: router.resolve({ name: RouteNames.SCENES }),
			},
		];
	}
);

const onSceneEdit = (id: IScene['id']): void => {
	router.push({ name: RouteNames.SCENES_EDIT, params: { id } });
};

const onSceneRemove = async (id: IScene['id']): Promise<void> => {
	const scene = scenes.value.find((s) => s.id === id);

	if (!scene) {
		return;
	}

	try {
		await ElMessageBox.confirm(t('scenes.messages.confirmDelete', { name: scene.name }), t('scenes.headings.delete'), {
			confirmButtonText: t('scenes.buttons.delete.title'),
			cancelButtonText: t('scenes.buttons.cancel.title'),
			type: 'warning',
		});

		await removeScene(id);
		flashMessage.success(t('scenes.messages.deleted'));
	} catch (error) {
		// ElMessageBox.confirm rejects with 'cancel' when user cancels
		if (error !== 'cancel') {
			flashMessage.error(t('scenes.messages.deleteFailed'));
		}
	}
};

const onSceneTrigger = async (id: IScene['id']): Promise<void> => {
	const scene = scenes.value.find((s) => s.id === id);

	if (scene) {
		await run(scene);
	}
};

const onResetFilters = (): void => {
	resetFilter();
};

const onSceneCreate = (): void => {
	router.push({ name: RouteNames.SCENES_ADD });
};

// The phone app bar's Search action
const onSearch = (): void => {
	list.value?.focusSearch();
};

const onBulkAction = (action: string, items: IScene[]): void => {
	switch (action) {
		case 'delete':
			sceneActions.bulkRemove(items);
			break;
		case 'enable':
			sceneActions.bulkEnable(items);
			break;
		case 'disable':
			sceneActions.bulkDisable(items);
			break;
	}
};

onBeforeMount((): void => {
	Promise.all([fetchScenes(), fetchSpaces()]).catch((error: unknown): void => {
		const err = error as Error;

		throw new ScenesException('Something went wrong', err);
	});
});
</script>
