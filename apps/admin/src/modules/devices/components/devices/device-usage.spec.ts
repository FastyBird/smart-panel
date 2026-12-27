import { ref } from 'vue';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { RouterLinkStub, mount } from '@vue/test-utils';

import { ModuleRoutes as DashboardRoutes } from '../../../dashboard/router';
import { ModuleRoutes as ScenesRoutes } from '../../../scenes/router';
import type { IDeviceUsageItem } from '../../composables/useDeviceUsage';
import type { IDevice } from '../../store/devices.store.types';

import DeviceUsage from './device-usage.vue';

const usage = vi.hoisted(() => ({ scenes: null as unknown, pages: null as unknown }));

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({ t: (key: string) => key }),
}));
vi.mock('../../composables/composables', () => ({ useDeviceUsage: () => usage }));

type Route = { name?: unknown; children?: Route[] };

const names = (routes: Route[]): unknown[] => routes.flatMap((route) => [route.name, ...names(route.children ?? [])]);

const mountUsage = (scenes: IDeviceUsageItem[] | null, pages: IDeviceUsageItem[] | null) => {
	usage.scenes = ref(scenes);
	usage.pages = ref(pages);

	return mount(DeviceUsage, { props: { device: { id: 'device-1' } as IDevice }, global: { stubs: { RouterLink: RouterLinkStub } } });
};

const links = (wrapper: ReturnType<typeof mountUsage>) =>
	wrapper.findAllComponents(RouterLinkStub).map((link) => link.props('to') as { name: string });

describe('DeviceUsage', () => {
	const known = names([...(ScenesRoutes as Route[]), ...(DashboardRoutes as Route[])]);

	beforeEach(() => {
		vi.clearAllMocks();
	});

	it('opens the only scene and the only page at once', () => {
		const to = links(mountUsage([{ id: 's1', name: 'Evening' }], [{ id: 'p1', name: 'Home' }]));

		expect(to).toEqual([expect.objectContaining({ params: { id: 's1' } }), expect.objectContaining({ params: { id: 'p1' } })]);
		// A name no route has would break the whole page
		expect(to.every(({ name }) => known.includes(name))).toBe(true);
	});

	it('names more of them and opens their list', () => {
		const wrapper = mountUsage(
			[
				{ id: 's1', name: 'Evening' },
				{ id: 's2', name: 'Morning' },
			],
			[]
		);

		expect(wrapper.find('[data-test-id="device-usage-scenes"]').text()).toContain('Evening, Morning');
		expect(links(wrapper).every((to) => !('params' in to) && known.includes(to.name))).toBe(true);
	});

	it('shows a dash for a list that could not be read', () => {
		expect(mountUsage(null, []).find('[data-test-id="device-usage-scenes"]').text()).toContain('—');
	});
});
