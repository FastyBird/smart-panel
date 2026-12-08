import type { Directive } from 'vue';

/*
 * `el-table` rows open their record on click (`useListRowActivation`), but a `<tr>` is not in the Tab order and has
 * no keyboard activation. This directive, set on an `el-table` that handles `@row-click`, puts each body row that
 * opens something in the Tab order and turns Enter on a focused row into the same row click, so the keyboard follows
 * the click rule. Enter on a control inside the row (checkbox, switch, action button) is left to that control.
 *
 * Its value, from `useListRowActivation().tableRowActivation(rows)`, gives the table's rows and, per row, a hint that
 * says what Enter does ("Press Enter to open"), or null when the row opens nothing. A row with a hint keeps its table
 * semantics, announces Enter as its shortcut (`aria-keyshortcuts`) and is described by the hint (`aria-describedby`),
 * so screen readers explain the focus stop. A row with no hint is left out of the Tab order. Body rows match `rows`
 * by position, so the table must not use expand or tree rows.
 */

export const TABLE_ROW_ACTIVATION_ATTRIBUTE = 'data-fb-row-activation';

export const TABLE_ROW_ACTIVATION_HINTS_ATTRIBUTE = 'data-fb-row-activation-hints';

export interface ITableRowActivationValue<T = unknown> {
	rows: readonly T[];
	hint: (row: T) => string | null;
}

// What a template may bind: rows of any record type with a hint for that type
type TableRowActivationBinding = { rows: readonly unknown[]; hint: (row: never) => string | null } | undefined;

const ROW_SELECTOR = '.el-table__body tr.el-table__row';

interface ITableRowActivationState {
	id: string;
	value: ITableRowActivationValue | undefined;
	hints: HTMLElement | null;
	observer: MutationObserver | null;
	onKeydown: (event: KeyboardEvent) => void;
}

const states = new WeakMap<HTMLElement, ITableRowActivationState>();

let sequence = 0;

const setAttribute = (el: HTMLElement, name: string, value: string | null): void => {
	if (value === null) {
		if (el.hasAttribute(name)) {
			el.removeAttribute(name);
		}
	} else if (el.getAttribute(name) !== value) {
		el.setAttribute(name, value);
	}
};

// One visually hidden element per distinct hint, kept in the table root and referenced by `aria-describedby`
const hintId = (state: ITableRowActivationState, el: HTMLElement, text: string): string => {
	if (state.hints === null || !el.contains(state.hints)) {
		state.hints = document.createElement('div');
		state.hints.setAttribute(TABLE_ROW_ACTIVATION_HINTS_ATTRIBUTE, '');
		state.hints.setAttribute('hidden', '');

		el.appendChild(state.hints);
	}

	const existing = Array.from(state.hints.children).find((child): boolean => child.textContent === text);

	if (existing) {
		return existing.id;
	}

	const hint = document.createElement('span');

	hint.id = `${state.id}-hint-${state.hints.children.length}`;
	hint.textContent = text;

	state.hints.appendChild(hint);

	return hint.id;
};

const markRows = (el: HTMLElement): void => {
	const state = states.get(el);

	if (!state) {
		return;
	}

	el.querySelectorAll<HTMLElement>(ROW_SELECTOR).forEach((row, index): void => {
		let hint: string | null = null;
		let activatable = true;

		if (state.value) {
			const item = state.value.rows[index];

			hint = typeof item === 'undefined' ? null : state.value.hint(item);
			activatable = hint !== null;
		}

		setAttribute(row, 'tabindex', activatable ? '0' : null);
		setAttribute(row, TABLE_ROW_ACTIVATION_ATTRIBUTE, activatable ? '' : null);
		setAttribute(row, 'aria-keyshortcuts', activatable ? 'Enter' : null);
		setAttribute(row, 'aria-describedby', hint === null ? null : hintId(state, el, hint));
	});
};

const onKeydown = (event: KeyboardEvent): void => {
	if (event.key !== 'Enter' || event.defaultPrevented) {
		return;
	}

	const target = event.target;

	if (!(target instanceof HTMLElement) || !target.matches(ROW_SELECTOR) || !target.hasAttribute(TABLE_ROW_ACTIVATION_ATTRIBUTE)) {
		return;
	}

	event.preventDefault();

	target.click();
};

export const vTableRowActivation: Directive<HTMLElement, TableRowActivationBinding> = {
	mounted(el, binding): void {
		sequence += 1;

		const state: ITableRowActivationState = {
			id: `fb-row-activation-${sequence}`,
			value: binding.value as ITableRowActivationValue | undefined,
			hints: null,
			observer: null,
			onKeydown,
		};

		states.set(el, state);

		markRows(el);

		state.observer = typeof MutationObserver === 'undefined' ? null : new MutationObserver((): void => markRows(el));

		state.observer?.observe(el, { childList: true, subtree: true });

		el.addEventListener('keydown', onKeydown);
	},
	updated(el, binding): void {
		const state = states.get(el);

		if (state) {
			state.value = binding.value as ITableRowActivationValue | undefined;
		}

		markRows(el);
	},
	beforeUnmount(el): void {
		const state = states.get(el);

		state?.observer?.disconnect();

		if (state) {
			el.removeEventListener('keydown', state.onKeydown);

			state.hints?.remove();
		}

		states.delete(el);
	},
};
