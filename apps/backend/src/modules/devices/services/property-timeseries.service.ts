import { plainToInstance } from 'class-transformer';

import { Injectable } from '@nestjs/common';

import { createExtensionLogger } from '../../../common/logger/extension-logger.service';
import { StorageService } from '../../storage/services/storage.service';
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

type TimeseriesQuery = (query: string) => Promise<TimeseriesRow[]>;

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
			const [series, previous] = await this.storageService.readStrict((query) =>
				Promise.all([
					this.fetchPoints(query, property, key, start, end, bucket),
					includePrevious ? this.fetchPrevious(query, property, key, start) : undefined,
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
	 * Only a request for `raw` can get buckets instead: one without a bucket may come from a client that takes the
	 * points of a short range for single values.
	 */
	private async fetchPoints(
		query: TimeseriesQuery,
		property: ChannelPropertyEntity,
		key: string,
		from: Date,
		to: Date,
		bucket?: TimeseriesBucket,
	): Promise<{ bucket: TimeseriesBucket; points: TimeseriesPointModel[] }> {
		const defaultBucket = this.getDefaultBucket(from, to);
		// One more than allowed tells that there are too many
		const limit = bucket === 'raw' ? TIMESERIES_MAX_RAW_POINTS + 1 : undefined;
		let used = bucket ?? defaultBucket;
		let rows = await query(this.buildQuery(key, from, to, used, limit));

		if (limit !== undefined && rows.length >= limit) {
			used = defaultBucket === 'raw' ? '1m' : defaultBucket;
			rows = await query(this.buildQuery(key, from, to, used));
		}

		return { bucket: used, points: rows.map((row) => this.toPoint(row, property.dataType)) };
	}

	/**
	 * Fetch the last point stored before a range, with its own time
	 */
	private async fetchPrevious(
		query: TimeseriesQuery,
		property: ChannelPropertyEntity,
		key: string,
		from: Date,
	): Promise<TimeseriesPointModel | null> {
		const [row] = await query(
			`SELECT stringValue, numberValue FROM property_value WHERE propertyId = '${key}' AND time < ${from.getTime()}ms ORDER BY time DESC LIMIT 1`,
		);

		return row ? this.toPoint(row, property.dataType) : null;
	}

	/**
	 * Build InfluxQL query with optional downsampling
	 */
	private buildQuery(propertyId: string, from: Date, to: Date, bucket: TimeseriesBucket, limit?: number): string {
		const range = `FROM property_value WHERE propertyId = '${propertyId}' AND time >= ${from.getTime()}ms AND time <= ${to.getTime()}ms`;

		if (bucket === 'raw') {
			return `SELECT stringValue, numberValue ${range} ORDER BY time ASC${limit === undefined ? '' : ` LIMIT ${limit}`}`;
		}

		const fields = [
			'MEAN(numberValue) AS numberValue',
			'MIN(numberValue) AS minValue',
			'MAX(numberValue) AS maxValue',
			'LAST(numberValue) AS lastValue',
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
