<template>
	<!-- The System page's sections, under its header: Info, Backups with their count, Logs. Each tab is a route of its own -->
	<div
		class="px-3 tp:px-4 dt:px-6 pt-2"
		data-test-id="system-tabs"
	>
		<el-tabs
			:model-value="props.active"
			:aria-label="t('systemModule.tabs.label')"
			class="[&>.el-tabs__header]:mb-0 [&>.el-tabs__content]:hidden"
			@tab-change="onTabChange"
		>
			<el-tab-pane
				v-for="tab in tabs"
				:key="tab.name"
				:name="tab.name"
			>
				<template #label>
					<span
						class="flex items-center gap-2"
						:data-test-id="`system-tab-${tab.name}`"
					>
						<icon
							:icon="tab.icon"
							aria-hidden="true"
						/>
						{{ tab.label }}
					</span>
				</template>
			</el-tab-pane>
		</el-tabs>
	</div>
</template>

<script setup lang="ts">
import { computed, onMounted } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';

import { ElTabPane, ElTabs, type TabPaneName } from 'element-plus';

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
const router = useRouter();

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
		icon: 'mdi:backup-restore',
	},
	{ name: 'logs', label: t('systemModule.tabs.logs'), icon: 'mdi:console' },
]);

const onTabChange = (name: TabPaneName): void => {
	const tab = name as SystemTabName;

	if (tab !== props.active && tab in ROUTES) {
		router.push({ name: ROUTES[tab] });
	}
};

onMounted((): void => {
	if (props.backupsCount === undefined) {
		// A failed read leaves the tab without a count
		void fetchBackups();
	}
});
</script>
