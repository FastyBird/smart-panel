<template>
	<el-dropdown
		trigger="click"
		@command="onLanguageChange"
	>
		<!-- The language code, as the top bar has it on the canvas; the full names are in the menu -->
		<el-button
			:aria-label="`${currentCode}, ${currentLabel}`"
			text
			class="language-switcher__trigger"
			data-test-id="language-switcher"
		>
			{{ currentCode }}
		</el-button>

		<template #dropdown>
			<el-dropdown-menu>
				<el-dropdown-item
					v-for="loc in supportedLocales"
					:key="loc.value"
					:command="loc.value"
					:class="{ 'is-active': loc.value === currentLocale }"
				>
					<span class="mr-2">{{ loc.flag }}</span>
					<span>{{ loc.label }}</span>
				</el-dropdown-item>
			</el-dropdown-menu>
		</template>
	</el-dropdown>
</template>

<script setup lang="ts">
import { computed } from 'vue';

import { ElButton, ElDropdown, ElDropdownItem, ElDropdownMenu } from 'element-plus';

import type { AppLocale } from '../../locales';
import { useLanguage } from '../composables/useLanguage';

defineOptions({
	name: 'LanguageSwitcher',
});

const emit = defineEmits<{
	(e: 'change', locale: AppLocale): void;
}>();

const { currentLocale, supportedLocales } = useLanguage();

const currentCode = computed<string>((): string => currentLocale.value.split('-')[0]!.toUpperCase());

const currentLabel = computed<string>((): string => supportedLocales.value.find((l) => l.value === currentLocale.value)?.label ?? '');

const onLanguageChange = (locale: AppLocale): void => {
	currentLocale.value = locale;
	emit('change', locale);
};
</script>

<style scoped>
.language-switcher__trigger {
	padding: 0 8px;
	color: var(--el-text-color-secondary);
	font-size: 13px;
	font-weight: 600;
}

.is-active {
	color: var(--fb-primary-text);
	font-weight: 600;
}
</style>
