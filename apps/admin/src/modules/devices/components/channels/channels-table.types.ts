import type { IChannel } from '../../store/channels.store.types';
import type { IDevice } from '../../store/devices.store.types';

export interface IChannelsTableProps {
	items: IChannel[];
	/** The devices the channels belong to, the hidden ones included */
	devices: IDevice[];
	/** The number of properties by channel id */
	propertiesCount: Record<IChannel['id'], number>;
	totalRows: number;
	sortBy: 'name' | 'description' | 'category' | undefined;
	sortDir: 'asc' | 'desc' | null;
	loading: boolean;
	filtersActive: boolean;
	tableHeight?: number;
}
