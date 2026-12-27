<template>
	<view-header
		:title="t('pagesCardsPlugin.headings.pages.editDataSource')"
		:subtitle="t('pagesCardsPlugin.subHeadings.pages.editDataSource')"
		icon="mdi:database-cog-outline"
		left="close"
		:primary="{ label: t('pagesCardsPlugin.buttons.update.title'), handler: onSubmit }"
		@back="() => (remoteFormChanged ? onDiscard() : onClose())"
	/>

	<app-breadcrumbs :items="breadcrumbs" />

	<div
		v-loading="isLoading || dataSource === null"
		:element-loading-text="t('pagesCardsPlugin.texts.dataSources.loadingDataSource')"
		class="flex flex-col overflow-hidden h-full"
	>
		<el-scrollbar
			v-if="dataSource !== null"
			class="form-body grow-1 p-3 tp:p-6"
		>
			<component
				:is="element?.components?.dataSourceEditForm"
				v-if="typeof element?.components?.dataSourceEditForm !== 'undefined'"
				v-model:remote-form-submit="remoteFormSubmit"
				v-model:remote-form-result="remoteFormResult"
				v-model:remote-form-reset="remoteFormReset"
				v-model:remote-form-changed="remoteFormChanged"
				:data-source="dataSource"
				:schema="formSchema"
				only-draft
			/>

			<data-source-edit-form
				v-else
				v-model:remote-form-submit="remoteFormSubmit"
				v-model:remote-form-result="remoteFormResult"
				v-model:remote-form-reset="remoteFormReset"
				v-model:remote-form-changed="remoteFormChanged"
				:data-source="dataSource"
				:schema="formSchema"
				only-draft
			/>
		</el-scrollbar>

		<!-- Wherever the phone app bar is not there to carry Save: in the drawer, and on a page kept open past 720 px -->
		<form-footer
			v-if="dataSource !== null"
			v-show="inDrawer || !isPhone"
			:dirty="remoteFormChanged"
			:saving="remoteFormResult === FormResult.WORKING"
			:can-save="remoteFormChanged && remoteFormResult === FormResult.NONE"
			@save="onSubmit"
			@discard="onDiscard"
			@close="onClose"
		/>
	</div>
</template>

<script setup lang="ts">
import { computed, onBeforeMount, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useMeta } from 'vue-meta';
import { type RouteLocationResolvedGeneric, useRouter } from 'vue-router';

import { ElMessageBox, ElScrollbar, vLoading } from 'element-plus';

import {
	AppBreadcrumbs,
	FormFooter,
	type IPlugin,
	type IPluginElement,
	ViewHeader,
	useEditDrawer,
	useFlashMessage,
	useSizeClass,
	useUuid,
} from '../../../common';
import {
	DashboardApiException,
	DashboardException,
	RouteNames as DashboardRouteNames,
	DataSourceEditForm,
	DataSourceEditFormSchema,
	FormResult,
	type FormResultType,
	type IDataSource,
	type IDataSourcePluginsComponents,
	type IDataSourcePluginsSchemas,
	useDataSource,
	useDataSourcesPlugins,
} from '../../../modules/dashboard';
import { RouteNames } from '../pages-cards.contants';

import type { IViewDataSourceEditProps } from './view-data-source-edit.types';

defineOptions({
	name: 'ViewCardsPageDataSourceEdit',
});

const props = defineProps<IViewDataSourceEditProps>();

const emit = defineEmits<{
	(e: 'update:remote-form-changed', formChanged: boolean): void;
}>();

const router = useRouter();
const { t } = useI18n();
const flashMessage = useFlashMessage();

useMeta({
	title: t('pagesCardsPlugin.meta.pages.editDataSource.title'),
});

const { validate: validateUuid } = useUuid();

// Template 4: in the drawer from tablet portrait up, its own page on phone
const { inDrawer } = useEditDrawer();
const { isPhone } = useSizeClass();

const { dataSource, isLoading, fetchDataSource } = useDataSource({ id: props.id, parent: 'page', parentId: props.page.id });

const wasDataSourceLoaded = ref<boolean>(false);

if (!validateUuid(props.id)) {
	throw new Error('Element identifier is not valid');
}

const { plugins } = useDataSourcesPlugins();

const remoteFormSubmit = ref<boolean>(false);
const remoteFormResult = ref<FormResultType>(FormResult.NONE);
const remoteFormReset = ref<boolean>(false);
const remoteFormChanged = ref<boolean>(false);

const plugin = computed<IPlugin<IDataSourcePluginsComponents, IDataSourcePluginsSchemas> | undefined>(() => {
	return plugins.value.find((plugin) => (plugin.elements ?? []).some((element) => element.type === dataSource.value?.type));
});

const element = computed<IPluginElement<IDataSourcePluginsComponents, IDataSourcePluginsSchemas> | undefined>(() => {
	return (plugin.value?.elements ?? []).find((element) => element.type === dataSource.value?.type);
});

const formSchema = computed<typeof DataSourceEditFormSchema>((): typeof DataSourceEditFormSchema => {
	return element.value?.schemas?.dataSourceEditFormSchema ?? DataSourceEditFormSchema;
});

const breadcrumbs = computed<{ label: string; route: RouteLocationResolvedGeneric }[]>(
	(): { label: string; route: RouteLocationResolvedGeneric }[] => {
		const items = [];

		items.push({
			label: t('dashboardModule.breadcrumbs.pages.list'),
			route: router.resolve({ name: DashboardRouteNames.PAGES }),
		});
		items.push({
			label: t('dashboardModule.breadcrumbs.pages.detail', { page: props.page?.title }),
			route: router.resolve({ name: DashboardRouteNames.PAGE, params: { id: props.page?.id } }),
		});
		items.push({
			label: t('pagesCardsPlugin.breadcrumbs.pages.configure', { page: props.page?.title }),
			route: router.resolve({ name: RouteNames.PAGE, params: { id: props.page?.id } }),
		});
		items.push({
			label: t('pagesCardsPlugin.breadcrumbs.pages.editDataSource', { page: props.page?.title }),
			route: router.resolve({ name: RouteNames.PAGE_EDIT_DATA_SOURCE, params: { id: props.page?.id, dataSourceId: dataSource.value?.id } }),
		});

		return items;
	}
);

// The editor asks before a changed form is left; a confirmed discard, a save or a deleted record lets it go
const releaseForm = (): void => {
	remoteFormChanged.value = false;

	emit('update:remote-form-changed', false);
};

const onDiscard = (): void => {
	ElMessageBox.confirm(t('pagesCardsPlugin.texts.misc.confirmDiscard'), t('pagesCardsPlugin.headings.misc.discard'), {
		confirmButtonText: t('dashboardModule.buttons.discard.title'),
		cancelButtonText: t('dashboardModule.buttons.keepEditing.title'),
		type: 'warning',
	})
		.then((): void => {
			releaseForm();

			if (inDrawer.value) {
				router.replace({ name: RouteNames.PAGE, params: { id: props.page?.id } });
			} else {
				router.push({ name: RouteNames.PAGE, params: { id: props.page?.id } });
			}
		})
		.catch((): void => {
			// Just ignore it
		});
};

const onSubmit = (): void => {
	remoteFormSubmit.value = true;
};

const onClose = (): void => {
	if (inDrawer.value) {
		router.replace({ name: RouteNames.PAGE, params: { id: props.page?.id } });
	} else {
		router.push({ name: RouteNames.PAGE, params: { id: props.page?.id } });
	}
};

onBeforeMount(async (): Promise<void> => {
	fetchDataSource()
		.then((): void => {
			if (dataSource.value !== null) {
				wasDataSourceLoaded.value = true;
			}
			if (!isLoading.value && dataSource.value === null && !wasDataSourceLoaded.value) {
				throw new DashboardException('Data source not found');
			}
		})
		.catch((error: unknown): void => {
			if (error instanceof DashboardException) {
				throw error;
			}

			const err = error as Error;

			if (err instanceof DashboardApiException && err.code === 404) {
				throw new DashboardException('Data source not found');
			} else {
				throw new DashboardException('Something went wrong', err);
			}
		});
});

onMounted((): void => {
	emit('update:remote-form-changed', remoteFormChanged.value);
});

watch(
	(): boolean => isLoading.value,
	(val: boolean): void => {
		if (!val && dataSource.value === null && !wasDataSourceLoaded.value) {
			throw new DashboardException('Data source not found');
		}
	}
);

watch(
	(): IDataSource | null => dataSource.value,
	(val: IDataSource | null): void => {
		if (val !== null) {
			wasDataSourceLoaded.value = true;
		} else if (wasDataSourceLoaded.value && !isLoading.value) {
			releaseForm();

			flashMessage.warning(t('pagesCardsPlugin.messages.dataSources.deletedWhileEditing'), { duration: 0 });
			if (props.page?.id) {
				if (inDrawer.value) {
					router.replace({ name: RouteNames.PAGE, params: { id: props.page.id } });
				} else {
					router.push({ name: RouteNames.PAGE, params: { id: props.page.id } });
				}
			} else {
				if (inDrawer.value) {
					router.replace({ name: DashboardRouteNames.PAGES });
				} else {
					router.push({ name: DashboardRouteNames.PAGES });
				}
			}
		} else if (!isLoading.value && val === null && !wasDataSourceLoaded.value) {
			throw new DashboardException('Data source not found');
		}
	}
);

watch(
	(): FormResultType => remoteFormResult.value,
	(val: FormResultType): void => {
		if (val === FormResult.OK) {
			releaseForm();

			if (inDrawer.value) {
				router.replace({ name: RouteNames.PAGE, params: { id: props.page?.id } });
			} else {
				router.push({ name: RouteNames.PAGE, params: { id: props.page?.id } });
			}
		}
	}
);

watch(
	(): boolean => remoteFormChanged.value,
	(val: boolean): void => {
		emit('update:remote-form-changed', val);
	}
);
</script>
