import { createMemoryHistory, createRouter, useRouter } from 'vue-router';

import { type Mock, describe, expect, it, vi } from 'vitest';

import { useMenu } from '../../../common/composables/useMenu';
import { RouteNames } from '../config.constants';

import { ModuleRoutes } from './index';

vi.mock('vue-router', async () => {
	const actual = await vi.importActual('vue-router');

	return {
		...actual,
		useRouter: vi.fn(),
	};
});

vi.mock('../../../common/services/account-manager', () => ({
	injectAccountManager: vi.fn(() => undefined),
}));

vi.mock('../../../common/services/router-guards', () => ({
	injectRouterGuard: vi.fn(() => ({
		handle: vi.fn().mockReturnValue(true),
	})),
}));

const createConfigRouter = () =>
	createRouter({
		history: createMemoryHistory(),
		routes: [{ path: '/', name: 'root', component: { render: () => null }, children: ModuleRoutes }],
	});

describe('config module routes', () => {
	it('shows Configuration as a single navigation item without children', () => {
		const router = createConfigRouter();

		(useRouter as Mock).mockReturnValue(router);

		const { mainMenuItems } = useMenu();

		expect(Object.keys(mainMenuItems)).toEqual([RouteNames.CONFIG]);
		expect(mainMenuItems[RouteNames.CONFIG]?.children).toEqual({});
	});

	it.each([
		['/config/modules', RouteNames.CONFIG_MODULES],
		['/config/plugins', RouteNames.CONFIG_PLUGINS],
		['/config/modules/devices-module', RouteNames.CONFIG_MODULE_EDIT],
		['/config/plugins/devices-shelly-ng', RouteNames.CONFIG_PLUGIN_EDIT],
	])('keeps the deep link %s working under the Configuration item', (path, name) => {
		const router = createConfigRouter();

		const resolved = router.resolve(path);

		expect(resolved.name).toBe(name);
		expect(resolved.matched.map((record) => record.name)).toContain(RouteNames.CONFIG);
	});

	it('redirects the Configuration item to the configuration page', () => {
		const router = createConfigRouter();

		const redirect = router.getRoutes().find((record) => record.name === RouteNames.CONFIG)?.redirect as () => unknown;

		expect(redirect()).toEqual({ name: RouteNames.CONFIG_MODULES });
	});
});
