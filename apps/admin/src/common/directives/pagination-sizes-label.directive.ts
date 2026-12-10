import type { Directive } from 'vue';

/*
 * `el-pagination` renders its page-size select without a name and has no prop to give it one. This directive,
 * set on the pagination with the label as its value, names that select.
 */

const apply = (el: HTMLElement, label: string): void => {
	el.querySelectorAll('.el-pagination__sizes input').forEach((input): void => {
		if (input.getAttribute('aria-label') !== label) {
			input.setAttribute('aria-label', label);
		}
	});
};

export const vPaginationSizesLabel: Directive<HTMLElement, string> = {
	mounted(el, binding): void {
		apply(el, binding.value);
	},
	updated(el, binding): void {
		apply(el, binding.value);
	},
};
