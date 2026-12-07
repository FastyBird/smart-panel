import { defineComponent, h, ref } from 'vue';
import { createI18n } from 'vue-i18n';

import { ElTable, ElTableColumn } from 'element-plus';
import { describe, expect, it } from 'vitest';

import { flushPromises, mount } from '@vue/test-utils';

import enUS from '../../locales/en-US.json';

import TableSelectionColumn from './table-selection-column.vue';

type Row = { id: string; name: string; locked?: boolean };

const ROWS: Row[] = [
	{ id: '1', name: 'Attic' },
	{ id: '2', name: 'Kitchen' },
	{ id: '3', name: 'Garage', locked: true },
];

const i18n = createI18n({ legacy: false, locale: 'en-US', messages: { 'en-US': enUS } });

const render = async (selectable?: (row: Row) => boolean) => {
	const selections: Row[][] = [];

	const Host = defineComponent({
		setup() {
			const table = ref<InstanceType<typeof ElTable> | null>(null);

			return () =>
				h(ElTable, { ref: table, data: ROWS, rowKey: 'id', onSelectionChange: (rows: Row[]) => selections.push(rows) }, () => [
					h(TableSelectionColumn<Row>, { itemName: (row: Row) => row.name, selectable }),
					h(ElTableColumn, { prop: 'name', label: 'Name' }),
				]);
		},
	});

	const wrapper = mount(Host, { attachTo: document.body, global: { plugins: [i18n] } });

	await flushPromises();

	return { wrapper, selections };
};

const rowCheckboxes = (wrapper: Awaited<ReturnType<typeof render>>['wrapper']) => wrapper.findAll('[data-test-id="table-select-row"] input');

const selectAll = (wrapper: Awaited<ReturnType<typeof render>>['wrapper']) => wrapper.find('[data-test-id="table-select-all"] input');

describe('TableSelectionColumn.vue', () => {
	it('names the select-all checkbox and each row checkbox after its item', async () => {
		const { wrapper } = await render();

		// Element Plus puts the name on the checkbox's `<label for>`, which names its input
		const header = wrapper.find('[data-test-id="table-select-all"]');
		const rows = wrapper.findAll('[data-test-id="table-select-row"]');

		expect(header.attributes('aria-label')).toBe('Select all');
		expect(header.attributes('for')).toBe(selectAll(wrapper).attributes('id'));
		expect(rows.map((row) => row.attributes('aria-label'))).toEqual(['Select Attic', 'Select Kitchen', 'Select Garage']);

		wrapper.unmount();
	});

	it('selects a row through the table store and emits selection-change', async () => {
		const { wrapper, selections } = await render();

		await rowCheckboxes(wrapper)[1].setValue(true);
		await flushPromises();

		expect(selections.at(-1)?.map((row) => row.id)).toEqual(['2']);
		expect((rowCheckboxes(wrapper)[1].element as HTMLInputElement).checked).toBe(true);

		wrapper.unmount();
	});

	it('selects every selectable row from the header, then clears them', async () => {
		const { wrapper, selections } = await render((row) => !row.locked);

		expect(rowCheckboxes(wrapper)[2].attributes('disabled')).toBeDefined();

		await selectAll(wrapper).setValue(true);
		await flushPromises();

		expect(selections.at(-1)?.map((row) => row.id)).toEqual(['1', '2']);
		expect((selectAll(wrapper).element as HTMLInputElement).checked).toBe(true);

		await selectAll(wrapper).setValue(false);
		await flushPromises();

		expect(selections.at(-1)).toEqual([]);

		wrapper.unmount();
	});
});
