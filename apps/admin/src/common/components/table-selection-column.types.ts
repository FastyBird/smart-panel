export type TableSelectionColumnProps<T> = {
	/** The name of the row's item, read out as "Select <name>" by its checkbox */
	itemName: (row: T) => string;
	/** Like the `selectable` of Element Plus: a row it rejects keeps a disabled checkbox and is skipped by "Select all" */
	selectable?: (row: T, index: number) => boolean;
	fixed?: boolean | 'left' | 'right';
	width?: number;
};

/** The part of the Element Plus table store the column reads and drives */
export interface ITableSelectionStore<T> {
	states: {
		data: { value: T[] | null };
		selection: { value: T[] };
	};
	isSelected: (row: T) => boolean;
	toggleRowSelection: (row: T, selected?: boolean) => void;
	updateAllSelected: () => void;
}
