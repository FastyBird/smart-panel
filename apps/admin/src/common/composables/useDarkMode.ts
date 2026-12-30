import { computed } from 'vue';

import { useDark, useStorage, useToggle } from '@vueuse/core';

import type { AppTheme, IUseDarkMode } from './types';

const THEME_STORAGE_KEY = 'fb-theme-appearance';

export const useDarkMode = (): IUseDarkMode => {
	// `auto` follows the device; every use of this composable shares the stored choice
	const theme = useStorage<AppTheme>(THEME_STORAGE_KEY, 'auto');

	const darkMode = useDark({ storageRef: theme });

	const isDark = computed<boolean>((): boolean => {
		return darkMode.value;
	});

	const toggleDark = useToggle(darkMode);

	return {
		theme,
		isDark,
		toggleDark,
	};
};
