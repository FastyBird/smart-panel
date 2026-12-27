import type { IChannel } from '../../store/channels.store.types';
import type { IDevice } from '../../store/devices.store.types';

export interface IDeviceLiveStateProps {
	device: IDevice;
	/** The channels of the device in the order of the Channels tab */
	channels: IChannel[];
}
