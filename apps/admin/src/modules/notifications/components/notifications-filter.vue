<template>
	<div data-test-id="notifications-filter">
		<!-- The inbox filter bar, sized for the list pane: all or unread in the row, status, severity and source in the
		     filters drawer. Notifications are filtered by the backend and have no free-text search, so the shared
		     list-filter-bar (always with a search field) does not fit here -->
		<div :class="['flex items-center gap-1', isPhone ? 'pb-1' : 'pl-3 pr-2 py-3 border-b border-b-solid border-light']">
			<div
				v-if="isPhone"
				:aria-label="t('notificationsModule.fields.filters.unread.title')"
				class="flex items-center gap-2"
				role="group"
			>
				<button
					v-for="option in readOptions"
					:key="String(option.value)"
					:aria-pressed="innerFilters.unread === option.value"
					:class="[
						'h-9 px-4 border border-solid rounded-full font-inherit text-[14px] cursor-pointer',
						innerFilters.unread === option.value
							? 'border-[var(--el-color-primary)] bg-primary-soft text-primary font-600'
							: 'border-default bg-surface text-regular',
					]"
					type="button"
					data-test-id="notifications-filter-chip"
					@click="innerFilters.unread = option.value"
				>
					{{ option.label }}
				</button>
			</div>
			<el-segmented
				v-else
				v-model="innerFilters.unread"
				:options="readOptions"
				:aria-label="t('notificationsModule.fields.filters.unread.title')"
				data-test-id="notifications-filter-read"
			/>

			<span class="flex-1" />

			<el-tooltip
				:content="t('notificationsModule.buttons.select.title')"
				placement="top"
			>
				<el-button
					:aria-label="t('notificationsModule.buttons.select.title')"
					:aria-pressed="props.selecting"
					:type="props.selecting ? 'primary' : undefined"
					text
					circle
					:bg="props.selecting"
					data-test-id="select-notifications"
					@click="emit('update:selecting', !props.selecting)"
				>
					<template #icon>
						<icon icon="mdi:checkbox-multiple-outline" />
					</template>
				</el-button>
			</el-tooltip>

			<el-tooltip
				:content="t('notificationsModule.headings.notifications.adjustFilters')"
				placement="top"
			>
				<el-badge
					:value="drawerFilterCount"
					:hidden="drawerFilterCount === 0"
					type="primary"
				>
					<el-button
						:aria-label="t('notificationsModule.headings.notifications.adjustFilters')"
						text
						circle
						data-test-id="adjust-notifications-filters"
						@click="drawerOpen = true"
					>
						<template #icon>
							<icon icon="mdi:filter-variant" />
						</template>
					</el-button>
				</el-badge>
			</el-tooltip>
		</div>

		<div
			v-if="props.selectedCount > 0"
			:class="[
				'flex flex-wrap items-center gap-2 px-4 py-2 bg-primary-soft border-b border-b-solid border-primary-soft',
				isPhone ? 'mt-1 rounded-lg' : '',
			]"
			data-test-id="notifications-filter-bulk"
		>
			<span
				class="text-card-title"
				role="status"
			>
				{{ t('application.bulkActions.selected', { count: props.selectedCount }) }}
			</span>

			<span class="flex-1" />

			<el-button
				type="primary"
				text
				data-test-id="notifications-clear-selection"
				@click="emit('clear-selection')"
			>
				{{ t('application.listFilterBar.clearSelection') }}
			</el-button>

			<div class="flex flex-wrap items-center gap-2 w-full">
				<el-button
					v-for="action in BULK_ACTIONS"
					:key="action.key"
					plain
					size="small"
					class="ml-0!"
					:data-test-id="`bulk-${action.key}`"
					@click="emit('bulk-action', action.key)"
				>
					{{ t(action.label) }}
				</el-button>

				<!-- Spec section 4: the destructive action lives in the more menu -->
				<el-tooltip
					:content="t('notificationsModule.buttons.more.title')"
					placement="top"
				>
					<el-dropdown
						trigger="click"
						placement="bottom-end"
						@command="emit('bulk-action', 'delete')"
					>
						<el-button
							:aria-label="t('notificationsModule.buttons.more.title')"
							text
							circle
							size="small"
							data-test-id="bulk-more"
						>
							<template #icon>
								<icon icon="mdi:dots-horizontal" />
							</template>
						</el-button>

						<template #dropdown>
							<el-dropdown-menu>
								<el-dropdown-item
									command="delete"
									class="text-danger!"
									data-test-id="bulk-delete"
								>
									{{ t('application.bulkActions.delete') }}
								</el-dropdown-item>
							</el-dropdown-menu>
						</template>
					</el-dropdown>
				</el-tooltip>
			</div>
		</div>

		<el-drawer
			v-model="drawerOpen"
			:title="t('notificationsModule.headings.notifications.adjustFilters')"
			:size="isPhone ? '100%' : '320px'"
			direction="rtl"
			append-to-body
			data-test-id="notifications-filter-drawer"
		>
			<list-notifications-adjust
				v-if="drawerOpen"
				v-model:filters="innerFilters"
				:filters-active="props.filtersActive"
				@reset-filters="emit('reset-filters')"
			/>
		</el-drawer>
	</div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElBadge, ElButton, ElDrawer, ElDropdown, ElDropdownItem, ElDropdownMenu, ElSegmented, ElTooltip } from 'element-plus';

import { Icon } from '@iconify/vue';
import { useVModel } from '@vueuse/core';

import { useSizeClass } from '../../../common';
import type { INotificationsFilter } from '../schemas/list.schemas';

import ListNotificationsAdjust from './list-notifications-adjust.vue';

defineOptions({
	name: 'NotificationsFilter',
});

const props = withDefaults(
	defineProps<{
		filters: INotificationsFilter;
		filtersActive: boolean;
		selectedCount?: number;
		/** Rows are being picked for a bulk action (`v-model:selecting`) */
		selecting?: boolean;
		unreadCount?: number;
	}>(),
	{
		selectedCount: 0,
		selecting: false,
		unreadCount: 0,
	}
);

const emit = defineEmits<{
	(e: 'update:filters', filters: INotificationsFilter): void;
	(e: 'update:selecting', selecting: boolean): void;
	(e: 'reset-filters'): void;
	(e: 'bulk-action', key: string): void;
	(e: 'clear-selection'): void;
}>();

const { t } = useI18n();
const { isPhone } = useSizeClass();

// The reversible actions as buttons; Delete is in the more menu after them
const BULK_ACTIONS: { key: string; label: string }[] = [
	{ key: 'mark-read', label: 'notificationsModule.buttons.markRead.title' },
	{ key: 'mark-unread', label: 'notificationsModule.buttons.markUnread.title' },
	{ key: 'dismiss', label: 'notificationsModule.buttons.dismiss.title' },
];

const innerFilters = useVModel(props, 'filters', emit);

const readOptions = computed<{ label: string; value: boolean }[]>((): { label: string; value: boolean }[] => {
	const unread = t('notificationsModule.fields.filters.unread.options.unread');

	return [
		{ label: t('notificationsModule.fields.filters.unread.options.all'), value: false },
		{ label: isPhone.value && props.unreadCount > 0 ? `${unread} · ${props.unreadCount}` : unread, value: true },
	];
});

const drawerOpen = ref<boolean>(false);

// The filters only the drawer shows, so the button tells there is more set than the row reveals
const drawerFilterCount = computed<number>(
	(): number => (innerFilters.value.status !== 'all' ? 1 : 0) + (innerFilters.value.severity.length > 0 ? 1 : 0) + (innerFilters.value.source ? 1 : 0)
);
</script>
