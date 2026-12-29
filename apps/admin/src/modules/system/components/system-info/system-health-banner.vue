<template>
	<!-- Only a power or temperature problem gets a banner over the cards; what else there is to know is in the cards: an
	     update in Software update, the single flags (or that the board does not report them) in Power and temperature -->
	<el-alert
		v-if="problems.length > 0"
		type="error"
		:title="t('systemModule.health.problemTitle')"
		:description="problems.map((key) => t(`systemModule.systemInfo.${key}`)).join(' · ')"
		:closable="false"
		show-icon
		data-test-id="system-health-banner"
	/>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElAlert } from 'element-plus';

import type { IThrottleStatus } from '../../store/throttle-status.store.types';
import { throttleProblems } from '../../utils/system.utils';

defineOptions({
	name: 'SystemHealthBanner',
});

const props = defineProps<{
	throttleStatus: IThrottleStatus | null;
}>();

const { t } = useI18n();

const problems = computed<(keyof IThrottleStatus)[]>(() => throttleProblems(props.throttleStatus));
</script>
