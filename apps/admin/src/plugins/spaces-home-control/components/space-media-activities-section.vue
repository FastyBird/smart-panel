<template>
	<section
		id="media-activities"
		aria-labelledby="media-activities-title"
		class="scroll-mt-4 bg-surface border border-solid border-light rounded-lg overflow-hidden"
		data-test-id="space-media-activities"
	>
		<!-- What each media activity switches on; the activities themselves are fixed -->
		<header class="flex items-center gap-2.5 px-4 py-3 border-b border-b-solid border-light">
			<domain-icon domain="media" />
			<div class="flex flex-col flex-1 min-w-0">
				<h2
					id="media-activities-title"
					class="m-0 text-card-title"
				>
					{{ t('spacesHomeControlPlugin.configure.activities.title') }}
				</h2>
				<span class="text-help">{{ t('spacesHomeControlPlugin.configure.activities.description') }}</span>
			</div>
		</header>

		<div
			v-if="props.failed"
			class="flex flex-wrap items-center justify-between gap-2 px-4 py-3"
			role="alert"
		>
			<span class="text-help text-danger!">{{ t('spacesHomeControlPlugin.configure.activities.loadFailed') }}</span>
			<el-button
				link
				type="primary"
				data-test-id="space-media-activities-retry"
				@click="emit('retry')"
			>
				{{ t('spacesModule.buttons.retry.title') }}
			</el-button>
		</div>
		<el-skeleton
			v-else-if="waiting"
			:rows="2"
			animated
			class="px-4 py-3"
		/>
		<p
			v-else-if="!hasMedia"
			class="m-0 px-4 py-3 text-help"
			data-test-id="space-media-activities-empty"
		>
			{{ t('spacesHomeControlPlugin.configure.empty.media') }}
		</p>

		<el-table
			v-else
			:data="rows"
			row-key="key"
			table-layout="fixed"
			data-test-id="space-media-activities-table"
		>
			<el-table-column
				:label="t('spacesHomeControlPlugin.configure.activities.activity')"
				min-width="120"
			>
				<template #default="{ row }">
					<span class="text-row-title">{{ row.name }}</span>
				</template>
			</el-table-column>
			<el-table-column
				v-for="slot in SLOTS"
				:key="slot"
				:label="t(`spacesHomeControlPlugin.media.activities.activePanel.${slot}`)"
				min-width="150"
			>
				<template #default="{ row }">
					<span
						:class="['block truncate', row[slot] === MISSING ? 'text-danger' : row[slot] ? 'text-regular' : 'text-muted']"
						:title="slotLabel(row[slot])"
					>
						{{ slotLabel(row[slot]) }}
					</span>
				</template>
			</el-table-column>
			<el-table-column
				width="60"
				align="right"
			>
				<template #default="{ row }">
					<el-button
						text
						size="small"
						class="px-1.5!"
						:aria-label="t('spacesHomeControlPlugin.configure.activities.edit', { activity: row.name })"
						:data-test-id="`space-media-activities-edit-${row.key}`"
						@click="emit('edit', row.key)"
					>
						<template #icon>
							<icon icon="mdi:pencil-outline" />
						</template>
					</el-button>
				</template>
			</el-table-column>
		</el-table>
	</section>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElButton, ElSkeleton, ElTable, ElTableColumn } from 'element-plus';

import { Icon } from '@iconify/vue';

import { DomainIcon } from '../../../common';
import { useMediaLabels } from '../composables/useMediaLabels';
import { MediaActivityKey } from '../composables/useSpaceMedia';

import type { ISpaceMediaActivitiesSectionProps } from './space-media-activities-section.types';

defineOptions({
	name: 'SpaceMediaActivitiesSection',
});

const props = withDefaults(defineProps<ISpaceMediaActivitiesSectionProps>(), {
	loading: false,
	failed: false,
});

const emit = defineEmits<{
	(e: 'edit', activity: MediaActivityKey): void;
	(e: 'retry'): void;
}>();

const { t } = useI18n();
const { endpointName, inputName } = useMediaLabels();

const SLOTS = ['display', 'audio', 'source', 'remote'] as const;

type SlotValue = string | typeof MISSING | null;
type ActivityRow = { key: MediaActivityKey; name: string } & Record<(typeof SLOTS)[number], SlotValue>;

// The slot is set to a device that the space no longer has
const MISSING = Symbol('missing');

const hasMedia = computed<boolean>((): boolean => props.endpoints.length > 0 || props.bindings.length > 0);

// Either one alone would show activities as not set, or their devices as missing
const waiting = computed<boolean>((): boolean => props.loading && (props.endpoints.length === 0 || props.bindings.length === 0));

// "HDMI 1 · Living room TV": the input an activity picks says more than the device alone
const target = (endpointId: string | null | undefined, inputId?: string | null): SlotValue => {
	if (!endpointId) {
		return null;
	}

	const endpoint = props.endpoints.find((row) => row.endpointId === endpointId);

	// While either is read again the activities may be ahead of the devices
	if (!endpoint) {
		return props.loading ? '…' : MISSING;
	}

	return inputId ? `${inputName(inputId)} · ${endpointName(endpoint)}` : endpointName(endpoint);
};

const slotLabel = (value: SlotValue): string => {
	if (value === MISSING) {
		return t('spacesHomeControlPlugin.configure.activities.missing');
	}

	return value ?? t('spacesHomeControlPlugin.media.activities.status.unconfigured');
};

const rows = computed<ActivityRow[]>((): ActivityRow[] =>
	[MediaActivityKey.watch, MediaActivityKey.listen, MediaActivityKey.gaming, MediaActivityKey.background].map((key) => {
		const binding = props.bindings.find((row) => row.activityKey === key);

		return {
			key,
			name: t(`spacesHomeControlPlugin.media.activityLabels.${key}`),
			display: target(binding?.displayEndpointId, binding?.displayInputId),
			audio: target(binding?.audioEndpointId, binding?.audioInputId),
			source: target(binding?.sourceEndpointId, binding?.sourceInputId),
			remote: target(binding?.remoteEndpointId),
		};
	})
);
</script>
