import type { ISystemInfo } from '../../system';

export type ISystemInformationProps = {
	systemInfo: ISystemInfo | null;
	/** When the newest backup was made; `null` without one, `undefined` when it is not known */
	lastBackup: Date | null | undefined;
	displaysOnline: number;
	/** `null` until the displays are loaded, and when their last read failed */
	displaysTotal: number | null;
	loading?: boolean;
};
