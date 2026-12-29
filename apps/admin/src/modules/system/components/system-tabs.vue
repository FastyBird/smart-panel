<template>
	<!-- The System page's sections, under its header: Info, Backups with their count, Logs. Each one is a route of its own,
	so they are links in a labelled nav (not ARIA tabs, which would point at panels that are not there) -->
	<nav
		:aria-label="t('systemModule.tabs.label')"
		class="px-3 tp:px-4 dt:px-6 pt-2"
		data-test-id="system-tabs"
	>
		<ul class="flex items-center gap-1 m-0 p-0 list-none border-b border-b-solid border-light overflow-x-auto">
			<li
				v-for="tab in tabs"
				:key="tab.name"
				class="shrink-0"
			>
				<router-link
					:to="{ name: ROUTES[tab.name] }"
					:aria-current="tab.name === props.active ? 'page' : undefined"
					:class="[
						'flex items-center gap-2 h-10 px-3 -mb-px text-[14px] no-underline border-b-2 border-b-solid whitespace-nowrap',
						'focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--el-color-primary)] focus-visible:outline-offset-[-2px]',
						tab.name === props.active
							? 'font-semibold text-[var(--fb-primary-text)] border-b-[var(--el-color-primary)]'
							: 'font-medium text-[var(--el-text-color-regular)] border-b-transparent hover:text-[var(--fb-primary-text)]',
					]"
					:data-test-id="`system-tab-${tab.name}`"
				>
					<icon
						:icon="tab.icon"
						width="18"
						height="18"
						aria-hidden="true"
					/>
					{{ tab.label }}
				</router-link>
			</li>
		</ul>
	</nav>
</template>

<script setup lang="ts">
import { computed, onMounted } from 'vue';
import { useI18n } from 'vue-i18n';
import { RouterLink } from 'vue-router';

import { Icon } from '@iconify/vue';

import { useBackups } from '../composables/useBackups';
import { RouteNames } from '../system.constants';

import type { SystemTabName, SystemTabsProps } from './system-tabs.types';

defineOptions({
	name: 'SystemTabs',
});

const props = withDefaults(defineProps<SystemTabsProps>(), {
	backupsCount: undefined,
});

const { t } = useI18n();

// The Backups tab counts the backups on disk. The Backups screen knows the number itself and hands it in, so it
// follows a create or a delete; elsewhere the tabs read the list once
const { backups, loading, failed, fetchBackups } = useBackups();

const count = computed<number | null>((): number | null => {
	if (props.backupsCount !== undefined) {
		return props.backupsCount;
	}

	return loading.value || failed.value ? null : backups.value.length;
});

const ROUTES: Record<SystemTabName, string> = {
	info: RouteNames.SYSTEM_INFO,
	backups: RouteNames.SYSTEM_BACKUPS,
	logs: RouteNames.SYSTEM_LOGS,
};

const tabs = computed<{ name: SystemTabName; label: string; icon: string }[]>(() => [
	{ name: 'info', label: t('systemModule.tabs.info'), icon: 'mdi:information-outline' },
	{
		name: 'backups',
		label: count.value === null ? t('systemModule.tabs.backups') : t('systemModule.tabs.backupsCount', { count: count.value }),
		icon: 'mdi:tray-arrow-down',
	},
	{ name: 'logs', label: t('systemModule.tabs.logs'), icon: 'mdi:history' },
]);

onMounted((): void => {
	if (props.backupsCount === undefined) {
		// A failed read leaves the tab without a count
		void fetchBackups();
	}
});
</script>
