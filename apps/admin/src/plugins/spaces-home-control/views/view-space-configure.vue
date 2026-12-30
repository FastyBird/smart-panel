<template>
	<teleport
		v-if="mounted"
		to="#space-manage-actions"
	>
		<el-button
			plain
			data-test-id="space-wizard"
			@click="onWizard"
		>
			<template #icon>
				<icon icon="mdi:auto-fix" />
			</template>

			{{ t('spacesModule.buttons.wizard.title') }}
		</el-button>
		<el-button
			plain
			data-test-id="edit-space"
			@click="onSpaceEdit"
		>
			<template #icon>
				<icon icon="mdi:pencil-outline" />
			</template>

			{{ t('spacesModule.buttons.edit.title') }}
		</el-button>
	</teleport>

	<div
		v-show="!isSpaceEditRoute || isLGDevice"
		class="flex flex-col flex-1 h-full min-h-0"
	>
		<!-- Template 5: what the space has on the wall display, then what belongs to it and what its modes do, with an
		     anchor nav from desktop -->
		<settings-layout :sections="sections">
			<space-parent-zone-section
				v-if="props.space.type === SpaceType.ROOM"
				:space="props.space"
			/>

			<space-domains-section
				:space="props.space"
				@needs-roles="needsRoles = $event"
			/>

			<div class="grid grid-cols-1 tp:grid-cols-2 dt:grid-cols-3 gap-4">
				<space-devices-section
					:space-id="props.space.id"
					:space-type="props.space.type"
					@open-add-dialog="onAddDevice"
				/>

				<space-displays-section
					ref="displaysSectionRef"
					:space-id="props.space.id"
					@open-add-dialog="onAddDisplay"
				/>

				<space-scenes-section
					:space-id="props.space.id"
					@open-add-dialog="onAddScene"
				/>
			</div>

			<settings-section
				v-if="occupancyEditorSpaceId === props.space.id"
				id="modes"
				:title="t('spacesHomeControlPlugin.activityModes.title')"
				:description="t('spacesHomeControlPlugin.activityModes.description')"
				icon="mdi:home-switch-outline"
			>
				<div class="flex flex-col gap-4">
					<space-activity-modes-section
						ref="modesSectionRef"
						:space-id="props.space.id"
						:space-name="props.space.name"
						:space-type="props.space.type"
					/>

					<div class="grid gap-4 tp:grid-cols-2">
						<div class="flex flex-col gap-3 p-4 border border-solid border-light rounded-lg">
							<div class="flex flex-wrap items-center gap-2">
								<h3 class="m-0 flex-1 min-w-0 text-card-title">{{ t('spacesHomeControlPlugin.schedules.title') }}</h3>
								<status-tag
									:status="activationState('schedule').status"
									:label="activationState('schedule').label"
									data-test-id="configure-schedule-state"
								/>
							</div>
							<p class="m-0 text-help">{{ t('spacesHomeControlPlugin.modesLayout.scheduleDescription') }}</p>
							<div>
								<el-button
									data-test-id="configure-schedule"
									@click="showSchedule = true"
								>
									{{ t('spacesHomeControlPlugin.modesLayout.configure') }}
								</el-button>
							</div>
						</div>
						<div class="flex flex-col gap-3 p-4 border border-solid border-light rounded-lg">
							<div class="flex flex-wrap items-center gap-2">
								<h3 class="m-0 flex-1 min-w-0 text-card-title">{{ t('spacesHomeControlPlugin.modesLayout.presenceTitle') }}</h3>
								<status-tag
									:status="activationState('occupancy').status"
									:label="activationState('occupancy').label"
									data-test-id="configure-presence-state"
								/>
							</div>
							<p class="m-0 text-help">{{ t('spacesHomeControlPlugin.modesLayout.presenceDescription') }}</p>
							<div>
								<el-button
									data-test-id="configure-presence"
									@click="showOccupancy = true"
								>
									{{ t('spacesHomeControlPlugin.modesLayout.configure') }}
								</el-button>
							</div>
						</div>
					</div>
				</div>
			</settings-section>
		</settings-layout>
	</div>

	<el-dialog
		v-model="showSchedule"
		destroy-on-close
		:title="t('spacesHomeControlPlugin.schedules.title')"
		width="min(900px, 96vw)"
		:close-on-click-modal="false"
		:before-close="closeSchedule"
	>
		<space-mode-schedule-section
			v-if="occupancySupported"
			ref="scheduleSectionRef"
			:space-id="props.space.id"
			:footer-target="scheduleFooter"
		/>
		<template #footer>
			<div
				ref="scheduleFooter"
				data-test-id="schedule-dialog-footer"
			/>
		</template>
	</el-dialog>
	<el-dialog
		v-model="showOccupancy"
		destroy-on-close
		:title="t('spacesHomeControlPlugin.modesLayout.presenceTitle')"
		width="min(900px, 96vw)"
		:close-on-click-modal="false"
		:before-close="closeOccupancy"
	>
		<space-occupancy-section
			v-if="occupancyEditorSpaceId === props.space.id"
			ref="occupancySectionRef"
			:space-id="props.space.id"
			:supported="occupancySupported"
			:footer-target="occupancyFooter"
		/>
		<template #footer>
			<div
				ref="occupancyFooter"
				data-test-id="occupancy-dialog-footer"
			/>
		</template>
	</el-dialog>

	<space-add-device-dialog
		v-model:visible="showAddDeviceDialog"
		:space-id="props.space.id"
		:space-type="props.space.type"
		@device-added="onDeviceAdded"
	/>

	<space-add-scene-dialog
		v-model:visible="showAddSceneDialog"
		:space-id="props.space.id"
		@scene-added="onSceneAdded"
	/>

	<space-add-display-dialog
		v-model:visible="showAddDisplayDialog"
		:space-id="props.space.id"
		@display-added="onDisplayAdded"
	/>

	<div
		v-if="isSpaceEditRoute && !isLGDevice"
		data-test-id="space-configure-edit-route"
		class="h-full overflow-hidden"
	>
		<suspense>
			<router-view
				:key="props.space.id"
				v-slot="{ Component }"
			>
				<component
					:is="Component"
					v-model:remote-form-changed="remoteFormChanged"
					:return-route="{ name: PluginRouteNames.SPACE, params: { id: props.space.id } }"
				/>
			</router-view>
		</suspense>
	</div>

	<el-drawer
		v-if="isLGDevice"
		v-model="showDrawer"
		:show-close="false"
		:size="'40%'"
		:with-header="false"
		:before-close="onCloseDrawer"
	>
		<app-bar-scope @close="onCloseDrawer()">
			<template v-if="showDrawer">
				<view-error>
					<template #icon>
						<icon icon="mdi:home-group" />
					</template>
					<template #message>
						{{ t('spacesModule.messages.loadError') }}
					</template>

					<suspense>
						<router-view
							:key="props.space.id"
							v-slot="{ Component }"
						>
							<component
								:is="Component"
								v-model:remote-form-changed="remoteFormChanged"
								:return-route="{ name: PluginRouteNames.SPACE, params: { id: props.space.id } }"
							/>
						</router-view>
					</suspense>
				</view-error>
			</template>
		</app-bar-scope>
	</el-drawer>
</template>

<script setup lang="ts">
import { computed, onBeforeMount, onMounted, onScopeDispose, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute, useRouter } from 'vue-router';

import { ElButton, ElDialog, ElDrawer, ElMessageBox } from 'element-plus';

import { Icon } from '@iconify/vue';

import {
	AppBarScope,
	SettingsLayout,
	type SettingsLayoutSection,
	SettingsSection,
	StatusTag,
	type StatusTagStatus,
	ViewError,
	useBreakpoints,
} from '../../../common';
import { useDevices } from '../../../modules/devices/composables/useDevices';
import { useDisplays } from '../../../modules/displays/composables/useDisplays';
import { useScenes } from '../../../modules/scenes/composables/useScenes';
import { SpaceType, RouteNames as SpacesRouteNames, useSpaces } from '../../../modules/spaces';
import {
	SpaceActivityModesSection,
	SpaceAddDeviceDialog,
	SpaceAddDisplayDialog,
	SpaceAddSceneDialog,
	SpaceDevicesSection,
	SpaceDisplaysSection,
	SpaceDomainsSection,
	SpaceModeScheduleSection,
	SpaceOccupancySection,
	SpaceParentZoneSection,
	SpaceScenesSection,
} from '../components/components';
import { provideSpaceSchedule } from '../composables/useSpaceModeSchedule';
import { provideSpaceOccupancy } from '../composables/useSpaceOccupancy';
import { RouteNames as PluginRouteNames, SPACES_HOME_CONTROL_PLUGIN_NAME } from '../spaces-home-control.constants';

import type { IViewSpaceConfigureProps } from './view-space-configure.types';

defineOptions({
	name: 'ViewSpaceConfigure',
});

const props = defineProps<IViewSpaceConfigureProps>();

const route = useRoute();
const router = useRouter();
const { t } = useI18n();
const { isLGDevice } = useBreakpoints();

const { fetchDevices, loaded: devicesLoaded } = useDevices();
const { fetchScenes, loaded: scenesLoaded } = useScenes();
const { fetchDisplays, isLoaded: displaysLoaded } = useDisplays();
const { fetchSpaces, firstLoadFinished: spacesFirstLoadFinished } = useSpaces();

const mounted = ref<boolean>(false);
const showDrawer = ref<boolean>(false);

const showSchedule = ref(false);
const showOccupancy = ref(false);
const showAddDeviceDialog = ref<boolean>(false);
const showAddSceneDialog = ref<boolean>(false);
const showAddDisplayDialog = ref<boolean>(false);
const displaysSectionRef = ref<InstanceType<typeof SpaceDisplaysSection> | null>(null);
const remoteFormChanged = ref<boolean>(false);
const scheduleSectionRef = ref<InstanceType<typeof SpaceModeScheduleSection> | null>(null);
// The dialog footers the editors render their actions into
const scheduleFooter = ref<HTMLElement | null>(null);
const occupancyFooter = ref<HTMLElement | null>(null);
const occupancySupported = computed(() => [SpaceType.ROOM, SpaceType.ZONE].includes(props.space.type));

const needsRoles = ref<boolean>(false);

// The anchor nav of template 5, in the order of the cards
const sections = computed<SettingsLayoutSection[]>((): SettingsLayoutSection[] => [
	...(props.space.type === SpaceType.ROOM
		? [{ id: 'parent-zone', label: t('spacesHomeControlPlugin.configure.parentZone.title'), icon: 'mdi:floor-plan' }]
		: []),
	{
		id: 'domains',
		label: t('spacesModule.detail.domains.title'),
		icon: 'mdi:view-dashboard-outline',
		warning: needsRoles.value ? t('spacesHomeControlPlugin.configure.status.needsRoles') : undefined,
	},
	{ id: 'media-activities', label: t('spacesHomeControlPlugin.configure.activities.title'), icon: 'mdi:play-circle-outline' },
	{ id: 'devices', label: t('spacesModule.detail.devices.title'), icon: 'mdi:devices' },
	{ id: 'displays', label: t('spacesModule.detail.displays.title'), icon: 'mdi:monitor' },
	{ id: 'scenes', label: t('spacesModule.detail.scenes.title'), icon: 'mdi:play-box-multiple-outline' },
	...(occupancySupported.value ? [{ id: 'modes', label: t('spacesHomeControlPlugin.activityModes.title'), icon: 'mdi:home-switch-outline' }] : []),
]);
const occupancyEditorSpaceId = ref<string | null>(null);
let occupancyTypeGeneration = 0;
const occupancySectionRef = ref<InstanceType<typeof SpaceOccupancySection> | null>(null);
const modesSectionRef = ref<InstanceType<typeof SpaceActivityModesSection> | null>(null);
// This route survives the keyed child replacement on a space-id change: ask before it commits.
const confirmScheduleDiscard = async (
	sections: ({ waitForSave: () => Promise<unknown>; hasUnsavedChanges: boolean } | null)[] = [
		scheduleSectionRef.value,
		occupancySectionRef.value,
		modesSectionRef.value,
	]
): Promise<boolean> => {
	await Promise.all(sections.map((section) => section?.waitForSave()));
	if (!sections.some((section) => section?.hasUnsavedChanges)) return true;
	try {
		await ElMessageBox.confirm(t('spacesModule.texts.confirmDiscard'), t('spacesModule.headings.discard'), {
			confirmButtonText: t('spacesModule.buttons.yes.title'),
			cancelButtonText: t('spacesModule.buttons.no.title'),
			type: 'warning',
		});
		return true;
	} catch {
		return false;
	}
};
const closeSchedule = async (done: () => void): Promise<void> => {
	if (await confirmScheduleDiscard([scheduleSectionRef.value])) {
		scheduleSectionRef.value?.discard();
		done();
	}
};
const closeOccupancy = async (done: () => void): Promise<void> => {
	if (await confirmScheduleDiscard([occupancySectionRef.value])) {
		occupancySectionRef.value?.discard();
		done();
	}
};
onBeforeRouteLeave(() => confirmScheduleDiscard());
onBeforeRouteUpdate((to, from) => to.params.id === from.params.id || confirmScheduleDiscard());
// A server-side type change is authoritative. Retain the drafts read-only until the user agrees to discard them.
watch(
	() => [props.space.id, props.space.type] as const,
	([id]) => {
		const generation = ++occupancyTypeGeneration;
		if (occupancySupported.value) occupancyEditorSpaceId.value = id;
		else if (occupancyEditorSpaceId.value === id) {
			void confirmScheduleDiscard([occupancySectionRef.value, modesSectionRef.value]).then((discard) => {
				if (discard && generation === occupancyTypeGeneration) occupancyEditorSpaceId.value = null;
			});
		} else occupancyEditorSpaceId.value = null;
	},
	{ immediate: true, flush: 'sync' }
);
onScopeDispose(() => occupancyTypeGeneration++);

const scheduleSource = provideSpaceSchedule(computed(() => (occupancySupported.value ? props.space.id : undefined)));
const occupancySource = provideSpaceOccupancy(computed(() => occupancyEditorSpaceId.value ?? undefined));
const activationState = (kind: 'schedule' | 'occupancy'): { status: StatusTagStatus; label: string } => {
	const source = kind === 'schedule' ? scheduleSource : occupancySource;
	if (source.error.value) return { status: 'warn', label: t('spacesHomeControlPlugin.modesLayout.unavailable') };
	if (source.loading.value || !source.configuration.value) return { status: 'info', label: t('spacesHomeControlPlugin.modesLayout.loading') };
	return source.configuration.value.enabled
		? { status: 'ok', label: t('spacesHomeControlPlugin.activityModes.enabled') }
		: { status: 'info', label: t('spacesHomeControlPlugin.activityModes.disabled') };
};

const isSpaceEditRoute = computed<boolean>(
	(): boolean => route.matched.find((matched) => matched.name === PluginRouteNames.SPACE_EDIT) !== undefined
);

const onAddDevice = (): void => {
	showAddDeviceDialog.value = true;
};

const onAddScene = (): void => {
	showAddSceneDialog.value = true;
};

const onAddDisplay = (): void => {
	showAddDisplayDialog.value = true;
};

const onDeviceAdded = (): void => {
	// Store is already updated by addDevice() which re-fetches the single device.
};

const onSceneAdded = (): void => {
	// Store is already updated by edit() - computed scenes list will update from the store.
};

const onDisplayAdded = (): void => {
	displaysSectionRef.value?.fetchDisplays();
};

const onWizard = (): void => {
	void router.push({ name: SpacesRouteNames.SPACES_WIZARD, params: { type: SPACES_HOME_CONTROL_PLUGIN_NAME } });
};

const onSpaceEdit = (): void => {
	if (isLGDevice.value) {
		router.replace({ name: PluginRouteNames.SPACE_EDIT, params: { id: props.space.id } });
	} else {
		router.push({ name: PluginRouteNames.SPACE_EDIT, params: { id: props.space.id } });
	}
};

const onCloseDrawer = (done?: () => void): void => {
	if (remoteFormChanged.value) {
		ElMessageBox.confirm(t('spacesModule.texts.confirmDiscard'), t('spacesModule.headings.discard'), {
			confirmButtonText: t('spacesModule.buttons.yes.title'),
			cancelButtonText: t('spacesModule.buttons.no.title'),
			type: 'warning',
		})
			.then((): void => {
				if (isLGDevice.value) {
					router.replace({
						name: PluginRouteNames.SPACE,
						params: { id: props.space.id },
					});
				} else {
					router.push({
						name: PluginRouteNames.SPACE,
						params: { id: props.space.id },
					});
				}

				done?.();
			})
			.catch((): void => {
				// Just ignore it
			});
	} else {
		if (isLGDevice.value) {
			router.replace({
				name: PluginRouteNames.SPACE,
				params: { id: props.space.id },
			});
		} else {
			router.push({
				name: PluginRouteNames.SPACE,
				params: { id: props.space.id },
			});
		}

		done?.();
	}
};

onBeforeMount((): void => {
	showDrawer.value = isSpaceEditRoute.value;

	if (!devicesLoaded.value) {
		fetchDevices();
	}

	if (!scenesLoaded.value) {
		fetchScenes();
	}

	if (!displaysLoaded.value) {
		fetchDisplays();
	}

	if (!spacesFirstLoadFinished.value) {
		fetchSpaces().catch((): void => undefined);
	}
});

onMounted((): void => {
	mounted.value = true;
});

watch(
	(): string => route.path,
	(): void => {
		showDrawer.value = isSpaceEditRoute.value;
	}
);
</script>
