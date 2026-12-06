import { API_REQUEST_TIMEOUT_MAX_MS } from '../../common/common.constants';

export const DEVICES_HOMEY_PLUGIN_PREFIX = 'devices-homey';

export const DEVICES_HOMEY_PLUGIN_NAME = 'devices-homey-plugin';

export const DEVICES_HOMEY_TYPE = 'devices-homey';

export const MIN_HOMEY_CONNECTION_TIMEOUT_MS = 1_000;

export const MAX_HOMEY_CONNECTION_TIMEOUT_MS = 60_000;

export const MIN_HOMEY_RECONCILIATION_INTERVAL_MS = 30_000;

export const MAX_HOMEY_RECONCILIATION_INTERVAL_MS = 3_600_000;

export const MAX_HOMEY_ADOPTION_BATCH_SIZE = 100;

export const MAX_HOMEY_CONCURRENT_PREVIEWS = 4;

export const MAX_HOMEY_DEVICE_NAME_LENGTH = 255;

/**
 * Limit per device in a batch adoption request. The backend adopts the devices of a batch one after another, and each may
 * wait up to 30 s for its adoption lock and then read the device from Homey within the connection timeout (at most
 * MAX_HOMEY_CONNECTION_TIMEOUT_MS).
 */
export const HOMEY_ADOPTION_DEADLINE_PER_DEVICE_MS = 30_000 + MAX_HOMEY_CONNECTION_TIMEOUT_MS;

/**
 * Devices per batch adoption request: no more than the backend accepts, and few enough that the request's scaled limit
 * (HOMEY_ADOPTION_DEADLINE_PER_DEVICE_MS per device) stays within API_REQUEST_TIMEOUT_MAX_MS.
 */
export const HOMEY_ADOPTION_REQUEST_CHUNK_SIZE = Math.min(
	MAX_HOMEY_ADOPTION_BATCH_SIZE,
	Math.floor(API_REQUEST_TIMEOUT_MAX_MS / HOMEY_ADOPTION_DEADLINE_PER_DEVICE_MS)
);
