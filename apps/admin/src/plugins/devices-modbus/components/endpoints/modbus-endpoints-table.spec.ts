import { afterEach, describe, expect, it, vi } from 'vitest';

import { type VueWrapper, flushPromises, mount } from '@vue/test-utils';

import { DevicesModbusPluginFraming } from '../../../../openapi.constants';
import type { IModbusEndpoint } from '../../store/endpoints.types';

import ModbusEndpointsTable from './modbus-endpoints-table.vue';

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({ t: (key: string) => key }),
}));

const endpoint = (overrides: Partial<IModbusEndpoint>): IModbusEndpoint => ({
	id: 'e1',
	name: 'Boiler room',
	host: '192.168.1.10',
	port: 502,
	framing: DevicesModbusPluginFraming.tcp,
	connectTimeoutMs: 1000,
	requestTimeoutMs: 1000,
	interRequestDelayMs: 0,
	maxInFlight: 1,
	enabled: true,
	createdAt: new Date(),
	updatedAt: null,
	...overrides,
});

describe('ModbusEndpointsTable', (): void => {
	let wrapper: VueWrapper;

	afterEach((): void => {
		wrapper.unmount();
	});

	const createWrapper = async (): Promise<void> => {
		wrapper = mount(ModbusEndpointsTable, {
			props: { endpoints: [endpoint({}), endpoint({ id: 'e2', name: 'Garage' })], health: {}, devices: [] },
			global: { stubs: { RouterLink: { template: '<a><slot /></a>' } } },
		});

		// The table renders its rows a tick after it was mounted
		await flushPromises();
	};

	it('opens the Edit drawer from a row click or Enter on a focused row, as endpoints have no detail page', async (): Promise<void> => {
		await createWrapper();

		const rows = wrapper.findAll('.el-table__body tr.el-table__row');

		expect(rows[1]!.attributes('tabindex')).toBe('0');

		await rows[1]!.trigger('click');
		await rows[0]!.trigger('keydown', { key: 'Enter' });

		expect(wrapper.emitted('edit')?.map(([item]) => (item as IModbusEndpoint).id)).toEqual(['e2', 'e1']);
	});

	it('does not open the row from its switch or its remove button', async (): Promise<void> => {
		await createWrapper();

		await wrapper.findAll('.el-switch')[0]!.trigger('click');
		await wrapper.findAll('.el-button--danger')[0]!.trigger('click');

		expect(wrapper.emitted('toggle')).toHaveLength(1);
		expect(wrapper.emitted('remove')).toHaveLength(1);
		expect(wrapper.emitted('edit')).toBeUndefined();
	});
});
