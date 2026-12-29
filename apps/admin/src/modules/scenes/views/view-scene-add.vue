<template>
	<app-breadcrumbs :items="breadcrumbs" />

	<view-header
		:title="t('scenes.headings.add')"
		:subtitle="t('scenes.subHeadings.list')"
		icon="mdi:play-box-multiple-outline"
		:left="isPhone ? 'close' : 'back'"
		:primary="{ label: t('scenes.buttons.save.title'), handler: () => (remoteFormSubmit = true), loading: saving, disabled: locked }"
		@back="leave"
	/>

	<div class="flex flex-col flex-1 min-h-0">
		<el-scrollbar
			class="form-body flex-1"
			view-class="page-pad box-border"
		>
			<!-- What is saved is the form as it was when Save was pressed, so it takes no changes until that is done -->
			<scene-add-form
				:id="sceneId"
				:inert="locked"
				v-model:remote-form-submit="remoteFormSubmit"
				v-model:remote-form-result="remoteFormResult"
				v-model:remote-form-changed="formChanged"
			/>
		</el-scrollbar>

		<form-footer
			v-if="!isPhone"
			:dirty="formChanged"
			:saving="saving"
			:can-save="!locked"
			@save="remoteFormSubmit = true"
			@discard="leave"
			@close="leave"
		/>
	</div>
</template>

<script setup lang="ts">
import { computed, onBeforeMount, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useMeta } from 'vue-meta';
import { type RouteLocationResolvedGeneric, useRouter } from 'vue-router';

import { ElScrollbar } from 'element-plus';
import { v4 as uuid } from 'uuid';

import { AppBreadcrumbs, FormFooter, ViewHeader, useSizeClass } from '../../../common';
import { useSpaces } from '../../spaces/composables';
import SceneAddForm from '../components/scenes/scene-add-form.vue';
import { useSceneEditorPage } from '../composables/composables';
import { RouteNames } from '../scenes.constants';

defineOptions({
	name: 'ViewSceneAdd',
});

const { t } = useI18n();
const router = useRouter();
const { isPhone } = useSizeClass();

useMeta({ title: t('scenes.headings.add') });

const { remoteFormSubmit, remoteFormResult, formChanged, saving, locked, leave } = useSceneEditorPage({ editableAfterSave: false });

const { fetchSpaces, firstLoadFinished: spacesLoaded } = useSpaces();

const sceneId = ref<string>(uuid());

const breadcrumbs = computed<{ label: string; route: RouteLocationResolvedGeneric }[]>(
	(): { label: string; route: RouteLocationResolvedGeneric }[] => [
		{ label: t('scenes.breadcrumbs.scenes'), route: router.resolve({ name: RouteNames.SCENES }) },
		{ label: t('scenes.headings.add'), route: router.resolve({ name: RouteNames.SCENES_ADD }) },
	]
);

onBeforeMount((): void => {
	if (!spacesLoaded.value) {
		fetchSpaces().catch((): void => undefined);
	}
});
</script>
