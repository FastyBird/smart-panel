import { h } from 'vue';

import { ElTable, ElTableColumn } from 'element-plus';
import { describe, expect, it, vi } from 'vitest';

import { flushPromises, mount } from '@vue/test-utils';

import { isRowInnerControlEvent, resolveListRowActivation, useListRowActivation } from './useListRowActivation';

vi.mock('vue-i18n', () => ({
	useI18n: () => ({ t: (key: string): string => key }),
}));

interface IRow {
	id: string;
	hasPage: boolean;
	editable: boolean;
}

const row = (overrides: Partial<IRow> = {}): IRow => ({ id: 'a', hasPage: true, editable: true, ...overrides });

describe('useListRowActivation', (): void => {
	it('opens the primary view when the row has one', (): void => {
		const primary = vi.fn();
		const edit = vi.fn();

		const { onRowActivate, rowTarget } = useListRowActivation<IRow>({
			primary: (item) => (item.hasPage ? (): void => primary(item.id) : null),
			edit: (item) => (): void => edit(item.id),
		});

		expect(rowTarget(row())).toBe('primary');

		onRowActivate(row());

		expect(primary).toHaveBeenCalledWith('a');
		expect(edit).not.toHaveBeenCalled();
	});

	it('opens the Edit drawer when the row has no primary view', (): void => {
		const primary = vi.fn();
		const edit = vi.fn();

		const { onRowActivate, rowTarget } = useListRowActivation<IRow>({
			primary: (item) => (item.hasPage ? (): void => primary(item.id) : null),
			edit: (item) => (): void => edit(item.id),
		});

		expect(rowTarget(row({ hasPage: false }))).toBe('edit');

		onRowActivate(row({ hasPage: false }));

		expect(edit).toHaveBeenCalledWith('a');
		expect(primary).not.toHaveBeenCalled();
	});

	it('opens the Edit drawer on a list without primary views', (): void => {
		const edit = vi.fn();

		const { onRowActivate } = useListRowActivation<IRow>({ edit: (item) => (): void => edit(item.id) });

		onRowActivate(row());

		expect(edit).toHaveBeenCalledWith('a');
	});

	it('does nothing for a row with neither view', (): void => {
		const edit = vi.fn();

		const { onRowActivate, rowTarget } = useListRowActivation<IRow>({
			edit: (item) => (item.editable ? (): void => edit(item.id) : false),
		});

		expect(rowTarget(row({ editable: false }))).toBeNull();

		onRowActivate(row({ editable: false }));

		expect(edit).not.toHaveBeenCalled();
	});

	it('resolves the target without running it', (): void => {
		const primary = vi.fn();

		const activation = resolveListRowActivation(row(), { primary: () => primary });

		expect(activation?.target).toBe('primary');
		expect(primary).not.toHaveBeenCalled();

		expect(resolveListRowActivation(row(), {})).toBeNull();
	});

	const rowClick = (html: string, selector: string): MouseEvent => {
		const table = document.createElement('table');

		table.innerHTML = `<tbody><tr class="el-table__row"><td>${html}</td></tr></tbody>`;

		const event = new MouseEvent('click', { bubbles: true });

		table.querySelector(selector)?.dispatchEvent(event);

		return event;
	};

	it('ignores a row click that came from a control inside the row', (): void => {
		const edit = vi.fn();

		const { onRowActivate } = useListRowActivation<IRow>({ edit: (item) => (): void => edit(item.id) });

		// The data type information button of a channel property opens a popover, not the Edit drawer
		onRowActivate(row(), {}, rowClick('<span><button type="button"><i class="icon"></i></button></span>', 'i'));
		onRowActivate(row(), {}, rowClick('<a href="#">Filter</a>', 'a'));
		onRowActivate(row(), {}, rowClick('<div class="el-switch"><span class="el-switch__core"></span></div>', '.el-switch__core'));

		expect(edit).not.toHaveBeenCalled();

		onRowActivate(row(), {}, rowClick('<span class="name">Attic</span>', '.name'));

		expect(edit).toHaveBeenCalledTimes(1);
	});

	it('treats a click on the row itself, as Enter sends it, as a row click', (): void => {
		expect(isRowInnerControlEvent(rowClick('<span>Attic</span>', 'tr'))).toBe(false);
		expect(isRowInnerControlEvent(undefined)).toBe(false);
	});

	it('gives the table directive a hint per row, and none for a row that opens nothing', (): void => {
		const { tableRowActivation } = useListRowActivation<IRow>({
			primary: (item) => (item.hasPage ? (): void => undefined : null),
			edit: (item) => (item.editable ? (): void => undefined : null),
		});

		const rows = [row(), row({ hasPage: false }), row({ hasPage: false, editable: false })];
		const value = tableRowActivation(rows);

		expect(value.rows).toBe(rows);
		expect(rows.map((item) => value.hint(item))).toEqual([
			'application.a11y.rowActivation.primary',
			'application.a11y.rowActivation.edit',
			null,
		]);
	});

	it('keeps a popover button in an el-table row from opening the row', async (): Promise<void> => {
		const edit = vi.fn();

		const { onRowActivate } = useListRowActivation<IRow>({ edit: (item) => (): void => edit(item.id) });

		const wrapper = mount(
			{
				render: (): ReturnType<typeof h> =>
					h(
						ElTable,
						{ data: [row()], rowKey: 'id', onRowClick: onRowActivate },
						{
							default: (): ReturnType<typeof h>[] => [
								h(ElTableColumn, { prop: 'id', label: 'Id' }),
								h(
									ElTableColumn,
									{ label: 'Data type' },
									{ default: (): ReturnType<typeof h> => h('button', { type: 'button', 'data-test-id': 'data-type-info' }, 'i') }
								),
							],
						}
					),
			},
			{ attachTo: document.body }
		);

		await flushPromises();

		await wrapper.find('[data-test-id="data-type-info"]').trigger('click');

		expect(edit).not.toHaveBeenCalled();

		await wrapper.find('.el-table__body tr.el-table__row td').trigger('click');

		expect(edit).toHaveBeenCalledWith('a');

		wrapper.unmount();
	});
});
