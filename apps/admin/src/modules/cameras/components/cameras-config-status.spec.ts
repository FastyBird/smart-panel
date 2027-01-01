import { afterEach, describe, expect, it, vi } from 'vitest';

import { enableAutoUnmount, mount } from '@vue/test-utils';

import CamerasConfigStatus from './cameras-config-status.vue';

enableAutoUnmount(afterEach);

const mocks = vi.hoisted(() => ({ release: vi.fn(), startPolling: vi.fn() }));

vi.mock('../../../common', () => ({
	injectStoresManager: () => ({ getStore: () => ({ startPolling: mocks.startPolling, status: { relay: {} }, stale: true }) }),
}));

describe('CamerasConfigStatus', () => {
	it('shows the relay status and keeps it up to date while it is shown', () => {
		mocks.startPolling.mockReturnValue(mocks.release);

		const wrapper = mount(CamerasConfigStatus, {
			global: { stubs: { RelayStatusPanel: { name: 'RelayStatusPanel', props: ['status', 'stale'], template: '<div />' } } },
		});

		expect(wrapper.findComponent({ name: 'RelayStatusPanel' }).props()).toEqual({ status: { relay: {} }, stale: true });
		expect(mocks.startPolling).toHaveBeenCalledTimes(1);
		expect(mocks.release).not.toHaveBeenCalled();

		wrapper.unmount();

		expect(mocks.release).toHaveBeenCalledTimes(1);
	});
});
