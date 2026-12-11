import { EventType, SCENES_MODULE_EVENT_PREFIX } from './scenes.constants';
import type { IScenesActionsStoreActions } from './store/scenes.actions.store.types';
import type { IScenesStoreActions } from './store/scenes.store.types';

export interface IScenesSocketEvent {
	event: string;
	payload: Record<string, unknown>;
	metadata: object;
}

// The server's completion time of a trigger, from the execution result the event carries
const serverTriggerTime = (result: unknown): Date | null => {
	if (result === null || typeof result !== 'object') {
		return null;
	}

	const value = (result as Record<string, unknown>).completedAt ?? (result as Record<string, unknown>).completed_at;

	if (typeof value !== 'string') {
		return null;
	}

	const at = new Date(value);

	return Number.isNaN(at.getTime()) ? null : at;
};

export const handleScenesSocketEvent = (
	data: IScenesSocketEvent,
	scenesStore: Pick<IScenesStoreActions, 'onEvent' | 'markTriggered' | 'get' | 'unset'>,
	scenesActionsStore: Pick<IScenesActionsStoreActions, 'onEvent' | 'unset'>
): void => {
	if (!data?.event?.startsWith(SCENES_MODULE_EVENT_PREFIX)) {
		return;
	}

	if (data.payload === null || typeof data.payload !== 'object' || !('id' in data.payload) || typeof data.payload.id !== 'string') {
		return;
	}

	switch (data.event) {
		// A scene's actions change on their own, so the action count follows another admin's edits as well
		case EventType.SCENE_ACTION_CREATED:
		case EventType.SCENE_ACTION_UPDATED:
			try {
				scenesActionsStore.onEvent({
					id: data.payload.id,
					type: typeof data.payload.type === 'string' ? data.payload.type : 'unknown',
					data: data.payload,
				});
			} catch (error) {
				console.warn(`Failed to process ${data.event} event:`, error);
			}
			break;

		case EventType.SCENE_ACTION_DELETED:
			scenesActionsStore.unset({
				id: data.payload.id,
			});
			break;

		case EventType.SCENE_CREATED:
		case EventType.SCENE_UPDATED:
			try {
				scenesStore.onEvent({
					id: data.payload.id,
					data: data.payload,
					// A created scene's bundled actions get no events of their own; later changes of them do
					withActions: data.event === EventType.SCENE_CREATED,
				});
			} catch (error) {
				console.warn(`Failed to process ${data.event} event:`, error);
			}
			break;

		case EventType.SCENE_TRIGGERED: {
			// SCENE_TRIGGERED has a different payload structure { id, result }: only the trigger time changes, which
			// is not an edit of the scene, so a pending edit can still roll back its rejected settings. The time is the
			// server's (the result's completion), never this browser's clock: the store keeps the newest time it saw,
			// so a clock running ahead would hide later server values. Without one the scene is read back instead
			const triggeredAt = serverTriggerTime(data.payload.result);

			if (triggeredAt !== null) {
				scenesStore.markTriggered({ id: data.payload.id, at: triggeredAt });
			} else {
				scenesStore.get({ id: data.payload.id }).catch((error: unknown) => {
					console.warn(`Failed to refresh the scene after ${data.event} event:`, error);
				});
			}
			break;
		}

		case EventType.SCENE_DELETED:
			// The backend deletes the scene's actions with it and sends no event of their own: the store drops them
			// with the scene, as it does for every confirmed deletion
			scenesStore.unset({
				id: data.payload.id,
			});
			break;

		default:
			// Ignore other events
			break;
	}
};
