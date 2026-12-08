import { describe, expect, it, vi } from 'vitest';

import { resolveListRowActivation, useListRowActivation } from './useListRowActivation';

interface IRow {
	id: string;
	hasPage: boolean;
	editable: boolean;
}

const row = (overrides: Partial<IRow> = {}): IRow => ({ id: 'a', hasPage: true, editable: true, ...overrides });

describe('useListRowActivation', (): void => {
	it('opens the primary view when the row has one', (): void => {
		const primary = vi.fn();
		const edit = vi.fn();

		const { onRowActivate, rowTarget } = useListRowActivation<IRow>({
			primary: (item) => (item.hasPage ? (): void => primary(item.id) : null),
			edit: (item) => (): void => edit(item.id),
		});

		expect(rowTarget(row())).toBe('primary');

		onRowActivate(row());

		expect(primary).toHaveBeenCalledWith('a');
		expect(edit).not.toHaveBeenCalled();
	});

	it('opens the Edit drawer when the row has no primary view', (): void => {
		const primary = vi.fn();
		const edit = vi.fn();

		const { onRowActivate, rowTarget } = useListRowActivation<IRow>({
			primary: (item) => (item.hasPage ? (): void => primary(item.id) : null),
			edit: (item) => (): void => edit(item.id),
		});

		expect(rowTarget(row({ hasPage: false }))).toBe('edit');

		onRowActivate(row({ hasPage: false }));

		expect(edit).toHaveBeenCalledWith('a');
		expect(primary).not.toHaveBeenCalled();
	});

	it('opens the Edit drawer on a list without primary views', (): void => {
		const edit = vi.fn();

		const { onRowActivate } = useListRowActivation<IRow>({ edit: (item) => (): void => edit(item.id) });

		onRowActivate(row());

		expect(edit).toHaveBeenCalledWith('a');
	});

	it('does nothing for a row with neither view', (): void => {
		const edit = vi.fn();

		const { onRowActivate, rowTarget } = useListRowActivation<IRow>({
			edit: (item) => (item.editable ? (): void => edit(item.id) : false),
		});

		expect(rowTarget(row({ editable: false }))).toBeNull();

		onRowActivate(row({ editable: false }));

		expect(edit).not.toHaveBeenCalled();
	});

	it('resolves the target without running it', (): void => {
		const primary = vi.fn();

		const activation = resolveListRowActivation(row(), { primary: () => primary });

		expect(activation?.target).toBe('primary');
		expect(primary).not.toHaveBeenCalled();

		expect(resolveListRowActivation(row(), {})).toBeNull();
	});
});
