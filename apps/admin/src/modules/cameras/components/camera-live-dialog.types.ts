import type { ICamera } from '../store';

export interface ICameraLiveDialogProps {
	cameras: ICamera[];
	/** The id of the open camera, or `null` while the dialog is closed. */
	modelValue: string | null;
	/** The room of each camera by its device id, where it is known. */
	roomNames?: Record<string, string | null>;
}
