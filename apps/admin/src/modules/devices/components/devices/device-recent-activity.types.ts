import type { ILogEntry } from '../../../system/store/logs-entries.store.types';

export interface IDeviceRecentActivityProps {
	/** The device's log entries, newest first */
	logs: ILogEntry[];
	/** Whether the log was read; until then it is loading, unless the read failed */
	loaded?: boolean;
	failed?: boolean;
}
