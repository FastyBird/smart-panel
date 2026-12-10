/// <reference lib="dom" />
import { type Page, expect, test } from '@playwright/test';

import { mockBackend } from './support/mock-backend';

/*
 * Keyboard-only use of the shell and the add-device drawer (docs/admin-ui-design-spec.md, section 6): the skip link is
 * the first Tab stop, an opened form takes the focus on its first field, Escape closes it even from a select, and
 * the focus goes back to the button that opened it. 1440 px gets the modal drawer, 1700 px the docked form.
 */

// The first visit waits for the dev server to compile the devices screens
test.describe.configure({ timeout: 120_000 });

const focused = (page: Page) =>
	page.evaluate(() => {
		const element = document.activeElement as HTMLElement | null;

		return {
			testId: element?.getAttribute('data-test-id') ?? null,
			name: element?.getAttribute('name') ?? null,
			tag: element?.tagName ?? null,
			text: element?.textContent?.trim() ?? '',
		};
	});

for (const width of [1440, 1700]) {
	test(`skip link and the add-device form work from the keyboard at ${width} px`, async ({ page, baseURL }) => {
		await mockBackend(page, baseURL!, []);
		await page.setViewportSize({ width, height: 900 });
		await page.goto('/devices', { timeout: 60_000 });

		const manual = page.getByRole('button', { name: 'Manual configuration' }).first();

		await expect(manual).toBeVisible({ timeout: 60_000 });

		// The skip link comes first and shows once it has the focus
		await page.keyboard.press('Tab');
		expect((await focused(page)).testId).toBe('layout-skip-link');
		await expect(page.locator('[data-test-id="layout-skip-link"]')).toBeInViewport();

		// It lands in the page, so the next Tab is the page's first control rather than the sidebar
		await page.keyboard.press('Enter');
		expect((await focused(page)).tag).toBe('MAIN');
		await page.keyboard.press('Tab');
		expect((await focused(page)).text).toBe('Manual configuration');

		// The form takes the focus on its first field, with the focus ring
		await page.keyboard.press('Enter');
		await expect(page).toHaveURL(/\/devices\/add$/);
		await expect.poll(async () => (await focused(page)).name).toBe('plugin');
		await expect(page.locator('.el-select__wrapper:has(input[name="plugin"])')).toHaveCSS('outline-style', 'solid');

		// Escape closes it from the select, and the focus goes back to the button
		await page.keyboard.press('Escape');
		await expect(page).toHaveURL(/\/devices$/);
		await expect.poll(async () => (await focused(page)).text).toBe('Manual configuration');
	});
}

test('Tab stays inside the add-device drawer opened from its URL', async ({ page, baseURL }) => {
	await mockBackend(page, baseURL!, []);
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.goto('/devices/add', { timeout: 60_000 });

	await expect.poll(async () => (await focused(page)).name, { timeout: 60_000 }).toBe('plugin');

	const visited: (string | null)[] = [];

	for (let i = 0; i < 6; i++) {
		await page.keyboard.press('Tab');

		visited.push(await page.evaluate(() => (document.activeElement?.closest('.el-drawer') ? 'drawer' : (document.activeElement?.tagName ?? null))));
	}

	expect(visited.every((where) => where === 'drawer')).toBe(true);
});
