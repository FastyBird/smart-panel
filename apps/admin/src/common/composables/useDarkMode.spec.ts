import { effectScope, nextTick } from 'vue';

import { beforeEach, describe, expect, it } from 'vitest';

import { useDarkMode } from './useDarkMode';

describe('useDarkMode', () => {
	beforeEach(async () => {
		useDarkMode().theme.value = 'light';
		await nextTick();
	});

	it('returns correct computed values', () => {
		const { isDark, theme } = useDarkMode();

		expect(isDark.value).toBe(false);
		expect(theme.value).toBe('light');
	});

	it('toggles dark mode', () => {
		const { isDark, toggleDark } = useDarkMode();

		toggleDark();
		expect(isDark.value).toBe(true);

		toggleDark();
		expect(isDark.value).toBe(false);
	});

	it('shares the chosen theme between its uses', async () => {
		const first = useDarkMode();
		const second = useDarkMode();

		first.theme.value = 'dark';
		await nextTick();

		expect(second.theme.value).toBe('dark');
		expect(second.isDark.value).toBe(true);
		expect(localStorage.getItem('fb-theme-appearance')).toBe('dark');
		expect(document.documentElement.classList.contains('dark')).toBe(true);
	});

	it('stores and applies the theme after its user is gone, as a late answer to a save does', async () => {
		const scope = effectScope();
		const { theme } = scope.run(() => useDarkMode())!;

		scope.stop();
		theme.value = 'dark';
		await nextTick();

		expect(localStorage.getItem('fb-theme-appearance')).toBe('dark');
		expect(document.documentElement.classList.contains('dark')).toBe(true);
	});
});
