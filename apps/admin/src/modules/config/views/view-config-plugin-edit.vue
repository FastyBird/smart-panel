<template>
	<!-- On phone the settings are a page of their own; elsewhere they sit under the header of the Configuration page -->
	<view-header
		v-if="isPhone"
		:title="pluginName"
		:subtitle="t('configModule.subHeadings.configPlugin')"
		:icon="family.icon"
		left="close"
		:primary="primaryAction"
		:on-back="onClose"
	/>

	<div class="flex flex-col flex-[0_1_auto] min-h-0">
		<state-view
			v-if="loadError"
			kind="error"
			icon="mdi:toy-brick-outline"
			:title="t('configModule.messages.loadError')"
			class="flex-1"
			data-test-id="config-plugin-load-error"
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
			:title="t('configModule.texts.loadingPluginConfig')"
			class="flex-1"
		/>

		<template v-else-if="formComponent">
			<!-- Spec section 7: the host draws who the plugin is, how its services run and whether it is on; the plugin
			     draws only its form sections, and the host's footer saves them -->
			<config-identity
				v-model:enabled="formConfig.enabled"
				:icon="family.icon"
				:name="pluginName"
				:meta="identityMeta"
				:status="identityStatus"
				:disabled="saving"
				toggleable
			/>

			<!-- What the backend answers replaces the fields, so nothing is typed into them while a save runs -->
			<div
				:inert="saving"
				class="flex-[0_1_auto] min-h-0 overflow-y-auto"
				data-test-id="config-form-scroll"
			>
				<div class="max-w-[760px] box-border p-4 tp:p-5">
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
			icon="mdi:toy-brick-outline"
			:title="errorTitle"
			:description="errorMessage"
			class="flex-1"
			data-test-id="config-plugin-not-found"
		/>
	</div>
</template>

<script setup lang="ts">
import { type Component, computed, toRef, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useMeta } from 'vue-meta';

import { ElButton } from 'element-plus';

import { FormFooter, StateView, ViewHeader, injectStoresManager, useSizeClass } from '../../../common';
import type { AppBarPrimary } from '../../../common/components/app-bar.types';
import { useServices } from '../../extensions/composables/useServices';
import { extensionsStoreKey } from '../../extensions/store/keys';
import { ConfigIdentity } from '../components/components';
import { useConfigFormHost } from '../composables/useConfigFormHost';
import { useConfigPlugin } from '../composables/useConfigPlugin';
import { usePlugin } from '../composables/usePlugin';
import { RouteNames } from '../config.constants';
import type { IConfigPlugin } from '../store/config-plugins.store.types';
import { configPluginFamily } from '../utils/config-families';
import { CONFIG_PLUGIN_STATUS_TAG, configPluginStatus } from '../utils/config-plugin-status';

import type { IViewConfigPluginEditProps } from './view-config-plugin-edit.types';

defineOptions({
	name: 'ViewConfigPluginEdit',
});

const props = defineProps<IViewConfigPluginEditProps>();

const { t } = useI18n();
const { meta } = useMeta({});

const { isPhone } = useSizeClass();

const storesManager = injectStoresManager();
const extensionsStore = storesManager.getStore(extensionsStoreKey);

const pluginType = toRef(props, 'plugin');

const { configPlugin, fetchConfigPlugin } = useConfigPlugin({ type: pluginType });
const { plugin, element } = usePlugin({ name: pluginType });
const { services, areLoading: areServicesLoading, fetchServices } = useServices();

// How long a plugin gets to start again with its new settings before its state is read
const SERVICES_SETTLE_MS = 1500;

// The state is extra: without it the form still works
const refreshServices = async (): Promise<void> => {
	// A read already under way may tell the state from before the save, so its answer is not enough
	if (areServicesLoading.value) {
		await fetchServices().catch((): void => {});
	}

	await fetchServices().catch((): void => {});
};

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
} = useConfigFormHost<IConfigPlugin>({
	config: configPlugin,
	fetchConfig: fetchConfigPlugin,
	param: 'plugin',
	listRoute: RouteNames.CONFIG_PLUGINS,
	onSaved: (): void => {
		// It also runs once these settings are closed, for the list they were opened from: on phone a save closes them
		window.setTimeout((): void => {
			void refreshServices();
		}, SERVICES_SETTLE_MS);
	},
});

const formComponent = computed<Component | undefined>((): Component | undefined => element.value?.components?.pluginConfigEditForm);

const pluginName = computed<string>((): string => plugin.value?.name || props.plugin);

const family = computed(() => configPluginFamily(props.plugin));

const identityMeta = computed<string>((): string => {
	const version = extensionsStore.findByType(props.plugin)?.version;

	return [t(`configModule.families.${family.value.id}.plugin`), version ? `v${version}` : null].filter(Boolean).join(' · ');
});

const identityStatus = computed(() => {
	const status = configPluginStatus(services.value.filter((service) => service.extensionType === props.plugin));

	return status === null ? null : { status: CONFIG_PLUGIN_STATUS_TAG[status], label: t(`configModule.pluginStatus.${status}`) };
});

const errorTitle = computed<string>((): string => {
	if (!plugin.value) {
		return t('configModule.messages.pluginNotFound.title');
	}

	if (!element.value) {
		return t('configModule.messages.pluginElementNotFound.title');
	}

	return t('configModule.messages.pluginFormNotFound.title');
});

const errorMessage = computed<string>((): string => {
	if (!plugin.value) {
		return t('configModule.messages.pluginNotFound.message', { plugin: props.plugin });
	}

	if (!element.value) {
		return t('configModule.messages.pluginElementNotFound.message', { plugin: pluginName.value });
	}

	if (!element.value.components) {
		return t('configModule.messages.pluginComponentsNotFound.message', { plugin: pluginName.value });
	}

	return t('configModule.messages.pluginFormNotFound.message', { plugin: pluginName.value });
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
	pluginName,
	(name: string): void => {
		meta.title = t('configModule.meta.configPluginEdit.title', { plugin: name });
	},
	{ immediate: true }
);
</script>
