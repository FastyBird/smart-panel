import { computed, defineComponent, h } from 'vue';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { type VueWrapper, flushPromises, mount } from '@vue/test-utils';

import { UsersModuleUserRole } from '../../../openapi.constants';
import { RouteNames as DevicesRouteNames } from '../../devices/devices.constants';
import { SNAPSHOT_REFRESH_MS } from '../cameras.constants';
import { useCamerasSnapshotInterval } from '../composables/useCamerasSnapshotInterval';

import ViewCameras from './view-cameras.vue';

const mocks = vi.hoisted(() => ({
	routerPush: vi.fn(),
	role: null as unknown as { value: string },
}));

vi.mock('vue-i18n', () => ({
	useI18n: () => ({
		t: (key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key),
	}),
}));

vi.mock('vue-meta', () => ({
	useMeta: () => ({ meta: {} }),
}));

vi.mock('vue-router', () => ({
	useRouter: () => ({ push: mocks.routerPush, resolve: (to: unknown) => to }),
}));

vi.mock('../../../common', async () => {
	const { defineComponent: defineVueComponent, h: hyper } = await import('vue');

	const Stub = defineVueComponent({
		setup(_, { slots }) {
			return () => hyper('div', [slots.default?.(), slots.actions?.()]);
		},
	});

	return { AppBreadcrumbs: Stub, ViewHeader: Stub };
});

vi.mock('../components/components', () => ({
	CamerasGrid: defineComponent({ name: 'CamerasGrid', setup: () => () => h('div') }),
}));

vi.mock('../../auth/composables/useSession', async () => {
	const { ref: vueRef } = await import('vue');

	mocks.role = vueRef<string>('admin');

	return { useSession: () => ({ profile: computed(() => ({ role: mocks.role.value })) }) };
});

describe('ViewCameras', () => {
	let wrapper: VueWrapper;

	beforeEach(() => {
		mocks.routerPush.mockReset();
		mocks.role.value = UsersModuleUserRole.admin;
		useCamerasSnapshotInterval().setIntervalMs(SNAPSHOT_REFRESH_MS);
	});

	afterEach(() => {
		wrapper?.unmount();
		window.localStorage.clear();
	});

	it('names the snapshot interval in the header menu and changes it', async () => {
		wrapper = mount(ViewCameras);

		const trigger = wrapper.find('[data-test-id="cameras-snapshot-interval-trigger"]');

		expect(trigger.text()).toContain('camerasModule.snapshotInterval.seconds:{"seconds":10}');

		wrapper.findComponent({ name: 'ElDropdown' }).vm.$emit('command', 60_000);
		await flushPromises();

		expect(useCamerasSnapshotInterval().intervalMs.value).toBe(60_000);
		expect(trigger.text()).toContain('camerasModule.snapshotInterval.minute');
	});

	it('opens the device wizard picker from Add camera', async () => {
		wrapper = mount(ViewCameras);

		const add = wrapper.find('[data-test-id="cameras-add"]');

		expect(add.classes()).toContain('el-button--primary');

		await add.trigger('click');

		expect(mocks.routerPush).toHaveBeenCalledWith({ name: DevicesRouteNames.DEVICES_WIZARD_SELECT });
	});

	it('offers Add camera only to those who may add devices', () => {
		mocks.role.value = UsersModuleUserRole.user;

		wrapper = mount(ViewCameras);

		expect(wrapper.find('[data-test-id="cameras-add"]').exists()).toBe(false);
		expect(wrapper.find('[data-test-id="cameras-snapshot-interval-trigger"]').exists()).toBe(true);
	});

	it('keeps the add button after the interval menu', () => {
		wrapper = mount(ViewCameras);

		const menu = wrapper.find('[data-test-id="cameras-snapshot-interval-trigger"]').element;
		const add = wrapper.find('[data-test-id="cameras-add"]').element;

		expect(menu.compareDocumentPosition(add) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
	});
});
