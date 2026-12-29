<template>
	<!-- The Power and temperature card: what the board reports about its power supply and temperature -->
	<el-card
		shadow="never"
		body-class="p-0!"
	>
		<template #header>
			<h2 class="text-card-title m-0">{{ t('systemModule.headings.system.power') }}</h2>
		</template>

		<ul
			class="flex flex-col m-0 p-0 list-none"
			data-test-id="system-info-power"
		>
			<li
				v-for="(flag, index) in THROTTLE_FLAGS"
				:key="flag"
				:class="['flex items-center justify-between gap-4 px-4 py-2.5', index > 0 ? 'border-t border-t-solid border-light' : '']"
				:data-flag="flag"
			>
				<span class="text-body">{{ t(`systemModule.systemInfo.${flag}`) }}</span>
				<status-tag
					v-if="props.throttleStatus"
					:status="props.throttleStatus[flag] ? 'danger' : 'ok'"
					:label="props.throttleStatus[flag] ? t('systemModule.states.error') : t('systemModule.states.ok')"
				/>
				<span
					v-else
					class="text-secondary"
				>
					{{ t('application.value.notAvailable') }}
				</span>
			</li>
		</ul>
	</el-card>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n';

import { ElCard } from 'element-plus';

import { StatusTag } from '../../../../common';
import type { IThrottleStatus } from '../../store/throttle-status.store.types';

defineOptions({
	name: 'SystemPower',
});

const props = defineProps<{
	/** Null when the board does not report it, or it could not be read */
	throttleStatus: IThrottleStatus | null;
}>();

const { t } = useI18n();

const THROTTLE_FLAGS: (keyof IThrottleStatus)[] = ['undervoltage', 'frequencyCapping', 'throttling', 'softTempLimit'];
</script>
