import type { ILogEntry } from '../../store/logs-entries.store.types';

export interface ISystemLogsDetailProps {
	systemLog: ILogEntry;
	/** Shown in a narrow panel: its details take one column */
	narrow?: boolean;
}
