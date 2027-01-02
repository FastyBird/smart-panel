<template>
	<view-header
		:title="t('devicesModule.headings.devices.edit')"
		:subtitle="[device?.name, plugin?.name].filter(Boolean).join(' · ')"
		icon="mdi:pencil-outline"
		left="close"
		:primary="{ label: t('devicesModule.buttons.save.title'), handler: onSubmit }"
		@back="() => (remoteFormChanged ? onDiscard() : onClose())"
	/>

	<app-breadcrumbs :items="breadcrumbs" />

	<div
		v-loading="isLoading || device === null"
		:element-loading-text="t('devicesModule.texts.devices.loadingDevice')"
		class="flex flex-col overflow-hidden h-full"
	>
		<el-scrollbar
			v-if="device !== null && !managed"
			class="form-body grow-1 p-3 tp:p-6"
		>
			<component
				:is="element?.components?.deviceEditForm"
				v-if="typeof element?.components?.deviceEditForm !== 'undefined'"
				v-model:remote-form-submit="remoteFormSubmit"
				v-model:remote-form-result="remoteFormResult"
				v-model:remote-form-reset="remoteFormReset"
				v-model:remote-form-changed="remoteFormChanged"
				:device="device"
			/>

			<device-edit-form
				v-else
				v-model:remote-form-submit="remoteFormSubmit"
				v-model:remote-form-result="remoteFormResult"
				v-model:remote-form-reset="remoteFormReset"
				v-model:remote-form-changed="remoteFormChanged"
				:device="device"
			/>
		</el-scrollbar>

		<!-- Wherever the phone app bar is not there to carry Save: in a drawer, and on a page kept open past 720 px.
		     Hidden rather than removed, so a plugin's teleported Next button keeps its target through a resize -->
		<form-footer
			v-show="inDrawer || !isPhone"
			:dirty="remoteFormChanged"
			:saving="remoteFormResult === FormResult.WORKING"
			@discard="onDiscard"
			@close="onClose"
		>
			<!-- Plugin add forms with several steps teleport their own primary button (Next) here -->
			<template #primary>
				<div
					:id="SUBMIT_FORM_SM"
					class="order-2 inline-block [&>*:first-child:not(:only-child)]:hidden"
				>
					<el-button
						:loading="remoteFormResult === FormResult.WORKING"
						:disabled="isLoading || remoteFormResult !== FormResult.NONE || !remoteFormChanged"
						type="primary"
						@click="onSubmit"
					>
						<template
							v-if="remoteFormResult === FormResult.OK || remoteFormResult === FormResult.ERROR"
							#icon
						>
							<icon
								v-if="remoteFormResult === FormResult.OK"
								icon="mdi:check-circle-outline"
							/>
							<icon
								v-else-if="remoteFormResult === FormResult.ERROR"
								icon="mdi:close-circle-outline"
							/>
						</template>
						{{ t('devicesModule.buttons.save.title') }}
					</el-button>
				</div>
			</template>
		</form-footer>
	</div>
</template>

<script setup lang="ts">
import { computed, onBeforeMount, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useMeta } from 'vue-meta';
import { type RouteLocationResolvedGeneric, useRoute, useRouter } from 'vue-router';

import { ElButton, ElMessageBox, ElScrollbar, vLoading } from 'element-plus';

import { Icon } from '@iconify/vue';

import {
	AppBreadcrumbs,
	FormFooter,
	type IPlugin,
	type IPluginElement,
	SUBMIT_FORM_SM,
	ViewHeader,
	useEditDrawer,
	useFlashMessage,
	useSizeClass,
	useUuid,
} from '../../../common';
import { DeviceEditForm } from '../components/components';
import { useDevice, useDevicesPlugins } from '../composables/composables';
import { useManagedDisplayRedirect } from '../composables/useManagedDisplayRedirect';
import { FormResult, type FormResultType, RouteNames } from '../devices.constants';
import { DevicesApiException, DevicesException } from '../devices.exceptions';
import type { IDevicePluginsComponents, IDevicePluginsSchemas } from '../devices.types';
import type { IDevice } from '../store/devices.store.types';

import type { IViewDeviceEditProps } from './view-device-edit.types';

defineOptions({
	name: 'ViewDeviceEdit',
});

const props = defineProps<IViewDeviceEditProps>();

const emit = defineEmits<{
	(e: 'update:remote-form-changed', formChanged: boolean): void;
}>();

const route = useRoute();
const router = useRouter();
const { t } = useI18n();
const { meta } = useMeta({});
const flashMessage = useFlashMessage();

const { validate: validateUuid } = useUuid();

// Template 4: the form sits in a drawer from tablet portrait up and is its own page on phone
const { inDrawer } = useEditDrawer();
const { isPhone } = useSizeClass();

const { device, isLoading, fetchDevice } = useDevice({ id: props.id });
const managed = useManagedDisplayRedirect(() => device.value);

// Track if device was previously loaded to detect deletion
const wasDeviceLoaded = ref<boolean>(false);

if (!validateUuid(props.id)) {
	throw new Error('Device identifier is not valid');
}

const { plugins } = useDevicesPlugins();

const remoteFormSubmit = ref<boolean>(false);
const remoteFormResult = ref<FormResultType>(FormResult.NONE);
const remoteFormReset = ref<boolean>(false);
const remoteFormChanged = ref<boolean>(false);

const isDetailRoute = computed<boolean>(
	(): boolean =>
		route.matched.find((matched) => {
			return matched.name === RouteNames.DEVICE;
		}) !== undefined
);

const plugin = computed<IPlugin<IDevicePluginsComponents, IDevicePluginsSchemas> | undefined>(() => {
	return plugins.value.find((plugin) => (plugin.elements ?? []).some((element) => element.type === device.value?.type));
});

const element = computed<IPluginElement<IDevicePluginsComponents, IDevicePluginsSchemas> | undefined>(() => {
	return (plugin.value?.elements ?? []).find((element) => element.type === device.value?.type);
});

const breadcrumbs = computed<{ label: string; route: RouteLocationResolvedGeneric }[]>(
	(): { label: string; route: RouteLocationResolvedGeneric }[] => {
		const items = [
			{
				label: t('devicesModule.breadcrumbs.devices.list'),
				route: router.resolve({ name: RouteNames.DEVICES }),
			},
		];

		if (isDetailRoute.value) {
			items.push({
				label: t('devicesModule.breadcrumbs.devices.detail', { device: device.value?.name }),
				route: router.resolve({ name: RouteNames.DEVICE, params: { id: props.id } }),
			});
			items.push({
				label: t('devicesModule.breadcrumbs.devices.edit', { device: device.value?.name }),
				route: router.resolve({ name: RouteNames.DEVICE_EDIT, params: { id: props.id } }),
			});
		} else {
			items.push({
				label: t('devicesModule.breadcrumbs.devices.edit', { device: device.value?.name }),
				route: router.resolve({ name: RouteNames.DEVICES_EDIT, params: { id: props.id } }),
			});
		}

		return items;
	}
);

const onDiscard = (): void => {
	ElMessageBox.confirm(t('devicesModule.texts.misc.confirmDiscard'), t('devicesModule.headings.misc.discard'), {
		confirmButtonText: t('devicesModule.buttons.yes.title'),
		cancelButtonText: t('devicesModule.buttons.no.title'),
		type: 'warning',
	})
		.then((): void => {
			if (isDetailRoute.value) {
				if (inDrawer.value) {
					router.replace({ name: RouteNames.DEVICE, params: { id: props.id } });
				} else {
					router.push({ name: RouteNames.DEVICE, params: { id: props.id } });
				}
			} else {
				if (inDrawer.value) {
					router.replace({ name: RouteNames.DEVICES });
				} else {
					router.push({ name: RouteNames.DEVICES });
				}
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
	if (isDetailRoute.value) {
		if (inDrawer.value) {
			router.replace({ name: RouteNames.DEVICE, params: { id: props.id } });
		} else {
			router.push({ name: RouteNames.DEVICE, params: { id: props.id } });
		}
	} else {
		if (inDrawer.value) {
			router.replace({ name: RouteNames.DEVICES });
		} else {
			router.push({ name: RouteNames.DEVICES });
		}
	}
};

onBeforeMount(async (): Promise<void> => {
	fetchDevice()
		.then((): void => {
			if (!isLoading.value && device.value === null && !wasDeviceLoaded.value) {
				throw new DevicesException('Device not found');
			}
			// Mark as loaded if device was successfully fetched
			if (device.value !== null) {
				wasDeviceLoaded.value = true;
			}
		})
		.catch((error: unknown): void => {
			const err = error as Error;

			if (err instanceof DevicesApiException && err.code === 404) {
				throw new DevicesException('Device not found');
			} else {
				throw new DevicesException('Something went wrong', err);
			}
		});
});

onMounted((): void => {
	emit('update:remote-form-changed', remoteFormChanged.value);
});

watch(
	(): FormResultType => remoteFormResult.value,
	(val: FormResultType): void => {
		if (val === FormResult.OK) {
			if (isDetailRoute.value) {
				if (inDrawer.value) {
					router.replace({ name: RouteNames.DEVICE, params: { id: props.id } });
				} else {
					router.push({ name: RouteNames.DEVICE, params: { id: props.id } });
				}
			} else {
				if (inDrawer.value) {
					router.replace({ name: RouteNames.DEVICES });
				} else {
					router.push({ name: RouteNames.DEVICES });
				}
			}
		}
	}
);

watch(
	(): boolean => isLoading.value,
	(val: boolean): void => {
		// Only throw error if device was never loaded (initial load failed)
		if (!val && device.value === null && !wasDeviceLoaded.value) {
			throw new DevicesException('Device not found');
		}
	}
);

watch(
	(): IDevice | null => device.value,
	(val: IDevice | null): void => {
		if (val !== null) {
			wasDeviceLoaded.value = true;
			meta.title = t('devicesModule.meta.devices.edit.title', { device: device.value?.name });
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
			// Device was never loaded - initial load failed
			throw new DevicesException('Device not found');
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
