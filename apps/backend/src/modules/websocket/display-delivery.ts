import type { Socket } from 'socket.io';

import type { DisplayRecipient } from '../intents/display-command';

export const SCOPED_DISPLAY_ROOM = 'scoped-display-room';

export interface DisplayMessage {
	event: string;
	payload: Record<string, unknown>;
	metadata: { timestamp: string };
}

/** The gateway owns admission and the legacy rooms. The snapshot module owns scoped delivery. */
export interface DisplayDelivery {
	/** Install handlers synchronously. Only connect may activate a session after admission. */
	prepare(socket: Socket): void;
	connect(socket: Socket, displayId: string, tokenId: string, expiresAt: number): void;
	disconnect(socket: Socket, revoked?: boolean): void;
	assignmentChanged(payload: Record<string, unknown>): void;
	publish(message: DisplayMessage, recipient?: DisplayRecipient, room?: string): void;
}
