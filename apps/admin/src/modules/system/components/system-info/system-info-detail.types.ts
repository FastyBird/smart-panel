import type { ISystemInfo } from '../../store/system-info.store.types';
import type { IThrottleStatus } from '../../store/throttle-status.store.types';

export type ISystemInfoDetailProps = {
	systemInfo: ISystemInfo | null;
	throttleStatus: IThrottleStatus | null;
	/** Where the configuration file is; not known until the configuration is read */
	configPath?: string | null;
};
