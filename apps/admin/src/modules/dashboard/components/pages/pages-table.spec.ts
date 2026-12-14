import { computed, ref } from 'vue';

import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { type VueWrapper, flushPromises, mount } from '@vue/test-utils';

import type { IPage } from '../../store/pages.store.types';

import PagesTable from './pages-table.vue';

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({ t: (key: string) => key }),
}));

vi.mock('../../../../common', async () => {
	const actual = await vi.importActual('../../../../common');

	return { ...actual, useSizeClass: () => ({ isTabletPortrait: ref(false) }) };
});

// The Kitchen panel exists; display d9 was removed, which the backend drops from the pages it was chosen on
vi.mock('../../../displays', () => ({
	useDisplays: () => ({
		displays: computed(() => [{ id: 'd1', name: 'Kitchen panel', macAddress: 'aa:bb' }]),
		isLoaded: computed(() => true),
	}),
}));

const page = (overrides: Partial<IPage>): IPage => ({
	id: 'p1',
	type: 'tiles',
	draft: false,
	title: 'Home',
	icon: null,
	order: 1,
	revision: 1,
	showTopBar: true,
	displays: null,
	createdAt: new Date(),
	updatedAt: null,
	...overrides,
});

const items: IPage[] = [
	page({}),
	page({ id: 'p2', title: 'Energy', order: 2, displays: ['d1'] }),
	page({ id: 'p3', title: 'Guests', order: 3, displays: ['d9'] }),
];

const stubs = {
	PagesRowActions: { name: 'PagesRowActions', template: '<div />' },
	PagesTableColumnIcon: { name: 'PagesTableColumnIcon', template: '<div />' },
	PagesTableColumnPlugin: { name: 'PagesTableColumnPlugin', template: '<div />' },
	PagesEmpty: { name: 'PagesEmpty', template: '<div />' },
	ElTooltip: { template: '<div><slot /></div>' },
	StatusTag: { name: 'StatusTag', props: ['status', 'label'], template: '<span>{{ status }}:{{ label }}</span>' },
};

describe('PagesTable', (): void => {
	let wrapper: VueWrapper;

	afterEach((): void => {
		wrapper.unmount();
	});

	const createWrapper = async (reorderable = true): Promise<void> => {
		wrapper = mount(PagesTable, {
			props: {
				items,
				totalRows: items.length,
				sortBy: 'order',
				sortDir: 'asc',
				loading: false,
				filters: { search: undefined, types: [], displays: [] },
				filtersActive: false,
				reorderable,
			},
			global: { stubs },
			attachTo: document.body,
		});

		// The table renders its rows a tick after it was mounted
		await flushPromises();
	};

	it('says where each page shows, and reads a page whose displays were all removed as shown on all', async (): Promise<void> => {
		await createWrapper();

		expect(wrapper.findAll('[data-test-id="pages-shown-on"]').map((cell) => cell.text())).toEqual([
			'dashboardModule.table.pages.columns.display.all',
			'Kitchen panel',
			'dashboardModule.table.pages.columns.display.all',
		]);
		expect(wrapper.findAll('[data-test-id="pages-state"]').map((cell) => cell.text())).toEqual([
			'ok:dashboardModule.table.pages.columns.state.shown',
			'ok:dashboardModule.table.pages.columns.state.shown',
			'ok:dashboardModule.table.pages.columns.state.shown',
		]);
	});

	it('moves a page one place with the arrow keys on its handle', async (): Promise<void> => {
		await createWrapper();

		const handles = wrapper.findAll('[data-test-id="pages-drag-handle"]');

		await handles[1]!.trigger('keydown', { key: 'ArrowUp' });
		await handles[1]!.trigger('keydown', { key: 'ArrowDown' });
		// The first page cannot move up
		await handles[0]!.trigger('keydown', { key: 'ArrowUp' });

		expect(wrapper.emitted('reorder')).toEqual([
			['p2', 'p1'],
			['p2', 'p3'],
		]);
	});

	it('moves a page dropped on another row to that row', async (): Promise<void> => {
		await createWrapper();

		const handles = wrapper.findAll('[data-test-id="pages-drag-handle"]');
		const rows = wrapper.findAll('.el-table__body tr.el-table__row');

		await handles[0]!.trigger('dragstart');
		await rows[2]!.find('td').trigger('dragover');

		expect(rows[2]!.classes()).toContain('pages-table__drop-target--after');

		await rows[2]!.find('td').trigger('drop');

		expect(wrapper.emitted('reorder')).toEqual([['p1', 'p3']]);
		expect(rows[2]!.classes()).not.toContain('pages-table__drop-target');
	});

	it('does not reorder while the list is filtered or sorted otherwise', async (): Promise<void> => {
		await createWrapper(false);

		const handle = wrapper.findAll('[data-test-id="pages-drag-handle"]')[1]!;

		expect(handle.attributes('aria-disabled')).toBe('true');

		await handle.trigger('keydown', { key: 'ArrowUp' });
		await handle.trigger('dragstart');
		await wrapper.findAll('.el-table__body tr.el-table__row')[0]!.find('td').trigger('drop');

		expect(wrapper.emitted('reorder')).toBeUndefined();
	});

	it('cancels a drag when reordering turns off before the drop', async (): Promise<void> => {
		await createWrapper();

		const handles = wrapper.findAll('[data-test-id="pages-drag-handle"]');
		const rows = wrapper.findAll('.el-table__body tr.el-table__row');

		await handles[0]!.trigger('dragstart');
		await rows[2]!.find('td').trigger('dragover');

		// A filter applied mid-drag turns reordering off
		await wrapper.setProps({ reorderable: false });

		expect(rows[2]!.classes()).not.toContain('pages-table__drop-target');

		await rows[2]!.find('td').trigger('drop');

		expect(wrapper.emitted('reorder')).toBeUndefined();
	});

	it('sizes the drag handle by its own class', async (): Promise<void> => {
		await createWrapper();

		expect(wrapper.find('[data-test-id="pages-drag-handle"]').classes()).toContain('pages-table__handle');
	});
});

describe('PagesTable styles', (): void => {
	const source = readFileSync('src/modules/dashboard/components/pages/pages-table.vue', 'utf8');
	const styles = source.slice(source.indexOf('<style'));

	it('marks the dragged row with a fill and never fades its text', (): void => {
		const dragged = styles.slice(styles.indexOf('.pages-table__dragged'));
		const rule = dragged.slice(0, dragged.indexOf('}'));

		expect(rule).toContain('background-color: var(--el-fill-color)');
		expect(rule).not.toContain('opacity');
	});

	it('gives the drag handle 40 x 40 px on touch screens', (): void => {
		const coarse = styles.slice(styles.indexOf('@media (pointer: coarse)'));

		expect(coarse).toMatch(/\.pages-table__handle\s*\{\s*width: 40px;\s*height: 40px;/);
	});

	it('draws the shared focus ring on the drag handle for the keyboard', (): void => {
		const focus = styles.slice(styles.indexOf('.pages-table__handle:focus-visible'));
		const rule = focus.slice(0, focus.indexOf('}'));

		expect(styles).toContain('.pages-table__handle:focus-visible');
		expect(rule).toContain('outline: var(--fb-focus-ring-width) solid var(--fb-focus-ring-color)');
		expect(rule).toContain('outline-offset: var(--fb-focus-ring-offset)');
	});
});
