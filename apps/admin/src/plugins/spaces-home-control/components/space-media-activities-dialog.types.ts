import type { ISpace } from '../../../modules/spaces/store';
import type { MediaActivityKey } from '../composables/useSpaceMedia';

export interface ISpaceMediaActivitiesDialogProps {
	visible: boolean;
	space: ISpace;
	/** The activity to open; without it all of them stay folded */
	activity?: MediaActivityKey | null;
}
