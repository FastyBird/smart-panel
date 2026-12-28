import type { IChannelsFilter } from '../../composables/composables';
import type { IChannel } from '../../store/channels.store.types';
import type { IDevice } from '../../store/devices.store.types';

export interface IListChannelsProps {
	items: IChannel[];
	allItems: IChannel[];
	/** The devices the channels belong to, the hidden ones included */
	devices: IDevice[];
	/** The number of properties by channel id */
	propertiesCount: Record<IChannel['id'], number>;
	/** The channel categories in use, for the Category filter */
	categories: IChannel['category'][];
	totalRows: number;
	filters: IChannelsFilter;
	filtersActive: boolean;
	paginateSize: number;
	paginatePage: number;
	sortBy: 'name' | 'description' | 'category' | undefined;
	sortDir: 'asc' | 'desc' | null;
	loading: boolean;
}
