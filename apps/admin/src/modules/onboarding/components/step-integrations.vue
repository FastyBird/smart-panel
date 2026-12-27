<template>
	<div class="p-4 tp:p-5">
		<el-alert
			type="info"
			:title="t('onboardingModule.integrations.description')"
			:closable="false"
			show-icon
			class="mb-4!"
		/>

		<el-scrollbar max-height="40vh">
			<div
				v-loading="isFetching"
				class="flex flex-col gap-3"
			>
				<div
					v-for="integration in devicePlugins"
					:key="integration.type"
					class="rounded-lg border transition-all duration-300"
					:class="isSelected(integration) ? 'border-primary bg-primary-soft' : 'border-light'"
				>
					<div class="flex items-center gap-4 p-3">
						<el-icon
							:size="32"
							class="shrink-0"
							:class="isSelected(integration) ? 'text-primary' : 'text-secondary'"
						>
							<icon :icon="getPluginIcon(integration.type)" />
						</el-icon>
						<div class="flex-1 min-w-0">
							<div class="text-card-title">{{ integration.name }}</div>
							<div
								v-if="integration.description"
								class="text-caption truncate"
							>
								{{ integration.description }}
							</div>
						</div>
						<el-switch
							:aria-label="t('application.aria.enable', { name: integration.name })"
							:model-value="isSelected(integration)"
							:disabled="!integration.canToggleEnabled || isToggling(integration.type)"
							:loading="isToggling(integration.type)"
							@update:model-value="(val: string | number | boolean) => onSwitch(integration.type, !!val)"
						/>
					</div>

					<!-- Expanded section when enabled -->
					<div
						v-if="integration.enabled"
						class="border-t border-primary-soft px-3 py-2 flex items-center justify-between gap-2"
					>
						<div class="flex items-center gap-2 text-[12px] leading-[16px] min-w-0">
							<template v-if="isDiscovering(integration.type)">
								<el-icon
									:size="14"
									class="text-primary is-loading"
								>
									<icon icon="mdi:loading" />
								</el-icon>
								<span class="text-secondary">
									{{ t('onboardingModule.integrations.searching') }}
									<span
										v-if="getDiscoveryRemaining(integration.type) > 0"
										class="text-secondary ml-1"
									>
										({{ getDiscoveryRemaining(integration.type) }}s)
									</span>
								</span>
								<el-button
									size="small"
									text
									type="info"
									class="ml-auto!"
									@click="stopDiscoveryForPlugin(integration.type)"
								>
									{{ t('onboardingModule.integrations.stopScan') }}
								</el-button>
							</template>
							<template v-else-if="getDeviceCount(integration.type) > 0">
								<el-icon
									:size="14"
									class="text-success"
								>
									<icon icon="mdi:check-circle-outline" />
								</el-icon>
								<span class="text-success">
									{{ t('onboardingModule.integrations.devicesFound', { count: getDeviceCount(integration.type) }) }}
								</span>
							</template>
							<template v-else-if="discoveryFinished(integration.type)">
								<el-icon
									:size="14"
									class="text-secondary"
								>
									<icon icon="mdi:information-outline" />
								</el-icon>
								<span class="text-secondary">
									{{
										hasConfigForm(integration.type)
											? t('onboardingModule.integrations.noDevicesYet')
											: t('onboardingModule.integrations.noDevicesFound')
									}}
								</span>
							</template>
							<template v-else>
								<el-icon
									:size="14"
									class="text-primary"
								>
									<icon icon="mdi:power-plug-outline" />
								</el-icon>
								<span class="text-secondary">
									{{ t('onboardingModule.integrations.enabled') }}
								</span>
							</template>
						</div>
						<el-button
							v-if="hasConfigForm(integration.type)"
							size="small"
							text
							type="primary"
							@click="openConfigDialog(integration.type, integration.name)"
						>
							<el-icon
								:size="14"
								class="mr-1"
							>
								<icon icon="mdi:cog-outline" />
							</el-icon>
							{{ t('onboardingModule.integrations.configure') }}
						</el-button>
					</div>

					<!-- Expanded section for a suggestion that is turned on when Next is pressed -->
					<div
						v-else-if="suggestions[integration.type]"
						class="border-t border-primary-soft px-3 py-2 flex items-center justify-between gap-2"
					>
						<div class="flex flex-col min-w-0 text-[12px] leading-[16px]">
							<span
								class="text-primary"
								data-test-id="integration-suggestion-reason"
							>
								{{ suggestionReason(integration.type) }}
							</span>
							<span class="text-secondary">
								{{ t('onboardingModule.integrations.suggestedHint') }}
							</span>
						</div>
						<el-button
							v-if="hasConfigForm(integration.type)"
							size="small"
							text
							type="primary"
							@click="openConfigDialog(integration.type, integration.name)"
						>
							<el-icon
								:size="14"
								class="mr-1"
							>
								<icon icon="mdi:cog-outline" />
							</el-icon>
							{{ t('onboardingModule.integrations.configure') }}
						</el-button>
					</div>

					<!-- Configuration required badge -->
					<div
						v-if="integration.enabled && requiresConfiguration(integration.type) && !isConfigured(integration.type)"
						class="border-t border-t-solid border-[var(--fb-status-warn-border)] bg-warning-soft px-3 py-2 flex items-center gap-2"
					>
						<el-icon
							:size="14"
							class="text-warning"
						>
							<icon icon="mdi:alert-circle-outline" />
						</el-icon>
						<span class="text-[12px] leading-[16px] text-warning">
							{{ t('onboardingModule.integrations.configRequired') }}
						</span>
						<el-button
							size="small"
							text
							type="warning"
							@click="openConfigDialog(integration.type, integration.name)"
						>
							{{ t('onboardingModule.integrations.setupNow') }}
						</el-button>
					</div>
				</div>

				<state-view
					v-if="devicePlugins.length === 0 && !isFetching"
					kind="empty"
					icon="mdi:toy-brick-outline"
					:title="t('onboardingModule.integrations.noPlugins')"
				/>
			</div>
		</el-scrollbar>

		<!-- Summary bar -->
		<div
			v-if="enabledCount > 0"
			class="mt-4 p-3 rounded-lg bg-primary-soft border border-primary-soft flex items-center gap-3"
		>
			<el-icon
				:size="20"
				class="text-primary shrink-0"
			>
				<icon icon="mdi:check-decagram-outline" />
			</el-icon>
			<span class="text-body">
				{{ t('onboardingModule.integrations.summary', { count: enabledCount }) }}
			</span>
			<span
				v-if="totalDevicesFound > 0"
				class="text-[13px] leading-[20px] text-success ml-auto"
			>
				{{ t('onboardingModule.integrations.totalDevices', { count: totalDevicesFound }) }}
			</span>
		</div>

		<el-alert
			type="info"
			:title="t('onboardingModule.integrations.hint')"
			:closable="false"
			show-icon
			class="mt-4!"
		/>

		<integration-config-dialog
			v-model:visible="configDialogVisible"
			:plugin-type="configDialogPluginType"
			:plugin-name="configDialogPluginName"
			@saved="onConfigSaved"
		/>
	</div>
</template>

<script setup lang="ts">
import { computed, onBeforeMount, onBeforeUnmount, reactive, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElAlert, ElButton, ElIcon, ElScrollbar, ElSwitch, vLoading } from 'element-plus';

import { Icon } from '@iconify/vue';

import {
	ApiRequestTimeoutError,
	type IPluginOnboardingSuggestion,
	StateView,
	combineAbortSignals,
	injectStoresManager,
	isApiRequestTimeout,
	useFlashMessage,
} from '../../../common';
import { usePlugins } from '../../../modules/config/composables/usePlugins';
import { CONFIG_MODULE_PLUGIN_TYPE } from '../../../modules/config/config.constants';
import { ConfigApiException } from '../../../modules/config/config.exceptions';
import { configPluginsStoreKey } from '../../../modules/config/store/keys';
import { useDevicesPlugins } from '../../../modules/devices/composables/useDevicesPlugins';
import { DEVICES_MODULE_NAME } from '../../../modules/devices/devices.constants';
import type { IDevice } from '../../../modules/devices/store/devices.store.types';
import { devicesStoreKey } from '../../../modules/devices/store/keys';
import { ExtensionKind } from '../../../modules/extensions/extensions.constants';
import { extensionsStoreKey } from '../../../modules/extensions/store/keys';
import { readExtensionEnabled, waitForExtensionEnabled } from '../../../modules/extensions/utils/settle-enabled';
import { DevicesModuleDevicesHiddenFilter } from '../../../openapi.constants';
import { DEVICES_HOMEY_PLUGIN_NAME } from '../../../plugins/devices-homey/devices-homey.constants';
import { DEVICES_UNIFI_PROTECT_PLUGIN_NAME } from '../../../plugins/devices-unifi-protect/devices-unifi-protect.constants';
import { DEVICES_VIRTUAL_PLUGIN_NAME } from '../../../plugins/devices-virtual/devices-virtual.constants';
import { ONBOARDING_ENABLE_DEADLINE_MS, ONBOARDING_SUGGESTION_DEADLINE_MS } from '../onboarding.constants';

import IntegrationConfigDialog from './integration-config-dialog.vue';

defineOptions({
	name: 'StepIntegrations',
});

const { t } = useI18n();
const flashMessage = useFlashMessage();
const storesManager = injectStoresManager();
const extensionsStore = storesManager.getStore(extensionsStoreKey);
const devicesStore = storesManager.getStore(devicesStoreKey);
const configPluginsStore = storesManager.getStore(configPluginsStoreKey);
const { getByName } = usePlugins();
const { getByPluginType } = useDevicesPlugins();

const isFetching = ref(false);
const togglingPlugins = reactive<Set<string>>(new Set());
const discoveringPlugins = reactive<Set<string>>(new Set());
const discoveredPlugins = reactive<Set<string>>(new Set());
const configuredPlugins = reactive<Set<string>>(new Set());

// Tracks the latest discovery generation per plugin so stale completions are discarded.
// Incremented each time startDiscovery is called; the callback checks its generation
// against the current value and bails if a newer discovery has been launched or the
// plugin was disabled (generation reset to 0).
const discoveryGeneration = reactive<Record<string, number>>({});

// Config dialog state
const configDialogVisible = ref(false);
const configDialogPluginType = ref('');
const configDialogPluginName = ref('');

// Plugins that require configuration to work (need API keys, hostnames, etc.)
const pluginsRequiringConfig: Record<string, boolean> = {
	'devices-home-assistant-plugin': true,
	'devices-zigbee2mqtt-plugin': true,
	[DEVICES_HOMEY_PLUGIN_NAME]: true,
	[DEVICES_UNIFI_PROTECT_PLUGIN_NAME]: true,
};

const pluginIcons: Record<string, string> = {
	'devices-home-assistant-plugin': 'mdi:home-assistant',
	[DEVICES_HOMEY_PLUGIN_NAME]: 'mdi:home-automation',
	[DEVICES_UNIFI_PROTECT_PLUGIN_NAME]: 'mdi:cctv',
	'devices-shelly-v1-plugin': 'mdi:chip',
	'devices-shelly-ng-plugin': 'mdi:chip',
	'devices-zigbee2mqtt-plugin': 'mdi:zigbee',
	'devices-wled-plugin': 'mdi:led-strip-variant',
	'devices-modbus-plugin': 'mdi:lan-connect',
	'devices-third-party-plugin': 'mdi:api',
	'simulator-plugin': 'mdi:test-tube',
};

const getPluginIcon = (type: string): string => {
	return pluginIcons[type] ?? 'mdi:puzzle-outline';
};

const devicePlugins = computed(() => {
	return Object.values(extensionsStore.data)
		.filter((ext) => ext.kind === ExtensionKind.plugin && (ext.type.startsWith('devices-') || ext.type === 'simulator-plugin'))
		.sort((a, b) => a.name.localeCompare(b.name));
});

// Plugins that offered to be turned on, ticked in the list until Next enables them or the user switches them off.
const suggestions = reactive<Record<string, IPluginOnboardingSuggestion>>({});

// Counts every user change of a row's switch, so a suggestion that resolves after the user touched the row is discarded.
const interactions: Record<string, number> = {};

let mounted = true;

// Aborted when the step unmounts (Skip and leaving the step take the same path), so no enable outlives it
const stepAbort = new AbortController();

// Set while commit() runs, so a late suggestion cannot add a row it would then report as a failed enable.
let committing = false;

// Lookups that have not finished yet; the wizard holds Next while any is running
const suggestionsPending = ref(0);

const suggestionsLoading = computed<boolean>((): boolean => suggestionsPending.value > 0);

const isPending = (type: string): boolean => type in suggestions;

const isSelected = (integration: { type: string; enabled: boolean }): boolean => integration.enabled || isPending(integration.type);

const enabledCount = computed(() => devicePlugins.value.filter((p) => isSelected(p)).length);

const suggestionReason = (type: string): string => {
	const suggestion = suggestions[type];

	if (!suggestion) return '';

	return suggestion.reasonParams ? t(suggestion.reasonKey, suggestion.reasonParams) : t(suggestion.reasonKey);
};

/**
 * Resolves the device type string(s) a plugin's own devices are stored under, by reading the
 * plugin registry — the same source devices.store.ts itself uses to resolve a device's schema.
 *
 * This cannot be derived by stripping '-plugin' off the plugin's own type string: for every
 * plugin except devices-virtual, the device type happens to equal that derived prefix (e.g.
 * 'devices-home-assistant-plugin' -> prefix 'devices-home-assistant' -> device type
 * 'devices-home-assistant'), which is why that shortcut used to work everywhere it was tried.
 * devices-virtual is the one plugin where the device type ('virtual') genuinely differs from the
 * plugin's prefix ('devices-virtual') — the plugin name and device type are deliberately distinct
 * (see devices-virtual.constants.ts), so no string transformation of the plugin type can recover
 * the device type. Reading it from the registry is correct for every plugin uniformly.
 */
const devicesTypesForPlugin = (pluginType: string): string[] => {
	const plugin = getByPluginType(pluginType);

	return (plugin?.elements ?? [])
		.filter((element) => element.modules === undefined || element.modules.includes(DEVICES_MODULE_NAME))
		.map((element) => element.type);
};

/**
 * Live device counts per plugin type, computed directly from the store.
 * Updates automatically when devices are added/removed via WebSocket events.
 */
const deviceCountsByPlugin = computed(() => {
	const allDevices = devicesStore.findAll();
	const counts: Record<string, number> = {};

	for (const plugin of devicePlugins.value) {
		if (plugin.enabled) {
			const deviceTypes = devicesTypesForPlugin(plugin.type);
			counts[plugin.type] = allDevices.filter((d) => deviceTypes.includes(d.type)).length;
		}
	}

	return counts;
});

const totalDevicesFound = computed(() => Object.values(deviceCountsByPlugin.value).reduce((sum, count) => sum + count, 0));

const isToggling = (type: string): boolean => togglingPlugins.has(type);

const isDiscovering = (type: string): boolean => discoveringPlugins.has(type);

const discoveryFinished = (type: string): boolean => discoveredPlugins.has(type);

const getDeviceCount = (type: string): number => deviceCountsByPlugin.value[type] ?? 0;

const getConfigElement = (type: string) => getByName(type)?.elements?.find((el) => el.type === CONFIG_MODULE_PLUGIN_TYPE);

const hasConfigForm = (type: string): boolean => !!getConfigElement(type)?.components?.pluginConfigEditForm;

const requiresConfiguration = (type: string): boolean => !!pluginsRequiringConfig[type];

const isConfigured = (type: string): boolean => configuredPlugins.has(type);

const openConfigDialog = (type: string, name: string): void => {
	configDialogPluginType.value = type;
	configDialogPluginName.value = name;
	configDialogVisible.value = true;
};

const onConfigSaved = async (): Promise<void> => {
	const type = configDialogPluginType.value;

	// The configuration could not be confirmed, so what is known about the row and its discovery stays as it was.
	if (!(await checkPluginConfig(type))) return;

	// A pending (still disabled) row has nothing to discover; enabling it on Next starts discovery.
	if (!extensionsStore.data[type]?.enabled) return;

	if (!requiresConfiguration(type) || isConfigured(type)) startDiscovery(type);
	else stopDiscoveryForPlugin(type);
};

// Discovery timing constants
const DISCOVERY_INITIAL_DELAY = 2_000;
const DISCOVERY_TIMEOUT = 30_000;
const DISCOVERY_COUNTDOWN_INTERVAL = 1_000;

// Per-plugin discovery countdown timers
const discoveryTimers = reactive<Record<string, ReturnType<typeof setInterval> | null>>({});
const discoveryRemaining = reactive<Record<string, number>>({});

const getDiscoveryRemaining = (type: string): number => discoveryRemaining[type] ?? 0;

const stopDiscoveryForPlugin = (type: string): void => {
	// Invalidate the generation so any in-flight startDiscovery() calls
	// (still awaiting the 2s delay or fetch) will bail at their generation checks
	// instead of creating a ghost timer.
	discoveryGeneration[type] = (discoveryGeneration[type] ?? 0) + 1;

	// Clear the countdown timer
	if (discoveryTimers[type]) {
		clearInterval(discoveryTimers[type]!);
		discoveryTimers[type] = null;
	}

	discoveryRemaining[type] = 0;
	discoveringPlugins.delete(type);
	discoveredPlugins.add(type);
};

const startDiscovery = async (type: string): Promise<void> => {
	// Authored virtual devices have no discovery lifecycle or scan to wait for.
	if (NON_DISCOVERABLE_PLUGINS.includes(type)) {
		return;
	}

	const generation = (discoveryGeneration[type] ?? 0) + 1;
	discoveryGeneration[type] = generation;

	discoveringPlugins.add(type);
	discoveredPlugins.delete(type);

	try {
		// Wait a moment for the backend to start the plugin
		await new Promise((resolve) => setTimeout(resolve, DISCOVERY_INITIAL_DELAY));

		// Bail if a newer discovery was started or plugin was disabled
		if (discoveryGeneration[type] !== generation) return;

		// Initial fetch to seed the store with any already-discovered devices.
		// After this, new devices arrive in real-time via WebSocket events
		// (handled by devices.module.ts → devicesStore.onEvent).
		await devicesStore.fetch();
	} catch {
		// Initial fetch may fail if plugin isn't fully started yet
	}

	// Bail if a newer discovery was started or plugin was disabled
	if (discoveryGeneration[type] !== generation) return;

	// Start countdown timer — discovery state lasts DISCOVERY_TIMEOUT ms,
	// during which WebSocket events update the device store in real-time.
	// Clear any existing timer first to avoid leaking interval IDs when a
	// stale in-flight startDiscovery() races with a new one.
	if (discoveryTimers[type]) {
		clearInterval(discoveryTimers[type]!);
		discoveryTimers[type] = null;
	}

	const totalSeconds = Math.round(DISCOVERY_TIMEOUT / 1_000);
	discoveryRemaining[type] = totalSeconds;

	discoveryTimers[type] = setInterval(() => {
		// Bail if generation changed (plugin was toggled or re-discovered)
		if (discoveryGeneration[type] !== generation) {
			if (discoveryTimers[type]) {
				clearInterval(discoveryTimers[type]!);
				discoveryTimers[type] = null;
			}

			return;
		}

		discoveryRemaining[type] = Math.max(0, (discoveryRemaining[type] ?? 0) - 1);

		if (discoveryRemaining[type] <= 0) {
			stopDiscoveryForPlugin(type);
		}
	}, DISCOVERY_COUNTDOWN_INTERVAL);
};

/**
 * Plugins whose devices a user built by hand rather than the plugin finding them.
 *
 * Disabling a plugin deletes the devices it owns, which is safe for everything that discovers its
 * own hardware: the rows are a cache of what is out on the network, and re-enabling repopulates
 * them. Virtual devices have no such source. Each one is a category, a set of channels, and a
 * mapping from every one of its properties to a property on some other device — all of it authored
 * in the wizard, none of it recoverable by any scan. Deleting them on a toggle is unrecoverable
 * data loss from a control that reads as reversible, so this flow leaves them alone; removing a
 * virtual device stays an explicit act on the devices list, where it is confirmed.
 */
const NON_DISCOVERABLE_PLUGINS: readonly string[] = [DEVICES_VIRTUAL_PLUGIN_NAME];

// A confirmed disable can clean up after the step is gone, while the plugin is switched back on elsewhere - by a later
// step instance or the extensions page. Its devices then belong to the running plugin again, so the cleanup stops as
// soon as the shared store shows the plugin enabled or an update of it in flight.
const isPluginBackOn = (type: string): boolean => extensionsStore.data[type]?.enabled === true || extensionsStore.semaphore.updating.includes(type);

const removePluginDevices = async (type: string): Promise<void> => {
	if (NON_DISCOVERABLE_PLUGINS.includes(type)) {
		return;
	}

	// Asked for explicitly, because the shared cache is not a complete answer: the devices endpoint
	// returns visible devices unless told otherwise, so a store filled by onboarding's own
	// `devicesStore.fetch()` holds no hidden ones. A discovered device is hidden when a virtual device
	// has taken its place, and cleaning up only the visible half would leave those behind in the
	// database owned by a plugin that is no longer running — invisible in the UI and impossible to
	// remove from it.
	// Read from what this request answered rather than from the shared cache. The cache belongs to
	// whichever `hidden` scope was requested last, so a visible-only fetch starting after this one —
	// any `useDevices()` consumer — makes this response superseded, and the store then holds no hidden
	// rows however complete the answer was. Acting on the cache in that case leaves exactly the devices
	// this exists to clean up.
	let known: IDevice[] = [];

	try {
		known = await devicesStore.fetch({ hidden: DevicesModuleDevicesHiddenFilter.all });
	} catch {
		// Best-effort: what the store already holds is still worth cleaning up.
		known = devicesStore.findAll();
	}

	const deviceTypes = devicesTypesForPlugin(type);
	const pluginDevices = known.filter((d) => deviceTypes.includes(d.type));

	for (const device of pluginDevices) {
		// Checked before every deletion: the plugin can be enabled again while the list loads or a deletion runs
		if (isPluginBackOn(type)) return;

		try {
			// Seeded first, because a superseded response is not in the store and `remove()` treats a row
			// it does not hold as already gone. The row is real — the server had just reported it — and
			// this is the same value the cache would have been given had this request won it.
			devicesStore.set({ id: device.id, data: device });

			await devicesStore.remove({ id: device.id });
		} catch {
			// Best-effort removal — continue with remaining devices
		}
	}
};

const onSwitch = async (type: string, enabled: boolean): Promise<void> => {
	interactions[type] = (interactions[type] ?? 0) + 1;

	// A pending suggestion has not been sent anywhere, so switching it off only forgets it.
	if (!enabled && isPending(type)) {
		delete suggestions[type];

		return;
	}

	await onToggle(type, enabled);
};

// An event or a newer toggle can reverse a toggle before its follow-up runs, or while the follow-up waits for a read
const isToggleCurrent = (type: string, enabled: boolean): boolean =>
	extensionsStore.data[type]?.enabled === enabled && !extensionsStore.semaphore.updating.includes(type);

// What follows a toggle that took effect, whether the request answered or a re-read showed it applied
const afterToggle = async (type: string, enabled: boolean): Promise<void> => {
	if (!isToggleCurrent(type, enabled)) return;

	if (enabled) {
		// The step may have unmounted while the request ran; its cleanup already ran, so start nothing new.
		if (!mounted) return;

		await checkPluginConfig(type);

		if (!mounted || !isToggleCurrent(type, enabled)) return;

		if (!requiresConfiguration(type) || isConfigured(type)) startDiscovery(type);
	} else {
		// Clean up state when disabled. Reset generation so any in-flight
		// discovery from the previous enable cycle discards its results.
		discoveryGeneration[type] = 0;
		discoveringPlugins.delete(type);
		discoveredPlugins.delete(type);
		configuredPlugins.delete(type);

		// Clear the countdown timer for this plugin
		if (discoveryTimers[type]) {
			clearInterval(discoveryTimers[type]!);
			discoveryTimers[type] = null;
		}

		discoveryRemaining[type] = 0;

		// Remove discovered devices belonging to this plugin
		await removePluginDevices(type);
	}
};

const onToggle = async (type: string, enabled: boolean, signal: AbortSignal = stepAbort.signal): Promise<void> => {
	togglingPlugins.add(type);

	try {
		try {
			await extensionsStore.update({ type, data: { enabled } }, { signal });
		} catch (error: unknown) {
			const timedOut = isApiRequestTimeout(error);

			// Aborted by the step or its deadline, or past the client's own request limit: the outcome is unknown either way
			if (!signal.aborted && !timedOut) throw error;

			// A manual toggle has no deadline message of its own
			if (timedOut && !signal.aborted) flashMessage.error(t('application.messages.requestTimedOut'));

			// The backend may still apply the change: read the plugin once. This is not tied to the step's signal: the shared
			// store has to end up right even after the step is gone.
			let replaced = false;

			const stopWatching = watch(
				() => extensionsStore.semaphore.updating.includes(type),
				(updating) => {
					if (updating) replaced = true;
				},
				{ flush: 'sync' }
			);

			const applied = await readExtensionEnabled(extensionsStore, type, enabled);

			stopWatching();

			// A newer toggle started during the read: what follows is up to that one
			if (replaced) return;

			if (!applied) {
				// The row is released now and shows what the backend last reported. A late commit reaches the store through the
				// extension event, and the follow-up then runs as after a success. A newer toggle of the plugin ends the wait. A
				// confirmed disable still removes the plugin's devices after the step is gone; `afterToggle` keeps the enable
				// follow-up (configuration check, discovery) behind the mounted guard.
				void waitForExtensionEnabled(extensionsStore, type, enabled).then(async (lateApplied) => {
					if (!lateApplied || !isToggleCurrent(type, enabled)) return;

					if (enabled) delete suggestions[type];

					try {
						await afterToggle(type, enabled);
					} catch {
						// Best effort, as in `onToggle`
					}
				});

				return;
			}
		}

		await afterToggle(type, enabled);
	} catch {
		// Store handles errors internally
	} finally {
		togglingPlugins.delete(type);
	}
};

// Resolves false when the configuration could not be read, so a suggestion can tell that from an incomplete one.
// The store bounds every read. A 404 is an answer (no configuration exists) and clears the state; any other failure keeps it.
const checkPluginConfig = async (type: string): Promise<boolean> => {
	try {
		const config = await configPluginsStore.get({ type });

		if (config) {
			if (type === DEVICES_HOMEY_PLUGIN_NAME) {
				const values = config as unknown as Record<string, unknown>;
				const complete = typeof values['url'] === 'string' && values['url'].trim().length > 0 && values['apiKeyConfigured'] === true;

				if (complete) configuredPlugins.add(type);
				else configuredPlugins.delete(type);

				return true;
			}

			if (type === DEVICES_UNIFI_PROTECT_PLUGIN_NAME) {
				const values = config as unknown as Record<string, unknown>;
				const complete = typeof values['host'] === 'string' && values['host'].trim().length > 0 && values['apiKeyConfigured'] === true;

				if (complete) configuredPlugins.add(type);
				else configuredPlugins.delete(type);

				return true;
			}

			// Check if meaningful config values are set (beyond just 'type' and 'enabled')
			const configEntries = Object.entries(config).filter(([key, val]) => key !== 'type' && key !== 'enabled' && val !== null && val !== '');

			if (configEntries.length > 0) {
				configuredPlugins.add(type);
			} else {
				configuredPlugins.delete(type);
			}
		} else {
			configuredPlugins.delete(type);
		}

		return true;
	} catch (error: unknown) {
		if (error instanceof ConfigApiException && error.code === 404) {
			configuredPlugins.delete(type);

			return true;
		}

		return false;
	}
};

// Initialize state for already-enabled plugins
const initializeEnabledPlugins = async (): Promise<void> => {
	for (const plugin of devicePlugins.value) {
		if (plugin.enabled) {
			await checkPluginConfig(plugin.type);

			if (!requiresConfiguration(plugin.type) || isConfigured(plugin.type)) startDiscovery(plugin.type);
		}
	}
};

// The lookup of one plugin: null when it is configured, its configuration cannot be read, or the hook has nothing to suggest
const findSuggestion = async (
	type: string,
	suggest: () => Promise<IPluginOnboardingSuggestion | null>
): Promise<IPluginOnboardingSuggestion | null> => {
	if (requiresConfiguration(type)) {
		const read = await checkPluginConfig(type);

		// An unreadable configuration is not an unconfigured one: it may belong to a plugin that was set up on purpose
		if (!read || isConfigured(type)) return null;
	}

	try {
		return await suggest();
	} catch {
		// A failed suggestion is shown as no suggestion.
		return null;
	}
};

const loadSuggestion = async (type: string): Promise<void> => {
	const onboarding = getConfigElement(type)?.onboarding;

	if (!onboarding) return;

	const seen = interactions[type] ?? 0;
	let timer: ReturnType<typeof setTimeout> | undefined;

	suggestionsPending.value++;

	try {
		// Next waits for this, so a hung hook or configuration read must not hold it past the deadline
		const suggestion = await Promise.race([
			findSuggestion(type, () => onboarding.suggest()),
			new Promise<null>((resolve) => {
				timer = setTimeout(() => resolve(null), ONBOARDING_SUGGESTION_DEADLINE_MS);
			}),
		]);

		const stillDisabled = !extensionsStore.data[type]?.enabled;

		if (suggestion && stillDisabled && mounted && !committing && !isConfigured(type) && (interactions[type] ?? 0) === seen) {
			suggestions[type] = suggestion;
		}
	} finally {
		clearTimeout(timer);

		suggestionsPending.value--;
	}
};

const loadSuggestions = async (): Promise<void> => {
	await Promise.all(devicePlugins.value.filter((plugin) => !plugin.enabled && plugin.canToggleEnabled).map((plugin) => loadSuggestion(plugin.type)));
};

/**
 * Turns on every suggestion that is still ticked. Resolves true when none is left pending.
 * `onToggle` swallows store errors, so a generic message here is the only feedback for a failed enable.
 */
const commit = async (): Promise<boolean> => {
	committing = true;

	let timer: ReturnType<typeof setTimeout> | undefined;

	try {
		for (const type of Object.keys(suggestions)) {
			if (!mounted) return false;

			// Switched off while an earlier enable was running
			if (!(type in suggestions)) continue;

			// An earlier enable of this row is still running; it is not done, and a second request would only race it
			if (togglingPlugins.has(type)) continue;

			const deadline = new AbortController();

			const enable = onToggle(type, true, combineAbortSignals(stepAbort.signal, deadline.signal)).then((): 'done' => {
				// Also after a timeout: a late success leaves an enabled plugin, not a pending suggestion, so its switch disables it
				if (extensionsStore.data[type]?.enabled) delete suggestions[type];

				return 'done';
			});

			const outcome = await Promise.race([
				enable,
				new Promise<'timeout'>((resolve) => {
					timer = setTimeout(() => {
						deadline.abort(new ApiRequestTimeoutError(ONBOARDING_ENABLE_DEADLINE_MS));
						resolve('timeout');
					}, ONBOARDING_ENABLE_DEADLINE_MS);
				}),
			]);

			clearTimeout(timer);

			// The request was aborted at the deadline; the row stays ticked and keeps loading until the plugin re-read settles
			if (outcome === 'timeout') {
				if (!mounted) return false;

				flashMessage.error(t('onboardingModule.integrations.enableFailed'));

				return false;
			}
		}

		if (!mounted) return false;

		if (Object.keys(suggestions).length > 0) {
			flashMessage.error(t('onboardingModule.integrations.enableFailed'));

			return false;
		}

		return true;
	} finally {
		clearTimeout(timer);

		committing = false;
	}
};

defineExpose({ commit, suggestionsLoading });

// Holds Next from the first moment, so it is not enabled while the list loads. The hold is released once the lookups have
// taken over the counter, and by a timer so a hung list never holds Next past the deadline.
let releaseListHold: () => void = () => {};

onBeforeMount(async () => {
	let released = false;

	releaseListHold = (): void => {
		if (released) return;

		released = true;
		clearTimeout(holdTimer);
		suggestionsPending.value--;
	};

	suggestionsPending.value++;

	const holdTimer = setTimeout(releaseListHold, ONBOARDING_SUGGESTION_DEADLINE_MS);

	isFetching.value = true;

	try {
		await extensionsStore.fetch();
	} catch {
		// Silent fail - list will be empty
	} finally {
		isFetching.value = false;
	}

	const initialized = initializeEnabledPlugins();

	// Each lookup counts itself in before its first await, so Next stays held without a gap
	void loadSuggestions();
	releaseListHold();

	await initialized;
});

onBeforeUnmount(() => {
	mounted = false;

	stepAbort.abort();

	releaseListHold();

	// Clear all countdown timers
	for (const type of Object.keys(discoveryTimers)) {
		if (discoveryTimers[type]) {
			clearInterval(discoveryTimers[type]!);
			discoveryTimers[type] = null;
		}
	}

	// Reset all generations so any in-flight startDiscovery() calls
	// bail at the next generation check instead of completing
	for (const type of Object.keys(discoveryGeneration)) {
		discoveryGeneration[type] = 0;
	}
});
</script>
