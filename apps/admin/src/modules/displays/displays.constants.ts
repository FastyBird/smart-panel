import type { InjectionKey } from 'vue';

import { DisplaysModuleDeploymentMode } from '../../openapi.constants';

export const DISPLAYS_MODULE_PREFIX = 'displays';

// Whether the display detail page itself is removing the display, from its confirmation until the page has left
// for the list. Its edit form reads it, so its own removal is never reported as a deletion made elsewhere
export const DISPLAY_OWN_REMOVAL_KEY: InjectionKey<(id: string) => boolean> = Symbol('displays-module-own-removal');

export const DISPLAYS_MODULE_NAME = 'displays-module';

export const DISPLAYS_MODULE_EVENT_PREFIX = 'DisplaysModule.';

export const DeploymentMode = DisplaysModuleDeploymentMode;

export type DeploymentMode = DisplaysModuleDeploymentMode;

export enum EventType {
	DISPLAY_CREATED = 'DisplaysModule.Display.Created',
	DISPLAY_UPDATED = 'DisplaysModule.Display.Updated',
	DISPLAY_DELETED = 'DisplaysModule.Display.Deleted',
	DISPLAY_TOKEN_REVOKED = 'DisplaysModule.Display.TokenRevoked',
}

export enum FormResult {
	NONE = 'none',
	WORKING = 'working',
	ERROR = 'error',
	OK = 'ok',
}

export type FormResultType = FormResult.NONE | FormResult.WORKING | FormResult.ERROR | FormResult.OK;

export const RouteNames = {
	DISPLAYS: 'displays_module-displays',
	DISPLAYS_EDIT: 'displays_module-displays_edit',
	DISPLAY: 'displays_module-display',
	DISPLAY_EDIT: 'displays_module-display_edit',
	DISPLAY_TOKENS: 'displays_module-display_tokens',
};

export const DEFAULT_PAGE = 1;
export const DEFAULT_PAGE_SIZE = 10;

export const SCREEN_LOCK_DURATION_OPTIONS: { value: number; labelKey: string }[] = [
	{ value: 15, labelKey: '15s' },
	{ value: 30, labelKey: '30s' },
	{ value: 60, labelKey: '1min' },
	{ value: 120, labelKey: '2min' },
	{ value: 300, labelKey: '5min' },
	{ value: 600, labelKey: '10min' },
	{ value: 1800, labelKey: '30min' },
	{ value: 0, labelKey: 'never' },
];
