import type { ILogEntry } from '../../../system/store/logs-entries.store.types';

export interface IDeviceRecentActivityProps {
	/** The device's log entries, newest first */
	logs: ILogEntry[];
	loading?: boolean;
}
