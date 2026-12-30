<template>
	<space-assignments-card
		id="devices"
		:title="t('spacesModule.detail.devices.title')"
		:items="items"
		:empty-text="t('spacesModule.detail.devices.empty')"
		:add-label="t('spacesModule.detail.devices.add')"
		:reassign-label="t('spacesModule.detail.devices.reassign')"
		:remove-label="t('spacesModule.detail.devices.remove')"
		:can-reassign="props.spaceType === SpaceType.ROOM"
		:loading="loading"
		@add="openAddDialog"
		@reassign="(id) => withDevice(id, onReassignDevice)"
		@remove="(id) => withDevice(id, onRemoveDevice)"
	/>

	<!-- Reassign Device Dialog -->
	<el-dialog
		v-model="showReassignDialog"
		:title="t('spacesModule.detail.devices.reassign')"
		width="400px"
	>
		<p class="mb-4">{{ t('spacesModule.detail.devices.selectRoom') }}</p>

		<el-select
			v-model="selectedTargetSpace"
			:placeholder="t('spacesModule.wizard.selectSpace')"
			clearable
			class="w-full"
		>
			<el-option
				v-for="space in roomSpaces"
				:key="space.id"
				:label="space.name"
				:value="space.id"
				:disabled="space.id === props.spaceId"
			/>
		</el-select>

		<template #footer>
			<el-button @click="showReassignDialog = false">
				{{ t('spacesModule.buttons.cancel.title') }}
			</el-button>
			<el-button
				type="primary"
				:loading="isReassigning"
				@click="confirmReassign"
			>
				{{ t('spacesModule.buttons.save.title') }}
			</el-button>
		</template>
	</el-dialog>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, toRef } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElButton, ElDialog, ElMessageBox, ElOption, ElSelect } from 'element-plus';

import { useFlashMessage } from '../../../common';
import { getDeviceCategoryIcon, useDevicesPlugins } from '../../../modules/devices/composables/composables';
import { RouteNames as DevicesRouteNames } from '../../../modules/devices/devices.constants';
import { isManagedDisplay } from '../../../modules/devices/managed-display';
import type { IDevice } from '../../../modules/devices/store/devices.store.types';
import { useSpaceDevices, useSpaces } from '../../../modules/spaces/composables';
import { SpaceType } from '../../../modules/spaces/spaces.constants';

import type { ISpaceAssignment } from './space-assignments-card.types';
import SpaceAssignmentsCard from './space-assignments-card.vue';
import type { ISpaceDevicesSectionProps } from './space-devices-section.types';

defineOptions({
	name: 'SpaceDevicesSection',
});

const props = defineProps<ISpaceDevicesSectionProps>();

const emit = defineEmits<{
	(e: 'open-add-dialog'): void;
}>();

const { t } = useI18n();
const flashMessage = useFlashMessage();

const { roomSpaces } = useSpaces();
const { getByType } = useDevicesPlugins();

const spaceIdRef = toRef(props, 'spaceId');
const spaceTypeRef = toRef(props, 'spaceType');

const { devices, loading, firstLoadFinished, fetchDevices, removeDevice, reassignDevice } = useSpaceDevices(spaceIdRef, spaceTypeRef);

const showReassignDialog = ref(false);
const selectedDevice = ref<IDevice | null>(null);
const selectedTargetSpace = ref<string | null>(null);
const isReassigning = ref(false);

// Where the device comes from; a device that is offline says so instead
const items = computed<ISpaceAssignment[]>((): ISpaceAssignment[] =>
	devices.value
		.filter((device) => !isManagedDisplay(device))
		.map((device) => ({
			id: device.id,
			name: device.name,
			icon: getDeviceCategoryIcon(device.category),
			meta: device.status.online ? (getByType(device.type)?.name ?? device.type) : t('devicesModule.states.offline'),
			warn: !device.status.online,
			route: { name: DevicesRouteNames.DEVICE, params: { id: device.id } },
		}))
);

const withDevice = (id: IDevice['id'], action: (device: IDevice) => void): void => {
	const device = devices.value.find((row) => row.id === id);

	if (device) {
		action(device);
	}
};

const openAddDialog = (): void => {
	// Emit event to parent to open dialog
	emit('open-add-dialog');
};

const onReassignDevice = (device: IDevice): void => {
	selectedDevice.value = device;
	selectedTargetSpace.value = null;
	showReassignDialog.value = true;
};

const confirmReassign = async (): Promise<void> => {
	if (!selectedDevice.value) return;

	isReassigning.value = true;

	try {
		await reassignDevice(selectedDevice.value.id, selectedTargetSpace.value);
		showReassignDialog.value = false;
		flashMessage.success(t('spacesModule.messages.edited', { space: selectedDevice.value.name }));
	} catch {
		flashMessage.error(t('spacesModule.messages.saveError'));
	} finally {
		isReassigning.value = false;
	}
};

const onRemoveDevice = (device: IDevice): void => {
	ElMessageBox.confirm(t('spacesModule.detail.devices.confirmRemove', { name: device.name }), t('spacesModule.detail.devices.removeHeading'), {
		confirmButtonText: t('spacesModule.buttons.yes.title'),
		cancelButtonText: t('spacesModule.buttons.no.title'),
		type: 'warning',
	})
		.then(async (): Promise<void> => {
			try {
				await removeDevice(device.id);
				flashMessage.success(t('spacesModule.detail.devices.removed', { name: device.name }));
			} catch {
				flashMessage.error(t('spacesModule.messages.saveError'));
			}
		})
		.catch((): void => {
			flashMessage.info(t('spacesModule.detail.devices.removeCanceled'));
		});
};

onMounted(async () => {
	// Only fetch if devices haven't been loaded yet
	if (!firstLoadFinished.value) {
		await fetchDevices();
	}
});

// Expose methods for parent component
defineExpose({
	openAddDialog,
	fetchDevices,
});
</script>
