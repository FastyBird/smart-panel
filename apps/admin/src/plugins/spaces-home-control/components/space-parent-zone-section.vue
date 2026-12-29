<template>
	<section
		id="parent-zone"
		aria-labelledby="parent-zone-title"
		class="flex flex-wrap items-center gap-x-4 gap-y-2 scroll-mt-4 p-4 bg-surface border border-solid border-light rounded-lg"
		data-test-id="space-parent-zone"
	>
		<div class="flex flex-col flex-1 min-w-[220px]">
			<h2
				id="parent-zone-title"
				class="m-0 text-card-title"
			>
				{{ t('spacesHomeControlPlugin.configure.parentZone.title') }}
			</h2>
			<span class="text-help">{{ t('spacesHomeControlPlugin.configure.parentZone.description') }}</span>
		</div>

		<el-select
			:model-value="selected"
			:placeholder="t('spacesModule.detail.parentZone.none')"
			:aria-label="t('spacesModule.detail.parentZone.select')"
			:loading="saving"
			:disabled="saving"
			clearable
			class="w-full! tp:w-[240px]!"
			data-test-id="space-parent-zone-select"
			@change="onChange"
		>
			<el-option
				v-for="zone in zones"
				:key="zone.id"
				:label="zone.name"
				:value="zone.id"
			>
				<div class="flex items-center gap-2">
					<icon :icon="zone.icon || 'mdi:home-floor-1'" />
					<span>{{ zone.name }}</span>
				</div>
			</el-option>
		</el-select>
	</section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElOption, ElSelect } from 'element-plus';

import { Icon } from '@iconify/vue';

import { useFlashMessage } from '../../../common';
import { useSpace, useSpaces } from '../../../modules/spaces/composables';
import type { ISpace } from '../../../modules/spaces/store';

import type { ISpaceParentZoneSectionProps } from './space-parent-zone-section.types';

defineOptions({
	name: 'SpaceParentZoneSection',
});

const props = defineProps<ISpaceParentZoneSectionProps>();

const { t } = useI18n();
const flashMessage = useFlashMessage();

const spaceId = computed(() => props.space.id);

const { floorZoneSpaces } = useSpaces();
const { editSpace } = useSpace(spaceId);

const saving = ref<boolean>(false);

// The choice being saved, shown until the space has it; the saved zone otherwise, so a refused save falls back to it
const pending = ref<ISpace['id'] | null>(null);

// A room's parent can only be a floor. The empty select shows its placeholder, also until the zones are loaded
const zones = computed<ISpace[]>((): ISpace[] => floorZoneSpaces.value.filter((zone) => zone.id !== props.space.id));

const selected = computed<ISpace['id'] | ''>((): ISpace['id'] | '' => {
	const id = saving.value ? pending.value : props.space.parentId;

	return zones.value.some((zone) => zone.id === id) ? (id as ISpace['id']) : '';
});

const onChange = async (value: ISpace['id'] | '' | null | undefined): Promise<void> => {
	const parentId = value || null;

	if (parentId === props.space.parentId) {
		return;
	}

	pending.value = parentId;
	saving.value = true;

	try {
		await editSpace({ name: props.space.name, parentId });

		flashMessage.success(t('spacesModule.messages.edited', { space: props.space.name }));
	} catch {
		flashMessage.error(t('spacesModule.messages.saveError'));
	} finally {
		saving.value = false;
	}
};
</script>
