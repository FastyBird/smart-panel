import type { IPagesFilter } from '../../composables/types';
import type { IPage } from '../../store/pages.store.types';

export interface IPagesTableProps {
	items: IPage[];
	totalRows: number;
	sortBy: 'title' | 'type' | 'order' | undefined;
	sortDir: 'asc' | 'desc' | null;
	loading: boolean;
	filters: IPagesFilter;
	filtersActive: boolean;
	tableHeight?: number;
	// Drag and arrow-key reorder works only on the full list in its swipe order (sorted by order, ascending, no filters)
	reorderable?: boolean;
	// Why the handles are disabled; the general sort and filter hint when not given
	reorderDisabledHint?: string;
}
