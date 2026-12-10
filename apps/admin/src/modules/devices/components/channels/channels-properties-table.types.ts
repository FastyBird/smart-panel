import type { IChannelsPropertiesFilter } from '../../composables/types';
import type { IChannelProperty } from '../../store/channels.properties.store.types';

export interface IChannelsPropertiesTableProps {
	items: IChannelProperty[];
	totalRows: number;
	sortBy: 'name' | 'category' | undefined;
	sortDir: 'asc' | 'desc' | null;
	loading: boolean;
	filters: IChannelsPropertiesFilter;
	filtersActive: boolean;
	withChannelColumn?: boolean;
	withFilters?: boolean;
	/** The selection checkboxes; leave them out where the table has no bulk actions */
	withSelection?: boolean;
	tableHeight?: number;
}
