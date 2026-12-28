import type { IChannel } from '../../store/channels.store.types';
import type { IDevice } from '../../store/devices.store.types';

export interface IChannelsRowListProps {
	items: IChannel[];
	/** The devices the channels belong to, the hidden ones included */
	devices: IDevice[];
	loading: boolean;
	/** The list is empty because of the filters, not because there are no channels */
	filtersActive: boolean;
}
