import { z } from 'zod';

import {
	DevicesModuleChannelCategory,
	DevicesModuleChannelPropertyCategory,
	DevicesModuleChannelPropertyDataType,
	DevicesModuleChannelPropertyPermissions,
	DevicesModuleDeviceCategory,
	DevicesModuleDeviceConnectionStatus,
} from '../../../openapi.constants';

export const DevicesFilterSchema = z.object({
	search: z.string().optional(),
	types: z.array(z.string()),
	state: z.enum(['all', 'offline', 'online']).default('all'),
	states: z.array(z.nativeEnum(DevicesModuleDeviceConnectionStatus)),
	categories: z.array(z.nativeEnum(DevicesModuleDeviceCategory)),
	enabled: z.enum(['all', 'enabled', 'disabled']).default('all'),
	validation: z.enum(['all', 'valid', 'invalid']).default('all'),
	/** A space id (the device's room or one of its zones), or `none` for devices in no space */
	space: z.string().optional(),
});

export const ChannelsFilterSchema = z.object({
	search: z.string().optional(),
	devices: z.array(z.string()),
	categories: z.array(z.nativeEnum(DevicesModuleChannelCategory)),
});

export const ChannelsPropertiesFilterSchema = z.object({
	search: z.string().optional(),
	channels: z.array(z.string()),
	categories: z.array(z.nativeEnum(DevicesModuleChannelPropertyCategory)),
	permissions: z.array(z.nativeEnum(DevicesModuleChannelPropertyPermissions)),
	dataTypes: z.array(z.nativeEnum(DevicesModuleChannelPropertyDataType)),
});
