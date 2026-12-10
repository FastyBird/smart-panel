import type { IChannel } from '../../store/channels.store.types';

export interface IDevicePropertiesProps {
	/** The device's channels: the table lists the properties of all of them */
	channels: IChannel[];
}
