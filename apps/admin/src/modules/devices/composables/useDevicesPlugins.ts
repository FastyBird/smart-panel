import { computed } from 'vue';

import { orderBy } from 'natural-orderby';

import { type IPlugin, type IPluginElement, injectPluginsManager } from '../../../common';
import { useConfigPlugins } from '../../config';
import { DEVICES_MODULE_NAME } from '../devices.constants';
import type { IDevicePluginRoutes, IDevicePluginsComponents, IDevicePluginsSchemas, IDeviceWizardDefinition } from '../devices.types';

import type { IUseDevicesPlugins } from './types';

export const useDevicesPlugins = (): IUseDevicesPlugins => {
	const pluginsManager = injectPluginsManager();

	const { enabled } = useConfigPlugins();

	const pluginComponents: (keyof IDevicePluginsComponents)[] = [
		'deviceAddForm',
		'deviceEditForm',
		'deviceWizard',
		'deviceDetailTabs',
		'deviceRemoveDialog',
	];
	const typeOptionComponents: (keyof IDevicePluginsComponents)[] = ['deviceAddForm', 'deviceEditForm'];

	const pluginSchemas: (keyof IDevicePluginsSchemas)[] = [
		'deviceSchema',
		'deviceAddFormSchema',
		'deviceEditFormSchema',
		'deviceCreateReqSchema',
		'deviceUpdateReqSchema',
	];

	const plugins = computed<IPlugin<IDevicePluginsComponents, IDevicePluginsSchemas, IDevicePluginRoutes>[]>(() => {
		return pluginsManager.getPlugins().filter((plugin) => {
			const pluginModuleEligible = plugin.modules === undefined || plugin.modules.includes(DEVICES_MODULE_NAME);

			if (!pluginModuleEligible) {
				return false;
			}

			return (plugin.elements ?? []).some((el) => {
				const elementModuleEligible = el.modules === undefined || el.modules.includes(DEVICES_MODULE_NAME);

				if (!elementModuleEligible) {
					return false;
				}

				const hasComponent =
					pluginComponents.length === 0 || (!!el.components && pluginComponents.some((key) => el.components && key in el.components));

				const hasSchema = pluginSchemas.length === 0 || (!!el.schemas && pluginSchemas.some((key) => el.schemas && key in el.schemas));

				return hasComponent || hasSchema;
			});
		});
	});

	const options = computed<{ value: IPluginElement['type']; label: string; disabled: boolean }[]>(
		(): { value: IPluginElement['type']; label: string; disabled: boolean }[] => {
			const flat: { value: IPluginElement['type']; label: string; disabled: boolean }[] = plugins.value.flatMap((plugin) => {
				return (plugin.elements ?? [])
					.filter((el) => el.modules === undefined || el.modules.includes(DEVICES_MODULE_NAME))
					.filter((el) => {
						// Wizard-only devices cannot be created by the generic form unless the plugin explicitly supports it.
						const hasExclusiveWizard = !!el.components?.deviceWizard;
						const isWizardOnly = hasExclusiveWizard && !el.components?.deviceAddForm && !el.components?.deviceWizard?.capabilities?.manual;

						if (isWizardOnly) {
							return false;
						}

						const hasTypeComponent = !!el.components && typeOptionComponents.some((key) => el.components && key in el.components);
						const hasTypeSchema = !!el.schemas && pluginSchemas.some((key) => el.schemas && key in el.schemas);

						return hasTypeComponent || hasTypeSchema;
					})
					.map((el) => ({
						value: el.type,
						label: el.name?.trim() ? el.name : plugin.name,
						disabled: !enabled(plugin.type),
					}));
			});

			return orderBy(flat, [(o) => o.label], ['asc']);
		}
	);

	// Every type a device can have, however it is created: the list filter must also find wizard-only devices
	const typeFilterOptions = computed<{ value: IPluginElement['type']; label: string }[]>((): { value: IPluginElement['type']; label: string }[] => {
		const flat = plugins.value.flatMap((plugin) =>
			(plugin.elements ?? [])
				.filter((el) => (el.modules === undefined || el.modules.includes(DEVICES_MODULE_NAME)) && !!el.schemas?.deviceSchema)
				.map((el) => ({ value: el.type, label: el.name?.trim() ? el.name : plugin.name }))
		);

		return orderBy(flat, [(o) => o.label], ['asc']);
	});

	const wizardOptions = computed<{ value: IPlugin['type']; label: string; description: string; disabled: boolean }[]>(() => {
		const flat = plugins.value
			.filter((plugin) =>
				(plugin.elements ?? []).some((el) => (el.modules === undefined || el.modules.includes(DEVICES_MODULE_NAME)) && !!el.components?.deviceWizard)
			)
			.map((plugin) => ({
				value: plugin.type,
				label: plugin.name,
				description: plugin.description,
				disabled: !enabled(plugin.type),
			}));

		return orderBy(flat, [(o) => o.label], ['asc']);
	});

	const getByPluginType = (type: IPlugin['type']): IPlugin<IDevicePluginsComponents, IDevicePluginsSchemas, IDevicePluginRoutes> | undefined => {
		return plugins.value.find((plugin) => plugin.type === type);
	};

	const getByName = getByPluginType;
	const getWizard = (type: IPlugin['type']): IDeviceWizardDefinition | undefined =>
		getByPluginType(type)?.elements.find(
			(element) => (element.modules === undefined || element.modules.includes(DEVICES_MODULE_NAME)) && element.components?.deviceWizard
		)?.components?.deviceWizard;

	const getByType = (type: IPluginElement['type']): IPlugin<IDevicePluginsComponents, IDevicePluginsSchemas, IDevicePluginRoutes> | undefined => {
		return plugins.value.find((plugin) =>
			(plugin.elements ?? []).some((el) => el.type === type && (typeof el.modules === 'undefined' || el.modules.includes(DEVICES_MODULE_NAME)))
		);
	};

	const getElement = (type: IPluginElement['type']): IPluginElement<IDevicePluginsComponents, IDevicePluginsSchemas> | undefined => {
		for (const plugin of plugins.value) {
			const element = (plugin.elements ?? []).find(
				(el) => el.type === type && (typeof el.modules === 'undefined' || el.modules.includes(DEVICES_MODULE_NAME))
			);

			if (element) {
				return element;
			}
		}

		return undefined;
	};

	return {
		plugins,
		options,
		typeFilterOptions,
		wizardOptions,
		getWizard,
		getByPluginType,
		getByName,
		getByType,
		getElement,
	};
};
