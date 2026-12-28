<template>
	<el-tooltip
		v-if="status !== null || stale"
		:content="tooltip ?? ''"
		:disabled="tooltip === null"
		placement="bottom"
	>
		<router-link
			v-if="canOpenSettings"
			:to="settingsRoute"
			class="relay-status-chip"
			data-test-id="relay-status-chip-link"
		>
			<status-tag
				:status="tagStatus"
				:label="text"
				data-test-id="relay-status-chip"
			/>
		</router-link>

		<span
			v-else
			class="relay-status-chip"
		>
			<status-tag
				:status="tagStatus"
				:label="text"
				data-test-id="relay-status-chip"
			/>
		</span>
	</el-tooltip>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElTooltip } from 'element-plus';

import { StatusTag, type StatusTagStatus } from '../../../common';
import { CamerasModuleDataRelayStatusState } from '../../../openapi.constants';
import { useCamerasSettingsLink } from '../composables/useCamerasSettingsLink';

import type { IRelayStatusChipProps } from './relay-status-chip.types';

defineOptions({
	name: 'RelayStatusChip',
});

const props = withDefaults(defineProps<IRelayStatusChipProps>(), {
	stale: false,
	sessions: false,
});

const { t } = useI18n();

const { canOpenSettings, settingsRoute } = useCamerasSettingsLink();

// A status that could not be refreshed may be wrong, so the chip does not claim a state it cannot confirm.
const tagStatus = computed<StatusTagStatus>(() => {
	if (props.stale) {
		return 'info';
	}

	switch (props.status?.relay.state) {
		case CamerasModuleDataRelayStatusState.running:
			return 'ok';
		case CamerasModuleDataRelayStatusState.starting:
			return 'warn';
		case CamerasModuleDataRelayStatusState.disabled:
			return 'info';
		default:
			return 'danger';
	}
});

const label = computed<string>(() => {
	if (props.stale) {
		return t('camerasModule.relayChip.unknown');
	}

	switch (props.status?.relay.state) {
		case CamerasModuleDataRelayStatusState.running:
			return t('camerasModule.relayChip.running');
		case CamerasModuleDataRelayStatusState.starting:
			return t('camerasModule.relayChip.starting');
		case CamerasModuleDataRelayStatusState.disabled:
			return t('camerasModule.relayChip.disabled');
		default:
			return t('camerasModule.relayChip.unavailable');
	}
});

// How many live views are open, only while the relay serves them
const text = computed<string>((): string => {
	const sessions = props.status?.sessions;

	return props.sessions && !props.stale && sessions && props.status?.relay.state === CamerasModuleDataRelayStatusState.running
		? `${label.value} · ${t('camerasModule.relayChip.sessions', { active: sessions.active, max: sessions.max })}`
		: label.value;
});

const tooltip = computed<string | null>(() => {
	if (props.stale) {
		return t('camerasModule.relayStale');
	}

	const reason = props.status?.relay.reason ?? null;

	return reason !== null ? t(`camerasModule.relayReasons.${reason}`) : null;
});
</script>

<style scoped>
.relay-status-chip {
	display: inline-flex;
	text-decoration: none;
}
</style>
