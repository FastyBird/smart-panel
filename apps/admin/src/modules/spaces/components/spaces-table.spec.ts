import { ref } from 'vue';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { type VueWrapper, flushPromises, mount } from '@vue/test-utils';

import { SpaceType } from '../spaces.constants';
import type { ISpace } from '../store/spaces.store.types';

import SpacesRowList from './spaces-row-list.vue';
import SpacesTable from './spaces-table.vue';

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({ t: (key: string) => key }),
}));

vi.mock('../../../common', async () => {
	const actual = await vi.importActual('../../../common');

	return { ...actual, useSizeClass: () => ({ isTabletPortrait: ref(false) }) };
});

// Rooms have a configure page, zones do not
vi.mock('../composables', () => ({
	useSpaceConfigureRoute: () => ({
		configureRoute: (space: ISpace) => (space.type === SpaceType.ROOM ? { name: 'configure', params: { id: space.id } } : null),
	}),
}));

const space = (overrides: Partial<ISpace>): ISpace => ({
	id: 'room-1',
	name: 'Kitchen',
	description: null,
	type: SpaceType.ROOM,
	category: null,
	icon: null,
	displayOrder: 0,
	parentId: null,
	suggestionsEnabled: false,
	statusWidgets: null,
	createdAt: new Date(),
	updatedAt: null,
	draft: false,
	...overrides,
});

const items: ISpace[] = [space({}), space({ id: 'zone-1', name: 'Ground floor', type: SpaceType.ZONE })];

const stubs = {
	SpacesTableColumnActions: { name: 'SpacesTableColumnActions', template: '<div />' },
	SpacesTableColumnPlugin: { name: 'SpacesTableColumnPlugin', template: '<div />' },
	SpacesEmpty: { name: 'SpacesEmpty', template: '<div />' },
};

describe('SpacesTable', (): void => {
	let wrapper: VueWrapper;

	afterEach((): void => {
		wrapper.unmount();
	});

	const createWrapper = async (): Promise<void> => {
		wrapper = mount(SpacesTable, {
			props: {
				items,
				totalRows: items.length,
				loading: false,
				filtersActive: false,
				filters: { search: undefined, types: [] },
			},
			global: { stubs },
		});

		// The table renders its rows a tick after it was mounted
		await flushPromises();
	};

	it('opens the configure page of a space whose type has one, and the Edit drawer otherwise', async (): Promise<void> => {
		await createWrapper();

		const rows = wrapper.findAll('.el-table__body tr.el-table__row');

		await rows[0]!.trigger('click');
		await rows[1]!.trigger('click');

		expect(wrapper.emitted('configure')).toEqual([[{ name: 'configure', params: { id: 'room-1' } }]]);
		expect(wrapper.emitted('edit')).toEqual([['zone-1']]);
	});

	it('opens the same view on Enter on a focused row', async (): Promise<void> => {
		await createWrapper();

		const rows = wrapper.findAll('.el-table__body tr.el-table__row');

		expect(rows[0]!.attributes('tabindex')).toBe('0');

		await rows[0]!.trigger('keydown', { key: 'Enter' });
		await rows[1]!.trigger('keydown', { key: 'Enter' });

		expect(wrapper.emitted('configure')).toEqual([[{ name: 'configure', params: { id: 'room-1' } }]]);
		expect(wrapper.emitted('edit')).toEqual([['zone-1']]);
	});
});

describe('SpacesRowList', (): void => {
	it('opens the same view from a phone row as the table does', async (): Promise<void> => {
		const wrapper = mount(SpacesRowList, {
			props: { items, loading: false, filtersActive: false },
			global: { stubs },
		});

		const rows = wrapper.findAll('[data-test-id="spaces-row"]');

		await rows[0]!.trigger('click');
		await rows[1]!.trigger('click');

		expect(wrapper.emitted('configure')).toEqual([[{ name: 'configure', params: { id: 'room-1' } }]]);
		expect(wrapper.emitted('edit')).toEqual([['zone-1']]);

		wrapper.unmount();
	});
});
