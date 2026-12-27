<template>
	<!-- eslint-disable vue/no-mutating-props -- the form owns its reactive model; the frame edits the shared fields in place -->
	<!-- Host frame of a device form (spec section 7): General first, the plugin's connection section, Identifiers last.
	     It sits inside the form's own el-form, so the form's rules and validation reach these fields -->
	<plugin-form-section
		:title="t('devicesModule.sections.general')"
		data-test-id="device-form-general"
	>
		<el-form-item
			:label="t('devicesModule.fields.devices.name.title')"
			prop="name"
		>
			<el-input
				v-model="props.model.name"
				:placeholder="t('devicesModule.fields.devices.name.placeholder')"
				name="name"
			/>
		</el-form-item>

		<div class="grid grid-cols-1 tp:grid-cols-2 gap-5 tp:gap-x-4 items-start">
			<el-form-item
				:label="t('devicesModule.fields.devices.category.title')"
				prop="category"
			>
				<el-select
					v-model="props.model.category"
					:placeholder="t('devicesModule.fields.devices.category.placeholder')"
					:disabled="props.mode === 'edit'"
					name="category"
					filterable
				>
					<el-option
						v-for="item in props.categoriesOptions"
						:key="item.value"
						:label="item.label"
						:value="item.value"
					/>
				</el-select>
				<div
					v-if="props.mode === 'add' && props.model.category"
					class="text-help mt-1"
					data-test-id="device-form-category-help"
				>
					{{ t(`devicesModule.texts.devices.description.${props.model.category}`) }}
				</div>
			</el-form-item>

			<el-form-item
				v-if="props.mode === 'edit'"
				:label="t('devicesModule.fields.devices.room.title')"
				prop="roomId"
			>
				<space-select
					v-model="props.model.roomId"
					:placeholder="t('devicesModule.fields.devices.room.placeholder')"
					filter="room"
				/>
			</el-form-item>
		</div>

		<el-form-item
			:label="t('devicesModule.fields.devices.description.title')"
			prop="description"
		>
			<el-input
				v-model="props.model.description"
				:placeholder="t('devicesModule.fields.devices.description.placeholder')"
				:rows="3"
				type="textarea"
				name="description"
			/>
		</el-form-item>

		<el-form-item
			:label="t('devicesModule.fields.devices.enabled.title')"
			prop="enabled"
			label-position="left"
		>
			<el-switch
				v-model="props.model.enabled"
				name="enabled"
			/>
			<div class="text-help">
				{{ t('devicesModule.fields.devices.enabled.hint') }}
			</div>
		</el-form-item>
	</plugin-form-section>

	<!-- The plugin's "<Integration> connection" section -->
	<slot />

	<plugin-form-section
		v-if="props.showId || props.identifier !== 'hidden'"
		:title="t('devicesModule.sections.identifiers')"
		data-test-id="device-form-identifiers"
	>
		<!-- Spec section 4: the ID is a copy-field (mono value and a copy button), not a disabled input -->
		<div v-if="props.showId">
			<copy-field
				:value="props.model.id ?? ''"
				:label="t('devicesModule.fields.devices.id.title')"
				data-test-id="device-form-id"
			/>
		</div>

		<el-form-item
			v-if="props.identifier !== 'hidden'"
			:label="t('devicesModule.fields.devices.identifier.title')"
			prop="identifier"
		>
			<el-input
				v-model="props.model.identifier"
				:placeholder="t('devicesModule.fields.devices.identifier.placeholder')"
				:readonly="props.identifier === 'readonly'"
				name="identifier"
			/>
		</el-form-item>
	</plugin-form-section>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n';

import { ElFormItem, ElInput, ElOption, ElSelect, ElSwitch } from 'element-plus';

import { CopyField, PluginFormSection } from '../../../../common';
import { SpaceSelect } from '../../../spaces/components/components';

import type { IDeviceFormFrameProps } from './device-form-frame.types';

defineOptions({
	name: 'DeviceFormFrame',
});

const props = withDefaults(defineProps<IDeviceFormFrameProps>(), {
	showId: true,
	identifier: 'hidden',
});

const { t } = useI18n();
</script>
