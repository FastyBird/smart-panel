import type { Directive } from 'vue';

/*
 * `el-table` rows open their record on click (`useListRowActivation`), but a `<tr>` is not in the Tab order and has
 * no keyboard activation. This directive, set on an `el-table` that handles `@row-click`, puts each body row in the
 * Tab order and turns Enter on a focused row into the same row click, so the keyboard follows the click rule.
 * Enter on a control inside the row (checkbox, switch, action button) is left to that control.
 */

export const TABLE_ROW_ACTIVATION_ATTRIBUTE = 'data-fb-row-activation';

const ROW_SELECTOR = '.el-table__body tr.el-table__row';

interface ITableRowActivationState {
	observer: MutationObserver | null;
	onKeydown: (event: KeyboardEvent) => void;
}

const states = new WeakMap<HTMLElement, ITableRowActivationState>();

const markRows = (el: HTMLElement): void => {
	el.querySelectorAll<HTMLElement>(ROW_SELECTOR).forEach((row): void => {
		if (row.getAttribute('tabindex') !== '0') {
			row.setAttribute('tabindex', '0');
		}

		if (!row.hasAttribute(TABLE_ROW_ACTIVATION_ATTRIBUTE)) {
			row.setAttribute(TABLE_ROW_ACTIVATION_ATTRIBUTE, '');
		}
	});
};

const onKeydown = (event: KeyboardEvent): void => {
	if (event.key !== 'Enter' || event.defaultPrevented) {
		return;
	}

	const target = event.target;

	if (!(target instanceof HTMLElement) || !target.matches(ROW_SELECTOR)) {
		return;
	}

	event.preventDefault();

	target.click();
};

export const vTableRowActivation: Directive<HTMLElement> = {
	mounted(el): void {
		markRows(el);

		const observer = typeof MutationObserver === 'undefined' ? null : new MutationObserver((): void => markRows(el));

		observer?.observe(el, { childList: true, subtree: true });

		el.addEventListener('keydown', onKeydown);

		states.set(el, { observer, onKeydown });
	},
	updated(el): void {
		markRows(el);
	},
	beforeUnmount(el): void {
		const state = states.get(el);

		state?.observer?.disconnect();

		if (state) {
			el.removeEventListener('keydown', state.onKeydown);
		}

		states.delete(el);
	},
};
