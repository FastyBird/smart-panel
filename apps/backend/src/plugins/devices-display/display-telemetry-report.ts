import { ChannelCategory, DataTypeType, PropertyCategory } from '../../modules/devices/devices.constants';
import { getPropertyMetadata } from '../../modules/devices/utils/schema.utils';

export const TELEMETRY_EVENT = 'DisplaysModule.DisplayTelemetry.Report';
export const MAX_TRANSIT_MS = 5_000;
export const FRESHNESS_MS = 30_000;

const slots = new Map<ChannelCategory, readonly PropertyCategory[]>([
	[ChannelCategory.ILLUMINANCE, [PropertyCategory.ILLUMINANCE]],
	[ChannelCategory.PROXIMITY, [PropertyCategory.DETECTED]],
	[ChannelCategory.DIAGNOSTIC_TEMPERATURE, [PropertyCategory.VALUE]],
	[ChannelCategory.BATTERY, [PropertyCategory.PERCENTAGE, PropertyCategory.STATUS]],
	[ChannelCategory.BUTTON, [PropertyCategory.DETECTED, PropertyCategory.EVENT]],
	[ChannelCategory.DEVICE_INFORMATION, [PropertyCategory.LINK_QUALITY, PropertyCategory.CONNECTION_TYPE]],
]);

export interface DisplayTelemetryReport {
	capabilitySequence: number;
	sequence: number;
	channel: string;
	category: ChannelCategory;
	property: PropertyCategory;
	observedAt: number;
	value: string | number | boolean;
	occurrenceId?: string;
}

const fields = new Set([
	'version',
	'display_id',
	'session_id',
	'capability_sequence',
	'sequence',
	'channel',
	'property',
	'observed_at',
	'quality',
	'value',
	'unit',
	'occurrence_id',
]);
const occurrenceId = /^(?:[0-9]{1,20}|[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})$/;

function check(condition: unknown): asserts condition {
	if (!condition) throw new Error('Invalid display telemetry');
}

function counter(value: unknown): value is number {
	return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 && value <= 0x7fffffff;
}

/** One observation per envelope. No bags of metadata, arbitrary strings or client-selected device IDs. */
export function parseTelemetryReport(
	payload: unknown,
	displayId: string,
	socketId: string,
	now: number,
): DisplayTelemetryReport {
	check(payload && typeof payload === 'object' && Object.getPrototypeOf(payload) === Object.prototype);
	const item = payload as Record<string, unknown>;
	check(Object.keys(item).every((key) => fields.has(key)));
	check(item.version === 1 && item.display_id === displayId && item.session_id === socketId);
	const { capability_sequence: capabilitySequence, sequence, channel, observed_at: observedAt, value } = item;
	check(counter(capabilitySequence) && counter(sequence) && item.quality === 'good');
	check(typeof observedAt === 'number' && Number.isSafeInteger(observedAt) && observedAt > 0);
	check(observedAt <= now && now - observedAt < MAX_TRANSIT_MS);
	check(typeof channel === 'string' && channel.length <= 48 && typeof item.property === 'string');
	const [name, identifier, extra] = channel.split(':');
	const category = name as ChannelCategory;
	const property = item.property as PropertyCategory;
	check(slots.get(category)?.includes(property));
	if (category === ChannelCategory.BUTTON || category === ChannelCategory.DIAGNOSTIC_TEMPERATURE) {
		check(identifier && /^[a-z][a-z0-9_-]{0,23}$/.test(identifier) && extra === undefined);
	} else check(identifier === undefined);

	const metadata = getPropertyMetadata(category, property);
	const spec = metadata?.hasMultipleDataTypes
		? metadata.dataTypeVariants.find((variant) => variant.id === 'percentage')
		: metadata;
	check(spec && item.unit === spec.unit);
	switch (spec.data_type) {
		case DataTypeType.ENUM:
			check(typeof value === 'string' && spec.format?.some((choice) => choice === value));
			break;
		case DataTypeType.BOOL:
			check(typeof value === 'boolean');
			break;
		case DataTypeType.FLOAT:
		case DataTypeType.UCHAR:
			check(typeof value === 'number' && Number.isFinite(value));
			check(spec.data_type === DataTypeType.FLOAT || Number.isInteger(value));
			check(typeof spec.format?.[0] === 'number' && typeof spec.format[1] === 'number');
			check(value >= spec.format[0] && value <= spec.format[1]);
			break;
		default:
			throw new Error('Unsupported display measurement');
	}
	const report = { capabilitySequence, sequence, channel, category, property, observedAt, value };
	if (property === PropertyCategory.EVENT) {
		check(typeof item.occurrence_id === 'string' && occurrenceId.test(item.occurrence_id));
		return { ...report, occurrenceId: item.occurrence_id };
	}
	check(!Object.hasOwn(item, 'occurrence_id'));
	return report;
}
