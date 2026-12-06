export const SYSTEM_MODULE_PREFIX = 'system';

export const SYSTEM_MODULE_NAME = 'system-module';

export const SYSTEM_MODULE_EVENT_PREFIX = 'SystemModule.';

export enum EventType {
	SYSTEM_INFO = 'SystemModule.System.Info',
	SYSTEM_REBOOT = 'SystemModule.System.Reboot',
	SYSTEM_POWER_OFF = 'SystemModule.System.PowerOff',
	SYSTEM_FACTORY_RESET = 'SystemModule.System.FactoryReset',

	SYSTEM_SERVICE_RESTART = 'SystemModule.System.ServiceRestart',

	SYSTEM_REBOOT_SET = 'SystemModule.System.Reboot.Set',
	SYSTEM_POWER_OFF_SET = 'SystemModule.System.PowerOff.Set',
	SYSTEM_FACTORY_RESET_SET = 'SystemModule.System.FactoryReset.Set',
	SYSTEM_SERVICE_RESTART_SET = 'SystemModule.System.ServiceRestart.Set',

	SYSTEM_UPDATE_STATUS = 'SystemModule.System.Update.Status',
	SYSTEM_UPDATE_PROGRESS = 'SystemModule.System.Update.Progress',
}

export enum EventHandlerName {
	INTERNAL_PLATFORM_ACTION = 'SystemModule.Internal.PlatformAction',
}

export enum FormResult {
	NONE = 'none',
	WORKING = 'working',
	ERROR = 'error',
	OK = 'ok',
}

export type FormResultType = FormResult.NONE | FormResult.WORKING | FormResult.ERROR | FormResult.OK;

export const RouteNames = {
	SYSTEM: 'system_module-module',
	MAINTENANCE: 'system_module-module_maintenance',
	SYSTEM_INFO: 'system_module-system_info',
	SYSTEM_LOGS: 'system_module-system_logs',
	SYSTEM_LOG_DETAIL: 'system_module-system_log_detail',
	SYSTEM_BACKUPS: 'system_module-system_backups',
	THROTTLE_STATUS: 'system_module-throttle_status',
	POWER_OFF: 'system_module-power_off',
	FACTORY_RESET: 'system_module-factory_reset',
	REBOOTING: 'system_module-rebooting',
	SERVICE_RESTARTING: 'system_module-service_restarting',
};

export enum Layout {
	DEFAULT = 'default',
	PHONE = 'phone',
}

export type LayoutType = Layout.DEFAULT | Layout.PHONE;

export const DEFAULT_PAGE = 1;
export const DEFAULT_PAGE_SIZE = 10;

/** Limit for a backup create or restore. The backend runs both inline. */
export const BACKUP_REQUEST_TIMEOUT_MS = 600_000;

/** Limit for an update check or install request. The check reaches the release server. */
export const UPDATE_REQUEST_TIMEOUT_MS = 60_000;

/**
 * After an install request timed out, how long a status that stays idle on the old version still counts as a start on its way.
 * Before it reports `downloading`, the backend's install handler only runs bounded release lookups (a 30 s GitHub budget, then
 * 15 s per release request), so a start that happened is reported within about a minute of the client giving up at
 * UPDATE_REQUEST_TIMEOUT_MS. Two minutes leave room for a slow backend; an idle status past them means the start did not happen.
 */
export const UPDATE_UNCONFIRMED_START_WINDOW_MS = 120_000;
