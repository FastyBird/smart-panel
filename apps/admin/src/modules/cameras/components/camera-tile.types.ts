import type { ICamera } from '../store';

export interface ICameraTileProps {
	camera: ICamera;
	roomName?: string | null;
	/** A status dot before the name; `null` while the state is not known */
	online?: boolean | null;
	/** The caption in one plain line, for a small tile */
	compact?: boolean;
}
