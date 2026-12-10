import type { Directive } from 'vue';

/*
 * Element Plus 2.13 `el-autocomplete` writes `aria-activedescendant="<listbox>-item--1"` on its input when no
 * suggestion is highlighted (fixed upstream in 2.14): an id that does not exist, which assistive technology
 * cannot resolve and axe reports as `aria-valid-attr-value`. This directive, set on the autocomplete, drops the
 * attribute whenever it points at nothing.
 */

const observers = new WeakMap<HTMLElement, MutationObserver>();

const ATTRIBUTE = 'aria-activedescendant';

const clean = (input: Element): void => {
	const id = input.getAttribute(ATTRIBUTE);

	if (id === null) {
		return;
	}

	if (id === '' || id.endsWith('-item--1') || input.ownerDocument.getElementById(id) === null) {
		input.removeAttribute(ATTRIBUTE);
	}
};

export const vAutocompleteActiveDescendant: Directive<HTMLElement> = {
	mounted(el): void {
		const input = el.querySelector('input');

		if (input === null) {
			return;
		}

		clean(input);

		const observer = new MutationObserver((): void => clean(input));

		observer.observe(input, { attributes: true, attributeFilter: [ATTRIBUTE] });

		observers.set(el, observer);
	},
	unmounted(el): void {
		observers.get(el)?.disconnect();
		observers.delete(el);
	},
};
