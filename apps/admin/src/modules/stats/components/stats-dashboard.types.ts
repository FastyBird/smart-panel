import type { IDashboardModuleSection } from '../schemas/sections.types';

export type IStatsDashboardProps = {
	dashboardModuleSection: IDashboardModuleSection | undefined;
	loading: boolean;
	/** The pages or the displays could not be read: the ones known before may be out of date, so none are counted */
	failed?: boolean;
};
