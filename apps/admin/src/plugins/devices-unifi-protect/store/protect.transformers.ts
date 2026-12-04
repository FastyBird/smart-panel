import type { ZodType } from 'zod';

import { logger, snakeToCamel } from '../../../common';
import type {
	DevicesUnifiProtectPluginAdoptionResultSchema,
	DevicesUnifiProtectPluginDiscoverySchema,
	DevicesUnifiProtectPluginInventoryDeviceSchema,
	DevicesUnifiProtectPluginMappingPreviewSchema,
	DevicesUnifiProtectPluginProbeSchema,
	DevicesUnifiProtectPluginStatusSchema,
	DevicesUnifiProtectPluginTestConnectionSchema,
} from '../../../openapi.constants';
import { ProtectValidationException } from '../devices-unifi-protect.exceptions';

import {
	ProtectAdoptionResultSchema,
	ProtectDiscoverySchema,
	ProtectInventoryDeviceSchema,
	ProtectMappingPreviewSchema,
	ProtectProbeSchema,
	ProtectStatusSchema,
	ProtectTestConnectionSchema,
} from './protect.schemas';
import type {
	IProtectAdoptionResult,
	IProtectDiscovery,
	IProtectInventoryDevice,
	IProtectMappingPreview,
	IProtectProbe,
	IProtectStatus,
	IProtectTestConnection,
} from './protect.types';

const parse = <T>(value: unknown, schema: ZodType<T>, label: string): T => {
	const result = schema.safeParse(snakeToCamel(value as Record<string, unknown>));

	if (!result.success) {
		logger.error(`UniFi Protect ${label} schema validation failed:`, result.error);

		throw new ProtectValidationException(`Failed to validate UniFi Protect ${label}.`);
	}

	return result.data;
};

export const transformProtectStatus = (value: DevicesUnifiProtectPluginStatusSchema): IProtectStatus => parse(value, ProtectStatusSchema, 'status');

export const transformProtectTestConnection = (value: DevicesUnifiProtectPluginTestConnectionSchema): IProtectTestConnection =>
	parse(value, ProtectTestConnectionSchema, 'connection test');

export const transformProtectDiscovery = (value: DevicesUnifiProtectPluginDiscoverySchema): IProtectDiscovery =>
	parse(value, ProtectDiscoverySchema, 'discovery');

export const transformProtectProbe = (value: DevicesUnifiProtectPluginProbeSchema): IProtectProbe => parse(value, ProtectProbeSchema, 'probe');

export const transformProtectInventoryDevice = (value: DevicesUnifiProtectPluginInventoryDeviceSchema): IProtectInventoryDevice =>
	parse(value, ProtectInventoryDeviceSchema, 'inventory device');

export const transformProtectMappingPreview = (value: DevicesUnifiProtectPluginMappingPreviewSchema): IProtectMappingPreview =>
	parse(value, ProtectMappingPreviewSchema, 'mapping preview');

export const transformProtectAdoptionResult = (value: DevicesUnifiProtectPluginAdoptionResultSchema): IProtectAdoptionResult =>
	parse(value, ProtectAdoptionResultSchema, 'adoption result');
