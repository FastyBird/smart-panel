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
	// Bind to `el-table` `@row-click` and to the phone row button
	onRowActivate: (row: T) => void;
}

export const useListRowActivation = <T>(options: IListRowActivationOptions<T>): IUseListRowActivation<T> => {
	const rowTarget = (row: T): ListRowActivationTarget | null => resolveListRowActivation(row, options)?.target ?? null;

	const onRowActivate = (row: T): void => {
		resolveListRowActivation(row, options)?.run();
	};

	return { rowTarget, onRowActivate };
};
