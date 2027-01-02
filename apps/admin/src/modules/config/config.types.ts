/*
eslint-disable @typescript-eslint/no-empty-object-type
*/
import type { Component, ComponentOptionsMixin, DefineComponent } from 'vue';
import type { RouteLocationRaw } from 'vue-router';

import type { FormResultType } from './config.constants';
import type { ConfigModuleEditFormSchema } from './schemas/modules.schemas';
import type { ConfigPluginEditFormSchema } from './schemas/plugins.schemas';
import { ConfigModuleSchema, ConfigModuleUpdateReqSchema } from './store/config-modules.store.schemas';
import type { IConfigModule } from './store/config-modules.store.types';
import { ConfigPluginSchema, ConfigPluginUpdateReqSchema } from './store/config-plugins.store.schemas';
import type { IConfigPlugin } from './store/config-plugins.store.types';

export interface IConfigFormFieldError {
	field: string;
	message: string;
}

export interface IPluginConfigEditFormProps {
	config: IConfigPlugin;
	remoteFormSubmit?: boolean;
	remoteFormResult?: FormResultType;
	remoteFormReset?: boolean;
	remoteFormChanged?: boolean;
}

export const pluginConfigEditFormEmits = {
	'update:remote-form-submit': (remoteFormSubmit: boolean): boolean => typeof remoteFormSubmit === 'boolean',
	'update:remote-form-result': (remoteFormResult: FormResultType): boolean => typeof remoteFormResult === 'string',
	'update:remote-form-reset': (remoteFormReset: boolean): boolean => typeof remoteFormReset === 'boolean',
	'update:remote-form-changed': (formChanged: boolean): boolean => typeof formChanged === 'boolean',
};

export type IPluginsComponents = {
	pluginConfigEditForm?: DefineComponent<
		IPluginConfigEditFormProps,
		{},
		{},
		{},
		{},
		ComponentOptionsMixin,
		ComponentOptionsMixin,
		typeof pluginConfigEditFormEmits
	>;
};

export type IPluginsSchemas = {
	pluginConfigSchema?: typeof ConfigPluginSchema;
	pluginConfigEditFormSchema?: typeof ConfigPluginEditFormSchema;
	pluginConfigUpdateReqSchema?: typeof ConfigPluginUpdateReqSchema;
};

export interface IModuleConfigEditFormProps {
	config: IConfigModule;
	remoteFormSubmit?: boolean;
	remoteFormResult?: FormResultType;
	remoteFormReset?: boolean;
	remoteFormChanged?: boolean;
}

export const moduleConfigEditFormEmits = {
	'update:remote-form-submit': (remoteFormSubmit: boolean): boolean => typeof remoteFormSubmit === 'boolean',
	'update:remote-form-result': (remoteFormResult: FormResultType): boolean => typeof remoteFormResult === 'string',
	'update:remote-form-reset': (remoteFormReset: boolean): boolean => typeof remoteFormReset === 'boolean',
	'update:remote-form-changed': (formChanged: boolean): boolean => typeof formChanged === 'boolean',
};

export type IModulesComponents = {
	moduleConfigEditForm?: DefineComponent<
		IModuleConfigEditFormProps,
		{},
		{},
		{},
		{},
		ComponentOptionsMixin,
		ComponentOptionsMixin,
		typeof moduleConfigEditFormEmits
	>;
	/** How what the module runs is doing, over its settings. It takes no props */
	moduleConfigStatus?: Component;
	/** A button in the header of the settings that opens the module's own page; `label` is a locale key */
	moduleConfigLink?: { label: string; icon: string; to: RouteLocationRaw };
};

export type IModulesSchemas = {
	moduleConfigSchema?: typeof ConfigModuleSchema;
	moduleConfigEditFormSchema?: typeof ConfigModuleEditFormSchema;
	moduleConfigUpdateReqSchema?: typeof ConfigModuleUpdateReqSchema;
};
