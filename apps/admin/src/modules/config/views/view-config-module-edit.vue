<template>
	<!-- On phone the settings are a page of their own; elsewhere the Configuration page has the header with the module -->
	<view-header
		v-if="isPhone"
		:title="moduleName"
		:subtitle="t('configModule.subHeadings.configModule')"
		:icon="configModuleIcon(props.module)"
		left="close"
		:primary="primaryAction"
		:on-back="onClose"
	/>

	<div class="flex flex-col flex-[0_1_auto] min-h-0">
		<state-view
			v-if="loadError"
			kind="error"
			icon="mdi:package-variant"
			:title="t('configModule.messages.loadError')"
			class="flex-1"
			data-test-id="config-module-load-error"
		>
			<template #action>
				<el-button
					plain
					@click="load"
				>
					{{ t('configModule.buttons.retry.title') }}
				</el-button>
			</template>
		</state-view>

		<state-view
			v-else-if="formConfig === null"
			kind="loading"
			:title="t('configModule.texts.loadingModuleConfig')"
			class="flex-1"
		/>

		<template v-else-if="formComponent">
			<!-- What the backend answers replaces the fields, so nothing is typed into them while a save runs -->
			<div
				:inert="saving"
				class="flex-[0_1_auto] min-h-0 overflow-y-auto"
				data-test-id="config-form-scroll"
			>
				<div class="p-4 tp:p-5">
					<component
						:is="formComponent"
						:key="formVersion"
						v-model:remote-form-submit="remoteFormSubmit"
						v-model:remote-form-result="remoteFormResult"
						v-model:remote-form-reset="remoteFormReset"
						v-model:remote-form-changed="remoteFormChanged"
						:config="formConfig"
					/>
				</div>
			</div>

			<!-- On phone the app bar carries Save -->
			<form-footer
				v-show="!isPhone"
				:dirty="remoteFormChanged"
				:saving="saving"
				:can-save="canSave"
				:closable="false"
				show-saved
				@save="onSave"
				@discard="onDiscard"
			/>
		</template>

		<state-view
			v-else
			kind="not-found"
			icon="mdi:package-variant"
			:title="errorTitle"
			:description="errorMessage"
			class="flex-1"
			data-test-id="config-module-not-found"
		/>
	</div>
</template>

<script setup lang="ts">
import { type Component, computed, toRef, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useMeta } from 'vue-meta';

import { ElButton } from 'element-plus';

import { FormFooter, StateView, ViewHeader, useSizeClass } from '../../../common';
import type { AppBarPrimary } from '../../../common/components/app-bar.types';
import { useConfigFormHost } from '../composables/useConfigFormHost';
import { useConfigModule } from '../composables/useConfigModule';
import { useModule } from '../composables/useModule';
import { RouteNames } from '../config.constants';
import type { IConfigModule } from '../store/config-modules.store.types';
import { configModuleIcon } from '../utils/config-families';

import type { IViewConfigModuleEditProps } from './view-config-module-edit.types';

defineOptions({
	name: 'ViewConfigModuleEdit',
});

const props = defineProps<IViewConfigModuleEditProps>();

const { t } = useI18n();
const { meta } = useMeta({});

const { isPhone } = useSizeClass();

const moduleType = toRef(props, 'module');

const { configModule, fetchConfigModule } = useConfigModule({ type: moduleType });
const { module, element } = useModule({ name: moduleType });

const {
	formConfig,
	formVersion,
	loadError,
	remoteFormSubmit,
	remoteFormResult,
	remoteFormReset,
	remoteFormChanged,
	saving,
	canSave,
	onSave,
	onDiscard,
	onClose,
	load,
} = useConfigFormHost<IConfigModule>({
	config: configModule,
	fetchConfig: fetchConfigModule,
	param: 'module',
	listRoute: RouteNames.CONFIG_MODULES,
});

const formComponent = computed<Component | undefined>((): Component | undefined => element.value?.components?.moduleConfigEditForm);

const moduleName = computed<string>((): string => module.value?.name || props.module);

const errorTitle = computed<string>((): string => {
	if (!module.value) {
		return t('configModule.messages.moduleNotFound.title');
	}

	if (!element.value) {
		return t('configModule.messages.moduleElementNotFound.title');
	}

	return t('configModule.messages.moduleFormNotFound.title');
});

const errorMessage = computed<string>((): string => {
	if (!module.value) {
		return t('configModule.messages.moduleNotFound.message', { module: props.module });
	}

	if (!element.value) {
		return t('configModule.messages.moduleElementNotFound.message', { module: moduleName.value });
	}

	if (!element.value.components) {
		return t('configModule.messages.moduleComponentsNotFound.message', { module: moduleName.value });
	}

	return t('configModule.messages.moduleFormNotFound.message', { module: moduleName.value });
});

// The phone app bar's Save, held to the same rules as the footer's
const primaryAction = computed<AppBarPrimary | undefined>((): AppBarPrimary | undefined =>
	formComponent.value && formConfig.value !== null
		? {
				label: t('configModule.buttons.save.title'),
				handler: onSave,
				loading: saving.value,
				disabled: !canSave.value,
			}
		: undefined
);

watch(
	moduleName,
	(name: string): void => {
		meta.title = t('configModule.meta.configModuleEdit.title', { module: name });
	},
	{ immediate: true }
);
</script>
