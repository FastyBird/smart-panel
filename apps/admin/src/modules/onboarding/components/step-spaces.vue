<template>
	<div class="p-4 tp:p-5">
		<el-alert
			type="info"
			:title="t('onboardingModule.spaces.description')"
			:closable="false"
			show-icon
			class="mb-4!"
		/>

		<!-- Quick add by category -->
		<div class="mb-4">
			<div class="text-label mb-2">{{ t('onboardingModule.spaces.quickAdd') }}</div>
			<div class="flex flex-wrap gap-2">
				<el-button
					v-for="cat in quickCategories"
					:key="cat.value"
					size="small"
					:type="hasCategory(cat.value) ? 'primary' : 'default'"
					:plain="hasCategory(cat.value)"
					@click="toggleCategory(cat.value)"
				>
					<template #icon>
						<icon :icon="cat.icon" />
					</template>
					{{ cat.label }}
				</el-button>
			</div>
		</div>

		<el-divider content-position="left">{{ t('onboardingModule.spaces.orAddCustom') }}</el-divider>

		<!-- Custom space name input -->
		<div class="flex flex-row items-end gap-2 mb-4">
			<el-form-item
				:label="t('onboardingModule.spaces.fields.name')"
				class="flex-1 mb-0!"
			>
				<el-input
					v-model="customName"
					:placeholder="t('onboardingModule.spaces.placeholders.name')"
					@keyup.enter="addCustomSpace"
				/>
			</el-form-item>
			<el-button
				type="primary"
				:disabled="!customName.trim()"
				@click="addCustomSpace"
			>
				{{ t('onboardingModule.spaces.buttons.add') }}
			</el-button>
		</div>

		<!-- Added spaces list -->
		<div
			v-if="spacesToCreate.length > 0"
			class="border border-solid border-light rounded-lg overflow-hidden"
		>
			<div class="text-label px-3 py-2 bg-fill-light border-b border-b-solid border-light">
				{{ t('onboardingModule.spaces.roomsToCreate', { count: spacesToCreate.length }) }}
			</div>
			<div class="divide-y divide-[var(--el-border-color-light)]">
				<div
					v-for="(space, index) in spacesToCreate"
					:key="index"
					class="flex items-center justify-between px-3 py-2"
				>
					<div class="flex items-center gap-2">
						<icon
							v-if="space.icon"
							:icon="space.icon"
							class="text-secondary"
						/>
						<span>{{ space.name }}</span>
						<el-tag
							v-if="space.category"
							size="small"
							type="info"
						>
							{{ space.category }}
						</el-tag>
						<el-tag
							v-if="devicesForSpace(space.name).length > 0"
							size="small"
							type="success"
						>
							{{ devicesForSpace(space.name).length }} {{ t('onboardingModule.spaces.devices.count') }}
						</el-tag>
					</div>
					<el-button
						:aria-label="t('application.aria.remove', { name: space.name })"
						text
						type="danger"
						size="small"
						@click="removeSpace(index)"
					>
						<template #icon>
							<icon icon="mdi:close" />
						</template>
					</el-button>
				</div>
			</div>
		</div>

		<!-- Device assignment section -->
		<template v-if="discoveredDevices.length > 0">
			<el-divider content-position="left">{{ t('onboardingModule.spaces.devices.title') }}</el-divider>

			<!-- Bulk assignment controls -->
			<div
				v-if="selectedDeviceIds.length > 0"
				class="flex items-center gap-2 mb-3"
			>
				<span class="text-help">
					{{ t('onboardingModule.spaces.devices.selected', { count: selectedDeviceIds.length }) }}
				</span>
				<el-select
					v-model="bulkAssignTarget"
					:placeholder="t('onboardingModule.spaces.devices.assignTo')"
					size="small"
					clearable
					class="w-48"
				>
					<el-option
						v-for="space in spacesToCreate"
						:key="space.name"
						:label="space.name"
						:value="space.name"
					/>
				</el-select>
				<el-button
					size="small"
					type="primary"
					:disabled="!bulkAssignTarget"
					@click="bulkAssign"
				>
					{{ t('onboardingModule.spaces.devices.assign') }}
				</el-button>
				<el-button
					size="small"
					@click="selectedDeviceIds = []"
				>
					{{ t('onboardingModule.spaces.devices.clearSelection') }}
				</el-button>
			</div>

			<!-- Unassigned devices -->
			<div
				v-if="unassignedDevices.length > 0"
				class="border border-solid border-light rounded-lg overflow-hidden mb-3"
			>
				<div class="text-label px-3 py-2 bg-warning-soft border-b border-b-solid border-light flex items-center gap-2">
					<icon
						icon="mdi:help-circle-outline"
						class="text-warning"
					/>
					{{ t('onboardingModule.spaces.devices.unassigned', { count: unassignedDevices.length }) }}
				</div>
				<el-scrollbar max-height="30vh">
					<div class="divide-y divide-[var(--el-border-color-light)]">
						<div
							v-for="device in unassignedDevices"
							:key="device.id"
							class="flex items-center gap-3 px-3 py-2"
						>
							<el-checkbox
								:aria-label="t('application.table.selectRow', { name: device.name })"
								:model-value="selectedDeviceIds.includes(device.id)"
								@change="toggleDeviceSelection(device.id)"
							/>
							<icon
								:icon="getDeviceCategoryIcon(device.category)"
								class="text-muted shrink-0 text-[18px]"
							/>
							<div class="flex-1 min-w-0 overflow-hidden">
								<div class="text-body truncate">{{ device.name }}</div>
								<div class="text-caption truncate">
									<span>{{ formatDeviceType(device.type) }}</span>
									<template v-if="device.description">
										&middot; {{ device.description }}
									</template>
								</div>
							</div>
							<el-select
								:model-value="deviceAssignments[device.id] ?? ''"
								:placeholder="t('onboardingModule.spaces.devices.selectSpace')"
								size="small"
								clearable
								class="w-36! shrink-0"
								@update:model-value="assignDevice(device.id, $event || null)"
							>
								<el-option
									v-for="space in spacesToCreate"
									:key="space.name"
									:label="space.name"
									:value="space.name"
								/>
							</el-select>
						</div>
					</div>
				</el-scrollbar>
			</div>

			<!-- Assigned devices -->
			<div
				v-if="assignedDevices.length > 0"
				class="border border-solid border-light rounded-lg overflow-hidden mb-3"
			>
				<div class="text-label px-3 py-2 bg-success-soft border-b border-b-solid border-light flex items-center gap-2">
					<icon
						icon="mdi:check-circle-outline"
						class="text-success"
					/>
					{{ t('onboardingModule.spaces.devices.assigned', { count: assignedDevices.length }) }}
				</div>
				<el-scrollbar max-height="30vh">
					<div class="divide-y divide-[var(--el-border-color-light)]">
						<div
							v-for="device in assignedDevices"
							:key="device.id"
							class="flex items-center gap-3 px-3 py-2"
						>
							<el-checkbox
								:aria-label="t('application.table.selectRow', { name: device.name })"
								:model-value="selectedDeviceIds.includes(device.id)"
								@change="toggleDeviceSelection(device.id)"
							/>
							<icon
								:icon="getDeviceCategoryIcon(device.category)"
								class="text-muted shrink-0 text-[18px]"
							/>
							<div class="flex-1 min-w-0 overflow-hidden">
								<div class="text-body truncate">{{ device.name }}</div>
								<div class="text-caption truncate">
									<span>{{ formatDeviceType(device.type) }}</span>
									<template v-if="device.description">
										&middot; {{ device.description }}
									</template>
								</div>
							</div>
							<el-select
								:model-value="deviceAssignments[device.id] ?? ''"
								:placeholder="t('onboardingModule.spaces.devices.selectSpace')"
								size="small"
								clearable
								class="w-36! shrink-0"
								@update:model-value="assignDevice(device.id, $event || null)"
							>
								<el-option
									v-for="space in spacesToCreate"
									:key="space.name"
									:label="space.name"
									:value="space.name"
								/>
							</el-select>
						</div>
					</div>
				</el-scrollbar>
			</div>
		</template>

		<el-alert
			type="info"
			:title="t('onboardingModule.spaces.hint')"
			:closable="false"
			show-icon
			class="mt-4!"
		/>
	</div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElAlert, ElButton, ElCheckbox, ElDivider, ElFormItem, ElInput, ElOption, ElScrollbar, ElSelect, ElTag } from 'element-plus';
import { Icon } from '@iconify/vue';

import { ROOM_DEFINITIONS, useAppOnboarding } from '../composables/composables';

defineOptions({
	name: 'StepSpaces',
});

const { t } = useI18n();
const {
	spacesToCreate,
	dismissedSpaces,
	discoveredDevices,
	deviceAssignments,
	accountCreated,
	fetchDevices,
	suggestSpacesFromDevices,
} = useAppOnboarding();

const customName = ref('');
const selectedDeviceIds = ref<string[]>([]);
const bulkAssignTarget = ref<string>('');

const deviceCategoryIcons: Record<string, string> = {
	air_conditioner: 'mdi:air-conditioner',
	air_dehumidifier: 'mdi:air-humidifier-off',
	air_humidifier: 'mdi:air-humidifier',
	air_purifier: 'mdi:air-purifier',
	alarm: 'mdi:alarm-light-outline',
	av_receiver: 'mdi:audio-video',
	camera: 'mdi:cctv',
	door: 'mdi:door',
	doorbell: 'mdi:doorbell',
	fan: 'mdi:fan',
	game_console: 'mdi:controller-outline',
	heating_unit: 'mdi:radiator',
	lighting: 'mdi:lightbulb-outline',
	lock: 'mdi:lock-outline',
	media: 'mdi:play-circle-outline',
	outlet: 'mdi:power-socket-eu',
	projector: 'mdi:projector',
	pump: 'mdi:pump',
	robot_vacuum: 'mdi:robot-vacuum',
	sensor: 'mdi:thermometer',
	set_top_box: 'mdi:set-top-box',
	speaker: 'mdi:speaker',
	sprinkler: 'mdi:sprinkler',
	streaming_service: 'mdi:cast',
	switcher: 'mdi:toggle-switch-outline',
	television: 'mdi:television',
	thermostat: 'mdi:thermostat',
	valve: 'mdi:valve',
	water_heater: 'mdi:water-boiler',
	window_covering: 'mdi:blinds',
};

const getDeviceCategoryIcon = (category: string): string => {
	return deviceCategoryIcons[category] ?? 'mdi:devices';
};

const formatDeviceType = (type: string): string => {
	return type
		.replace(/-/g, ' ')
		.replace(/\b\w/g, (c) => c.toUpperCase());
};

const quickCategories = ROOM_DEFINITIONS.filter((r) => r.category !== null && r.i18nKey !== null).map((r) => ({
	value: r.category!,
	label: t(`onboardingModule.spaces.categories.${r.i18nKey}`),
	icon: r.icon,
}));

const findCategoryMeta = (category: string): { label: string; icon: string } | undefined => {
	return quickCategories.find((c) => c.value === category);
};

const hasCategory = (category: string): boolean => {
	const meta = findCategoryMeta(category);
	return spacesToCreate.some((s) => s.category === category || (meta && s.name.toLowerCase() === meta.label.toLowerCase()));
};

const toggleCategory = (category: string): void => {
	const meta = findCategoryMeta(category);
	const existingIndex = spacesToCreate.findIndex(
		(s) => s.category === category || (meta && s.name.toLowerCase() === meta.label.toLowerCase()),
	);

	if (existingIndex >= 0) {
		const spaceName = spacesToCreate[existingIndex].name;

		spacesToCreate.splice(existingIndex, 1);
		dismissedSpaces.add(spaceName.toLowerCase());

		// Clear assignments pointing to the removed space
		clearAssignmentsForSpace(spaceName);
	} else {
		const name = meta?.label ?? category;

		dismissedSpaces.delete(name.toLowerCase());

		spacesToCreate.push({
			name,
			category,
			icon: meta?.icon ?? 'mdi:home-outline',
		});
	}
};

const addCustomSpace = (): void => {
	const name = customName.value.trim();
	if (!name) return;

	dismissedSpaces.delete(name.toLowerCase());

	spacesToCreate.push({
		name,
		category: null,
		icon: null,
	});

	customName.value = '';
};

const removeSpace = (index: number): void => {
	const spaceName = spacesToCreate[index].name;

	spacesToCreate.splice(index, 1);
	dismissedSpaces.add(spaceName.toLowerCase());

	// Clear assignments pointing to the removed space
	clearAssignmentsForSpace(spaceName);
};

const clearAssignmentsForSpace = (spaceName: string): void => {
	for (const deviceId of Object.keys(deviceAssignments)) {
		if (deviceAssignments[deviceId] === spaceName) {
			deviceAssignments[deviceId] = null;
		}
	}

	// Clear bulk-assign dropdown if it pointed to the removed space
	if (bulkAssignTarget.value === spaceName) {
		bulkAssignTarget.value = '';
	}
};

const devicesForSpace = (spaceName: string): string[] => {
	return Object.entries(deviceAssignments)
		.filter(([, name]) => name === spaceName)
		.map(([id]) => id);
};

const unassignedDevices = computed(() => {
	return discoveredDevices.filter((d) => !deviceAssignments[d.id]);
});

const assignedDevices = computed(() => {
	return discoveredDevices.filter((d) => !!deviceAssignments[d.id]);
});

const assignDevice = (deviceId: string, spaceName: string | null): void => {
	deviceAssignments[deviceId] = spaceName;
};

const toggleDeviceSelection = (deviceId: string): void => {
	const idx = selectedDeviceIds.value.indexOf(deviceId);

	if (idx >= 0) {
		selectedDeviceIds.value.splice(idx, 1);
	} else {
		selectedDeviceIds.value.push(deviceId);
	}
};

const bulkAssign = (): void => {
	if (!bulkAssignTarget.value) return;

	for (const deviceId of selectedDeviceIds.value) {
		deviceAssignments[deviceId] = bulkAssignTarget.value;
	}

	selectedDeviceIds.value = [];
	bulkAssignTarget.value = '';
};

onMounted(async () => {
	// Only fetch devices if the user is authenticated (account created)
	if (accountCreated.value) {
		const fetched = await fetchDevices();

		if (fetched && discoveredDevices.length > 0) {
			suggestSpacesFromDevices();
		}
	}
});
</script>
