<template>
	<app-breadcrumbs :items="breadcrumbs" />

	<view-header
		:title="t('scenes.headings.edit')"
		:subtitle="subtitle"
		icon="mdi:play-box-multiple-outline"
		:left="isPhone ? 'close' : 'back'"
		:primary="
			ready && !loadFailed && !notFound && scene
				? { label: t('scenes.buttons.save.title'), handler: () => (remoteFormSubmit = true), loading: saving, disabled: saving }
				: undefined
		"
		@back="leave"
	/>

	<state-view
		v-if="!ready"
		kind="loading"
		icon="mdi:play-box-multiple-outline"
		:title="t('scenes.texts.loadingScene')"
	/>

	<state-view
		v-else-if="loadFailed"
		kind="error"
		icon="mdi:play-box-multiple-outline"
		:title="t('scenes.messages.loadFailed')"
	>
		<template #action>
			<el-button
				plain
				@click="load"
			>
				{{ t('scenes.buttons.retry.title') }}
			</el-button>
		</template>
	</state-view>

	<state-view
		v-else-if="!scene || notFound"
		kind="not-found"
		icon="mdi:play-box-multiple-outline"
		:title="t('scenes.messages.notFound')"
	>
		<template #action>
			<el-button
				plain
				@click="leave"
			>
				{{ t('scenes.buttons.backToList.title') }}
			</el-button>
		</template>
	</state-view>

	<div
		v-else
		class="flex flex-col flex-1 min-h-0"
	>
		<el-scrollbar
			class="form-body flex-1"
			view-class="page-pad box-border"
		>
			<!-- What is saved is the form as it was when Save was pressed, so it takes no changes until that is done -->
			<scene-edit-form
				:key="scene.id"
				:inert="saving"
				v-model:remote-form-submit="remoteFormSubmit"
				v-model:remote-form-result="remoteFormResult"
				v-model:remote-form-changed="formChanged"
				:scene="scene"
			/>
		</el-scrollbar>

		<form-footer
			v-if="!isPhone"
			:dirty="formChanged"
			:saving="saving"
			:can-save="formChanged && !saving"
			@save="remoteFormSubmit = true"
			@discard="leave"
			@close="leave"
		>
			<!-- What runs is the saved scene, so there is nothing to test while the form holds changes -->
			<template #before-save>
				<el-button
					v-if="scene.enabled && scene.triggerable"
					:disabled="formChanged || saving"
					:loading="running.includes(scene.id)"
					data-test-id="scene-test"
					@click="run(scene)"
				>
					<template #icon>
						<icon icon="mdi:play-outline" />
					</template>
					{{ t('scenes.buttons.test.title') }}
				</el-button>
			</template>
		</form-footer>
	</div>
</template>

<script setup lang="ts">
import { computed, onBeforeMount, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useMeta } from 'vue-meta';
import { type RouteLocationResolvedGeneric, useRouter } from 'vue-router';

import { ElButton, ElScrollbar } from 'element-plus';

import { Icon } from '@iconify/vue';

import { AppBreadcrumbs, FormFooter, StateView, ViewHeader, useSizeClass } from '../../../common';
import { useSpaces } from '../../spaces/composables';
import SceneEditForm from '../components/scenes/scene-edit-form.vue';
import { useScene, useSceneEditorPage, useSceneRun } from '../composables/composables';
import { RouteNames } from '../scenes.constants';
import { ScenesApiException } from '../scenes.exceptions';

import type { IViewSceneEditProps } from './view-scene-edit.types';

defineOptions({
	name: 'ViewSceneEdit',
});

const props = defineProps<IViewSceneEditProps>();

const { t } = useI18n();
const router = useRouter();
const { isPhone } = useSizeClass();

useMeta({ title: t('scenes.headings.edit') });

const { scene, fetchScene } = useScene({ id: props.id });
const { running, run } = useSceneRun();
const { remoteFormSubmit, remoteFormResult, formChanged, saving, leave } = useSceneEditorPage();

const { fetchSpaces, findById: findSpaceById, firstLoadFinished: spacesLoaded } = useSpaces();

// The form copies the actions once, so it waits for them
const ready = ref<boolean>(false);

// Without its actions the form would offer the scene as an empty one
const loadFailed = ref<boolean>(false);

// The store can still hold a scene the server no longer has
const notFound = ref<boolean>(false);

const subtitle = computed<string>((): string => {
	if (!scene.value) {
		return t('scenes.subHeadings.list');
	}

	const space = scene.value.primarySpaceId ? findSpaceById(scene.value.primarySpaceId)?.name : t('scenes.fields.wholeHome');

	return [scene.value.name, space].filter(Boolean).join(' · ');
});

const breadcrumbs = computed<{ label: string; route: RouteLocationResolvedGeneric }[]>(
	(): { label: string; route: RouteLocationResolvedGeneric }[] => [
		{ label: t('scenes.breadcrumbs.scenes'), route: router.resolve({ name: RouteNames.SCENES }) },
		{
			label: scene.value?.name ?? t('scenes.headings.edit'),
			route: router.resolve({ name: RouteNames.SCENES_EDIT, params: { id: props.id } }),
		},
	]
);

const load = async (): Promise<void> => {
	ready.value = false;
	loadFailed.value = false;
	notFound.value = false;

	try {
		await fetchScene();
	} catch (error: unknown) {
		notFound.value = error instanceof ScenesApiException && error.code === 404;
		loadFailed.value = !notFound.value;
	} finally {
		ready.value = true;
	}
};

onBeforeMount((): void => {
	if (!spacesLoaded.value) {
		fetchSpaces().catch((): void => undefined);
	}

	load();
});
</script>
