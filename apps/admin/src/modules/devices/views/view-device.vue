<template>
	<template v-if="!notFound">
		<app-breadcrumbs :items="breadcrumbs" />

		<view-header
			v-if="isDeviceRoute || inDrawer"
			:title="device?.name ?? t('devicesModule.subHeadings.devices.detail')"
			:subtitle="t('devicesModule.subHeadings.devices.detail')"
			icon="mdi:devices"
			:actions="phoneActions"
			@back="onClose"
		>
			<template #actions>
				<!-- Spec section 4 (DeviceDetail): a labelled Edit and one more menu with the other actions -->
				<div class="flex items-center gap-2">
					<el-button
						v-for="link in sectionLinks"
						:key="link.label"
						class="ml-0!"
						data-test-id="device-section-link"
						@click="onSectionLink(link.to)"
					>
						<template #icon>
							<icon :icon="link.icon" />
						</template>

						{{ link.label }}
					</el-button>

					<el-button
						v-if="!managed"
						class="ml-0!"
						data-test-id="device-edit"
						@click="onDeviceEdit"
					>
						<template #icon>
							<icon icon="mdi:pencil-outline" />
						</template>

						{{ t('devicesModule.buttons.edit.title') }}
					</el-button>

					<el-tooltip
						v-if="!managed"
						:content="t('devicesModule.buttons.more.title')"
						placement="top"
					>
						<el-dropdown
							trigger="click"
							placement="bottom-end"
							@command="onHeaderCommand"
						>
							<el-button
								:aria-label="t('application.aria.more', { name: device?.name })"
								class="ml-0!"
								data-test-id="device-more"
							>
								<template #icon>
									<icon icon="mdi:dots-horizontal" />
								</template>
							</el-button>

							<template #dropdown>
								<el-dropdown-menu>
									<el-dropdown-item
										v-if="!managed"
										command="add-channel"
										:disabled="!canAddAnotherChannel"
										data-test-id="device-more-add-channel"
									>
										<template #icon>
											<icon icon="mdi:plus" />
										</template>
										{{ t('devicesModule.buttons.addChannel.title') }}
									</el-dropdown-item>
									<el-dropdown-item
										command="control"
										data-test-id="device-more-control"
									>
										<template #icon>
											<icon icon="mdi:tune-variant" />
										</template>
										{{ t('devicesModule.buttons.control.title') }}
									</el-dropdown-item>
									<!-- The device's controls, as the cog menu listed them: named, with nothing to run from here yet -->
									<el-dropdown-item
										v-for="(control, index) of controls"
										:key="control.id"
										:divided="index === 0"
										disabled
									>
										<template #icon>
											<icon icon="mdi:cog-outline" />
										</template>
										{{ control.name }}
									</el-dropdown-item>
								</el-dropdown-menu>
							</template>
						</el-dropdown>
					</el-tooltip>
				</div>
			</template>
		</view-header>
	</template>

	<!-- Device not found -->
	<state-view
		v-if="notFound"
		kind="not-found"
		icon="mdi:devices"
		:title="t('devicesModule.messages.devices.notFound')"
		:heading-level="1"
	>
		<template #action>
			<el-button
				plain
				@click="onClose"
			>
				{{ t('devicesModule.buttons.back.title') }}
			</el-button>
		</template>
	</state-view>

	<div
		v-else-if="isDeviceRoute || inDrawer"
		class="page-pad flex flex-col flex-1 min-h-0 box-border"
		:class="[ns.b()]"
	>
		<edit-drawer-layout
			:open="showDrawer"
			:before-close="onCloseDrawer"
			@close="onCloseDrawer()"
		>
			<!-- Device info card (above tabs) -->
			<!-- Keyed: its composables read the device id once, so another device needs a fresh summary -->
			<device-detail
				v-if="device"
				:key="device.id"
				:device="device"
			/>

			<!-- Tabs (spec section 5, template 3): Overview · Channels · n · Properties · Logs, then the plugin tabs -->
			<el-tabs
				v-model="activeTab"
				:class="['flex-1 min-h-0 flex flex-col mt-2', ns.e('tabs')]"
			>
				<el-tab-pane
					name="overview"
					class="h-full overflow-hidden"
				>
					<template #label>
						<div class="flex items-center gap-2">
							<icon icon="mdi:monitor-dashboard" />
							{{ t('devicesModule.labels.overview') }}
						</div>
					</template>

					<el-scrollbar class="h-full">
						<div class="flex flex-col gap-4 mb-2">
							<!-- Validation: the canvas has no tab for it, so its issues head the overview while there are any -->
							<el-card
								v-if="validationIssues.length > 0"
								shadow="never"
								body-class="p-0!"
								data-test-id="device-validation"
							>
								<template #header>
									<div class="flex items-center gap-2">
										<icon icon="mdi:alert-circle-outline" />
										<span class="font-semibold">{{ t('devicesModule.labels.validation') }}</span>
										<el-tag
											type="danger"
											size="small"
										>
											{{ validationIssues.length }}
										</el-tag>
									</div>
								</template>

								<el-table
									:data="validationIssues"
									class="w-full"
								>
									<el-table-column
										:label="t('devicesModule.validation.table.severity')"
										prop="severity"
										:width="100"
									>
										<template #default="scope">
											<status-tag
												:status="scope.row.severity === 'error' ? 'danger' : 'warn'"
												:label="
													scope.row.severity === 'error'
														? t('devicesModule.validation.severity.error')
														: t('devicesModule.validation.severity.warning')
												"
											/>
										</template>
									</el-table-column>
									<el-table-column
										:label="t('devicesModule.validation.table.type')"
										prop="type"
										:width="150"
									>
										<template #default="scope">
											{{ t(`devicesModule.validation.issueTypes.${scope.row.type}`, scope.row.type) }}
										</template>
									</el-table-column>
									<el-table-column
										:label="t('devicesModule.validation.table.message')"
										prop="message"
									/>
									<el-table-column
										:label="t('devicesModule.validation.table.channel')"
										prop="channelCategory"
										:width="150"
									>
										<template #default="scope">
											<template v-if="scope.row.channelCategory">
												{{ t(`devicesModule.categories.channels.${scope.row.channelCategory}`, scope.row.channelCategory) }}
											</template>
											<span
												v-else
												class="text-muted"
											>
												-
											</span>
										</template>
									</el-table-column>
								</el-table>
							</el-card>

							<!-- The main column: what a category adds (a camera's picture), or the values. The side column has the rest -->
							<div
								v-if="device"
								class="flex flex-wrap items-start gap-4"
							>
								<div class="flex flex-col flex-[2_1_400px] gap-4 min-w-0">
									<component
										:is="section.component"
										v-for="section in categorySections"
										:key="`${section.id}:${device.id}`"
										:device="device"
										:active="activeTab === 'overview'"
									/>

									<device-live-state
										v-if="!managed && categorySections.length === 0"
										:key="device.id"
										:device="device"
										:channels="sortedChannels"
										@show-properties="activeTab = 'properties'"
									/>
								</div>

								<div class="flex flex-col flex-[1_1_280px] gap-4 min-w-0">
									<device-live-state
										v-if="!managed && categorySections.length > 0"
										:key="device.id"
										:device="device"
										by-channel
										:channels="sortedChannels"
										@show-properties="activeTab = 'properties'"
									/>

									<device-usage :device="device" />

									<device-recent-activity
										:logs="sharedDeviceLogs.logs.value"
										:loaded="sharedDeviceLogs.loaded.value"
										:failed="sharedDeviceLogs.failed.value"
										@show-logs="activeTab = 'logs'"
									/>
								</div>
							</div>
						</div>
					</el-scrollbar>
				</el-tab-pane>

				<el-tab-pane
					name="channels"
					class="h-full overflow-hidden"
				>
					<template #label>
						<div class="flex items-center gap-2">
							<icon icon="mdi:format-list-bulleted" />
							{{ t('devicesModule.labels.channelsCount', { count: sortedChannels.length }) }}
						</div>
					</template>

					<el-scrollbar class="h-full">
						<el-space
							v-if="sortedChannels.length > 0"
							direction="vertical"
							size="large"
							class="w-full mb-2"
							:class="[ns.e('channels-list')]"
							fill
						>
							<div class="flex items-center justify-end">
								<el-button
									v-if="!managed"
									:disabled="!canAddAnotherChannel"
									data-test-id="device-add-channel"
									@click="onChannelAdd"
								>
									<template #icon>
										<icon icon="mdi:plus" />
									</template>

									{{ t('devicesModule.buttons.addChannel.title') }}
								</el-button>
							</div>

							<channel-detail
								v-for="channel in sortedChannels"
								:key="channel.id"
								:channel="channel"
								@channel-edit="onChannelEdit"
								@channel-remove="onChannelRemove"
								@property-add="onPropertyAdd"
								@property-edit="onPropertyEdit"
								@property-remove="onPropertyRemove"
							/>
						</el-space>

						<el-card
							v-else
							shadow="never"
						>
							<state-view
								kind="empty"
								icon="mdi:chip"
								:title="t('devicesModule.texts.devices.noChannels')"
							>
								<template #action>
									<el-button
										v-if="!managed"
										type="primary"
										plain
										:disabled="!canAddAnotherChannel"
										@click="onChannelAdd"
									>
										<template #icon>
											<icon icon="mdi:plus" />
										</template>

										{{ t('devicesModule.buttons.addChannel.title') }}
									</el-button>
								</template>
							</state-view>
						</el-card>
					</el-scrollbar>
				</el-tab-pane>

				<el-tab-pane
					name="properties"
					lazy
					class="h-full overflow-hidden"
				>
					<template #label>
						<div class="flex items-center gap-2">
							<icon icon="mdi:tune-variant" />
							{{ t('devicesModule.labels.properties') }}
						</div>
					</template>

					<el-scrollbar class="h-full">
						<device-properties
							:channels="sortedChannels"
							@edit="onPropertyEdit"
							@remove="onPropertyRemove"
						/>
					</el-scrollbar>
				</el-tab-pane>

				<el-tab-pane
					name="logs"
					class="h-full overflow-hidden"
				>
					<template #label>
						<div class="flex items-center gap-2">
							<icon icon="mdi:history" />
							{{ t('devicesModule.labels.logs') }}
							<el-tag
								v-if="hasAlerts"
								type="danger"
								size="small"
							>
								{{ alertCount }}
							</el-tag>
						</div>
					</template>

					<device-logs
						v-if="device"
						v-model:live="logsLive"
						:device-id="device.id"
						:logs="sharedDeviceLogs.logs"
						:has-more="sharedDeviceLogs.hasMore"
						:is-loading="sharedDeviceLogs.isLoading"
						:failed="sharedDeviceLogs.failed"
						:live-ref="sharedDeviceLogs.live"
						:fetch-logs="sharedDeviceLogs.fetchLogs"
						:load-more-logs="sharedDeviceLogs.loadMoreLogs"
					/>
				</el-tab-pane>
				<el-tab-pane
					v-for="tab in deviceDetailTabs"
					:key="tab.id"
					:name="`plugin:${tab.id}`"
					lazy
					class="h-full overflow-hidden"
				>
					<template #label>
						<!-- Plugin tabs: icon and a label of at most 16 characters (spec section 7) -->
						<div
							:title="t(tab.label)"
							class="flex items-center gap-2"
						>
							<icon :icon="tab.icon" />
							<span class="max-w-[16ch] truncate">{{ t(tab.label) }}</span>
						</div>
					</template>
					<el-scrollbar class="h-full">
						<component
							:is="tab.component"
							v-if="device && activeTab === `plugin:${tab.id}`"
							:key="device.id"
							:device="device"
						/>
					</el-scrollbar>
				</el-tab-pane>
			</el-tabs>

			<template #form>
				<template v-if="showDrawer">
					<view-error>
						<template #icon>
							<icon icon="mdi:devices" />
						</template>
						<template #message>
							{{ t('devicesModule.messages.misc.requestError') }}
						</template>

						<suspense>
							<router-view
								:key="`${route.path}-${device?.id}`"
								v-slot="{ Component }"
							>
								<component
									:is="Component"
									v-model:remote-form-changed="remoteFormChanged"
									:device="device"
								/>
							</router-view>
						</suspense>
					</view-error>
				</template>
			</template>
		</edit-drawer-layout>
	</div>

	<router-view
		v-else
		:key="`${route.path}-${device?.id}`"
		v-slot="{ Component }"
	>
		<component
			:is="Component"
			:device="device"
		/>
	</router-view>
</template>

<script setup lang="ts">
import { computed, onBeforeMount, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useMeta } from 'vue-meta';
import { type RouteLocationRaw, type RouteLocationResolvedGeneric, useRoute, useRouter } from 'vue-router';

import {
	ElButton,
	ElCard,
	ElDropdown,
	ElDropdownItem,
	ElDropdownMenu,
	ElMessageBox,
	ElScrollbar,
	ElSpace,
	ElTabPane,
	ElTable,
	ElTableColumn,
	ElTabs,
	ElTag,
	ElTooltip,
	useNamespace,
} from 'element-plus';

import { Icon } from '@iconify/vue';

import {
	type AppBarAction,
	AppBreadcrumbs,
	EditDrawerLayout,
	StateView,
	StatusTag,
	ViewError,
	ViewHeader,
	provideEditDrawer,
	useFlashMessage,
	useUuid,
} from '../../../common';
import type { DevicesModuleChannelCategory } from '../../../openapi.constants';
import {
	ChannelDetail,
	DeviceDetail,
	DeviceLiveState,
	DeviceLogs,
	DeviceProperties,
	DeviceRecentActivity,
	DeviceUsage,
} from '../components/components';
import {
	useChannels,
	useChannelsActions,
	useChannelsPropertiesActions,
	useDevice,
	useDeviceCategorySections,
	useDeviceControls,
	useDeviceLogs,
	useDeviceSpecification,
	useDeviceValidation,
	useDevicesPlugins,
	useDiscardGuard,
} from '../composables/composables';
import { RouteNames } from '../devices.constants';
import { DevicesApiException } from '../devices.exceptions';
import { deviceChannelsSpecificationOrder } from '../devices.mapping';
import { isManagedDisplay } from '../managed-display';
import type { IChannelProperty } from '../store/channels.properties.store.types';
import type { IChannel } from '../store/channels.store.types';
import type { IDevice } from '../store/devices.store.types';

import type { IViewDeviceProps } from './view-device.types';

defineOptions({
	name: 'ViewDevice',
});

const props = defineProps<IViewDeviceProps>();

const route = useRoute();
const router = useRouter();
const { t } = useI18n();
const { meta } = useMeta({});
const flashMessage = useFlashMessage();

const ns = useNamespace('view-device');

const { validate: validateUuid } = useUuid();

const deviceId = computed(() => props.id);

const { device, isLoading, fetchDevice } = useDevice({ id: deviceId });
const { getElement: getDevicePluginElement } = useDevicesPlugins();
const managed = computed(() => isManagedDisplay(device.value));
const categorySections = useDeviceCategorySections(device);
// Where a category section's module shows the device as well: a camera on the Cameras page
const sectionLinks = computed(() =>
	categorySections.value.flatMap(({ link }) => {
		const to = device.value && link ? link.to(device.value) : null;

		return link && to ? [{ label: t(link.label), icon: link.icon, to }] : [];
	})
);
const deviceDetailTabs = computed(() =>
	device.value
		? (getDevicePluginElement(device.value.type)?.components?.deviceDetailTabs ?? []).filter((tab) => !tab.visible || tab.visible(device.value!))
		: []
);
const { issues: validationIssues, fetchValidation } = useDeviceValidation({ id: deviceId });

// Single shared logs composable — used for both the alert badge and the device-logs component
const sharedDeviceLogs = useDeviceLogs({
	deviceId: computed(() => props.id),
});
const { alertCount, hasAlerts, fetchLogs } = sharedDeviceLogs;

// Track if device was previously loaded to detect deletion
const wasDeviceLoaded = ref<boolean>(false);
const notFound = ref<boolean>(false);
const { canAddAnotherChannel } = useDeviceSpecification({ id: deviceId });
const { channels, fetchChannels } = useChannels({ deviceId });
const { controls, fetchControls } = useDeviceControls({ deviceId });
const channelsActions = useChannelsActions();
const channelsPropertiesActions = useChannelsPropertiesActions();

if (!validateUuid(props.id)) {
	notFound.value = true;
}

const mounted = ref<boolean>(false);

const showDrawer = ref<boolean>(false);

const remoteFormChanged = ref<boolean>(false);

// Tabs state
const availableTabs = computed(() => ['overview', 'channels', 'properties', 'logs', ...deviceDetailTabs.value.map((tab) => `plugin:${tab.id}`)]);
const activeTab = computed<string>({
	// The validation tab is gone (its issues head the overview): an old link to it lands there
	get: () => (typeof route.query?.tab === 'string' && availableTabs.value.includes(route.query.tab) ? route.query.tab : 'overview'),
	set: (tab) => {
		void router.replace({ query: { ...route.query, tab: tab === 'overview' ? undefined : tab } });
	},
});
const logsLive = ref<boolean>(false);

// Stop live polling when leaving the logs tab
watch(activeTab, (tab) => {
	if (tab !== 'logs' && logsLive.value) {
		logsLive.value = false;
		sharedDeviceLogs.live.value = false;
	}
});

const isDeviceRoute = computed<boolean>((): boolean => {
	return route.name === RouteNames.DEVICE;
});

// Template 4: forms open next to this page from tablet portrait up, as their own page on phone. After what its
// getter reads: the provider reads it at once
const { inDrawer } = provideEditDrawer((): boolean => !isDeviceRoute.value);
const { confirmDiscard } = useDiscardGuard();

const channelsSortOrder = computed<DevicesModuleChannelCategory[]>((): DevicesModuleChannelCategory[] => {
	if (!device.value) {
		return [];
	}

	return deviceChannelsSpecificationOrder[device.value.category] ?? [];
});

const sortedChannels = computed<IChannel[]>((): IChannel[] => {
	return channels.value
		.slice() // clone array before sorting to avoid side effects
		.sort((a, b) => {
			const indexA = channelsSortOrder.value.indexOf(a.category);
			const indexB = channelsSortOrder.value.indexOf(b.category);

			// Sort by category order first
			if (indexA !== indexB) {
				// -1 if not found to push to end
				return (indexA === -1 ? Number.MAX_SAFE_INTEGER : indexA) - (indexB === -1 ? Number.MAX_SAFE_INTEGER : indexB);
			}

			// Same category → sort by name
			return a.name.localeCompare(b.name);
		});
});

const breadcrumbs = computed<{ label: string; route: RouteLocationResolvedGeneric }[]>(
	(): { label: string; route: RouteLocationResolvedGeneric }[] => {
		return [
			{
				label: t('devicesModule.breadcrumbs.devices.list'),
				route: router.resolve({ name: RouteNames.DEVICES }),
			},
			{
				label: t('devicesModule.breadcrumbs.devices.detail', { device: device.value?.name }),
				route: router.resolve({ name: RouteNames.DEVICE, params: { id: props.id } }),
			},
		];
	}
);

// Next to a docked form the page stays usable: replacing a changed form asks first, as closing it does
const canReplaceOpenForm = async (to?: RouteLocationRaw): Promise<boolean> => {
	// The form asked for is the one already open: nothing to replace, so nothing to ask
	if (to !== undefined && router.resolve(to).path === route.path) {
		return false;
	}

	if (!showDrawer.value || !remoteFormChanged.value) {
		return true;
	}

	return confirmDiscard();
};

const onCloseDrawer = (done?: () => void): void => {
	if (remoteFormChanged.value) {
		ElMessageBox.confirm(t('devicesModule.texts.misc.confirmDiscard'), t('devicesModule.headings.misc.discard'), {
			confirmButtonText: t('devicesModule.buttons.yes.title'),
			cancelButtonText: t('devicesModule.buttons.no.title'),
			type: 'warning',
		})
			.then((): void => {
				if (inDrawer.value) {
					router.replace({
						name: RouteNames.DEVICE,
						params: {
							id: props.id,
						},
					});
				} else {
					router.push({
						name: RouteNames.DEVICE,
						params: {
							id: props.id,
						},
					});
				}

				done?.();
			})
			.catch((): void => {
				// Just ignore it
			});
	} else {
		if (inDrawer.value) {
			router.replace({
				name: RouteNames.DEVICE,
				params: {
					id: props.id,
				},
			});
		} else {
			router.push({
				name: RouteNames.DEVICE,
				params: {
					id: props.id,
				},
			});
		}

		done?.();
	}
};

const onSectionLink = async (to: RouteLocationRaw): Promise<void> => {
	if (await canReplaceOpenForm(to)) {
		void router.push(to);
	}
};

const onDeviceEdit = async (): Promise<void> => {
	if (!(await canReplaceOpenForm({ name: RouteNames.DEVICE_EDIT, params: { id: props.id } }))) {
		return;
	}

	if (inDrawer.value) {
		router.replace({
			name: RouteNames.DEVICE_EDIT,
			params: {
				id: props.id,
			},
		});
	} else {
		router.push({
			name: RouteNames.DEVICE_EDIT,
			params: {
				id: props.id,
			},
		});
	}
};

const onDeviceControl = async (): Promise<void> => {
	if (!(await canReplaceOpenForm({ name: RouteNames.DEVICE_CONTROL, params: { id: props.id } }))) {
		return;
	}

	if (inDrawer.value) {
		router.replace({
			name: RouteNames.DEVICE_CONTROL,
			params: {
				id: props.id,
			},
		});
	} else {
		router.push({
			name: RouteNames.DEVICE_CONTROL,
			params: {
				id: props.id,
			},
		});
	}
};

const onChannelAdd = async (): Promise<void> => {
	if (!(await canReplaceOpenForm({ name: RouteNames.DEVICE_ADD_CHANNEL, params: { id: props.id } }))) {
		return;
	}

	if (inDrawer.value) {
		router.replace({
			name: RouteNames.DEVICE_ADD_CHANNEL,
			params: {
				id: props.id,
			},
		});
	} else {
		router.push({
			name: RouteNames.DEVICE_ADD_CHANNEL,
			params: {
				id: props.id,
			},
		});
	}
};

const onChannelEdit = async (id: IChannel['id']): Promise<void> => {
	if (!(await canReplaceOpenForm({ name: RouteNames.DEVICE_EDIT_CHANNEL, params: { id: props.id, channelId: id } }))) {
		return;
	}

	if (inDrawer.value) {
		router.replace({
			name: RouteNames.DEVICE_EDIT_CHANNEL,
			params: {
				id: props.id,
				channelId: id,
			},
		});
	} else {
		router.push({
			name: RouteNames.DEVICE_EDIT_CHANNEL,
			params: {
				id: props.id,
				channelId: id,
			},
		});
	}
};

const onChannelRemove = (id: IChannel['id']): void => {
	channelsActions.remove(id);
};

const onPropertyAdd = async (channelId: IChannel['id']): Promise<void> => {
	if (!(await canReplaceOpenForm({ name: RouteNames.DEVICE_CHANNEL_ADD_PROPERTY, params: { id: props.id, channelId: channelId } }))) {
		return;
	}

	if (inDrawer.value) {
		router.replace({
			name: RouteNames.DEVICE_CHANNEL_ADD_PROPERTY,
			params: {
				id: props.id,
				channelId: channelId,
			},
		});
	} else {
		router.push({
			name: RouteNames.DEVICE_CHANNEL_ADD_PROPERTY,
			params: {
				id: props.id,
				channelId: channelId,
			},
		});
	}
};

const onPropertyEdit = async (channelId: IChannel['id'], id: IChannelProperty['id']): Promise<void> => {
	if (
		!(await canReplaceOpenForm({ name: RouteNames.DEVICE_CHANNEL_EDIT_PROPERTY, params: { id: props.id, channelId: channelId, propertyId: id } }))
	) {
		return;
	}

	if (inDrawer.value) {
		router.replace({
			name: RouteNames.DEVICE_CHANNEL_EDIT_PROPERTY,
			params: {
				id: props.id,
				channelId: channelId,
				propertyId: id,
			},
		});
	} else {
		router.push({
			name: RouteNames.DEVICE_CHANNEL_EDIT_PROPERTY,
			params: {
				id: props.id,
				channelId: channelId,
				propertyId: id,
			},
		});
	}
};

const onPropertyRemove = (_channelId: IChannel['id'], id: IChannelProperty['id']): void => {
	channelsPropertiesActions.remove(id);
};

// The phone app bar has room for two actions (spec section 4) and hides the header slot: Edit, and a more menu that
// keeps Add channel and Control reachable on phone
const phoneActions = computed<AppBarAction[]>((): AppBarAction[] =>
	managed.value
		? sectionLinks.value.map(({ icon, label, to }) => ({ icon, label, handler: () => void onSectionLink(to) }))
		: [
				{ icon: 'mdi:pencil-outline', label: t('devicesModule.buttons.edit.title'), handler: onDeviceEdit },
				{
					icon: 'mdi:dots-horizontal',
					label: t('devicesModule.buttons.more.title'),
					menu: [
						...sectionLinks.value.map(({ icon, label, to }) => ({ icon, label, handler: () => void onSectionLink(to) })),
						...(isDeviceRoute.value && canAddAnotherChannel.value
							? [{ icon: 'mdi:plus', label: t('devicesModule.buttons.addChannel.title'), handler: () => void onChannelAdd() }]
							: []),
						{ icon: 'mdi:tune-variant', label: t('devicesModule.buttons.control.title'), handler: () => void onDeviceControl() },
					],
				},
			]
);

// The header's more menu
const onHeaderCommand = (command: 'add-channel' | 'control'): void => {
	if (command === 'add-channel') {
		void onChannelAdd();
	} else {
		void onDeviceControl();
	}
};

const onClose = async (): Promise<void> => {
	if (!(await canReplaceOpenForm({ name: RouteNames.DEVICES }))) {
		return;
	}

	if (inDrawer.value) {
		router.replace({
			name: RouteNames.DEVICES,
		});
	} else {
		router.push({
			name: RouteNames.DEVICES,
		});
	}
};

let loadGeneration = 0;

const loadDevice = (): void => {
	const generation = ++loadGeneration;
	notFound.value = false;
	wasDeviceLoaded.value = false;

	fetchDevice()
		.then((): void => {
			if (generation !== loadGeneration) {
				return;
			}

			if (!isLoading.value && device.value === null && !wasDeviceLoaded.value) {
				notFound.value = true;
				return;
			}
			// Mark as loaded if device was successfully fetched
			if (device.value !== null) {
				wasDeviceLoaded.value = true;
			}

			fetchChannels().catch((): void => {
				flashMessage.error(t('devicesModule.messages.channels.notLoadedForDevice'));
			});

			// Fetch validation data for this device
			fetchValidation().catch((): void => {
				// Silently ignore validation fetch errors - validation is non-critical
			});

			// Fetch device controls
			fetchControls().catch((): void => {
				// Silently ignore controls fetch errors - controls are optional
			});

			// Fetch device logs for alert badge
			fetchLogs().catch((): void => {
				// Silently ignore logs fetch errors - alerts badge is non-critical
			});
		})
		.catch((error: unknown): void => {
			if (generation !== loadGeneration) {
				return;
			}

			if (error instanceof DevicesApiException && error.code === 404) {
				notFound.value = true;
			} else {
				flashMessage.error(t('devicesModule.messages.devices.notLoaded'));
				notFound.value = true;
			}
		});
};

onBeforeMount((): void => {
	showDrawer.value =
		route.matched.find(
			(matched) =>
				matched.name === RouteNames.DEVICE_EDIT ||
				matched.name === RouteNames.DEVICE_CONTROL ||
				matched.name === RouteNames.DEVICE_ADD_CHANNEL ||
				matched.name === RouteNames.DEVICE_EDIT_CHANNEL ||
				matched.name === RouteNames.DEVICE_CHANNEL_ADD_PROPERTY ||
				matched.name === RouteNames.DEVICE_CHANNEL_EDIT_PROPERTY
		) !== undefined;
});

watch(
	deviceId,
	(): void => {
		loadDevice();
	},
	{ immediate: true }
);

onMounted((): void => {
	mounted.value = true;
});

watch(
	(): string => route.path,
	(): void => {
		// Another route means another form (the outlet is keyed by it): its changes start from zero. A navigation
		// that does not happen leaves the open form, and what it says about its changes, as it was
		remoteFormChanged.value = false;

		showDrawer.value =
			route.matched.find(
				(matched) =>
					matched.name === RouteNames.DEVICE_EDIT ||
					matched.name === RouteNames.DEVICE_CONTROL ||
					matched.name === RouteNames.DEVICE_ADD_CHANNEL ||
					matched.name === RouteNames.DEVICE_EDIT_CHANNEL ||
					matched.name === RouteNames.DEVICE_CHANNEL_ADD_PROPERTY ||
					matched.name === RouteNames.DEVICE_CHANNEL_EDIT_PROPERTY
			) !== undefined;
	}
);

watch(
	(): boolean => isLoading.value,
	(val: boolean): void => {
		if (!val && device.value === null && !wasDeviceLoaded.value) {
			notFound.value = true;
		}
	}
);

watch(
	(): IDevice | null => device.value,
	(val: IDevice | null): void => {
		if (val !== null) {
			wasDeviceLoaded.value = true;
			meta.title = t('devicesModule.meta.devices.detail.title', { device: device.value?.name });
		} else if (wasDeviceLoaded.value && !isLoading.value) {
			// Device was previously loaded but is now null - it was deleted
			flashMessage.warning(t('devicesModule.messages.devices.deletedWhileEditing'), { duration: 0 });
			// Redirect to devices list
			if (inDrawer.value) {
				router.replace({ name: RouteNames.DEVICES });
			} else {
				router.push({ name: RouteNames.DEVICES });
			}
		} else if (!isLoading.value && val === null && !wasDeviceLoaded.value) {
			notFound.value = true;
		}
	}
);

watch(
	(): string => route.path,
	(): void => {
		if (route.matched.find((matched) => matched.name === RouteNames.DEVICE_ADD_CHANNEL) !== undefined && !canAddAnotherChannel) {
			flashMessage.info(t('devicesModule.messages.channels.noMoreAllowed'));

			if (inDrawer.value) {
				router.replace({
					name: RouteNames.DEVICE,
					params: {
						id: props.id,
					},
				});
			} else {
				router.push({
					name: RouteNames.DEVICE,
					params: {
						id: props.id,
					},
				});
			}
		}
	}
);
</script>

<style rel="stylesheet/scss" lang="scss" scoped>
@use 'view-device.scss';
</style>
