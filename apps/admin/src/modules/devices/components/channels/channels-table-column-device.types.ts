import type { IDevice } from '../../store/devices.store.types';

export interface IChannelsTableColumnDeviceProps {
	/** Undefined when the channel's device is not known */
	device?: IDevice;
}
