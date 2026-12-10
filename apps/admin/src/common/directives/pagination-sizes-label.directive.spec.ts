import { defineComponent, h, nextTick, ref, withDirectives } from 'vue';

import { describe, expect, it } from 'vitest';

import { mount } from '@vue/test-utils';

import { vPaginationSizesLabel } from './pagination-sizes-label.directive';

describe('vPaginationSizesLabel', () => {
	it('names the page-size select and keeps it named when the pagination re-renders', async () => {
		const label = ref('Items per page');
		const sizes = ref(true);

		const Host = defineComponent({
			setup() {
				return () =>
					withDirectives(h('div', [sizes.value ? h('span', { class: 'el-pagination__sizes' }, [h('input', { role: 'combobox' })]) : null]), [
						[vPaginationSizesLabel, label.value],
					]);
			},
		});

		const wrapper = mount(Host);

		expect(wrapper.find('input').attributes('aria-label')).toBe('Items per page');

		sizes.value = false;
		await nextTick();
		sizes.value = true;
		label.value = 'Položek na stránku';
		await nextTick();

		expect(wrapper.find('input').attributes('aria-label')).toBe('Položek na stránku');
	});
});
