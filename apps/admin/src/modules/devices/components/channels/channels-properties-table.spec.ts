import { ref } from 'vue';

import { describe, expect, it, vi } from 'vitest';

import { mount } from '@vue/test-utils';

import { StateView } from '../../../../common';
import type { IChannelProperty } from '../../store/channels.properties.store.types';

import ChannelsPropertiesTable from './channels-properties-table.vue';
import DisplayPropertyPermission from './display-property-permission.vue';

vi.mock('../../composables/useChannel', () => ({
	useChannel: () => ({ channel: ref({ category: 'screen', type: 'devices-display' }) }),
}));

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({ t: (key: string) => key, te: () => true, locale: ref('en-US') }),
}));

vi.mock('../../../../common', async () => {
	const actual = await vi.importActual('../../../../common');

	return {
		...actual,
		useNumberFormat: () => ({ format: (value: number, options?: Intl.NumberFormatOptions) => new Intl.NumberFormat('en-US', options).format(value) }),
	};
});

const mountTable = (props: Record<string, unknown> = {}) =>
	mount(ChannelsPropertiesTable, {
		props: {
			items: [],
			totalRows: 0,
			sortBy: undefined,
			sortDir: null,
			loading: false,
			filtersActive: false,
			...props,
		},
		global: { stubs: { DevicesRowActions: true } },
	});

describe('ChannelsPropertiesTable', () => {
	it('keeps negotiated descriptors read-only and leaves ordinary property rows editable', async () => {
		const managed = { type: 'devices-display', id: 'one', channel: 'screen', category: 'brightness' };
		const wrapper = mountTable();
		const table = wrapper.getComponent({ name: 'ElTable' });
		table.vm.$emit('row-click', managed);
		expect(wrapper.emitted('edit')).toBeUndefined();
		table.vm.$emit('row-click', { ...managed, type: 'ordinary' });
		expect(wrapper.emitted('edit')).toEqual([['one']]);
		const property = (permissions: string[]) => ({ ...managed, permissions }) as IChannelProperty;
		const column = mount(DisplayPropertyPermission, { props: { property: property(['ro']) } });
		for (const permissions of [['ro'], ['wo'], ['rw'], ['ro', 'wo'], ['ev'], []]) {
			await column.setProps({ property: property(permissions) });
			expect(column.text()).toBe(permissions.length === 1 && permissions[0] !== 'ev' ? 'devicesModule.permissions.' + permissions[0] : '—');
		}
	});

	it('tells loading, no properties yet and no results for the filters apart', async () => {
		const loading = mountTable({ loading: true }).findComponent(StateView);

		expect(loading.props('kind')).toBe('loading');

		const none = mountTable().findComponent(StateView);

		expect(none.props()).toMatchObject({ kind: 'empty', title: 'devicesModule.texts.channelsProperties.noProperties' });

		const wrapper = mountTable({ totalRows: 3, filtersActive: true });
		const filtered = wrapper.findComponent(StateView);

		expect(filtered.props()).toMatchObject({ kind: 'empty', title: 'devicesModule.texts.channelsProperties.noFilteredProperties' });

		await filtered.find('button').trigger('click');

		expect(wrapper.emitted('reset-filters')).toHaveLength(1);
	});

	it.each([
		[{ dataType: 'uchar', format: [0, 100] }, '0 – 100'],
		[{ dataType: 'float', format: [0, null] }, '≥ 0'],
		[{ dataType: 'float', format: [0.0001, 0.0004] }, '0.0001 – 0.0004'],
		[{ dataType: 'float', format: [null, 16] }, '≤ 16'],
		[{ dataType: 'uchar', format: ['0', '100'] }, '0 – 100'],
		[{ dataType: 'float', format: ['', 'high'] }, '—'],
		[{ dataType: 'enum', format: ['off', 'on', 'auto'] }, 'off, on, auto'],
		[{ dataType: 'bool', format: null }, '—'],
	])('shows the range of %o as "%s"', (definition, expected) => {
		const item = { id: 'p1', channel: 'c1', name: 'Level', category: 'level', permissions: ['ro'], unit: null, value: null, ...definition };
		const wrapper = mountTable({ items: [item], totalRows: 1 });

		// Element Plus renders no rows without a layout, so the cell's text is read from the component
		expect((wrapper.vm as unknown as { range: (property: unknown) => string }).range(item)).toBe(expected);
	});

	it.each([
		[{ step: 0.001, invalid: -999 }, 'devicesModule.texts.channelsProperties.step · devicesModule.texts.channelsProperties.invalid'],
		[{ step: null, invalid: 0 }, 'devicesModule.texts.channelsProperties.invalid'],
		[{ step: null, invalid: null }, ''],
	])('names the step and the invalid value of %o', (definition, expected) => {
		const vm = mountTable().vm as unknown as { constraints: (property: unknown) => string };

		expect(vm.constraints(definition)).toBe(expected);
	});
});
