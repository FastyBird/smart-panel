<template>
	<space-assignments-card
		id="displays"
		:title="t('spacesModule.detail.displays.title')"
		:items="items"
		:empty-text="t('spacesModule.detail.displays.empty')"
		:add-label="t('spacesModule.detail.displays.add')"
		:reassign-label="t('spacesModule.detail.displays.reassign')"
		:remove-label="t('spacesModule.detail.displays.remove')"
		:loading="loading"
		@add="openAddDialog"
		@reassign="(id) => withDisplay(id, onReassignDisplay)"
		@remove="(id) => withDisplay(id, onRemoveDisplay)"
	/>

	<!-- Reassign Display Dialog -->
	<el-dialog
		v-model="showReassignDialog"
		:title="t('spacesModule.detail.displays.reassign')"
		width="400px"
	>
		<p class="mb-4">{{ t('spacesModule.detail.displays.selectRoom') }}</p>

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
import { RouteNames as DisplaysRouteNames } from '../../../modules/displays/displays.constants';
import type { IDisplay } from '../../../modules/displays/store/displays.store.types';
import { useSpaceDisplays, useSpaces } from '../../../modules/spaces/composables';

import type { ISpaceAssignment } from './space-assignments-card.types';
import SpaceAssignmentsCard from './space-assignments-card.vue';
import type { ISpaceDisplaysSectionProps } from './space-displays-section.types';

defineOptions({
	name: 'SpaceDisplaysSection',
});

const props = defineProps<ISpaceDisplaysSectionProps>();

const emit = defineEmits<{
	(e: 'open-add-dialog'): void;
}>();

const { t } = useI18n();
const flashMessage = useFlashMessage();

const { roomSpaces } = useSpaces();

const spaceIdRef = toRef(props, 'spaceId');

const { displays, loading, fetchDisplays, removeDisplay, reassignDisplay } = useSpaceDisplays(spaceIdRef);

const showReassignDialog = ref(false);
const selectedDisplay = ref<IDisplay | null>(null);
const selectedTargetSpace = ref<string | null>(null);
const isReassigning = ref(false);

const items = computed<ISpaceAssignment[]>((): ISpaceAssignment[] =>
	displays.value.map((display) => ({
		id: display.id,
		name: display.name || display.macAddress,
		icon: 'mdi:monitor',
		meta: t(display.online ? 'devicesModule.states.online' : 'devicesModule.states.offline'),
		warn: !display.online,
		route: { name: DisplaysRouteNames.DISPLAY, params: { id: display.id } },
	}))
);

const withDisplay = (id: IDisplay['id'], action: (display: IDisplay) => void): void => {
	const display = displays.value.find((row) => row.id === id);

	if (display) {
		action(display);
	}
};

const openAddDialog = (): void => {
	// Emit event to parent to open dialog
	emit('open-add-dialog');
};

const onReassignDisplay = (display: IDisplay): void => {
	selectedDisplay.value = display;
	selectedTargetSpace.value = null;
	showReassignDialog.value = true;
};

const confirmReassign = async (): Promise<void> => {
	if (!selectedDisplay.value) return;

	isReassigning.value = true;

	try {
		await reassignDisplay(selectedDisplay.value.id, selectedTargetSpace.value);
		showReassignDialog.value = false;
		flashMessage.success(t('spacesModule.messages.edited', { space: selectedDisplay.value.name || selectedDisplay.value.macAddress }));
	} catch {
		flashMessage.error(t('spacesModule.messages.saveError'));
	} finally {
		isReassigning.value = false;
	}
};

const onRemoveDisplay = (display: IDisplay): void => {
	const displayName = display.name || display.macAddress;

	ElMessageBox.confirm(t('spacesModule.detail.displays.confirmRemove', { name: displayName }), t('spacesModule.detail.displays.removeHeading'), {
		confirmButtonText: t('spacesModule.buttons.yes.title'),
		cancelButtonText: t('spacesModule.buttons.no.title'),
		type: 'warning',
	})
		.then(async (): Promise<void> => {
			try {
				await removeDisplay(display.id);
				flashMessage.success(t('spacesModule.detail.displays.removed', { name: displayName }));
			} catch {
				flashMessage.error(t('spacesModule.messages.saveError'));
			}
		})
		.catch((): void => {
			flashMessage.info(t('spacesModule.detail.displays.removeCanceled'));
		});
};

onMounted(async () => {
	await fetchDisplays();
});

// Expose methods for parent component
defineExpose({
	openAddDialog,
	fetchDisplays,
});
</script>
