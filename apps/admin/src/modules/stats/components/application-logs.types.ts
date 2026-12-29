import type { ILogEntry } from '../../system';

export type IApplicationLogsProps = {
	/** The newest lines, newest first */
	systemLogs: ILogEntry[];
	loading?: boolean;
	/** The lines could not be read */
	failed?: boolean;
};
