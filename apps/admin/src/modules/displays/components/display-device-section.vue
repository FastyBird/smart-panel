<template>
	<display-hardware
		v-if="isManagedDisplay(props.device)"
		:snapshot="hardware"
		:loading="loading"
		:failed="failed || (!!snapshot && !hardware)"
		:now="now"
		in-device
		@refresh="refresh"
	>
		<template #actions="{ item }">
			<div
				v-if="actionable(item)"
				class="flex flex-wrap gap-2"
			>
				<template v-if="item.property === 'brightness'">
					<el-input-number
						v-model="levels[item.property_id]"
						:min="0"
						:max="255"
						:precision="0"
						:aria-label="t('displaysModule.detail.settings.brightness')"
					/>
					<el-button
						:disabled="busy(item) || levels[item.property_id] == null"
						@click="send(item, levels[item.property_id])"
					>
						{{ t('devicesModule.buttons.save.title') }}
					</el-button>
				</template>
				<el-button
					v-for="choice in item.property === 'on' ? [true, false] : item.choices"
					:key="String(choice)"
					:disabled="busy(item)"
					class="ml-0!"
					@click="send(item, choice)"
				>
					{{ t(`displaysModule.hardware.${typeof choice === 'boolean' ? (choice ? 'on' : 'off') : choice}`) }}
				</el-button>
				<span
					v-if="sending[item.property_id]"
					role="status"
				>
					{{ t('displaysModule.hardware.pending') }}
				</span>
				<span
					v-if="errors[item.property_id]"
					role="alert"
					class="text-warning text-help"
				>
					{{ t('displaysModule.hardware.recovery') }}
				</span>
			</div>
		</template>
	</display-hardware>
</template>

<script setup lang="ts">
import { computed, reactive } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElButton, ElInputNumber } from 'element-plus';

import { useDeviceControl } from '../../devices/composables/useDeviceControl';
import { isManagedDisplay } from '../../devices/managed-display';
import type { IDevice } from '../../devices/store/devices.store.types';
import { useDisplayHardware } from '../composables/useDisplayHardware';
import { type HardwareFunction, writable } from '../display-hardware';

import DisplayHardware from './display-hardware.vue';

const props = defineProps<{ device: IDevice; active: boolean }>();
const { t } = useI18n();
const { snapshot, now, failed, loading, refresh } = useDisplayHardware(
	() => (isManagedDisplay(props.device) ? props.device.identifier : null),
	() => props.active
);
const hardware = computed(() => (snapshot.value?.device_id === props.device.id ? snapshot.value : null));
const { setPropertyValue } = useDeviceControl({ id: props.device.id });
const levels = reactive<Record<string, number | undefined>>({});
const sending = reactive<Record<string, boolean>>({});
const errors = reactive<Record<string, boolean>>({});

type Target = HardwareFunction & { property_id: string; channel_id: string };
const actionable = (item: HardwareFunction): item is Target =>
	!!hardware.value &&
	props.device.status.online &&
	writable(hardware.value, item) &&
	(item.channel === 'indicator' || (item.channel === 'screen' && (item.property === 'command' || item.property === 'on')));
const busy = (item: Target): boolean => sending[item.property_id] || item.result === 'pending';

const send = async (item: Target, value: string | number | boolean | undefined): Promise<void> => {
	if (value == null || !actionable(item) || busy(item)) return;
	const id = item.property_id;
	sending[id] = true;
	errors[id] = false;
	try {
		const result = await setPropertyValue(item.channel_id, id, value);
		errors[id] = result.status !== 'confirmed';
	} catch {
		errors[id] = true;
	} finally {
		sending[id] = false;
		void refresh();
	}
};
</script>
