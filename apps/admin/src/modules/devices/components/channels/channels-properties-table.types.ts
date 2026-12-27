import type { IChannelProperty } from '../../store/channels.properties.store.types';

export interface IChannelsPropertiesTableProps {
	items: IChannelProperty[];
	totalRows: number;
	sortBy: 'name' | 'category' | undefined;
	sortDir: 'asc' | 'desc' | null;
	loading: boolean;
	filtersActive: boolean;
	withChannelColumn?: boolean;
	tableHeight?: number;
}
