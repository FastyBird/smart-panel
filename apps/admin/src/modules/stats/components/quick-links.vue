<template>
	<!-- Template 6: the Quick actions panel -->
	<el-card
		shadow="never"
		body-class="p-3!"
		data-test-id="quick-links"
	>
		<template #header>
			<h2 class="text-card-title m-0">{{ t('statsModule.headings.quickLinks') }}</h2>
		</template>

		<ul class="grid grid-cols-2 gap-2 m-0 p-0 list-none">
			<li
				v-for="action in ACTIONS"
				:key="action.label"
				class="min-w-0"
			>
				<router-link
					:to="action.to"
					class="flex items-center gap-2.5 h-full box-border px-3 py-2.5 rounded-[var(--el-border-radius-base)] border border-solid border-light text-default text-body no-underline hover:border-primary hover:text-primary"
				>
					<icon
						:icon="action.icon"
						width="18"
						height="18"
						class="shrink-0 text-secondary"
						aria-hidden="true"
					/>
					<span class="min-w-0 break-words">{{ t(action.label) }}</span>
				</router-link>
			</li>
		</ul>
	</el-card>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { type RouteLocationRaw, RouterLink } from 'vue-router';

import { ElCard } from 'element-plus';

import { Icon } from '@iconify/vue';

import { RouteNames as AutomationsModuleRouteNames } from '../../automations/automations.constants';
import { RouteNames as DevicesModuleRouteNames } from '../../devices';
import { RouteNames as DisplaysModuleRouteNames } from '../../displays';
import { RouteNames as SystemModuleRouteNames } from '../../system';

defineOptions({
	name: 'QuickLinks',
});

const { t } = useI18n();

const ACTIONS: { icon: string; label: string; to: RouteLocationRaw }[] = [
	{ icon: 'mdi:plus', label: 'statsModule.buttons.addDevice.title', to: { name: DevicesModuleRouteNames.DEVICES_WIZARD_SELECT } },
	{ icon: 'mdi:sitemap-outline', label: 'statsModule.buttons.newAutomation.title', to: { name: AutomationsModuleRouteNames.AUTOMATIONS_ADD } },
	{ icon: 'mdi:monitor', label: 'statsModule.buttons.displays.title', to: { name: DisplaysModuleRouteNames.DISPLAYS } },
	{ icon: 'mdi:download-outline', label: 'statsModule.buttons.backups.title', to: { name: SystemModuleRouteNames.SYSTEM_BACKUPS } },
];
</script>
