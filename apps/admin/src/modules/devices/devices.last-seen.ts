import type { IDevice } from './store/devices.store.types';

/**
 * When a device was last seen, for the Devices list. The backend keeps no last-message time, only when the connection
 * state last changed, so: `'now'` while the device is online, otherwise the time it went to its current state (for an
 * offline device that is the moment it was lost). A disabled device, or one whose state never changed, has none.
 */
export const deviceLastSeen = (device: Pick<IDevice, 'enabled' | 'status'>): 'now' | Date | null => {
	if (!device.enabled) {
		return null;
	}

	if (device.status?.online) {
		return 'now';
	}

	return device.status?.lastChanged ?? null;
};
