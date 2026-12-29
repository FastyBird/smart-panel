import type { ISystemInfo } from '../../store/system-info.store.types';

export interface IAboutApplicationProps {
	systemInfo: ISystemInfo | null;
	/** Where the configuration file is; null when it could not be read */
	configPath?: string | null;
}
