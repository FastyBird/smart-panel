import { defineComponent, h, nextTick, ref, withDirectives } from 'vue';

import { ElTable, ElTableColumn } from 'element-plus';
import { afterEach, describe, expect, it } from 'vitest';

import { type VueWrapper, flushPromises, mount } from '@vue/test-utils';

import { TABLE_ROW_ACTIVATION_ATTRIBUTE, TABLE_ROW_ACTIVATION_HINTS_ATTRIBUTE, vTableRowActivation } from './table-row-activation.directive';

interface IRow {
	id: string;
	name: string;
}

const rows = ref<IRow[]>([]);
const clicked: IRow[] = [];
// Rows named "Locked" open nothing; undefined binds the directive without a value
const withValue = ref<boolean>(true);

const hint = (row: IRow): string | null => (row.name === 'Locked' ? null : `Press Enter to open ${row.id === 'b' ? 'B' : 'it'}`);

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
				[[vTableRowActivation, withValue.value ? { rows: rows.value, hint } : undefined]]
			);
	},
});

describe('vTableRowActivation', (): void => {
	let wrapper: VueWrapper | undefined;

	afterEach((): void => {
		wrapper?.unmount();
		wrapper = undefined;
		clicked.length = 0;
		withValue.value = true;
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

	it('leaves a row that opens nothing out of the Tab order, and Enter on it does nothing', async (): Promise<void> => {
		const host = await render([
			{ id: 'a', name: 'Attic' },
			{ id: 'l', name: 'Locked' },
		]);

		const [open, locked] = bodyRows(host);

		expect(open.getAttribute('tabindex')).toBe('0');
		expect(locked.hasAttribute('tabindex')).toBe(false);
		expect(locked.hasAttribute(TABLE_ROW_ACTIVATION_ATTRIBUTE)).toBe(false);
		expect(locked.hasAttribute('aria-keyshortcuts')).toBe(false);
		expect(locked.hasAttribute('aria-describedby')).toBe(false);

		locked.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));

		expect(clicked).toEqual([]);
	});

	it('tells assistive technology that Enter opens the row', async (): Promise<void> => {
		const host = await render([
			{ id: 'a', name: 'Attic' },
			{ id: 'b', name: 'Basement' },
			{ id: 'c', name: 'Cellar' },
		]);

		const trs = bodyRows(host);
		const description = (tr: HTMLElement): string | null | undefined =>
			document.getElementById(tr.getAttribute('aria-describedby') ?? '')?.textContent;

		trs.forEach((tr): void => expect(tr.getAttribute('aria-keyshortcuts')).toBe('Enter'));

		expect(trs.map(description)).toEqual(['Press Enter to open it', 'Press Enter to open B', 'Press Enter to open it']);
		// Rows with the same hint share one description, which stays out of the visual layout
		expect(trs[0].getAttribute('aria-describedby')).toBe(trs[2].getAttribute('aria-describedby'));
		expect((host.element as HTMLElement).querySelector(`[${TABLE_ROW_ACTIVATION_HINTS_ATTRIBUTE}]`)?.hasAttribute('hidden')).toBe(true);
	});

	it('updates the rows when what they open changes', async (): Promise<void> => {
		const host = await render([{ id: 'a', name: 'Attic' }]);

		rows.value = [{ id: 'a', name: 'Locked' }];

		await nextTick();
		await flushPromises();

		expect(bodyRows(host)[0].hasAttribute('tabindex')).toBe(false);
	});

	it('removes its hints when the table unmounts', async (): Promise<void> => {
		await render([{ id: 'a', name: 'Attic' }]);

		wrapper?.unmount();
		wrapper = undefined;

		expect(document.querySelector(`[${TABLE_ROW_ACTIVATION_HINTS_ATTRIBUTE}]`)).toBeNull();
	});

	it('makes every row activatable when bound without a value', async (): Promise<void> => {
		withValue.value = false;

		const host = await render([{ id: 'l', name: 'Locked' }]);

		expect(bodyRows(host)[0].getAttribute('tabindex')).toBe('0');
		expect(bodyRows(host)[0].hasAttribute('aria-describedby')).toBe(false);
	});
});
