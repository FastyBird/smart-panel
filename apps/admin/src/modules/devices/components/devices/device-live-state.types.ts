import type { IChannel } from '../../store/channels.store.types';
import type { IDevice } from '../../store/devices.store.types';

export interface IDeviceLiveStateProps {
	device: IDevice;
	/** The channels of the device in the order of the Channels tab */
	channels: IChannel[];
	/** One row per channel with its main value, for a device with many small channels such as a camera's detections */
	byChannel?: boolean;
}
