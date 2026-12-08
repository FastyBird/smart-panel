import { defineComponent, h, nextTick, ref, withDirectives } from 'vue';

import { ElTable, ElTableColumn } from 'element-plus';
import { afterEach, describe, expect, it } from 'vitest';

import { type VueWrapper, flushPromises, mount } from '@vue/test-utils';

import { TABLE_ROW_ACTIVATION_ATTRIBUTE, vTableRowActivation } from './table-row-activation.directive';

interface IRow {
	id: string;
	name: string;
}

const rows = ref<IRow[]>([]);
const clicked: IRow[] = [];

const Host = defineComponent({
	setup() {
		return (): ReturnType<typeof h> =>
			withDirectives(
				h(
					ElTable,
					{ data: rows.value, rowKey: 'id', onRowClick: (row: IRow): number => clicked.push(row) },
					{
						default: (): ReturnType<typeof h>[] => [
							h(ElTableColumn, { prop: 'name', label: 'Name' }),
							h(
								ElTableColumn,
								{ label: 'Actions' },
								{ default: (): ReturnType<typeof h> => h('button', { type: 'button', 'data-test-id': 'action' }, 'Act') }
							),
						],
					}
				),
				[[vTableRowActivation]]
			);
	},
});

describe('vTableRowActivation', (): void => {
	let wrapper: VueWrapper | undefined;

	afterEach((): void => {
		wrapper?.unmount();
		wrapper = undefined;
		clicked.length = 0;
	});

	const render = async (items: IRow[]): Promise<VueWrapper> => {
		rows.value = items;

		wrapper = mount(Host, { attachTo: document.body });

		await flushPromises();

		return wrapper;
	};

	const bodyRows = (host: VueWrapper): HTMLElement[] => Array.from((host.element as HTMLElement).querySelectorAll<HTMLElement>('.el-table__body tr.el-table__row'));

	it('puts each body row in the Tab order', async (): Promise<void> => {
		const host = await render([
			{ id: 'a', name: 'Attic' },
			{ id: 'b', name: 'Basement' },
		]);

		const trs = bodyRows(host);

		expect(trs).toHaveLength(2);
		trs.forEach((tr): void => {
			expect(tr.getAttribute('tabindex')).toBe('0');
			expect(tr.hasAttribute(TABLE_ROW_ACTIVATION_ATTRIBUTE)).toBe(true);
		});
	});

	it('marks rows that arrive after the table mounted', async (): Promise<void> => {
		const host = await render([]);

		rows.value = [{ id: 'c', name: 'Cellar' }];

		await nextTick();
		await flushPromises();

		expect(bodyRows(host).map((tr) => tr.getAttribute('tabindex'))).toEqual(['0']);
	});

	it('opens the row on Enter, as a click does', async (): Promise<void> => {
		const host = await render([
			{ id: 'a', name: 'Attic' },
			{ id: 'b', name: 'Basement' },
		]);

		const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });

		bodyRows(host)[1].dispatchEvent(event);

		expect(clicked.map((row) => row.id)).toEqual(['b']);
		expect(event.defaultPrevented).toBe(true);
	});

	it('leaves other keys and controls inside the row alone', async (): Promise<void> => {
		const host = await render([{ id: 'a', name: 'Attic' }]);

		bodyRows(host)[0].dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));

		const action = (host.element as HTMLElement).querySelector<HTMLElement>('[data-test-id="action"]');

		action?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

		expect(clicked).toEqual([]);
	});
});
