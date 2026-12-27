export const SCENES_MODULE_PREFIX = 'scenes';

export const SCENES_MODULE_NAME = 'scenes-module';

export const SCENES_MODULE_EVENT_PREFIX = 'ScenesModule.';

export enum CommandType {
	TRIGGER_SCENE = 'ScenesModule.TriggerScene',
}

export enum CommandHandlerName {
	TRIGGER_SCENE = 'ScenesModule.TriggerSceneHandler',
}

// The server answers a trigger only once every action has finished, and a slow integration takes up to 24 s for each. A
// long scene can need more than this: it is then reported as not confirmed yet, never as failed
export const SCENE_TRIGGER_ANSWER_TIMEOUT = 120_000;

export enum EventType {
	SCENE_CREATED = 'ScenesModule.Scene.Created',
	SCENE_UPDATED = 'ScenesModule.Scene.Updated',
	SCENE_DELETED = 'ScenesModule.Scene.Deleted',
	SCENE_TRIGGERED = 'ScenesModule.Scene.Triggered',
	SCENE_EXECUTION_STARTED = 'ScenesModule.Scene.ExecutionStarted',
	SCENE_EXECUTION_COMPLETED = 'ScenesModule.Scene.ExecutionCompleted',
	SCENE_EXECUTION_FAILED = 'ScenesModule.Scene.ExecutionFailed',
	SCENE_ACTION_CREATED = 'ScenesModule.SceneAction.Created',
	SCENE_ACTION_UPDATED = 'ScenesModule.SceneAction.Updated',
	SCENE_ACTION_DELETED = 'ScenesModule.SceneAction.Deleted',
}

// Re-export from generated OpenAPI types — canonical definition is on the backend
import { SceneCategory } from '../../openapi.constants';

export { SceneCategory };

export enum FormResult {
	NONE = 'none',
	WORKING = 'working',
	ERROR = 'error',
	OK = 'ok',
}

export type FormResultType = FormResult.NONE | FormResult.WORKING | FormResult.ERROR | FormResult.OK;

export const RouteNames = {
	SCENES: 'scenes_module-scenes',
	SCENES_ADD: 'scenes_module-scenes_add',
	SCENES_EDIT: 'scenes_module-scenes_edit',
	SCENE: 'scenes_module-scene',
	SCENE_EDIT: 'scenes_module-scene_edit',
	SCENE_ADD_ACTION: 'scenes_module-scene_add_action',
	SCENE_EDIT_ACTION: 'scenes_module-scene_edit_action',
};

export type StateColor = 'info' | 'warning' | 'success' | 'primary' | 'danger' | undefined;

export const DEFAULT_PAGE = 1;
export const DEFAULT_PAGE_SIZE = 10;

export const SCENE_CATEGORY_ICONS: Record<SceneCategory, string> = {
	[SceneCategory.generic]: 'mdi:playlist-play',
	[SceneCategory.lighting]: 'mdi:lightbulb-group-outline',
	[SceneCategory.climate]: 'mdi:thermostat',
	[SceneCategory.media]: 'mdi:television-play',
	[SceneCategory.work]: 'mdi:briefcase-outline',
	[SceneCategory.relax]: 'mdi:sofa-outline',
	[SceneCategory.night]: 'mdi:weather-night-outline',
	[SceneCategory.morning]: 'mdi:weather-sunset-up',
	[SceneCategory.party]: 'mdi:party-popper',
	[SceneCategory.movie]: 'mdi:movie-open-outline',
	[SceneCategory.away]: 'mdi:home-export-outline',
	[SceneCategory.home]: 'mdi:home-import-outline',
	[SceneCategory.security]: 'mdi:shield-home-outline',
	[SceneCategory.energy]: 'mdi:flash-outline',
	[SceneCategory.custom]: 'mdi:shape-outline',
};
