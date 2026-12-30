import type { ActivityDomain } from '../composables/activityModes.form';
import type { ActivityConfig, ActivityConfiguration, ActivityReadiness } from '../composables/useSpaceActivityModes';

/** How many devices of each domain the space has, `null` while that is not known */
export type ActivityDomainDevices = Record<Exclude<ActivityDomain, 'security'>, number | null>;

export interface ISpaceActivityModeFormProps {
	mode: ActivityConfig;
	icon: string;
	spaceName: string;
	devices: ActivityDomainDevices;
	/** What the last check of the saved mode said: `undefined` while there is none, `null` when it failed */
	readiness?: ActivityReadiness | null;
	editable: boolean;
	saving?: boolean;
	error?: 'loadFailed' | 'saveFailed' | 'conflict' | null;
	hasPrevious?: boolean;
	hasNext?: boolean;
	/** Saves over the revision the form started from, and answers with what was saved */
	save: (from: ActivityConfig, configuration: ActivityConfiguration) => Promise<ActivityConfig | null>;
}
