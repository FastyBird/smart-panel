import { type Page, expect, test } from '@playwright/test';

import { mockBackend } from './support/mock-backend';

/*
 * Growing the window from phone to tablet portrait swaps the phone app bar for the top bar, which holds the
 * breadcrumbs target. The breadcrumbs must flip in the same render as the shell: one render early, they teleported
 * into a top bar that was not there yet, came up empty and broke the routed page for every later navigation (#1822).
 */

const PHONE = { width: 390, height: 844 };
const TABLET = { width: 744, height: 1133 };

// An in-app navigation, as a click would make it: a reload would start the shell over at the new size
const navigate = async (page: Page, path: string): Promise<void> => {
	await page.evaluate(async (to) => {
		const app = (
			document.querySelector('#app') as unknown as {
				__vue_app__: { config: { globalProperties: { $router: { push: (to: string) => Promise<unknown> } } } };
			}
		).__vue_app__;

		await app.config.globalProperties.$router.push(to);
	}, path);
};

test('keeps the breadcrumbs and the page working when the window grows from phone to tablet', async ({ page, baseURL }) => {
	const errors: string[] = [];

	page.on('pageerror', (error) => errors.push(error.message));

	await mockBackend(page, baseURL!, []);
	await page.setViewportSize(PHONE);

	await page.goto('/devices');

	// The first visit waits for the dev server to compile the screen
	await expect(page.locator('[data-test-id="app-bar"] h1')).toBeVisible({ timeout: 30_000 });

	for (let round = 0; round < 3; round++) {
		await page.setViewportSize(TABLET);

		await expect(page.locator('#app-breadcrumbs')).not.toHaveText('');

		// Navigating after the resize still renders the next screen
		await navigate(page, '/spaces');

		await expect(page.locator('[data-test-id="view-header"] h1')).not.toHaveText('');
		await expect(page.locator('#app-breadcrumbs')).not.toHaveText('');

		await page.setViewportSize(PHONE);
		await navigate(page, '/devices');

		await expect(page.locator('[data-test-id="app-bar"] h1')).toBeVisible();
	}

	expect(errors.filter((message) => /Cannot read properties of null/.test(message))).toEqual([]);
});
