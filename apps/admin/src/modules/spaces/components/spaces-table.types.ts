import type { ISpacesFilter } from '../composables/types';
import type { ISpacesZoneGroup } from '../spaces.utils';
import type { ISpace } from '../store/spaces.store.types';

export interface ISpacesTableProps {
	items: ISpace[];
	totalRows: number;
	loading: boolean;
	filtersActive: boolean;
	tableHeight?: number;
	filters: ISpacesFilter;
	sortBy?: 'name' | 'type' | 'displayOrder';
	sortDir?: 'asc' | 'desc' | null;
	// By zone: a header row goes above each group's rows. Empty for the flat list
	groups?: ISpacesZoneGroup[];
}

// The header row of one By zone group
export interface ISpacesTableGroupRow {
	kind: 'group';
	id: string;
	group: ISpacesZoneGroup;
}
