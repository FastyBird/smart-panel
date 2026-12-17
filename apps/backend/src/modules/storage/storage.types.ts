/**
 * Storage-own type abstractions.
 *
 * Consumer modules import these types instead of the `influx` package directly.
 * Only the influx-v1 plugin needs to know about InfluxDB internals.
 */

// ─── Field Types ─────────────────────────────────────────────────────

/**
 * Supported field-value types for measurement schemas.
 * Maps 1:1 to InfluxDB field types but is storage-agnostic.
 */
export enum StorageFieldType {
	FLOAT = 'FLOAT',
	INTEGER = 'INTEGER',
	STRING = 'STRING',
	BOOLEAN = 'BOOLEAN',
}

// ─── Measurement Schema ──────────────────────────────────────────────

/**
 * Describes the shape of a measurement (table).
 * Used to register field types and tag keys before the storage initializes.
 */
export interface StorageMeasurementSchema {
	/** Measurement (table) name. */
	measurement: string;
	/** Map of field names to their types. */
	fields: Record<string, StorageFieldType>;
	/** List of tag (index) key names. */
	tags: string[];
	/**
	 * Keep the values for about a month, also in a storage that deletes single values after a short time. Such a storage
	 * keeps a summary of the numbers and every text, see `StorageLongTermHistory`.
	 */
	longTerm?: boolean;
}

// ─── Long-Term History ───────────────────────────────────────────────

/**
 * Where a storage keeps the values of `longTerm` measurements that are too old to be kept one by one.
 *
 * The measurement has the same name and tags there. Every text is kept with its own time. Numbers are kept as one point
 * per `summaryMs`, at the time it starts, with the name of the field followed by `Sum`, `Count`, `Min`, `Max` and `Last`.
 * A mean of several summaries needs the sum and the count, as they may have different numbers of values.
 */
export interface StorageLongTermHistory {
	/** Retention policy to query it from. */
	readonly retentionPolicy: string;
	/**
	 * How long single values are kept, in milliseconds. They are deleted by the hour, so there are all of them since the
	 * start of the hour this long ago. Older ones are only here, newer ones may not be here yet.
	 */
	readonly singleValuesMs: number;
	/** How long the time of one summary is, in milliseconds. */
	readonly summaryMs: number;
}

// ─── Data Point ──────────────────────────────────────────────────────

/**
 * A single time-series data point to write.
 */
export interface StoragePoint {
	/** Target measurement name. */
	measurement: string;
	/** Tag key-value pairs (indexed, low-cardinality). */
	tags?: Record<string, string>;
	/** Field key-value pairs (values). */
	fields?: Record<string, string | number | boolean>;
	/** Point timestamp. Defaults to now() if omitted. */
	timestamp?: Date;
}

// ─── Query Options ───────────────────────────────────────────────────

/**
 * Options passed to query methods.
 */
export interface StorageQueryOptions {
	/** Database to query (plugin-specific, usually the default). */
	database?: string;
	/** Retention policy to query from. */
	retentionPolicy?: string;
	/** Request-level precision (nanoseconds, milliseconds, etc.). */
	precision?: 'n' | 'u' | 'ms' | 's' | 'm' | 'h';
	/** Cancels an in-flight row query and suppresses primary-to-fallback work after cancellation. */
	signal?: AbortSignal;
}
