import type { ICamera } from '../store';

export interface ICameraStageProps {
	camera: ICamera;
	/** The second line of the title bar, such as the room of the camera. */
	subtitle?: string | null;
	/** Starts the live view at once, without a click on Play. */
	autoStart?: boolean;
	/** `false` pauses the snapshots, such as while the tab that holds the stage is hidden. */
	snapshotActive?: boolean;
}
