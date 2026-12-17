import { plainToInstance } from 'class-transformer';

import { Injectable } from '@nestjs/common';

import { createExtensionLogger } from '../../../common/logger/extension-logger.service';
import { StorageService } from '../../storage/services/storage.service';
import { StorageLongTermHistory, StorageQueryOptions } from '../../storage/storage.types';
import { DEVICES_MODULE_NAME, DataTypeType } from '../devices.constants';
import { ChannelPropertyEntity } from '../entities/devices.entity';
import { PropertyTimeseriesModel, TimeseriesPointModel } from '../models/devices.model';

import { PropertyValueSourceRegistryService } from './property-value-source.registry.service';

export const TIMESERIES_BUCKETS = ['raw', '1m', '5m', '15m', '1h'] as const;

/** `raw` returns every stored point, the others group them by time. */
export type TimeseriesBucket = (typeof TIMESERIES_BUCKETS)[number];

export type BucketDuration = Exclude<TimeseriesBucket, 'raw'>;

/** A range with more stored points than this is returned in buckets, even when `raw` was asked for. */
export const TIMESERIES_MAX_RAW_POINTS = 5_000;

/** InfluxDB stores a time as nanoseconds in 64 bits, which is about the years 1677 to 2262. A later or earlier one overflows. */
const STORAGE_TIME_LIMIT_MS = 9_223_372_036_854;

const HOUR_MS = 60 * 60 * 1000;

const BUCKET_MS: Record<BucketDuration, number> = {
	'1m': 60 * 1000,
	'5m': 5 * 60 * 1000,
	'15m': 15 * 60 * 1000,
	'1h': HOUR_MS,
};

/** The clock of a client may differ, so its last 24 hours may start a little earlier. The storage still has those values */
const SINGLE_VALUES_TOLERANCE_MS = 10 * 60 * 1000;

type TimeseriesQuery = (query: string, options?: StorageQueryOptions) => Promise<TimeseriesRow[]>;

/** A part of a range that comes from one place */
interface TimeseriesPart {
	condition: string;
	/** Set when the part comes from the long-term history */
	longTerm?: StorageLongTermHistory;
}

interface TimeseriesRow {
	time: { _nanoISO: string } | Date | string;
	stringValue?: string | null;
	numberValue?: number | null;
	minValue?: number | null;
	maxValue?: number | null;
	lastValue?: number | null;
}

@Injectable()
export class PropertyTimeseriesService {
	private readonly logger = createExtensionLogger(DEVICES_MODULE_NAME, 'PropertyTimeseriesService');

	constructor(
		private readonly storageService: StorageService,
		private readonly valueSourceRegistry: PropertyValueSourceRegistryService,
	) {}

	/**
	 * Query timeseries data for a property within a time range.
	 *
	 * Values are stored only when they change, so the one a range starts with is usually older than
	 * the range: `includePrevious` returns it as well.
	 *
	 * Throws when the storage cannot be read, so that a failed read does not look like an empty history.
	 */
	async queryTimeseries(
		property: ChannelPropertyEntity,
		from: Date,
		to: Date,
		bucket?: TimeseriesBucket,
		includePrevious = false,
	): Promise<PropertyTimeseriesModel> {
		const key = this.valueSourceRegistry.resolve(property);

		this.logger.debug(
			`[TIMESERIES] Querying property id=${property.id} from=${from.toISOString()} to=${to.toISOString()} bucket=${bucket ?? 'none'}`,
		);

		const [start, end] = [from, to].map(
			(time) => new Date(Math.min(Math.max(time.getTime(), -STORAGE_TIME_LIMIT_MS), STORAGE_TIME_LIMIT_MS)),
		);

		try {
			// The value before the range belongs to its points, so both come from the same storage
			const [series, previous] = await this.storageService.readStrict((query, longTerm) =>
				Promise.all([
					this.fetchPoints(query, longTerm, property, key, start, end, bucket),
					includePrevious ? this.fetchPrevious(query, longTerm, property, key, start) : undefined,
				]),
			);

			return plainToInstance(PropertyTimeseriesModel, {
				property: property.id,
				from: from.toISOString(),
				to: to.toISOString(),
				bucket: series.bucket,
				points: series.points,
				...(previous === undefined ? {} : { previous }),
			});
		} catch (error) {
			const err = error as Error;

			this.logger.error(
				`[TIMESERIES] Failed to query timeseries for property id=${property.id} error=${err.message}`,
				err.stack,
			);

			throw error;
		}
	}

	/**
	 * Fetch the points of a range, and the bucket they are grouped by.
	 *
	 * Only a request for `raw` can get buckets because of too many points: one without a bucket may come from a client
	 * that takes the points of a short range for single values.
	 *
	 * Of numbers from before the single values there are only summaries. A range with some of them is grouped as a whole,
	 * so that its points have one meaning.
	 */
	private async fetchPoints(
		query: TimeseriesQuery,
		longTerm: StorageLongTermHistory | undefined,
		property: ChannelPropertyEntity,
		key: string,
		from: Date,
		to: Date,
		bucket?: TimeseriesBucket,
	): Promise<{ bucket: TimeseriesBucket; points: TimeseriesPointModel[] }> {
		const isOld = longTerm !== undefined && this.isBeforeSingleValues(longTerm, from);
		const parts = isOld ? this.splitRange(longTerm, property, from, to) : [{ condition: this.between(from, to) }];
		const read = async (used: TimeseriesBucket, limit?: number): Promise<TimeseriesRow[]> => {
			const rows = await Promise.all(
				parts.map((part) =>
					part.longTerm
						? query(this.buildQuery(key, part, used, limit), { retentionPolicy: part.longTerm.retentionPolicy })
						: query(this.buildQuery(key, part, used, limit)),
				),
			);

			return rows.flat();
		};
		// One more than allowed tells that there are too many
		const limit = bucket === 'raw' ? TIMESERIES_MAX_RAW_POINTS + 1 : undefined;
		let used = bucket ?? this.getDefaultBucket(from, to);

		if (isOld && this.isNumeric(property)) {
			used = this.getSummaryBucket(longTerm, used === 'raw' ? this.getShortestBucket(from, to) : used);
		}

		let rows = await read(used, used === 'raw' ? limit : undefined);

		if (used === 'raw' && limit !== undefined && rows.length >= limit) {
			used = this.getShortestBucket(from, to);
			rows = await read(used);
		}

		return { bucket: used, points: rows.map((row) => this.toPoint(row, property.dataType)) };
	}

	/**
	 * Fetch the last point stored before a range, with its own time. Of a summary that is the time it starts at
	 */
	private async fetchPrevious(
		query: TimeseriesQuery,
		longTerm: StorageLongTermHistory | undefined,
		property: ChannelPropertyEntity,
		key: string,
		from: Date,
	): Promise<TimeseriesPointModel | null> {
		const build = (fields: string, time: number): string =>
			`SELECT ${fields} FROM property_value WHERE propertyId = '${key}' AND time < ${time}ms ORDER BY time DESC LIMIT 1`;
		let row: TimeseriesRow | undefined;

		if (!longTerm || !this.isBeforeSingleValues(longTerm, from)) {
			[row] = await query(build('stringValue, numberValue', from.getTime()));
		}

		if (!row && longTerm) {
			const options = { retentionPolicy: longTerm.retentionPolicy };

			[row] = this.isNumeric(property)
				? await query(build('numberValueLast AS numberValue', this.alignToSummary(longTerm, from)), options)
				: await query(build('stringValue', from.getTime()), options);
		}

		return row ? this.toPoint(row, property.dataType) : null;
	}

	private isBeforeSingleValues(longTerm: StorageLongTermHistory, time: Date): boolean {
		return time.getTime() < Date.now() - longTerm.singleValuesMs - SINGLE_VALUES_TOLERANCE_MS;
	}

	/**
	 * The part of a range that comes from the long-term history, and the one after it with the single values.
	 *
	 * They meet at a full hour, where a bucket of any length starts, so none of them is in both.
	 *
	 * Of numbers, the summary that the range starts in is included: its time tells that it starts earlier. The one that
	 * the range ends in is not, as nothing would tell that it has values from after the range.
	 */
	private splitRange(
		longTerm: StorageLongTermHistory,
		property: ChannelPropertyEntity,
		from: Date,
		to: Date,
	): TimeseriesPart[] {
		const split = new Date(Math.ceil((Date.now() - longTerm.singleValuesMs) / HOUR_MS) * HOUR_MS);
		const isNumeric = this.isNumeric(property);
		const start = isNumeric ? this.alignToSummary(longTerm, from) : from.getTime();

		if (to < split) {
			// The end belongs to the range
			const end = to.getTime() + 1;

			return [
				{ condition: this.until(start, isNumeric ? this.alignToSummary(longTerm, new Date(end)) : end), longTerm },
			];
		}

		return [{ condition: this.until(start, split.getTime()), longTerm }, { condition: this.between(split, to) }];
	}

	private alignToSummary(longTerm: StorageLongTermHistory, time: Date): number {
		return Math.max(Math.floor(time.getTime() / longTerm.summaryMs) * longTerm.summaryMs, -STORAGE_TIME_LIMIT_MS);
	}

	private until(from: number, end: number): string {
		return `time >= ${from}ms AND time < ${end}ms`;
	}

	private between(from: Date, to: Date): string {
		return `time >= ${from.getTime()}ms AND time <= ${to.getTime()}ms`;
	}

	/**
	 * Build InfluxQL query with optional downsampling
	 */
	private buildQuery(propertyId: string, part: TimeseriesPart, bucket: TimeseriesBucket, limit?: number): string {
		const range = `FROM property_value WHERE propertyId = '${propertyId}' AND ${part.condition}`;

		if (bucket === 'raw') {
			return `SELECT stringValue, numberValue ${range} ORDER BY time ASC${limit === undefined ? '' : ` LIMIT ${limit}`}`;
		}

		const [mean, min, max, last] = part.longTerm
			? ['SUM(numberValueSum) / SUM(numberValueCount)', 'numberValueMin', 'numberValueMax', 'numberValueLast']
			: ['MEAN(numberValue)', 'numberValue', 'numberValue', 'numberValue'];
		const fields = [
			`${mean} AS numberValue`,
			`MIN(${min}) AS minValue`,
			`MAX(${max}) AS maxValue`,
			`LAST(${last}) AS lastValue`,
			'LAST(stringValue) AS stringValue',
		].join(', ');

		return `SELECT ${fields} ${range} GROUP BY time(${bucket}) fill(none) ORDER BY time ASC`;
	}

	/**
	 * A storage row as a point. A bucket of numbers has their mean as its value, and their lowest, highest and last one
	 */
	private toPoint(row: TimeseriesRow, dataType: DataTypeType): TimeseriesPointModel {
		const time =
			row.time instanceof Date ? row.time.toISOString() : typeof row.time === 'string' ? row.time : row.time._nanoISO;
		const point: TimeseriesPointModel = { time, value: this.parseValue(row, dataType) };

		for (const [field, numberValue] of [
			['min', row.minValue],
			['max', row.maxValue],
			['last', row.lastValue],
		] as const) {
			const value = numberValue == null ? null : this.parseValue({ numberValue }, dataType);

			if (typeof value === 'number') {
				point[field] = value;
			}
		}

		return point;
	}

	/**
	 * Parse value from storage result based on data type
	 */
	private parseValue(
		row: Pick<TimeseriesRow, 'stringValue' | 'numberValue'>,
		dataType: DataTypeType,
	): string | number | boolean | null {
		switch (dataType) {
			case DataTypeType.ENUM:
			case DataTypeType.STRING:
				return row.stringValue ?? null;

			case DataTypeType.BOOL:
				return row.stringValue != null ? row.stringValue === 'true' : null;

			case DataTypeType.CHAR:
			case DataTypeType.UCHAR:
			case DataTypeType.SHORT:
			case DataTypeType.USHORT:
			case DataTypeType.INT:
			case DataTypeType.UINT:
				return row.numberValue != null ? Math.round(row.numberValue) : null;

			case DataTypeType.FLOAT:
				return row.numberValue ?? null;

			default:
				return null;
		}
	}

	/** Whether the values are stored as numbers, not as text */
	private isNumeric(property: ChannelPropertyEntity): boolean {
		return ![DataTypeType.ENUM, DataTypeType.STRING, DataTypeType.BOOL].includes(property.dataType);
	}

	/**
	 * The shortest bucket that keeps a range within the number of points allowed for `raw`
	 */
	private getShortestBucket(from: Date, to: Date): BucketDuration {
		const duration = to.getTime() - from.getTime();

		return (
			(Object.keys(BUCKET_MS) as BucketDuration[]).find(
				(bucket) => duration / BUCKET_MS[bucket] < TIMESERIES_MAX_RAW_POINTS,
			) ?? '1h'
		);
	}

	/** The bucket, or the one as long as a summary when that is longer */
	private getSummaryBucket(longTerm: StorageLongTermHistory, bucket: BucketDuration): BucketDuration {
		return BUCKET_MS[bucket] >= longTerm.summaryMs ? bucket : '5m';
	}

	/**
	 * Determine default bucket based on time range duration
	 */
	private getDefaultBucket(from: Date, to: Date): TimeseriesBucket {
		const durationMs = to.getTime() - from.getTime();
		const durationHours = durationMs / (1000 * 60 * 60);

		// For very short ranges, return raw data
		if (durationHours <= 1) {
			return 'raw';
		}

		// For ranges up to 6 hours, use 1 minute buckets
		if (durationHours <= 6) {
			return '1m';
		}

		// For ranges up to 24 hours, use 5 minute buckets
		if (durationHours <= 24) {
			return '5m';
		}

		// For ranges up to 7 days, use 15 minute buckets
		if (durationHours <= 168) {
			return '15m';
		}

		// For longer ranges, use 1 hour buckets
		return '1h';
	}
}
