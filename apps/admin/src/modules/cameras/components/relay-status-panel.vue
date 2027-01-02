<template>
	<div
		v-if="props.status !== null || props.stale"
		:class="['flex flex-wrap items-center gap-3 px-4 py-3.5 box-border border border-solid rounded-lg', tone.box]"
		data-test-id="relay-status-panel"
	>
		<span
			:class="['flex items-center justify-center shrink-0 w-9 h-9 rounded-full text-white', tone.icon]"
			aria-hidden="true"
		>
			<icon
				:icon="tone.glyph"
				width="20"
				height="20"
			/>
		</span>

		<div
			role="status"
			class="flex flex-col flex-1 min-w-[220px]"
		>
			<strong
				class="text-[15px] leading-[22px] font-600 text-default"
				data-test-id="relay-status-title"
			>
				{{ title }}
			</strong>
			<span
				class="text-[13px] leading-[20px] text-regular"
				data-test-id="relay-status-text"
			>
				{{ text }}
			</span>
		</div>

		<div
			v-if="sessions !== null"
			class="flex flex-col gap-1 tp:items-end"
			data-test-id="relay-status-sessions"
		>
			<i18n-t
				keypath="camerasModule.config.relayPanel.sessions"
				tag="span"
				scope="global"
				class="text-[13px] leading-[20px] tabular-nums text-default"
			>
				<template #active>
					<b class="font-600">{{ sessions.active }}</b>
				</template>
				<template #max>{{ sessions.max }}</template>
				<template #perCamera>{{ sessions.maxPerCamera }}</template>
			</i18n-t>

			<div
				role="meter"
				:aria-label="t('camerasModule.config.relayPanel.meter')"
				:aria-valuenow="Math.min(sessions.active, sessions.max)"
				aria-valuemin="0"
				:aria-valuemax="sessions.max"
				class="w-[180px] h-1.5 rounded-[3px] overflow-hidden bg-[var(--fb-status-ok-border)]"
			>
				<div
					class="h-full rounded-[3px] bg-[var(--el-color-success)]"
					:style="{ width: `${(Math.min(sessions.active, sessions.max) / sessions.max) * 100}%` }"
				/>
			</div>
		</div>

		<span
			v-else-if="reasonCode !== null"
			class="text-mono text-regular"
			data-test-id="relay-status-code"
		>
			{{ reasonCode }}
		</span>
	</div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { I18nT, useI18n } from 'vue-i18n';

import { Icon } from '@iconify/vue';

import { CamerasModuleDataRelayStatusReason, CamerasModuleDataRelayStatusState } from '../../../openapi.constants';
import type { IRelayStatus } from '../store/relay-status.store.types';

import type { IRelayStatusPanelProps } from './relay-status-panel.types';

defineOptions({
	name: 'RelayStatusPanel',
});

const props = withDefaults(defineProps<IRelayStatusPanelProps>(), {
	stale: false,
});

const { t } = useI18n();

const TONES = {
	ok: { box: 'bg-success-soft border-[var(--fb-status-ok-border)]', icon: 'bg-[var(--el-color-success)]', glyph: 'mdi:check' },
	warn: { box: 'bg-warning-soft border-[var(--fb-status-warn-border)]', icon: 'bg-[var(--el-color-warning)]', glyph: 'mdi:alert-outline' },
	danger: { box: 'bg-danger-soft border-[var(--fb-status-danger-border)]', icon: 'bg-[var(--el-color-danger)]', glyph: 'mdi:alert-outline' },
	info: { box: 'bg-info-soft border-[var(--fb-status-info-border)]', icon: 'bg-[var(--el-color-info)]', glyph: 'mdi:information-variant' },
};

// A status that could not be refreshed may be wrong, so nothing of it is claimed
const relay = computed<IRelayStatus['relay'] | null>(() => (props.stale ? null : (props.status?.relay ?? null)));

const tone = computed<(typeof TONES)[keyof typeof TONES]>(() => {
	switch (relay.value?.state) {
		case CamerasModuleDataRelayStatusState.running:
			return TONES.ok;
		case CamerasModuleDataRelayStatusState.starting:
			return TONES.warn;
		case CamerasModuleDataRelayStatusState.unavailable:
		case CamerasModuleDataRelayStatusState.error:
			// Nothing broke yet: the address is still to be filled in
			return relay.value.reason === CamerasModuleDataRelayStatusReason.external_url_missing ? TONES.warn : TONES.danger;
		default:
			return TONES.info;
	}
});

const title = computed<string>((): string =>
	relay.value === null ? t('camerasModule.relayChip.unknown') : t(`camerasModule.config.relayStates.${relay.value.state}`)
);

const text = computed<string>((): string => {
	if (relay.value === null) {
		return t('camerasModule.relayStale');
	}

	if (relay.value.reason !== null) {
		return t(`camerasModule.relayReasons.${relay.value.reason}`);
	}

	const mode = t(`camerasModule.config.modes.${relay.value.mode}`);

	return relay.value.version !== null ? `${mode} · go2rtc ${relay.value.version}` : mode;
});

// How many live views are open, only while the relay serves them
const sessions = computed<IRelayStatus['sessions'] | null>(() =>
	relay.value?.state === CamerasModuleDataRelayStatusState.running ? (props.status?.sessions ?? null) : null
);

// For looking a problem up; live view that is turned off is none
const reasonCode = computed<string | null>(() =>
	relay.value !== null && relay.value.state !== CamerasModuleDataRelayStatusState.disabled ? relay.value.reason : null
);
</script>
