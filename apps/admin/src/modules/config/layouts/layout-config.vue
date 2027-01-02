<template>
	<app-breadcrumbs :items="breadcrumbs" />

	<!-- On phone the open settings are a page of their own, with a header of their own -->
	<view-header
		v-if="!isPhone || !isEditRoute"
		:title="openModule ? openModule.name : t('configModule.headings.config')"
		:subtitle="openModule ? t('configModule.subHeadings.configModule') : t('configModule.subHeadings.config')"
		:icon="openModule ? configModuleIcon(openModule.type) : 'mdi:cog-outline'"
		:back="openModule ? { name: RouteNames.CONFIG_MODULES } : undefined"
	>
		<template
			v-if="openModuleLink"
			#actions
		>
			<el-button
				data-test-id="config-module-link"
				@click="router.push(openModuleLink.to)"
			>
				<template #icon>
					<icon :icon="openModuleLink.icon" />
				</template>

				{{ t(openModuleLink.label) }}
			</el-button>
		</template>
	</view-header>

	<div :class="['flex flex-col gap-4 flex-1 min-h-0 box-border', isPhone && isEditRoute ? '' : 'page-pad']">
		<el-alert
			v-if="loadFailed && !(isPhone && isEditRoute)"
			type="error"
			:title="t('configModule.messages.loadError')"
			:closable="false"
			show-icon
			class="shrink-0"
			data-test-id="config-load-error"
		>
			<el-button
				size="small"
				class="mt-2"
				@click="load"
			>
				{{ t('configModule.buttons.retry.title') }}
			</el-button>
		</el-alert>

		<!-- How the plugins run is extra: without it the page still works, only the states are missing or old -->
		<el-alert
			v-else-if="servicesFailed && activeTab === 'plugins' && !(isPhone && isEditRoute)"
			type="warning"
			:title="t('configModule.messages.pluginStatusLoadError')"
			:closable="false"
			show-icon
			class="shrink-0"
			data-test-id="config-services-error"
		>
			<el-button
				size="small"
				class="mt-2"
				:loading="areServicesLoading"
				@click="loadServices"
			>
				{{ t('configModule.buttons.retry.title') }}
			</el-button>
		</el-alert>

		<el-tabs
			:model-value="activeTab"
			:before-leave="onTabLeave"
			:class="['config-tabs flex flex-col flex-1 min-h-0', isPhone && isEditRoute ? 'config-tabs--bare' : '']"
			data-test-id="config-tabs"
		>
			<el-tab-pane
				name="modules"
				class="h-full"
			>
				<template #label>
					<span class="flex items-center gap-2">
						<icon
							icon="mdi:view-grid-outline"
							aria-hidden="true"
						/>
						{{ t('configModule.tabs.modules', { count: modules.length }) }}
					</span>
				</template>

				<template v-if="activeTab === 'modules'">
					<!-- A module's settings draw their own card: the way to their sections stands beside it -->
					<div
						v-if="isEditRoute"
						class="flex flex-col h-full"
					>
						<config-form-outlet :form-key="formKey" />
					</div>

					<config-modules-table
						v-else
						:items="moduleItems"
						:total="extensionModules.length"
						class="max-h-full box-border"
						@open="onModuleOpen"
						@toggle="onModuleToggle"
					/>
				</template>
			</el-tab-pane>

			<el-tab-pane
				name="plugins"
				class="h-full"
			>
				<template #label>
					<span class="flex items-center gap-2">
						<icon
							icon="mdi:puzzle-outline"
							aria-hidden="true"
						/>
						{{ t('configModule.tabs.plugins', { count: plugins.length }) }}
					</span>
				</template>

				<!-- The list and the open settings side by side from tablet landscape, each scrolling on its own. On tablet
				     portrait the list is a picker above the settings, on phone the settings replace it -->
				<div
					v-if="activeTab === 'plugins'"
					:class="['flex gap-4 h-full', isTabletPortrait || isPhone ? 'flex-col' : 'items-start']"
				>
					<label
						v-if="isTabletPortrait"
						class="flex items-center gap-3 shrink-0 text-label"
					>
						{{ t('configModule.fields.plugin.title') }}
						<el-select
							:model-value="openPlugin"
							:placeholder="t('configModule.fields.plugin.placeholder')"
							:aria-label="t('configModule.fields.plugin.title')"
							filterable
							class="max-w-[420px]"
							data-test-id="config-plugin-picker"
							@update:model-value="onPluginOpen"
						>
							<el-option-group
								v-for="group in pluginGroups"
								:key="group.id"
								:label="group.label"
							>
								<el-option
									v-for="item in group.items"
									:key="item.id"
									:label="item.name"
									:value="item.id"
								/>
							</el-option-group>
						</el-select>
					</label>
					<config-plugins-nav
						v-else-if="!isPhone || !isEditRoute"
						:groups="pluginGroups"
						:active-id="openPlugin"
						:recent-id="recentPlugin"
						:class="isPhone ? '' : 'w-[260px] wd:w-[300px] shrink-0 max-h-full box-border'"
						@open="onPluginOpen"
					/>

					<section
						v-if="!isPhone || isEditRoute"
						:class="['flex flex-col', isPhone ? 'flex-1 min-h-0' : CARD, isPhone || isTabletPortrait ? '' : 'flex-1 min-w-0']"
					>
						<config-form-outlet
							v-if="isEditRoute"
							:form-key="formKey"
						/>
						<state-view
							v-else
							kind="empty"
							icon="mdi:puzzle-outline"
							:title="t('configModule.texts.selectPlugin')"
							data-test-id="config-no-plugin"
						/>
					</section>
				</div>
			</el-tab-pane>
		</el-tabs>
	</div>
</template>

<script setup lang="ts">
import { computed, onBeforeMount, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useMeta } from 'vue-meta';
import { type RouteLocationRaw, useRoute, useRouter } from 'vue-router';

import { ElAlert, ElButton, ElOption, ElOptionGroup, ElSelect, ElTabPane, ElTabs } from 'element-plus';

import { Icon } from '@iconify/vue';

import { AppBreadcrumbs, StateView, ViewHeader, injectStoresManager, useSizeClass } from '../../../common';
import { useExtensionActions } from '../../extensions/composables/useExtensionActions';
import { useExtensions } from '../../extensions/composables/useExtensions';
import { useServices } from '../../extensions/composables/useServices';
import { extensionsStoreKey } from '../../extensions/store/keys';
import { ConfigFormOutlet, type ConfigModuleItem, ConfigModulesTable, type ConfigPluginGroup, ConfigPluginsNav } from '../components/components';
import { useConfigPlugins } from '../composables/useConfigPlugins';
import { useModule } from '../composables/useModule';
import { useModules } from '../composables/useModules';
import { usePlugins } from '../composables/usePlugins';
import { RouteNames } from '../config.constants';
import type { IModulesComponents } from '../config.types';
import { configPluginsStoreKey } from '../store/keys';
import { CONFIG_PLUGIN_FAMILIES, configModuleIcon, configPluginFamily } from '../utils/config-families';
import { CONFIG_PLUGIN_STATE_TAG, configPluginState } from '../utils/config-plugin-status';

type ConfigTab = 'modules' | 'plugins';

defineOptions({
	name: 'LayoutConfig',
});

// As tall as its content, up to the space there is; what is inside scrolls
const CARD = 'max-h-full min-h-0 box-border bg-surface border border-solid border-light rounded-lg overflow-hidden';

const router = useRouter();
const route = useRoute();
const { t } = useI18n();

const { isPhone, isTabletPortrait } = useSizeClass();

const { modules } = useModules();
const { plugins } = usePlugins();
const { enabled, loaded, fetchConfigPlugins } = useConfigPlugins();
const { modules: extensionModules, fetchExtensions } = useExtensions();
const { toggleEnabled } = useExtensionActions();
const { services, areLoading: areServicesLoading, loaded: servicesLoaded, failed: servicesFailed, fetchServices } = useServices();

const storesManager = injectStoresManager();
const extensionsStore = storesManager.getStore(extensionsStoreKey);
const configPluginsStore = storesManager.getStore(configPluginsStoreKey);

// How long a plugin gets to start again with its new settings before its state is read
const SERVICES_SETTLE_MS = 1500;

const loadFailed = ref<boolean>(false);

const activeTab = computed<ConfigTab>(
	(): ConfigTab => (route.name === RouteNames.CONFIG_PLUGINS || route.name === RouteNames.CONFIG_PLUGIN_EDIT ? 'plugins' : 'modules')
);

const isEditRoute = computed<boolean>((): boolean => route.name === RouteNames.CONFIG_MODULE_EDIT || route.name === RouteNames.CONFIG_PLUGIN_EDIT);

const routeParam = (name: 'module' | 'plugin'): string | null => {
	const value = route.params[name];

	return typeof value === 'string' ? value : null;
};

const openModule = computed<{ type: string; name: string } | null>((): { type: string; name: string } | null => {
	const type = route.name === RouteNames.CONFIG_MODULE_EDIT ? routeParam('module') : null;

	return type === null ? null : { type, name: modules.value.find((module) => module.type === type)?.name ?? type };
});

const { element: openModuleElement } = useModule({ name: computed<string>((): string => openModule.value?.type ?? '') });

const openModuleLink = computed<IModulesComponents['moduleConfigLink']>(() => openModuleElement.value?.components?.moduleConfigLink);

const openPlugin = computed<string | null>((): string | null => (route.name === RouteNames.CONFIG_PLUGIN_EDIT ? routeParam('plugin') : null));

const recentPlugin = ref<string | null>(null);

watch(openPlugin, (_plugin, previous): void => {
	recentPlugin.value = previous;
});

// One form per module or plugin: a new key remounts the routed form
const formKey = computed<string>((): string => `${String(route.name)}:${routeParam('module') ?? routeParam('plugin') ?? ''}`);

const moduleItems = computed<ConfigModuleItem[]>((): ConfigModuleItem[] =>
	modules.value.map((module) => {
		const extension = extensionModules.value.find((item) => item.type === module.type);

		return {
			id: module.type,
			name: module.name,
			description: module.description,
			icon: configModuleIcon(module.type),
			enabled: extension?.enabled ?? null,
			canToggle: extension?.canToggleEnabled ?? true,
			toggling: extensionsStore.semaphore.updating.includes(module.type),
		};
	})
);

// The plugins by family, in the families' order; a family without plugins is left out
const pluginGroups = computed<ConfigPluginGroup[]>((): ConfigPluginGroup[] =>
	CONFIG_PLUGIN_FAMILIES.map((family) => ({
		id: family.id,
		label: t(`configModule.families.${family.id}.title`),
		items: plugins.value
			.filter((plugin) => configPluginFamily(plugin.type).id === family.id)
			.map((plugin) => {
				const isEnabled = enabled(plugin.type);
				const state = configPluginState(
					isEnabled,
					services.value.filter((service) => service.extensionType === plugin.type)
				);
				// Until the settings are read, and for a plugin that is on also its services, the state is not known
				const isKnown = loaded.value && (!isEnabled || servicesLoaded.value);

				return {
					id: plugin.type,
					name: plugin.name,
					// None is shown rather than a wrong one
					state: isKnown ? { status: CONFIG_PLUGIN_STATE_TAG[state], label: t(`configModule.pluginStatus.${state}`) } : undefined,
				};
			}),
	})).filter((group) => group.items.length > 0)
);

const breadcrumbs = computed<{ label: string; route: RouteLocationRaw }[]>((): { label: string; route: RouteLocationRaw }[] => {
	const items: { label: string; route: RouteLocationRaw }[] = [
		{
			label: t('configModule.breadcrumbs.config'),
			route: { name: activeTab.value === 'plugins' ? RouteNames.CONFIG_PLUGINS : RouteNames.CONFIG_MODULES },
		},
	];

	if (openModule.value) {
		items.push({ label: openModule.value.name, route: { name: RouteNames.CONFIG_MODULE_EDIT, params: { module: openModule.value.type } } });
	} else if (openPlugin.value) {
		items.push({
			label: plugins.value.find((plugin) => plugin.type === openPlugin.value)?.name ?? openPlugin.value,
			route: { name: RouteNames.CONFIG_PLUGIN_EDIT, params: { plugin: openPlugin.value } },
		});
	}

	return items;
});

// The route says which tab is open, so a changed form can keep it. The tabs ask here for a click, then again once the
// route has moved
const onTabLeave = async (name: string | number): Promise<boolean> => {
	if (name === activeTab.value) {
		return true;
	}

	await router.push({ name: name === 'plugins' ? RouteNames.CONFIG_PLUGINS : RouteNames.CONFIG_MODULES });

	return false;
};

const onModuleOpen = (module: string): void => {
	void router.push({ name: RouteNames.CONFIG_MODULE_EDIT, params: { module } });
};

// The open form's route guard asks before another plugin replaces changes in it
const onPluginOpen = (plugin: string): void => {
	if (plugin !== openPlugin.value) {
		void router.push({ name: RouteNames.CONFIG_PLUGIN_EDIT, params: { plugin } });
	}
};

const onModuleToggle = (module: string, value: boolean): void => {
	void toggleEnabled(module, value);
};

const loadServices = async (): Promise<void> => {
	try {
		await fetchServices();
	} catch {
		// The store keeps that it failed, also for a page opened meanwhile
	}
};

// A read already under way may tell the state from before the save, so its answer is not enough
const refreshServices = async (): Promise<void> => {
	if (areServicesLoading.value) {
		await loadServices();
	}

	await loadServices();
};

let servicesTimer: number | undefined;

// The end of a save is told by the store, not by the open form, which is gone at once when it was being left. The read
// runs also when this page is left meanwhile, as the store keeps the states for the next visit
watch(
	(): number => configPluginsStore.semaphore.updating.length,
	(saves, before): void => {
		if (saves < before) {
			window.clearTimeout(servicesTimer);
			servicesTimer = window.setTimeout((): void => {
				void refreshServices();
			}, SERVICES_SETTLE_MS);
		}
	}
);

const load = async (): Promise<void> => {
	loadFailed.value = false;

	void loadServices();

	try {
		await Promise.all([fetchConfigPlugins(), fetchExtensions()]);
	} catch {
		loadFailed.value = true;
	}
};

onBeforeMount((): void => {
	void load();
});

useMeta({
	title: t('configModule.meta.config.title'),
});
</script>

<style scoped>
/* The open tab gets the height that is left, and what is inside scrolls */
.config-tabs > :deep(.el-tabs__content) {
	flex: 1;
	min-height: 0;
}

/* On phone the open settings are a page of their own, without the tabs */
.config-tabs--bare > :deep(.el-tabs__header) {
	display: none;
}
</style>
