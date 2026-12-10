<template>
	<app-breadcrumbs
		v-if="!isWizardRoute"
		:items="breadcrumbs"
	/>

	<view-header
		v-if="(isDevicesListRoute || inDrawer) && !isWizardRoute"
		:title="t('devicesModule.headings.devices.list')"
		:subtitle="t('devicesModule.subHeadings.devices.list')"
		icon="mdi:devices"
		:actions="[
			{ icon: 'mdi:magnify', label: t('devicesModule.fields.devices.search.placeholder'), handler: onSearch },
			{ icon: 'mdi:plus', label: t('devicesModule.buttons.manual.title'), handler: onDeviceCreate },
		]"
	>
		<template #actions>
			<!-- One primary, rightmost: Wizard · Add device · ⋯ (spec section 4) -->
			<div class="flex items-center gap-2">
				<el-button
					v-if="enabledWizardOptions.length > 0"
					data-test-id="devices-wizard"
					@click="onWizard"
				>
					<template #icon>
						<icon icon="mdi:wizard-hat" />
					</template>

					{{ t('devicesModule.buttons.wizard.title') }}
				</el-button>
				<el-button
					type="primary"
					class="ml-0!"
					data-test-id="devices-add"
					@click="onDeviceCreate"
				>
					<template #icon>
						<icon icon="mdi:plus" />
					</template>

					{{ t('devicesModule.buttons.manual.title') }}
				</el-button>

				<el-tooltip
					:content="t('devicesModule.buttons.more.title')"
					placement="top"
				>
					<el-dropdown
						trigger="click"
						placement="bottom-end"
						@command="onHeaderCommand"
					>
						<el-button
							:aria-label="t('devicesModule.buttons.more.title')"
							class="ml-0!"
							data-test-id="devices-more"
						>
							<template #icon>
								<icon icon="mdi:dots-horizontal" />
							</template>
						</el-button>

						<template #dropdown>
							<el-dropdown-menu>
								<el-dropdown-item
									command="channels"
									data-test-id="devices-more-channels"
								>
									<template #icon>
										<icon icon="mdi:chip" />
									</template>
									{{ t('devicesModule.headings.channels.list') }}
								</el-dropdown-item>
								<el-dropdown-item
									command="refresh"
									data-test-id="devices-more-refresh"
								>
									<template #icon>
										<icon icon="mdi:refresh" />
									</template>
									{{ t('devicesModule.buttons.refresh.title') }}
								</el-dropdown-item>
							</el-dropdown-menu>
						</template>
					</el-dropdown>
				</el-tooltip>
			</div>
		</template>
	</view-header>

	<!--
		The wizards, for viewports below `md`. `ViewHeader` — which carries them on larger screens — is
		gated on `isMDDevice` and renders nothing here, and the app bar's single teleported right-hand
		slot is already the Add button: mounting a second button into it hides the first. Without this
		row there is no way to reach either kind of wizard on a small screen short of typing its URL.
	-->
	<div
		v-if="!isMDDevice && isDevicesListRoute && !isWizardRoute && enabledWizardOptions.length > 0"
		class="flex gap-2 px-3 pt-3"
	>
		<el-button
			v-if="enabledWizardOptions.length > 0"
			class="flex-1"
			data-test-id="wizard-small"
			@click="onWizard"
		>
			<el-icon class="mr-1"><icon icon="mdi:wizard-hat" /></el-icon>
			{{ t('devicesModule.buttons.wizard.title') }}
		</el-button>
	</div>

	<div
		v-if="(isDevicesListRoute || inDrawer) && !isWizardRoute"
		class="page-pad grow-1 flex flex-col box-border overflow-hidden"
	>
		<edit-drawer-layout
			:open="showDrawer"
			:before-close="onCloseDrawer"
			@close="onCloseDrawer()"
		>
			<list-devices
				ref="list"
				v-model:filters="filters"
				v-model:sort-by="sortBy"
				v-model:sort-dir="sortDir"
				v-model:paginate-size="paginateSize"
				v-model:paginate-page="paginatePage"
				v-model:show-hidden="showHidden"
				:items="devicesPaginated"
				:all-items="devices"
				:total-rows="totalRows"
				:loading="areLoading"
				:filters-active="filtersActive"
				@detail="onDeviceDetail"
				@edit="onDeviceEdit"
				@remove="onDeviceRemove"
				@reset-filters="onResetFilters"
				@bulk-action="onBulkAction"
			/>

			<template #form>
				<view-error>
					<template #icon>
						<icon icon="mdi:devices" />
					</template>
					<template #message>
						{{ t('devicesModule.messages.misc.requestError') }}
					</template>

					<suspense>
						<router-view
							:key="props.id"
							v-slot="{ Component }"
						>
							<component
								:is="Component"
								v-model:remote-form-changed="remoteFormChanged"
							/>
						</router-view>
					</suspense>
				</view-error>
			</template>
		</edit-drawer-layout>
	</div>

	<!-- Wizard and Add device choose a wizard here, over the list -->
	<device-wizard-picker
		:visible="wizardPicker"
		@update:visible="onWizardPickerVisible"
		@choose="onWizardChoose"
	/>

	<!-- A plugin's own delete dialog, for devices that need a preparation step before they can be deleted -->
	<component
		:is="removeDialog.component"
		v-if="removeDialog"
		:key="removeDialog.device.id"
		:device="removeDialog.device"
		@removed="removeDialog = null"
		@close="removeDialog = null"
	/>

	<router-view
		v-if="isWizardRoute || (!isDevicesListRoute && !inDrawer)"
		:key="props.id"
		v-slot="{ Component }"
	>
		<component :is="Component" />
	</router-view>
</template>

<script setup lang="ts">
import { type Component as VueComponent, computed, onBeforeMount, onMounted, ref, shallowRef, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useMeta } from 'vue-meta';
import { type RouteLocationRaw, type RouteLocationResolvedGeneric, useRoute, useRouter } from 'vue-router';

import { ElButton, ElDropdown, ElDropdownItem, ElDropdownMenu, ElIcon, ElMessageBox, ElTooltip } from 'element-plus';

import { Icon } from '@iconify/vue';

import { AppBreadcrumbs, EditDrawerLayout, ViewError, ViewHeader, provideEditDrawer, useBreakpoints, useFlashMessage } from '../../../common';
import { DeviceWizardPicker, ListDevices } from '../components/components';
import { useDevicesActions, useDevicesDataSource, useDevicesPlugins, useDevicesValidation, useDiscardGuard } from '../composables/composables';
import { RouteNames } from '../devices.constants';
import { DevicesException } from '../devices.exceptions';
import type { IDevice } from '../store/devices.store.types';

import type { IViewDevicesProps } from './view-devices.types';

defineOptions({
	name: 'ViewDevices',
});

const props = defineProps<IViewDevicesProps>();

const route = useRoute();
const router = useRouter();
const { t } = useI18n();

useMeta({
	title: t('devicesModule.meta.devices.list.title'),
});

const { isMDDevice } = useBreakpoints();

const flashMessage = useFlashMessage();

const {
	fetchDevices,
	devices,
	devicesPaginated,
	totalRows,
	filters,
	filtersActive,
	sortBy,
	sortDir,
	paginateSize,
	paginatePage,
	areLoading,
	resetFilter,
	showHidden,
} = useDevicesDataSource();
const deviceActions = useDevicesActions();
const { fetchValidation } = useDevicesValidation();
const { wizardOptions, getElement } = useDevicesPlugins();
const enabledWizardOptions = computed(() => wizardOptions.value.filter((item) => !item.disabled));

const mounted = ref<boolean>(false);

const showDrawer = ref<boolean>(false);
const list = ref<InstanceType<typeof ListDevices> | null>(null);

const remoteFormChanged = ref<boolean>(false);

const isDevicesListRoute = computed<boolean>((): boolean => {
	return route.name === RouteNames.DEVICES;
});

// Template 4: forms open next to this page from tablet portrait up, as their own page on phone. After what its
// getter reads: the provider reads it at once
const { inDrawer } = provideEditDrawer((): boolean => !isDevicesListRoute.value);
const { confirmDiscard } = useDiscardGuard();

const isWizardRoute = computed<boolean>((): boolean => {
	return route.meta.devicesWizard === true || route.name === RouteNames.DEVICES_WIZARD;
});

// The wizard picker opens over the list, also from its own address (`/devices/wizard` leads here with `?wizard`)
const wizardPicker = ref<boolean>(false);

watch(
	(): unknown => route.query.wizard,
	(wizard): void => {
		if (wizard !== undefined && isDevicesListRoute.value) {
			wizardPicker.value = true;
		}
	},
	{ immediate: true }
);

const onWizardPickerVisible = (visible: boolean): void => {
	wizardPicker.value = visible;

	if (!visible && route.query.wizard !== undefined) {
		void router.replace({ name: RouteNames.DEVICES });
	}
};

const onWizardChoose = (to: RouteLocationRaw): void => {
	wizardPicker.value = false;

	if (route.query.wizard !== undefined) {
		void router.replace(to);
	} else {
		void router.push(to);
	}
};

const breadcrumbs = computed<{ label: string; route: RouteLocationResolvedGeneric }[]>(
	(): { label: string; route: RouteLocationResolvedGeneric }[] => {
		return [
			{
				label: t('devicesModule.breadcrumbs.devices.list'),
				route: router.resolve({ name: RouteNames.DEVICES }),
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
						name: RouteNames.DEVICES,
					});
				} else {
					router.push({
						name: RouteNames.DEVICES,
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
				name: RouteNames.DEVICES,
			});
		} else {
			router.push({
				name: RouteNames.DEVICES,
			});
		}

		done?.();
	}
};

const onDeviceDetail = async (id: IDevice['id']): Promise<void> => {
	if (!(await canReplaceOpenForm())) {
		return;
	}

	router.push({
		name: RouteNames.DEVICE,
		params: {
			id,
		},
	});
};

const onDeviceEdit = async (id: IDevice['id']): Promise<void> => {
	if (!(await canReplaceOpenForm({ name: RouteNames.DEVICES_EDIT, params: { id } }))) {
		return;
	}

	if (inDrawer.value) {
		router.replace({
			name: RouteNames.DEVICES_EDIT,
			params: {
				id,
			},
		});
	} else {
		router.push({
			name: RouteNames.DEVICES_EDIT,
			params: {
				id,
			},
		});
	}
};

const removeDialog = shallowRef<{ component: VueComponent; device: IDevice } | null>(null);

const onDeviceRemove = (id: IDevice['id']): void => {
	const device = devices.value.find((item) => item.id === id);
	const dialog = device ? getElement(device.type)?.components?.deviceRemoveDialog : undefined;

	if (device && dialog && (!dialog.applies || dialog.applies(device))) {
		removeDialog.value = { component: dialog.component, device };

		return;
	}

	deviceActions.remove(id);
};

const onBulkAction = (action: string, items: IDevice[]): void => {
	switch (action) {
		case 'delete':
			deviceActions.bulkRemove(items);
			break;
		case 'enable':
			deviceActions.bulkEnable(items);
			break;
		case 'disable':
			deviceActions.bulkDisable(items);
			break;
	}
};

const onResetFilters = (): void => {
	resetFilter();
};

const onDeviceCreate = async (): Promise<void> => {
	if (!(await canReplaceOpenForm({ name: RouteNames.DEVICES_ADD }))) {
		return;
	}

	if (inDrawer.value) {
		router.replace({
			name: RouteNames.DEVICES_ADD,
		});
	} else {
		router.push({
			name: RouteNames.DEVICES_ADD,
		});
	}
};

// The phone app bar's Search action
const onSearch = (): void => {
	list.value?.focusSearch();
};

const onWizard = async (): Promise<void> => {
	if (!(await canReplaceOpenForm())) {
		return;
	}

	wizardPicker.value = true;
};

// The header's more menu: the secondary actions next to Wizard and Add device
const onHeaderCommand = async (command: 'channels' | 'refresh'): Promise<void> => {
	if (command === 'channels') {
		// Leaving for the channels list destroys a docked form, so a changed one asks first
		if (!(await canReplaceOpenForm())) {
			return;
		}

		void router.push({ name: RouteNames.CHANNELS });
	} else {
		refreshList();

		// Also retries the spaces behind the Space quick filter, whose first load may have failed
		void list.value?.loadSpaces();
	}
};

const refreshList = (): void => {
	fetchDevices().catch((error: unknown): void => {
		const err = error as Error;

		throw new DevicesException('Something went wrong', err);
	});

	fetchValidation().catch((error: unknown): void => {
		// Validation fetch errors are non-critical, just log them
		console.warn('Failed to fetch device validation data:', error);
	});
};

onBeforeMount((): void => {
	if (!isWizardRoute.value) refreshList();
	showDrawer.value =
		route.matched.find((matched) => matched.name === RouteNames.DEVICES_ADD || matched.name === RouteNames.DEVICES_EDIT) !== undefined;
});
watch(isWizardRoute, (wizard, wasWizard) => {
	if (wasWizard && !wizard) refreshList();
});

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
			route.matched.find((matched) => matched.name === RouteNames.DEVICES_ADD || matched.name === RouteNames.DEVICES_EDIT) !== undefined;
	}
);

// Set while the toggle is being put back after a failed refresh, so the restoration does not read as
// a fresh request and send a second one.
let restoringShowHidden = false;

watch(
	(): boolean => showHidden.value,
	(value: boolean, previous: boolean): void => {
		if (restoringShowHidden) {
			restoringShowHidden = false;

			return;
		}

		fetchDevices().catch((): void => {
			// Only the request the toggle is still standing on gets to speak. A user who flips back before
			// this one fails has already had a newer request answer for the state on screen: restoring
			// `previous` here would be a no-op assignment Vue never notifies, leaving the guard below armed
			// for the next genuine flip — which would then skip its own fetch and show the visible-only
			// cache under an enabled toggle.
			if (showHidden.value !== value) {
				return;
			}

			// The store still holds whatever the previous filter fetched, so leaving the toggle where the
			// user put it would have the list claim to be showing hidden devices over a response that does
			// not contain them. Put it back and say so — throwing here only produced a rejected promise
			// nobody awaits, which reports the failure to no one.
			restoringShowHidden = true;
			showHidden.value = previous;

			flashMessage.error(t('devicesModule.messages.devices.hiddenNotLoaded'));
		});
	}
);
</script>
