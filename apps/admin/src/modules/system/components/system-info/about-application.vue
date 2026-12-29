<template>
	<!-- The About card: the application and the system it runs on, and where to follow it -->
	<el-card
		shadow="never"
		body-class="flex flex-col gap-4 p-4!"
		data-test-id="about-application"
	>
		<template #header>
			<h2 class="text-card-title m-0">{{ t('systemModule.headings.system.about') }}</h2>
		</template>

		<kv-grid
			:items="items"
			:cols="3"
		/>

		<ul
			:aria-label="t('systemModule.labels.about.links')"
			class="flex flex-wrap gap-x-4 gap-y-1 m-0 p-0 list-none"
		>
			<li
				v-for="link in LINKS"
				:key="link.href"
			>
				<a
					:href="link.href"
					class="inline-flex items-center gap-1.5 text-help no-underline hover:underline"
					target="_blank"
					rel="noopener noreferrer"
				>
					<icon
						:icon="link.icon"
						aria-hidden="true"
					/>
					{{ link.label }}
				</a>
			</li>
		</ul>
	</el-card>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElCard } from 'element-plus';

import { Icon } from '@iconify/vue';

import { KvGrid, type KvGridItem } from '../../../../common';
import { formatUptime } from '../../utils/system.utils';

import type { IAboutApplicationProps } from './about-application.types';

defineOptions({
	name: 'AboutApplication',
});

const props = withDefaults(defineProps<IAboutApplicationProps>(), {
	configPath: null,
});

const { t } = useI18n();

const items = computed<KvGridItem[]>((): KvGridItem[] => [
	{ label: t('systemModule.systemInfo.version'), value: __APP_VERSION__ },
	{
		label: t('systemModule.systemInfo.os'),
		value: [props.systemInfo?.os.distro, props.systemInfo?.os.release].filter((part) => part).join(' '),
	},
	{ label: t('systemModule.systemInfo.osPlatform'), value: props.systemInfo?.os.platform },
	{ label: t('systemModule.systemInfo.uptime'), value: formatUptime(props.systemInfo?.os.uptime) },
	{ label: t('systemModule.systemInfo.timezone'), value: props.systemInfo?.os.timezone },
	{ label: t('systemModule.systemInfo.configPath'), value: props.configPath, mono: true },
]);

// Brand names, the same in every language
const LINKS: { href: string; icon: string; label: string }[] = [
	{ href: 'https://github.com/fastybird', icon: 'mdi:github', label: 'GitHub' },
	{ href: 'https://x.com/fastybird', icon: 'fa6-brands:x-twitter', label: 'X' },
	{ href: 'https://discord.gg/HPRJ2GzK', icon: 'mdi:discord', label: 'Discord' },
	{ href: 'https://www.facebook.com/fastybird', icon: 'mdi:facebook', label: 'Facebook' },
];
</script>
