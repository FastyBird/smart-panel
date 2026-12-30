<template>
	<div
		class="flex flex-col"
		data-test-id="notifications-inbox-list"
	>
		<!-- The list side of the inbox (template 7): newest first under a heading per day, the open row highlighted, unread
		     rows in bold with a dot. A chronological feed, so it grows with Load older rather than pages. On phone every
		     row is a card of its own -->
		<state-view
			v-if="props.items.length === 0 && props.loading"
			kind="loading"
			icon="mdi:bell-outline"
			:title="t('notificationsModule.texts.notifications.loading')"
		/>

		<state-view
			v-else-if="props.items.length === 0 && props.filtersActive"
			kind="empty"
			icon="mdi:filter-multiple-outline"
			:title="t('notificationsModule.texts.notifications.noFilteredNotifications')"
		>
			<template #action>
				<el-button
					plain
					data-test-id="reset-notifications-filters-empty"
					@click="emit('reset-filters')"
				>
					{{ t('notificationsModule.buttons.resetFilters.title') }}
				</el-button>
			</template>
		</state-view>

		<state-view
			v-else-if="props.items.length === 0"
			kind="empty"
			icon="mdi:bell-check-outline"
			:title="t('notificationsModule.texts.notifications.noNotifications')"
		/>

		<section
			v-for="group in groups"
			:key="group.period"
			:aria-label="t(`notificationsModule.headings.periods.${group.period}`)"
			data-test-id="notifications-inbox-group"
		>
			<h3
				:class="['m-0 pt-3 pb-1.5 text-[11.5px] leading-[18px] font-600 uppercase tracking-[0.06em] text-secondary', isPhone ? 'px-1' : 'px-4']"
				aria-hidden="true"
			>
				{{ t(`notificationsModule.headings.periods.${group.period}`) }}
			</h3>

			<ul :class="['m-0 p-0 list-none', isPhone ? 'flex flex-col gap-1' : '']">
				<li
					v-for="notification in group.items"
					:key="notification.id"
					:class="[
						'relative flex items-center gap-2.5',
						isPhone ? 'p-3 bg-surface border border-solid border-light rounded-lg' : 'px-4 py-2',
						notification.id === props.activeId ? 'bg-primary-soft' : isPhone ? '' : 'hover:bg-fill-light',
					]"
					:data-unread="notification.readAt === null ? 'true' : undefined"
					data-test-id="notifications-inbox-row"
				>
					<!-- As wide as the icon it stands in for, so the titles stay where they are -->
					<span
						v-if="props.selecting"
						:class="['flex items-center justify-center shrink-0', isPhone ? 'w-9 h-9' : 'w-8 h-8']"
					>
						<el-checkbox
							:model-value="props.selectedIds.includes(notification.id)"
							:aria-label="t('notificationsModule.aria.select', { title: notification.title })"
							class="h-auto!"
							data-test-id="notifications-inbox-select"
							@update:model-value="toggleSelected(notification.id)"
						/>
					</span>
					<notification-icon
						v-else
						:severity="notification.severity"
						:source="notification.source"
						:size="isPhone ? 36 : 32"
					/>

					<button
						:aria-current="notification.id === props.activeId ? 'true' : undefined"
						:tabindex="props.selecting ? -1 : undefined"
						class="flex items-start gap-2.5 flex-1 min-w-0 p-0 border-0 bg-transparent text-left font-inherit text-inherit cursor-pointer before:content-[''] before:absolute before:inset-0"
						type="button"
						data-test-id="notifications-inbox-open"
						@click="onRow(notification.id)"
					>
						<span class="flex flex-col flex-1 min-w-0">
							<span class="flex items-center gap-2 min-w-0">
								<span :class="['flex-1 min-w-0 truncate text-[14px] leading-[20px] text-default', notification.readAt === null ? 'font-600' : '']">
									{{ notification.title }}
								</span>
								<span
									v-if="notification.occurrences > 1"
									class="shrink-0 px-1.5 rounded-full bg-fill text-[11.5px] leading-[18px] font-600 text-regular"
								>
									×{{ notification.occurrences }}
								</span>
								<span class="shrink-0 text-help">{{ rowTime(notification.createdAt, group.period) }}</span>
							</span>
							<span class="text-help truncate">{{ notification.message || sourceName(notification.source) }}</span>
						</span>

						<!-- The space is kept on read rows, so the times line up -->
						<span class="flex items-center shrink-0 w-2 h-5">
							<span
								v-if="notification.readAt === null"
								:aria-label="t('notificationsModule.fields.notifications.readAt.no')"
								role="img"
								class="w-2 h-2 rounded-full bg-primary"
							/>
						</span>
					</button>
				</li>
			</ul>
		</section>

		<div
			v-if="props.hasMore && props.items.length > 0"
			class="flex justify-center py-4"
		>
			<el-button
				plain
				:loading="props.loading"
				data-test-id="load-more-notifications"
				@click="emit('load-more')"
			>
				{{ t('notificationsModule.buttons.loadMore.title') }}
			</el-button>
		</div>
	</div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElButton, ElCheckbox } from 'element-plus';

import { useNow } from '@vueuse/core';

import { StateView, useDayTime, useSizeClass } from '../../../common';
import { useNotificationSources } from '../composables/composables';
import { type NotificationPeriod, notificationPeriod } from '../notifications.utils';
import type { INotification } from '../store/notifications.store.schemas';

import NotificationIcon from './notification-icon.vue';

defineOptions({
	name: 'NotificationsInboxList',
});

const props = withDefaults(
	defineProps<{
		items: INotification[];
		/** The notification open in the detail */
		activeId?: INotification['id'] | null;
		/** Rows are being picked for a bulk action: a checkbox stands in for the icon and a row no longer opens */
		selecting?: boolean;
		/** The rows picked for a bulk action (`v-model:selected-ids`) */
		selectedIds: INotification['id'][];
		loading: boolean;
		filtersActive: boolean;
		hasMore: boolean;
	}>(),
	{
		activeId: null,
		selecting: false,
	}
);

const emit = defineEmits<{
	(e: 'open', id: INotification['id']): void;
	(e: 'load-more'): void;
	(e: 'reset-filters'): void;
	(e: 'update:selected-ids', ids: INotification['id'][]): void;
}>();

const { t, locale } = useI18n();
const { isPhone } = useSizeClass();
const { formatTime } = useDayTime();
const { sourceName } = useNotificationSources();

const PERIODS: NotificationPeriod[] = ['today', 'yesterday', 'week', 'older'];

// So the headings move on at midnight on a page that stays open
const now = useNow({ interval: 60_000 });

const groups = computed<{ period: NotificationPeriod; items: INotification[] }[]>(() =>
	PERIODS.map((period) => ({ period, items: props.items.filter((item) => notificationPeriod(item.createdAt, now.value) === period) })).filter(
		(group) => group.items.length > 0
	)
);

const rowTime = (date: Date, period: NotificationPeriod): string => {
	if (period === 'week') {
		return new Intl.DateTimeFormat(locale.value, { weekday: 'short' }).format(date);
	}

	return period === 'older' ? new Intl.DateTimeFormat(locale.value, { day: 'numeric', month: 'short' }).format(date) : formatTime(date);
};

const toggleSelected = (id: INotification['id']): void => {
	emit(
		'update:selected-ids',
		props.selectedIds.includes(id) ? props.selectedIds.filter((selectedId) => selectedId !== id) : [...props.selectedIds, id]
	);
};

const onRow = (id: INotification['id']): void => {
	if (props.selecting) {
		toggleSelected(id);
	} else {
		emit('open', id);
	}
};
</script>
