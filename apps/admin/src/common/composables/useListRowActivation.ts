import { useI18n } from 'vue-i18n';

import type { ITableRowActivationValue } from '../directives/table-row-activation.directive';

/*
 * One rule for what activating a list row does (admin UI spec section 5, list page template): a row click, a tap on a
 * phone row and Enter on a focused table row open the record's primary view (its detail or configuration page) when
 * it has one, and the Edit drawer otherwise. Edit stays in the row actions either way.
 *
 * Each list says how to open the two views for a row. A resolver returns the handler, or nothing when the row has no
 * such view (a space type without a configure page, a scene that cannot be edited).
 */

export type ListRowActionResolver<T> = (row: T) => (() => void) | null | undefined | false;

export interface IListRowActivationOptions<T> {
	// Opens the record's detail or configuration page
	primary?: ListRowActionResolver<T>;
	// Opens the Edit drawer
	edit?: ListRowActionResolver<T>;
}

export type ListRowActivationTarget = 'primary' | 'edit';

export interface IListRowActivation {
	target: ListRowActivationTarget;
	run: () => void;
}

// A click on a control inside the row (a popover trigger, a link, a switch, a checkbox) belongs to that control
const ROW_INNER_CONTROL_SELECTOR = [
	'a',
	'button',
	'input',
	'select',
	'textarea',
	'label',
	'[role="button"]',
	'[role="link"]',
	'[role="checkbox"]',
	'[role="switch"]',
	'[contenteditable="true"]',
	'.el-switch',
	'.el-checkbox',
].join(',');

export const isRowInnerControlEvent = (event: Event | undefined): boolean => {
	const target = event?.target;

	if (!(target instanceof Element)) {
		return false;
	}

	const control = target.closest(ROW_INNER_CONTROL_SELECTOR);

	if (control === null) {
		return false;
	}

	const row = target.closest('tr');

	// Only controls inside the row count; a row that is itself inside a link or label still opens
	return row === null ? true : row.contains(control) && control !== row;
};

export const resolveListRowActivation = <T>(row: T, options: IListRowActivationOptions<T>): IListRowActivation | null => {
	const primary = options.primary?.(row);

	if (primary) {
		return { target: 'primary', run: primary };
	}

	const edit = options.edit?.(row);

	if (edit) {
		return { target: 'edit', run: edit };
	}

	return null;
};

export interface IUseListRowActivation<T> {
	// Which view a row opens, or null when it opens nothing
	rowTarget: (row: T) => ListRowActivationTarget | null;
	// Bind to `el-table` `@row-click` (row, column, event) and to the phone row button (row)
	onRowActivate: (row: T, column?: unknown, event?: Event) => void;
	// Value for `v-table-row-activation`: which rows take keyboard focus, and what Enter does, for screen readers
	tableRowActivation: (rows: readonly T[]) => ITableRowActivationValue<T>;
}

export const useListRowActivation = <T>(options: IListRowActivationOptions<T>): IUseListRowActivation<T> => {
	const { t } = useI18n();

	const rowTarget = (row: T): ListRowActivationTarget | null => resolveListRowActivation(row, options)?.target ?? null;

	const onRowActivate = (row: T, _column?: unknown, event?: Event): void => {
		if (isRowInnerControlEvent(event)) {
			return;
		}

		resolveListRowActivation(row, options)?.run();
	};

	const tableRowActivation = (rows: readonly T[]): ITableRowActivationValue<T> => ({
		rows,
		hint: (row: T): string | null => {
			const target = rowTarget(row);

			return target === null ? null : t(`application.a11y.rowActivation.${target}`);
		},
	});

	return { rowTarget, onRowActivate, tableRowActivation };
};
