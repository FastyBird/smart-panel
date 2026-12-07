export const CONFIG_MODULE_PREFIX = 'config';

// Longest a plugin configuration read may run. Readers of one type share a request, so a hung one would otherwise block them all
export const CONFIG_PLUGIN_READ_TIMEOUT_MS = 10_000;

export const CONFIG_MODULE_NAME = 'config-module';

export const CONFIG_MODULE_PLUGIN_TYPE = 'config';

export const CONFIG_MODULE_MODULE_TYPE = 'module';

export const CONFIG_MODULE_EVENT_PREFIX = 'ConfigModule.';

export enum EventType {
	CONFIG_UPDATED = 'ConfigModule.Configuration.Changed',
}

export const RouteNames = {
	CONFIG: 'config_module-module',
	CONFIG_PLUGINS: 'config_module-config_plugins',
	CONFIG_PLUGIN_EDIT: 'config_module-config_plugin_edit',
	CONFIG_MODULES: 'config_module-config_modules',
	CONFIG_MODULE_EDIT: 'config_module-config_module_edit',
};

export enum FormResult {
	NONE = 'none',
	WORKING = 'working',
	ERROR = 'error',
	OK = 'ok',
}

export type FormResultType = FormResult.NONE | FormResult.WORKING | FormResult.ERROR | FormResult.OK;

export enum Layout {
	DEFAULT = 'default',
	PHONE = 'phone',
}

export type LayoutType = Layout.DEFAULT | Layout.PHONE;
