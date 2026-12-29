import type { IDerivedMediaEndpoint, IMediaActivityBinding } from '../composables/useSpaceMedia';

export interface ISpaceMediaActivitiesSectionProps {
	endpoints: IDerivedMediaEndpoint[];
	bindings: IMediaActivityBinding[];
	loading?: boolean;
	/** The last read failed */
	failed?: boolean;
}
