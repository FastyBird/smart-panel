import { computed } from 'vue';

import { createGlobalState, useDark, useStorage, useToggle } from '@vueuse/core';

import type { AppTheme, IUseDarkMode } from './types';

const THEME_STORAGE_KEY = 'fb-theme-appearance';

// One state for the whole app, which outlives the component that changes it: a save that comes back after its form was
// left still stores and applies the theme
export const useDarkMode = createGlobalState((): IUseDarkMode => {
	// `auto` follows the device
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
});
