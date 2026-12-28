<template>
	<!-- eslint-disable vue/no-mutating-props -- the form owns its reactive model; the card edits its fields in place -->
	<el-card
		shadow="never"
		body-class="plugin-form-section__body flex flex-col gap-5"
		data-test-id="scene-general"
	>
		<template #header>
			<h2 class="text-card-title m-0">{{ t('scenes.edit.sections.general.title') }}</h2>
		</template>

		<el-form-item
			:label="t('scenes.form.name')"
			prop="name"
		>
			<el-input
				v-model="props.model.name"
				:placeholder="t('scenes.form.namePlaceholder')"
				name="name"
			/>
		</el-form-item>

		<div class="grid grid-cols-1 tp:grid-cols-2 gap-5 tp:gap-x-3 items-start">
			<el-form-item
				:label="t('scenes.form.icon')"
				prop="icon"
			>
				<icon-picker
					v-model="pickedIcon"
					:placeholder="t('scenes.form.iconPlaceholder')"
				/>
			</el-form-item>

			<el-form-item
				:label="t('scenes.form.space')"
				prop="primarySpaceId"
			>
				<el-select
					v-model="props.model.primarySpaceId"
					:placeholder="t('scenes.form.selectSpace')"
					:loading="props.loadingSpaces"
					name="primarySpaceId"
					clearable
					filterable
				>
					<template
						v-if="selectedSpaceIcon"
						#prefix
					>
						<icon
							:icon="selectedSpaceIcon"
							class="text-lg"
						/>
					</template>
					<el-option-group
						v-for="group in props.spacesOptions"
						:key="group.type"
						:label="group.label"
					>
						<el-option
							v-for="item in group.options"
							:key="item.value"
							:label="item.label"
							:value="item.value"
						>
							<div class="flex items-center gap-2">
								<icon
									:icon="item.icon"
									class="text-lg"
								/>
								<span>{{ item.label }}</span>
							</div>
						</el-option>
					</el-option-group>
				</el-select>
			</el-form-item>
		</div>

		<el-form-item
			:label="t('scenes.form.category')"
			prop="category"
		>
			<el-select
				v-model="props.model.category"
				name="category"
			>
				<template #prefix>
					<icon
						:icon="props.categoriesOptions.find((option) => option.value === props.model.category)?.icon ?? 'mdi:playlist-play'"
						class="text-lg"
					/>
				</template>
				<el-option
					v-for="item in props.categoriesOptions"
					:key="item.value"
					:label="item.label"
					:value="item.value"
				>
					<div class="flex items-center gap-2">
						<icon
							:icon="item.icon"
							class="text-lg"
						/>
						<span>{{ item.label }}</span>
					</div>
				</el-option>
			</el-select>
			<div class="text-help mt-1">
				{{ t('scenes.form.categoryHint') }}
			</div>
		</el-form-item>

		<el-form-item
			:label="t('scenes.form.description')"
			prop="description"
		>
			<el-input
				v-model="props.model.description"
				:rows="2"
				:placeholder="t('scenes.form.descriptionPlaceholder')"
				type="textarea"
				name="description"
			/>
		</el-form-item>

		<el-form-item
			:label="t('scenes.fields.enabled')"
			prop="enabled"
			label-position="left"
		>
			<el-switch
				v-model="props.model.enabled"
				name="enabled"
			/>
			<div class="text-help">
				{{ t('scenes.form.enabledHint') }}
			</div>
		</el-form-item>
	</el-card>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElCard, ElFormItem, ElInput, ElOption, ElOptionGroup, ElSelect, ElSwitch } from 'element-plus';

import { Icon } from '@iconify/vue';

import { IconPicker } from '../../../../common';
import type { ICategoryOption, ISpaceOptionGroup } from '../../composables/types';
import type { ISceneAddForm, ISceneEditForm } from '../../schemas/scenes.types';

defineOptions({
	name: 'SceneGeneralCard',
});

const props = defineProps<{
	model: ISceneAddForm | ISceneEditForm;
	categoriesOptions: ICategoryOption[];
	spacesOptions: ISpaceOptionGroup[];
	loadingSpaces: boolean;
}>();

const { t } = useI18n();

// The picker names an icon without its set
const pickedIcon = computed<string | null>({
	get: (): string | null => props.model.icon?.replace('mdi:', '') ?? null,
	set: (value: string | null): void => {
		// eslint-disable-next-line vue/no-mutating-props -- the form owns its reactive model
		props.model.icon = value ? `mdi:${value}` : null;
	},
});

const selectedSpaceIcon = computed<string | null>(
	(): string | null =>
		props.spacesOptions.flatMap((group) => group.options).find((option) => option.value === props.model.primarySpaceId)?.icon ?? null
);
</script>
