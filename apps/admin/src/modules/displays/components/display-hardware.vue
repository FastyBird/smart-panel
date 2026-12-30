<template>
	<el-card
		shadow="never"
		body-class="flex flex-col gap-3"
		data-test-id="display-hardware"
	>
		<template #header>
			<div class="flex flex-wrap items-center justify-between gap-2">
				<h2 class="text-card-title m-0">{{ t('displaysModule.hardware.title') }}</h2>
				<router-link
					v-if="props.snapshot && !props.inDevice"
					:to="{ name: RouteNames.DEVICE, params: { id: props.snapshot.device_id } }"
					class="text-primary"
					data-test-id="open-device"
				>
					{{ t('displaysModule.hardware.openDevice') }}
				</router-link>
			</div>
		</template>

		<div class="flex flex-wrap items-center justify-between gap-2">
			<status-tag
				v-if="props.snapshot"
				:status="props.snapshot.state === 'connected' ? 'ok' : 'warn'"
				:label="t(`displaysModule.hardware.${props.snapshot.state}`)"
			/>
			<span
				v-else
				class="text-help"
				role="status"
			>
				{{ props.failed ? t('displaysModule.hardware.unavailable') : t('devicesModule.texts.devices.loadingDevices') }}
			</span>
			<el-button
				:loading="props.loading"
				data-test-id="refresh-hardware"
				@click="emit('refresh')"
			>
				{{ t('displaysModule.hardware.refresh') }}
			</el-button>
		</div>
		<span class="text-help">{{ t('displaysModule.hardware.managed') }}</span>
		<template v-if="props.snapshot">
			<kv-grid :items="[{ label: t('displaysModule.hardware.lastReport'), value: date(props.snapshot.last_report) }]" />
			<div
				v-for="(item, index) in props.snapshot.functions"
				:key="item.property_id ?? index"
				class="flex flex-col gap-1 border-t border-t-solid border-light pt-3"
				:data-test-id="`hardware-${item.channel}-${item.property}`"
			>
				<div class="flex flex-wrap items-center justify-between gap-2">
					<span class="text-row-title">{{ label(item) }}</span>
					<span
						v-if="modeFor(item)"
						class="text-help"
					>
						{{ t(`devicesModule.permissions.${modeFor(item)}`) }}
					</span>
				</div>
				<span
					v-if="item.brightness"
					class="text-help"
				>
					{{ t(`displaysModule.hardware.${item.brightness}`) }}
				</span>
				<span
					v-for="message in problems(item)"
					:key="message"
					class="text-warning text-help"
				>
					{{ message }}
				</span>
				<div
					v-if="item.observed_at != null && item.value != null"
					class="flex flex-wrap items-center gap-2"
				>
					<status-tag
						:status="fresh(item) ? 'ok' : 'warn'"
						:label="t(fresh(item) ? 'displaysModule.hardware.reported' : 'displaysModule.hardware.stale')"
					/>
					<span class="tabular-nums">{{ formatValue(item, item.value) }}</span>
					<span class="text-help">{{ date(item.observed_at) }}</span>
				</div>
				<span
					v-else-if="modeFor(item) === 'rw' || modeFor(item) === 'ro'"
					class="text-help"
				>
					{{ t('displaysModule.hardware.noReading') }}
				</span>
				<div
					v-if="item.result"
					class="flex flex-wrap items-center gap-2"
					role="status"
				>
					<span class="text-help">{{ t('displaysModule.hardware.requested', { value: formatValue(item, item.requested) }) }}</span>
					<status-tag
						:status="item.result === 'applied' ? 'ok' : item.result === 'pending' ? 'info' : 'warn'"
						:label="t(`displaysModule.hardware.${item.result}`)"
					/>
				</div>
				<span
					v-if="item.result && !['pending', 'applied', 'superseded'].includes(item.result)"
					class="text-help"
				>
					{{ t('displaysModule.hardware.recovery') }}
				</span>
				<slot
					name="actions"
					:item="item"
				/>
			</div>
		</template>
	</el-card>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { RouterLink } from 'vue-router';

import { ElButton, ElCard } from 'element-plus';

import { KvGrid, StatusTag, useNumberFormat } from '../../../common';
import { RouteNames } from '../../devices/devices.constants';
import { type Hardware, type HardwareFunction, modeFor, settingFor } from '../display-hardware';

const props = defineProps<{ snapshot: Hardware | null; now: number; loading: boolean; failed: boolean; inDevice?: boolean }>();
const emit = defineEmits<{ (e: 'refresh'): void }>();
const { t, locale } = useI18n();
const { format } = useNumberFormat();

const date = (timestamp: number | null): string =>
	timestamp == null ? '—' : new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium', timeStyle: 'medium' }).format(timestamp);

const fresh = (item: HardwareFunction): boolean =>
	props.snapshot?.state === 'connected' && ['ro', 'rw'].includes(modeFor(item) ?? '') && item.fresh_until != null && item.fresh_until > props.now;

const problems = (item: HardwareFunction): string[] => {
	if (props.snapshot?.state !== 'connected') return [];
	const mode = modeFor(item);
	const messages: string[] = [];
	for (const operation of ['read', 'write', 'event'] as const) {
		const evidence = item[operation];
		const waiting = operation === 'write' && (mode === 'wo' || mode === 'rw') && !props.snapshot.ready;
		if (waiting || ['permission_denied', 'unsupported', 'unavailable'].includes(evidence)) {
			const reason = waiting ? 'unavailable' : evidence;
			messages.push(t(`displaysModule.hardware.${operation}`) + ' · ' + t(`displaysModule.hardware.${reason}`));
		}
	}
	if (!mode && !messages.length) messages.push(t('displaysModule.hardware.unavailable'));
	return messages;
};

const label = (item: HardwareFunction): string => {
	const setting = settingFor(item);
	if (setting) return t(setting === 'brightness' ? 'displaysModule.detail.settings.brightness' : `displaysModule.detail.peripherals.${setting}`);
	const name =
		item.channel === 'diagnostic_temperature' ? t('displaysModule.hardware.diagnostic') : t(`devicesModule.categories.channels.${item.channel}`);
	const peers = [...new Set(props.snapshot?.functions.filter((other) => other.channel === item.channel).map((other) => other.channel_id))];
	const suffix = peers.length > 1 ? ' ' + (peers.indexOf(item.channel_id) + 1) : '';
	if (item.channel === 'diagnostic_temperature' || item.channel === 'illuminance' || item.channel === 'proximity') return name + suffix;
	return (
		name +
		suffix +
		' · ' +
		(item.property === 'color_red' ? t('displaysModule.hardware.color') : t(`devicesModule.categories.channelsProperties.${item.property}`))
	);
};

const formatValue = (item: HardwareFunction, value: HardwareFunction['value']): string => {
	if (value == null) return '—';
	if (typeof value === 'boolean') {
		if (item.channel === 'proximity') return t(value ? 'displaysModule.hardware.near' : 'displaysModule.hardware.far');
		return t(value ? 'displaysModule.hardware.on' : 'displaysModule.hardware.off');
	}
	if (typeof value === 'string') return t(`displaysModule.hardware.${value}`);
	const unit = item.channel === 'diagnostic_temperature' ? ' °C' : item.channel === 'illuminance' ? ' lx' : item.channel === 'indicator' ? '' : ' %';
	return format(value, { maximumFractionDigits: 2 }) + unit;
};
</script>
