import { EventType, SCENES_MODULE_EVENT_PREFIX } from './scenes.constants';
import type { IScenesActionsStoreActions } from './store/scenes.actions.store.types';
import type { IScenesStoreActions } from './store/scenes.store.types';

export interface IScenesSocketEvent {
	event: string;
	payload: Record<string, unknown>;
	metadata: object;
}

export const handleScenesSocketEvent = (
	data: IScenesSocketEvent,
	scenesStore: Pick<IScenesStoreActions, 'onEvent' | 'markTriggered' | 'unset'>,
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
				});
			} catch (error) {
				console.warn(`Failed to process ${data.event} event:`, error);
			}
			break;

		case EventType.SCENE_TRIGGERED:
			// SCENE_TRIGGERED has a different payload structure { id, result }: only the trigger time changes, which
			// is not an edit of the scene, so a pending edit can still roll back its rejected settings
			scenesStore.markTriggered({ id: data.payload.id, at: new Date() });
			break;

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
