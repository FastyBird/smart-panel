import type { ISpacesFilter, SpacesViewMode } from '../composables/types';
import type { ISpacesZoneGroup } from '../spaces.utils';
import type { ISpace } from '../store/spaces.store.types';

export interface IListSpacesProps {
	items: ISpace[];
	allItems: ISpace[];
	totalRows: number;
	loading: boolean;
	filtersActive: boolean;
	filters: ISpacesFilter;
	paginatePage: number;
	paginateSize: number;
	sortBy?: 'name' | 'type' | 'displayOrder';
	sortDir?: 'asc' | 'desc' | null;
	viewMode: SpacesViewMode;
	// The By zone groups of `allItems`; the table puts a header row above each
	groups: ISpacesZoneGroup[];
	// By zone pages break between groups, so their number is given; null when the page size decides it
	pageCount?: number | null;
}
