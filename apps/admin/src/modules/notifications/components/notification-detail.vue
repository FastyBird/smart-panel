<template>
	<article
		:class="['flex flex-col flex-1 min-h-0', isPhone ? 'gap-3' : 'overflow-y-auto']"
		:aria-labelledby="`notification-${props.notification.id}-title`"
		data-test-id="notification-detail"
	>
		<!-- The detail of one notification, for the right pane of the inbox and for its own page below tablet landscape.
		     Presentation only: the inbox runs the actions, because it also owns the list query -->
		<div :class="isPhone ? 'bg-surface border border-solid border-light rounded-lg' : ''">
			<header :class="['flex items-start gap-3.5', isPhone ? 'px-4 pt-4' : 'px-4 py-4 tl:px-6 tl:py-5 border-b border-b-solid border-light']">
				<notification-icon
					:severity="props.notification.severity"
					:source="props.notification.source"
					:size="40"
				/>

				<div class="flex flex-col gap-1.5 flex-1 min-w-0">
					<h2
						:id="`notification-${props.notification.id}-title`"
						:class="['m-0 text-section break-words', isPhone ? 'text-[18px]!' : '']"
					>
						{{ props.notification.title }}
					</h2>
					<div class="flex flex-wrap items-center gap-2">
						<notification-severity-tag :severity="props.notification.severity" />
						<!-- On phone the app bar names the source and the time -->
						<template v-if="!isPhone">
							<span
								class="inline-flex items-center h-5 px-2 rounded-[4px] border border-solid border-default text-[12.5px] leading-[18px] text-regular"
								data-test-id="notification-detail-source"
							>
								{{ sourceName(props.notification.source) }}
							</span>
							<span
								class="text-help"
								data-test-id="notification-detail-meta"
							>
								{{ metaLine }}
							</span>
						</template>
					</div>
				</div>

				<!-- On phone these are the actions of the app bar -->
				<div
					v-if="!isPhone"
					class="flex items-center gap-1 shrink-0"
				>
					<el-tooltip
						:content="toggleReadLabel"
						placement="top"
					>
						<el-button
							:aria-label="toggleReadLabel"
							plain
							class="px-2!"
							data-test-id="toggle-read-notification"
							@click="emit('mark-read', props.notification.id, props.notification.readAt === null)"
						>
							<template #icon>
								<icon :icon="props.notification.readAt === null ? 'mdi:check' : 'mdi:inbox-outline'" />
							</template>
						</el-button>
					</el-tooltip>

					<el-tooltip
						:content="t('application.bulkActions.delete')"
						placement="top"
					>
						<el-button
							:aria-label="t('application.bulkActions.delete')"
							plain
							class="px-2! ml-0!"
							data-test-id="remove-notification"
							@click="emit('remove', props.notification.id)"
						>
							<template #icon>
								<icon icon="mdi:trash-can-outline" />
							</template>
						</el-button>
					</el-tooltip>
				</div>
			</header>

			<div :class="['flex flex-col gap-[22px] max-w-[760px]', isPhone ? 'p-4' : 'px-4 py-5 tl:px-6']">
				<p
					v-if="props.notification.message"
					class="m-0 text-body whitespace-pre-wrap break-words"
					data-test-id="notification-detail-message"
				>
					{{ props.notification.message }}
				</p>

				<section
					v-if="dataItems.length > 0"
					class="flex flex-col gap-2"
					data-test-id="notification-detail-data"
				>
					<h3 class="m-0 text-card-title">{{ t('notificationsModule.headings.notifications.data') }}</h3>
					<dl class="m-0 border border-solid border-light rounded-lg overflow-hidden font-mono text-[12.5px] leading-[18px]">
						<div
							v-for="(item, index) in dataItems"
							:key="item.label"
							:class="[
								'grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] tp:grid-cols-[160px_minmax(0,1fr)]',
								index > 0 ? 'border-t border-t-solid border-light' : '',
							]"
						>
							<dt class="px-3 py-1.5 bg-fill-light text-regular break-words">{{ item.label }}</dt>
							<dd class="m-0 px-3 py-1.5 text-default break-words">{{ item.value }}</dd>
						</div>
					</dl>
				</section>

				<section
					class="flex flex-col gap-2"
					data-test-id="notification-detail-lifecycle"
				>
					<h3 class="m-0 text-card-title">{{ t('notificationsModule.headings.notifications.lifecycle') }}</h3>
					<ol class="m-0 p-0 list-none">
						<li
							v-for="(step, index) in lifecycle"
							:key="step.key"
							:data-done="step.done ? 'true' : undefined"
							:data-step="step.key"
							class="relative flex items-start gap-3 pb-2 last:pb-0"
						>
							<!-- The line to the next step -->
							<span
								v-if="index < lifecycle.length - 1"
								class="absolute left-[4.5px] top-[18px] bottom-[-4px] w-px bg-[var(--el-border-color)]"
								aria-hidden="true"
							/>
							<span
								:class="['shrink-0 w-2.5 h-2.5 mt-1.5 box-border rounded-full', step.done ? 'bg-primary' : 'border-2 border-solid border-default']"
								aria-hidden="true"
							/>
							<span :class="['shrink-0 w-[88px] text-body', step.done ? 'text-default' : 'text-secondary']">{{ step.label }}</span>
							<span class="min-w-0 text-body text-secondary">{{ step.text }}</span>
						</li>
					</ol>
				</section>
			</div>
		</div>

		<!-- On phone full-width buttons that stay in view at the bottom of the page -->
		<div
			v-if="props.notification.actions.length > 0 || props.notification.dismissedAt === null"
			:class="
				isPhone
					? 'sticky bottom-0 z-1 mt-auto flex flex-col gap-2 py-3 bg-page [&_.el-button]:w-full [&_.el-button]:h-11!'
					: 'flex flex-wrap gap-2 px-4 pb-5 tl:px-6'
			"
			data-test-id="notification-detail-footer"
		>
			<notification-actions :notification="props.notification" />

			<el-button
				v-if="props.notification.dismissedAt === null"
				plain
				class="ml-0!"
				data-test-id="dismiss-notification"
				@click="emit('dismiss', props.notification.id)"
			>
				{{ t('notificationsModule.buttons.dismiss.title') }}
			</el-button>
		</div>
	</article>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElButton, ElTooltip } from 'element-plus';

import { Icon } from '@iconify/vue';

import { useDayTime, useSizeClass } from '../../../common';
import { NotificationsModuleNotificationKind } from '../../../openapi.constants';
import { useNotificationSources } from '../composables/composables';
import type { INotification } from '../store/notifications.store.schemas';

import NotificationActions from './notification-actions.vue';
import NotificationIcon from './notification-icon.vue';
import NotificationSeverityTag from './notification-severity-tag.vue';

defineOptions({
	name: 'NotificationDetail',
});

const props = defineProps<{
	notification: INotification;
}>();

const emit = defineEmits<{
	(e: 'mark-read', id: INotification['id'], read: boolean): void;
	(e: 'dismiss', id: INotification['id']): void;
	(e: 'remove', id: INotification['id']): void;
}>();

const { t } = useI18n();
const { isPhone } = useSizeClass();
const { formatDayTime } = useDayTime();
const { sourceName } = useNotificationSources();

const toggleReadLabel = computed<string>((): string =>
	props.notification.readAt === null ? t('notificationsModule.buttons.markRead.title') : t('notificationsModule.buttons.markUnread.title')
);

const metaLine = computed<string>((): string =>
	[
		formatDayTime(props.notification.createdAt),
		props.notification.occurrences > 1
			? t('notificationsModule.fields.notifications.occurrences.total', { count: props.notification.occurrences }, props.notification.occurrences)
			: null,
	]
		.filter((part): part is string => part !== null)
		.join(' · ')
);

const dataItems = computed<{ label: string; value: string }[]>((): { label: string; value: string }[] =>
	Object.entries(props.notification.data ?? {}).map(([label, value]) => ({ label, value: value === null ? '—' : String(value) }))
);

interface LifecycleStep {
	key: string;
	label: string;
	text: string;
	done: boolean;
}

// The backend keeps the time of the first occurrence only, so the repeats are counted without the time of the last one
const lifecycle = computed<LifecycleStep[]>((): LifecycleStep[] => {
	const { createdAt, occurrences, readAt, dismissedAt, resolvedAt, kind } = props.notification;

	const step = (key: string, date: Date | null): LifecycleStep => ({
		key,
		label: t(`notificationsModule.fields.notifications.${key}.title`),
		text: date ? formatDayTime(date) : t('notificationsModule.fields.notifications.notYet'),
		done: date !== null,
	});

	return [
		step('createdAt', createdAt),
		...(occurrences > 1
			? [
					{
						key: 'occurrences',
						label: t('notificationsModule.fields.notifications.occurrences.title'),
						text: t('notificationsModule.fields.notifications.occurrences.more', { count: occurrences - 1 }, occurrences - 1),
						done: true,
					},
				]
			: []),
		step('readAt', readAt),
		...(dismissedAt ? [step('dismissedAt', dismissedAt)] : []),
		// Only a condition ends; an event has simply happened
		...(resolvedAt || kind === NotificationsModuleNotificationKind.issue ? [step('resolvedAt', resolvedAt)] : []),
	];
});
</script>
