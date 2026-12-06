import { ExtensionKind, ExtensionSource, ExtensionSurface } from '../../openapi.constants';

export { ExtensionKind, ExtensionSource, ExtensionSurface };

export const EXTENSIONS_MODULE_PREFIX = 'extensions';

export const EXTENSIONS_MODULE_NAME = 'extensions-module';

export const EXTENSIONS_MODULE_EVENT_PREFIX = 'ExtensionsModule.';

export enum EventType {
	EXTENSION_UPDATED = 'ExtensionsModule.Extension.Updated',
}

export enum FormResult {
	NONE = 'none',
	WORKING = 'working',
	ERROR = 'error',
	OK = 'ok',
}

export type FormResultType = FormResult.NONE | FormResult.WORKING | FormResult.ERROR | FormResult.OK;

export const RouteNames = {
	EXTENSIONS: 'extensions_module-extensions',
	EXTENSION: 'extensions_module-extension',
	EXTENSION_DETAIL: 'extensions_module-extension-detail',
};

export const DEFAULT_PAGE = 1;
export const DEFAULT_PAGE_SIZE = 10;
export const DEFAULT_VIEW_MODE = 'table' as const;

/** Limit for an extension-defined action. Each extension defines its own actions, so this is a generous shared value. */
export const EXTENSION_ACTION_TIMEOUT_MS = 120_000;

/**
 * After an enable or disable timed out or was given up on, a read straight away can still see the old state while the
 * request commits on the backend; the extension is read once more after this delay.
 */
export const EXTENSION_TOGGLE_RECONCILE_DELAY_MS = 5_000;

/**
 * How long an enable or disable whose outcome is unknown (timed out or aborted) is awaited for the extension event before one
 * final read. It is longer than the 30 s admin request limit, so a request still running on the backend when the admin gave up
 * has committed or failed by then.
 */
export const EXTENSION_TOGGLE_SETTLE_TIMEOUT_MS = 60_000;
