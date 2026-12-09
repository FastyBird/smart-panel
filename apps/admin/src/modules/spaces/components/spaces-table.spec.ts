import { ref } from 'vue';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { type VueWrapper, flushPromises, mount } from '@vue/test-utils';

import { SpaceType } from '../spaces.constants';
import type { ISpacesZoneGroup } from '../spaces.utils';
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
vi.mock('../composables', async () => {
	const { computed } = await vi.importActual<typeof import('vue')>('vue');

	return {
		useSpaceConfigureRoute: () => ({
			configureRoute: (space: ISpace) => (space.type === SpaceType.ROOM ? { name: 'configure', params: { id: space.id } } : null),
		}),
		useSpaces: () => ({ spaces: computed(() => allSpaces) }),
		// Kitchen has three devices; the displays are still loading
		useSpacesListCounts: () => ({
			deviceCount: (space: ISpace) => (space.id === 'room-1' ? 3 : 0),
			displayCount: () => null,
			fetchCounts: async () => {},
		}),
	};
});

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

const allSpaces: ISpace[] = [space({ parentId: 'zone-1' }), items[1]!];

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

	const createWrapper = async (extra: Partial<{ items: ISpace[]; groups: ISpacesZoneGroup[] }> = {}): Promise<void> => {
		wrapper = mount(SpacesTable, {
			props: {
				items,
				...extra,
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
	it('shows the parent zone and the device count, and a dash for a count still loading', async (): Promise<void> => {
		await createWrapper({ items: [allSpaces[0]!] });

		const row = wrapper.find('.el-table__body tr.el-table__row');

		expect(row.text()).toContain('Ground floor');
		expect(row.find('[data-test-id="spaces-devices-count"]').text()).toBe('3');
		expect(row.find('[data-test-id="spaces-displays-count"]').text()).toBe('—');
	});

	it('puts a header row above each zone group, which opens nothing and folds its rooms', async (): Promise<void> => {
		const kitchen = allSpaces[0]!;
		const zone = items[1]!;

		await createWrapper({
			items: [kitchen, zone],
			groups: [
				{ id: 'zone:zone-1', zone, spaceIds: [kitchen.id] },
				{ id: 'none', zone: null, spaceIds: [zone.id] },
			],
		});

		let rows = wrapper.findAll('.el-table__body tr.el-table__row');

		// Ground floor header, Kitchen, Not in a zone header, Ground floor
		expect(rows).toHaveLength(4);

		const headers = wrapper.findAll('[data-test-id="spaces-group-header"]');

		expect(headers[0]!.text()).toContain('Ground floor');
		expect(headers[0]!.text()).toContain('spacesModule.table.groups.rooms');
		expect(headers[1]!.text()).toContain('spacesModule.table.groups.noZone');

		// The header spans the columns up to the actions, and is no Tab stop
		expect(rows[0]!.findAll('td').length).toBeLessThan(rows[1]!.findAll('td').length);
		expect(rows[0]!.attributes('tabindex')).toBeUndefined();

		await rows[0]!.trigger('click');

		expect(wrapper.emitted('configure')).toBeUndefined();
		expect(wrapper.emitted('edit')).toBeUndefined();

		await headers[0]!.trigger('click');
		await flushPromises();

		rows = wrapper.findAll('.el-table__body tr.el-table__row:not(.spaces-table__row--folded)');

		expect(rows).toHaveLength(3);
		expect(wrapper.find('[data-test-id="spaces-group-header"]').attributes('aria-expanded')).toBe('false');
	});

	it('keeps the rooms of a folded group selected, so bulk actions still reach them', async (): Promise<void> => {
		const kitchen = allSpaces[0]!;
		const zone = items[1]!;

		await createWrapper({
			items: [kitchen, zone],
			groups: [
				{ id: 'zone:zone-1', zone, spaceIds: [kitchen.id] },
				{ id: 'none', zone: null, spaceIds: [zone.id] },
			],
		});

		const table = wrapper.findComponent({ name: 'ElTable' });

		(table.vm as unknown as { toggleRowSelection: (row: ISpace, selected: boolean) => void }).toggleRowSelection(kitchen, true);
		await flushPromises();

		expect(wrapper.emitted('selected-changes')?.at(-1)).toEqual([[kitchen]]);

		await wrapper.find('[data-test-id="spaces-group-header"]').trigger('click');
		await flushPromises();

		// The folded Kitchen row is hidden, still in the table and still selected
		expect(wrapper.findAll('.el-table__body tr.spaces-table__row--folded')).toHaveLength(1);
		expect(wrapper.emitted('selected-changes')?.at(-1)).toEqual([[kitchen]]);
		expect((table.vm as unknown as { getSelectionRows: () => ISpace[] }).getSelectionRows()).toEqual([kitchen]);
	});

	it('leaves the rooms of a folded group out of select all, and keeps those selected before folding', async (): Promise<void> => {
		const kitchen = allSpaces[0]!;
		const zone = items[1]!;
		const pantry = space({ id: 'room-2', name: 'Pantry', parentId: 'zone-1' });

		await createWrapper({
			items: [kitchen, pantry, zone],
			groups: [
				{ id: 'zone:zone-1', zone, spaceIds: [kitchen.id, pantry.id] },
				{ id: 'none', zone: null, spaceIds: [zone.id] },
			],
		});

		const table = wrapper.findComponent({ name: 'ElTable' }).vm as unknown as {
			toggleRowSelection: (row: ISpace, selected: boolean) => void;
			getSelectionRows: () => ISpace[];
		};

		table.toggleRowSelection(kitchen, true);
		await flushPromises();

		await wrapper.find('[data-test-id="spaces-group-header"]').trigger('click');
		await flushPromises();

		await wrapper.find('[data-test-id="table-select-all"] input').setValue(true);
		await flushPromises();

		// Kitchen stays selected from before; the hidden Pantry is not picked up, the visible Ground floor is
		expect(table.getSelectionRows()).toEqual([kitchen, zone]);
		expect(wrapper.emitted('selected-changes')?.at(-1)).toEqual([[kitchen, zone]]);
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

	it('puts a heading above each zone group on phone', async (): Promise<void> => {
		const kitchen = allSpaces[0]!;
		const zone = items[1]!;

		const wrapper = mount(SpacesRowList, {
			props: {
				items: [kitchen, zone],
				loading: false,
				filtersActive: false,
				groups: [
					{ id: 'zone:zone-1', zone, spaceIds: [kitchen.id] },
					{ id: 'none', zone: null, spaceIds: [zone.id] },
				],
			},
			global: { stubs },
		});

		expect(wrapper.findAll('[data-test-id="spaces-row-group"]').map((heading) => heading.text())).toEqual([
			'Ground floor· spacesModule.table.groups.rooms',
			'spacesModule.table.groups.noZone· 1',
		]);
		expect(wrapper.findAll('[data-test-id="spaces-row"]')).toHaveLength(2);

		wrapper.unmount();
	});
});
