import { beforeEach, describe, expect, it, vi } from 'vitest';

import { flushPromises, mount } from '@vue/test-utils';

import ViewSystemBackups from './view-system-backups.vue';

const mocks = vi.hoisted(() => ({ query: {} as Record<string, string>, replace: vi.fn(), openCreateDialog: vi.fn() }));

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));

vi.mock('vue-meta', () => ({ useMeta: vi.fn() }));

vi.mock('vue-router', () => ({
	useRoute: () => ({ query: mocks.query }),
	useRouter: () => ({ replace: mocks.replace, resolve: () => ({ href: '/' }) }),
}));

vi.mock('../../../common', () => ({ AppBreadcrumbs: { render: () => null }, ViewHeader: { render: () => null } }));

vi.mock('../components/components', () => ({
	SystemBackups: {
		setup: (_: unknown, { expose }: { expose: (api: object) => void }) => {
			expose({ openCreateDialog: mocks.openCreateDialog, openUploadPicker: vi.fn(), backupsCount: 0 });

			return () => null;
		},
	},
	SystemTabs: { render: () => null },
}));

describe('ViewSystemBackups', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it('opens the create dialog when asked by the address, which then drops it', async () => {
		mocks.query = { create: '1' };

		mount(ViewSystemBackups);
		await flushPromises();

		expect(mocks.openCreateDialog).toHaveBeenCalledTimes(1);
		expect(mocks.replace).toHaveBeenCalledWith({ query: { create: undefined } });
	});

	it('opens nothing on its own', async () => {
		mocks.query = {};

		mount(ViewSystemBackups);
		await flushPromises();

		expect(mocks.openCreateDialog).not.toHaveBeenCalled();
	});
});
