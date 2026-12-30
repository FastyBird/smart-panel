import {
	ChannelCategory,
	DataTypeType,
	DeviceCategory,
	PermissionType,
	PropertyCategory,
} from '../../modules/devices/devices.constants';
import {
	ChannelSpec,
	getDeviceSpec,
	getPropertyMetadata,
	getRequiredProperties,
} from '../../modules/devices/utils/schema.utils';

export const REPORT_EVENT = 'DisplaysModule.DisplayCapabilities.Report';
export const MAX_CHANNELS = 32;
const MAX_BYTES = 16 * 1024;
const operations = ['read', 'write', 'event'] as const;
export const evidence = ['supported', 'unsupported', 'unavailable', 'permission_denied', 'unknown'] as const;
export type DisplayOperation = (typeof operations)[number];
export type DisplayEvidence = (typeof evidence)[number];

export interface DisplayFunction {
	category: PropertyCategory;
	evidence: Partial<Record<DisplayOperation, DisplayEvidence>>;
	mode: PermissionType | null;
	dataType: DataTypeType;
	format: string[] | number[] | null;
	step: number | null;
	brightness?: 'window' | 'backlight';
}

export interface DisplayPeripheral {
	category: ChannelCategory;
	identifier: string;
	removed: boolean;
	usable: boolean;
	properties: DisplayFunction[];
}

export interface DisplayCapabilityReport {
	sequence: number;
	complete: boolean;
	channels: DisplayPeripheral[];
}

function check(valid: unknown): asserts valid {
	if (!valid) throw new Error('Invalid display capability report');
}

function fields(value: unknown, keys: string[]): asserts value is Record<string, unknown> {
	check(
		value && typeof value === 'object' && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype,
	);
	check(Object.keys(value).every((key) => keys.includes(key)));
}

const permissions = {
	read: PermissionType.READ_ONLY,
	write: PermissionType.WRITE_ONLY,
	event: PermissionType.EVENT_ONLY,
};

function parseFunction(channel: ChannelSpec, item: unknown): DisplayFunction {
	fields(item, ['category', ...operations, 'values', 'brightness']);
	const allowed = channel.propertyPermissions;
	check(typeof item.category === 'string' && allowed && Object.hasOwn(allowed, item.category));
	const category = item.category as PropertyCategory;
	// These slots are always owned by the registration/connection service.
	if (channel.category === ChannelCategory.DEVICE_INFORMATION) {
		check(category !== PropertyCategory.STATUS && !getRequiredProperties(channel.category).includes(category));
	}
	const metadata = getPropertyMetadata(channel.category, category);
	check(metadata);
	const spec = metadata.hasMultipleDataTypes
		? metadata.dataTypeVariants.find((variant) => variant.id === 'percentage')
		: metadata;
	check(spec);
	const modes = allowed[category];
	const states: DisplayFunction['evidence'] = {};
	for (const op of operations) {
		if (!Object.hasOwn(item, op)) continue;
		check(modes.includes(permissions[op]) && evidence.some((state) => state === item[op]));
		states[op] = item[op] as DisplayEvidence;
	}
	check(Object.keys(states).length > 0);
	const read = states.read === 'supported';
	const write = states.write === 'supported';
	let mode: PermissionType | null = null;
	if (read && write) mode = PermissionType.READ_WRITE;
	else if (read) mode = PermissionType.READ_ONLY;
	else if (write) mode = PermissionType.WRITE_ONLY;
	else if (states.event === 'supported') mode = PermissionType.EVENT_ONLY;
	check(!mode || modes.includes(mode));

	let format = spec.format;
	if (mode && spec.data_type === DataTypeType.ENUM) {
		const values: unknown = item.values;
		check(Array.isArray(values) && values.length > 0 && values.length <= 8 && new Set(values).size === values.length);
		check(values.every((v: unknown) => typeof v === 'string' && (spec.format as string[]).includes(v)));
		format = (spec.format as string[]).filter((value) => values.includes(value));
	} else check(!Object.hasOwn(item, 'values'));

	let brightness: DisplayFunction['brightness'];
	if (mode && channel.category === ChannelCategory.SCREEN && category === PropertyCategory.BRIGHTNESS) {
		check(item.brightness === 'window' || item.brightness === 'backlight');
		brightness = item.brightness;
	} else check(!Object.hasOwn(item, 'brightness'));

	return { category, mode, evidence: states, dataType: spec.data_type, format, step: spec.step, brightness };
}

function parsePeripheral(item: unknown, complete: boolean): DisplayPeripheral {
	fields(item, ['category', 'identifier', 'properties', 'removed']);
	const catalog = getDeviceSpec(DeviceCategory.DISPLAY).channels;
	check(typeof item.category === 'string' && Object.hasOwn(catalog, item.category));
	const channel = catalog[item.category];
	const category = channel.category;
	let identifier: string = category;
	if (channel.multiple) {
		check(typeof item.identifier === 'string' && /^[a-z][a-z0-9_-]{0,23}$/.test(item.identifier));
		// The catalog enforces uniqueness across categories on the same device.
		identifier += ':' + item.identifier;
	} else check(!Object.hasOwn(item, 'identifier'));

	if (Object.hasOwn(item, 'removed')) {
		check(complete && !channel.required && item.removed === true && !Object.hasOwn(item, 'properties'));
		return { category, identifier, removed: true, usable: false, properties: [] };
	}
	check(Array.isArray(item.properties) && item.properties.length > 0 && item.properties.length <= 8);
	const properties = item.properties.map((p: unknown) => parseFunction(channel, p));
	check(new Set(properties.map((p) => p.category)).size === properties.length);
	const required = channel.required ? [] : getRequiredProperties(category);
	const usable =
		properties.some((p) => p.mode) && required.every((slot) => properties.some((p) => p.category === slot && p.mode));
	return { category, identifier, removed: false, usable, properties };
}

/** Both identity fields are assertions against the authenticated transport. Neither selects a target. */
export function parseCapabilityReport(payload: unknown, displayId: string, socketId: string): DisplayCapabilityReport {
	fields(payload, ['version', 'display_id', 'session_id', 'sequence', 'complete', 'channels']);
	check(payload.version === 1 && payload.display_id === displayId && payload.session_id === socketId);
	const { sequence, complete, channels } = payload;
	check(typeof sequence === 'number' && Number.isSafeInteger(sequence) && sequence > 0 && sequence <= 2147483647);
	check(typeof complete === 'boolean' && Array.isArray(channels) && channels.length <= MAX_CHANNELS);
	check(Buffer.byteLength(JSON.stringify(payload)) <= MAX_BYTES);
	const entries = channels.map((item: unknown) => parsePeripheral(item, complete));
	check(new Set(entries.map((entry) => entry.identifier)).size === entries.length);
	return { sequence, complete, channels: entries };
}
