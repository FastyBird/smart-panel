import { beforeEach, describe, expect, it, vi } from 'vitest';

import { flushPromises, shallowMount } from '@vue/test-utils';

import { ApiRequestTimeoutError } from '../../../common';
import { devicesStoreKey } from '../../../modules/devices/store/keys';
import { modbusEndpointsStoreKey } from '../store/keys';

import ViewModbusEndpoints from './view-modbus-endpoints.vue';

const endpoint = { id: 'e1', name: 'Gateway', host: '10.0.0.5', port: 502, framing: 'tcp', enabled: true };
const flash = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() }));
const confirm = vi.hoisted(() => vi.fn());
const endpointsStore = {
	data: {} as Record<string, unknown>,
	health: {},
	fetch: vi.fn(),
	findAll: vi.fn(() => []),
	fetchHealth: vi.fn(),
	edit: vi.fn(),
	remove: vi.fn(),
};
const devicesStore = { fetch: vi.fn(), findAll: vi.fn(() => []) };

vi.mock('vue-i18n', async () => {
	const actual = await vi.importActual('vue-i18n');

	return { ...actual, useI18n: () => ({ t: (key: string) => key }) };
});
vi.mock('element-plus', async () => {
	const actual = await vi.importActual('element-plus');

	return { ...actual, ElMessageBox: { confirm } };
});
vi.mock('vue-meta', () => ({ useMeta: vi.fn() }));
vi.mock('vue-router', async () => {
	const actual = await vi.importActual('vue-router');

	return { ...actual, useRouter: () => ({ push: vi.fn(), resolve: (to: unknown) => to }) };
});

vi.mock('../../../common', async () => {
	const actual = await vi.importActual('../../../common');

	return {
		...actual,
		useFlashMessage: () => flash,
		injectStoresManager: () => ({
			getStore: (key: symbol) => (key === modbusEndpointsStoreKey ? endpointsStore : key === devicesStoreKey ? devicesStore : {}),
		}),
	};
});

vi.mock('../composables/useModbusEndpointsHealth', () => ({
	useModbusEndpointsHealth: () => ({ refresh: vi.fn(() => Promise.resolve()) }),
}));

const mountView = async () => {
	const wrapper = shallowMount(ViewModbusEndpoints, { global: { directives: { loading: {} } } });
	await flushPromises();

	return wrapper;
};

describe('ViewModbusEndpoints', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		endpointsStore.data = { e1: endpoint };
		endpointsStore.fetch.mockResolvedValue([endpoint]);
		devicesStore.fetch.mockResolvedValue([]);
	});

	it('keeps the endpoints manageable and warns when only the device list fails', async () => {
		devicesStore.fetch.mockRejectedValue(new Error('Devices unavailable'));

		const wrapper = await mountView();

		expect(wrapper.findComponent({ name: 'ModbusEndpointsTable' }).exists()).toBe(true);
		expect(wrapper.find('[data-test-id="modbus-endpoints-devices-failed"]').exists()).toBe(true);
	});

	it('shows the error instead of the table when the endpoints fail to load', async () => {
		endpointsStore.fetch.mockRejectedValue(new Error('Endpoints unavailable'));
		endpointsStore.data = {};

		const wrapper = await mountView();

		expect(wrapper.findComponent({ name: 'ModbusEndpointsTable' }).exists()).toBe(false);
		expect(wrapper.find('[data-test-id="modbus-endpoints-devices-failed"]').exists()).toBe(false);
		expect(wrapper.findAllComponents({ name: 'ElAlert' }).map((alert) => alert.props('title'))).toEqual(['Endpoints unavailable']);
	});

	it('keeps Add disabled until the endpoint list has loaded', async () => {
		let finish!: () => void;
		endpointsStore.fetch.mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));

		const wrapper = shallowMount(ViewModbusEndpoints, {
			global: { directives: { loading: {} }, stubs: { ViewHeader: { template: '<div><slot name="actions" /></div>' } } },
		});
		await flushPromises();

		const add = () => wrapper.findAllComponents({ name: 'ElButton' }).find((button) => button.attributes('data-test-id') === 'modbus-endpoints-add');

		expect(add()?.props('disabled')).toBe(true);

		finish();
		await flushPromises();

		expect(add()?.props('disabled')).toBe(false);
	});

	it('retries a failed endpoint load and shows the table once it succeeds', async () => {
		endpointsStore.fetch.mockRejectedValueOnce(new Error('Endpoints unavailable'));

		const wrapper = shallowMount(ViewModbusEndpoints, { global: { directives: { loading: {} }, renderStubDefaultSlot: true } });
		await flushPromises();

		expect(wrapper.findComponent({ name: 'ModbusEndpointsTable' }).exists()).toBe(false);

		await wrapper
			.findAllComponents({ name: 'ElButton' })
			.find((button) => button.attributes('data-test-id') === 'modbus-endpoints-retry')!
			.vm.$emit('click');
		await flushPromises();

		expect(endpointsStore.fetch).toHaveBeenCalledTimes(2);
		expect(wrapper.findComponent({ name: 'ModbusEndpointsTable' }).exists()).toBe(true);
	});

	it('keeps the error and hides the table while a retry is pending and after it fails', async () => {
		endpointsStore.fetch.mockRejectedValueOnce(new Error('Endpoints unavailable'));

		const wrapper = shallowMount(ViewModbusEndpoints, { global: { directives: { loading: {} }, renderStubDefaultSlot: true } });
		await flushPromises();

		const retry = () =>
			wrapper.findAllComponents({ name: 'ElButton' }).find((button) => button.attributes('data-test-id') === 'modbus-endpoints-retry')!;
		const errorShown = () => wrapper.findAllComponents({ name: 'ElAlert' }).some((alert) => alert.props('title') === 'Endpoints unavailable');

		let fail!: (error: Error) => void;
		endpointsStore.fetch.mockReturnValueOnce(new Promise((_resolve, reject) => (fail = reject)));

		retry().vm.$emit('click');
		await flushPromises();

		expect(errorShown()).toBe(true);
		expect(retry().props('loading')).toBe(true);
		expect(wrapper.findComponent({ name: 'ModbusEndpointsTable' }).exists()).toBe(false);

		fail(new Error('Endpoints unavailable'));
		await flushPromises();

		expect(errorShown()).toBe(true);
		expect(wrapper.findComponent({ name: 'ModbusEndpointsTable' }).exists()).toBe(false);
	});

	it('shows the endpoints and enables Add while the device list is still loading', async () => {
		let finishDevices!: () => void;
		devicesStore.fetch.mockReturnValue(new Promise<void>((resolve) => (finishDevices = resolve)));

		const wrapper = shallowMount(ViewModbusEndpoints, {
			global: { directives: { loading: {} }, stubs: { ViewHeader: { template: '<div><slot name="actions" /></div>' } } },
		});
		await flushPromises();

		const add = wrapper.findAllComponents({ name: 'ElButton' }).find((button) => button.attributes('data-test-id') === 'modbus-endpoints-add');

		expect(add?.props('disabled')).toBe(false);
		expect(wrapper.findComponent({ name: 'ModbusEndpointsTable' }).exists()).toBe(true);

		finishDevices();
		await flushPromises();

		expect(wrapper.find('[data-test-id="modbus-endpoints-devices-failed"]').exists()).toBe(false);
	});

	it('shows the table without a warning when both lists load', async () => {
		const wrapper = await mountView();

		expect(wrapper.findComponent({ name: 'ModbusEndpointsTable' }).exists()).toBe(true);
		expect(wrapper.find('[data-test-id="modbus-endpoints-devices-failed"]').exists()).toBe(false);
	});

	it('flashes the translated timeout message when saving an endpoint times out', async () => {
		endpointsStore.edit.mockRejectedValue(new ApiRequestTimeoutError(30_000));

		const wrapper = await mountView();
		wrapper.findComponent({ name: 'ModbusEndpointsTable' }).vm.$emit('toggle', endpoint, false);
		await flushPromises();

		expect(flash.error).toHaveBeenCalledWith('application.messages.requestTimedOut');
	});

	it('flashes the translated timeout message when removing an endpoint times out', async () => {
		confirm.mockResolvedValue('confirm');
		endpointsStore.remove.mockRejectedValue(new ApiRequestTimeoutError(30_000));

		const wrapper = await mountView();
		wrapper.findComponent({ name: 'ModbusEndpointsTable' }).vm.$emit('remove', endpoint);
		await flushPromises();

		expect(flash.error).toHaveBeenCalledWith('application.messages.requestTimedOut', { duration: 0 });
	});
});
