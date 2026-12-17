import { FieldType, IPingStats, IPoint, IQueryOptions, IResults, ISchemaOptions, InfluxDB } from 'influx';

import { createExtensionLogger } from '../../../common/logger';
import { safeNumber, safeToString } from '../../../common/utils/transform.utils';
import { StoragePlugin } from '../../../modules/storage/interfaces/storage-plugin.interface';
import {
	StorageFieldType,
	StorageLongTermHistory,
	StorageMeasurementSchema,
	StoragePoint,
	StorageQueryOptions,
} from '../../../modules/storage/storage.types';
import { INFLUXDB_DEFAULT_DATABASE, INFLUXDB_DEFAULT_HOST, INFLUX_V1_PLUGIN_NAME } from '../influx-v1.constants';

type RetentionPolicyRow = {
	name: string;
	duration: string;
	shardGroupDuration: string;
	replicaN: number;
	default: boolean;
};

type ContinuousQueryRow = {
	name: string;
	query: string;
};

type InfluxSeries = {
	values?: unknown[][];
};

type InfluxResults = {
	results?: Array<{ series?: InfluxSeries[] }>;
};

export interface InfluxV1Config {
	host: string;
	database: string;
	username?: string;
	password?: string;
}

const MINUTE_MS = 60 * 1_000;
const HOUR_MS = 60 * MINUTE_MS;

/** Where values older than those of `raw_24h` are, see `StorageLongTermHistory` */
const LONG_TERM_HISTORY: StorageLongTermHistory = {
	retentionPolicy: 'history_31d',
	// An hour more than a day, as the clock of a client that asks for the last 24 hours may differ
	singleValuesMs: 25 * HOUR_MS,
	summaryMs: 5 * MINUTE_MS,
};

const LONG_TERM_MS = 31 * 24 * HOUR_MS;

const toPolicyDuration = (ms: number): string => `${ms / HOUR_MS}h`;

/** A value may be stored some time after the time it has, so the last hour is copied again each time */
const LONG_TERM_OVERLAP_MS = HOUR_MS;

/** How much is copied at once. A day of all values may take a small computer too long for one query */
const LONG_TERM_STEP_MS = HOUR_MS;

/** The time of a retention policy, like `25h0m0s`. One of `0s` never deletes anything */
const parsePolicyDuration = (duration: string): number => {
	const [, hours = 0, minutes = 0, seconds = 0] = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(duration) ?? [];

	return Number(hours) * HOUR_MS + Number(minutes) * MINUTE_MS + Number(seconds) * 1_000 || Infinity;
};

const isObject = (v: unknown): boolean => {
	return typeof v === 'object' && v !== null;
};

const isArrayOfRetentionPolicies = (v: unknown): boolean => {
	return (
		Array.isArray(v) && v.length > 0 && isObject(v[0]) && typeof (v[0] as Record<string, unknown>).name === 'string'
	);
};

const isArrayOfContinuousQueries = (v: unknown): boolean => {
	return (
		Array.isArray(v) && v.length > 0 && isObject(v[0]) && typeof (v[0] as Record<string, unknown>).name === 'string'
	);
};

/**
 * Map storage-agnostic field types to InfluxDB field types.
 */
function toInfluxFieldType(type: StorageFieldType): FieldType {
	switch (type) {
		case StorageFieldType.FLOAT:
			return FieldType.FLOAT;
		case StorageFieldType.INTEGER:
			return FieldType.INTEGER;
		case StorageFieldType.STRING:
			return FieldType.STRING;
		case StorageFieldType.BOOLEAN:
			return FieldType.BOOLEAN;
	}
}

/**
 * Map a StorageMeasurementSchema to an InfluxDB ISchemaOptions.
 */
function toInfluxSchema(schema: StorageMeasurementSchema): ISchemaOptions {
	const fields: Record<string, FieldType> = {};

	for (const [key, type] of Object.entries(schema.fields)) {
		fields[key] = toInfluxFieldType(type);
	}

	return {
		measurement: schema.measurement,
		fields,
		tags: schema.tags,
	};
}

/**
 * Map a StoragePoint to an InfluxDB IPoint.
 */
function toInfluxPoint(point: StoragePoint): IPoint {
	return {
		measurement: point.measurement,
		tags: point.tags,
		fields: point.fields,
		timestamp: point.timestamp,
	};
}

/**
 * Map StorageQueryOptions to InfluxDB IQueryOptions.
 */
function toInfluxQueryOptions(options?: StorageQueryOptions): IQueryOptions | undefined {
	if (!options) return undefined;

	return {
		database: options.database,
		retentionPolicy: options.retentionPolicy,
		precision: options.precision,
		signal: options.signal,
	};
}

/**
 * InfluxDB v1.x storage plugin.
 *
 * Connects to an InfluxDB 1.x server and provides full time-series
 * storage with retention policies, continuous queries, and all
 * native InfluxDB features.
 */
export class InfluxV1Storage implements StoragePlugin {
	readonly name = INFLUX_V1_PLUGIN_NAME;

	/** Not set when the database does not let the gateway create it, or has every single value for as long */
	longTermHistory?: StorageLongTermHistory = LONG_TERM_HISTORY;

	private readonly logger = createExtensionLogger(INFLUX_V1_PLUGIN_NAME, 'InfluxV1Storage');

	private connection: InfluxDB | null = null;
	private readonly schemas: ISchemaOptions[] = [];
	private readonly longTermSchemas = new Map<string, StorageMeasurementSchema>();
	private longTermTimer: ReturnType<typeof setInterval> | null = null;
	private longTermCopy: Promise<void> | null = null;

	/** The last of the queries that must not run at the same time, see `withoutCopying` */
	private longTermQuery: Promise<unknown> = Promise.resolve();

	/** Until when the long-term history has the values */
	private longTermUntil: number | null = null;

	/** How old a value can be that the database still has in `raw_24h` */
	private longTermOldestMs = LONG_TERM_HISTORY.singleValuesMs + HOUR_MS;

	private config: InfluxV1Config;

	constructor(config?: Partial<InfluxV1Config>) {
		this.config = {
			host: config?.host ?? INFLUXDB_DEFAULT_HOST,
			database: config?.database ?? INFLUXDB_DEFAULT_DATABASE,
			username: config?.username,
			password: config?.password,
		};
	}

	updateConfig(config: Partial<InfluxV1Config>): void {
		if (config.host) this.config.host = config.host;
		if (config.database) this.config.database = config.database;
		if (config.username !== undefined) this.config.username = config.username;
		if (config.password !== undefined) this.config.password = config.password;
	}

	async initialize(): Promise<void> {
		this.connection = new InfluxDB({
			host: this.config.host,
			database: this.config.database,
			username: this.config.username,
			password: this.config.password,
			schema: this.schemas,
		});

		await this.setupDatabase();

		if (this.isAvailable()) {
			this.startLongTermHistory();
		}
	}

	destroy(): Promise<void> {
		if (this.longTermTimer) {
			clearInterval(this.longTermTimer);
			this.longTermTimer = null;
		}

		this.connection = null;
		this.logger.log('Connection closed.');

		return Promise.resolve();
	}

	isAvailable(): boolean {
		return this.connection !== null;
	}

	// ─── Core Read/Write ──────────────────────────────────────────────

	async writePoints(points: StoragePoint[]): Promise<void> {
		return this.getConnection().writePoints(points.map(toInfluxPoint));
	}

	async query<T>(query: string, options?: StorageQueryOptions): Promise<T[]> {
		try {
			const results = await this.runQuery<T>(query, options);

			return results as unknown as T[];
		} catch (error) {
			const err = error as Error;

			if (err.message?.includes('database not found')) {
				this.logger.warn('Database not found, returning empty results. Attempting to recreate...');
				void this.setupDatabase();

				return [];
			}

			throw error;
		}
	}

	async queryStrict<T>(query: string, options?: StorageQueryOptions): Promise<T[]> {
		try {
			const results = await this.runQuery<T>(query, options);

			return results as unknown as T[];
		} catch (error) {
			const err = error as Error;

			if (err.message?.includes('database not found')) {
				this.logger.warn('Database not found during strict query. Attempting to recreate...');
				void this.setupDatabase();
			}

			throw error;
		}
	}

	async queryRaw<T>(query: string, options?: StorageQueryOptions): Promise<T> {
		try {
			return (await this.getConnection().queryRaw(query, toInfluxQueryOptions(options))) as T;
		} catch (error) {
			const err = error as Error;

			if (err.message?.includes('database not found')) {
				this.logger.warn('Database not found, returning empty results. Attempting to recreate...');
				void this.setupDatabase();

				return { results: [] } as T;
			}

			throw error;
		}
	}

	registerSchema(schema: StorageMeasurementSchema): void {
		this.schemas.push(toInfluxSchema(schema));

		if (schema.longTerm) {
			this.longTermSchemas.set(schema.measurement, schema);
		}
	}

	async dropMeasurement(measurement: string): Promise<void> {
		return this.withoutCopying(() => this.getConnection().dropMeasurement(measurement));
	}

	async getMeasurements(): Promise<string[]> {
		return this.getConnection().getMeasurements();
	}

	// ─── InfluxDB-Specific Operations ─────────────────────────────────

	async createDatabase(...args: Parameters<InfluxDB['createDatabase']>): Promise<void> {
		return this.getConnection().createDatabase(...args);
	}

	async dropDatabase(...args: Parameters<InfluxDB['dropDatabase']>): Promise<void> {
		return this.getConnection().dropDatabase(...args);
	}

	async getDatabaseNames(): Promise<string[]> {
		return this.getConnection().getDatabaseNames();
	}

	async createRetentionPolicy(...args: Parameters<InfluxDB['createRetentionPolicy']>): Promise<void> {
		return this.getConnection().createRetentionPolicy(...args);
	}

	async alterRetentionPolicy(...args: Parameters<InfluxDB['alterRetentionPolicy']>): Promise<void> {
		return this.getConnection().alterRetentionPolicy(...args);
	}

	async showRetentionPolicies(...args: Parameters<InfluxDB['showRetentionPolicies']>): Promise<
		IResults<{
			default: boolean;
			duration: string;
			name: string;
			replicaN: number;
			shardGroupDuration: string;
		}>
	> {
		return this.getConnection().showRetentionPolicies(...args);
	}

	async dropRetentionPolicy(...args: Parameters<InfluxDB['dropRetentionPolicy']>): Promise<void> {
		return this.getConnection().dropRetentionPolicy(...args);
	}

	async createContinuousQuery(name: string, body: string, db?: string, resample?: string): Promise<void> {
		if (!db) {
			return this.createContinuousQuery(name, body, this.config.database, resample);
		}

		const existing = await this.listContinuousQueriesClean(db);
		const current = existing.find((cq) => cq.name === name);

		if (!current) {
			return this.getConnection().createContinuousQuery(name, body, db, resample);
		}

		const have = this.normalizeCqForCompare(current.query, db);
		const want = this.normalizeCqForCompare(body, db);

		const resampleHave = this.normalizeCqResample(current.query);
		const resampleWant = this.normalizeCqResample(resample);

		if (have === want && resampleHave === resampleWant) {
			return;
		}

		await this.getConnection().dropContinuousQuery(name, db);

		return this.getConnection().createContinuousQuery(name, body, db, resample);
	}

	async showContinuousQueries(
		...args: Parameters<InfluxDB['showContinousQueries']>
	): Promise<IResults<{ name: string; query: string }>> {
		return this.getConnection().showContinousQueries(...args);
	}

	async dropContinuousQuery(...args: Parameters<InfluxDB['dropContinuousQuery']>): Promise<void> {
		return this.getConnection().dropContinuousQuery(...args);
	}

	async dropSeries(...args: Parameters<InfluxDB['dropSeries']>): Promise<void> {
		return this.getConnection().dropSeries(...args);
	}

	async ping(): Promise<IPingStats[]> {
		return this.getConnection().ping(5_000);
	}

	async createUser(...args: Parameters<InfluxDB['createUser']>): Promise<void> {
		return this.getConnection().createUser(...args);
	}

	async dropUser(...args: Parameters<InfluxDB['dropUser']>): Promise<void> {
		return this.getConnection().dropUser(...args);
	}

	async getUsers(): Promise<Array<{ user: string; admin: boolean }>> {
		return this.getConnection().getUsers();
	}

	async setPassword(...args: Parameters<InfluxDB['setPassword']>): Promise<void> {
		return this.getConnection().setPassword(...args);
	}

	async grantPrivilege(...args: Parameters<InfluxDB['grantPrivilege']>): Promise<void> {
		return this.getConnection().grantPrivilege(...args);
	}

	async revokePrivilege(...args: Parameters<InfluxDB['revokePrivilege']>): Promise<void> {
		return this.getConnection().revokePrivilege(...args);
	}

	async grantAdminPrivilege(...args: Parameters<InfluxDB['grantAdminPrivilege']>): Promise<void> {
		return this.getConnection().grantAdminPrivilege(...args);
	}

	async revokeAdminPrivilege(...args: Parameters<InfluxDB['revokeAdminPrivilege']>): Promise<void> {
		return this.getConnection().revokeAdminPrivilege(...args);
	}

	async writeMeasurement(...args: Parameters<InfluxDB['writeMeasurement']>): Promise<void> {
		return this.getConnection().writeMeasurement(...args);
	}

	async getSeries(): Promise<string[]> {
		return this.getConnection().getSeries();
	}

	// ─── Long-Term History ────────────────────────────────────────────

	/**
	 * Copy new values to the long-term history now and every few minutes. At the start that is all there is, so values
	 * from before an update or an outage are kept too.
	 */
	private startLongTermHistory(): void {
		if (this.longTermTimer) {
			clearInterval(this.longTermTimer);
		}

		this.longTermTimer = setInterval(() => void this.updateLongTermHistory(), LONG_TERM_HISTORY.summaryMs);
		this.longTermTimer.unref();

		void this.updateLongTermHistory();
	}

	/** Never rejects. What could not be copied is tried again the next time */
	private updateLongTermHistory(): Promise<void> {
		this.longTermCopy ??= this.copyToLongTermHistory()
			.catch((error: unknown) => {
				// Nothing is wrong when the storage was stopped meanwhile
				if (this.isAvailable()) {
					this.logger.warn('Failed to update the long-term history', { message: (error as Error).message });
				}
			})
			.finally(() => {
				this.longTermCopy = null;
			});

		return this.longTermCopy;
	}

	/**
	 * The database copies the values itself. Copying one again replaces it, so the ranges may overlap.
	 *
	 * A summary is made of whole five minutes only: one of a part would replace that of all of them. The minutes under way
	 * wait for the next time. The database deletes values by the hour or more, so the oldest one it has any of is whole.
	 */
	private async copyToLongTermHistory(): Promise<void> {
		if (!this.longTermHistory) {
			return;
		}

		const { summaryMs } = this.longTermHistory;
		const now = Date.now();
		const oldest = Math.floor((now - this.longTermOldestMs) / HOUR_MS) * HOUR_MS;
		const since = this.longTermUntil === null ? oldest : Math.max(this.longTermUntil - LONG_TERM_OVERLAP_MS, oldest);
		const end = (Math.floor(now / summaryMs) - 1) * summaryMs;

		for (let from = since; from < end; from += LONG_TERM_STEP_MS) {
			const to = Math.min(from + LONG_TERM_STEP_MS, end);

			for (const schema of this.longTermSchemas.values()) {
				for (const query of this.buildLongTermQueries(schema, from, to)) {
					await this.withoutCopying(() => this.getConnection().query(query));
				}
			}

			this.longTermUntil = to;
		}
	}

	/**
	 * Run one query of a copy, or one that deletes values. A copy reads the values before it writes them, so it could bring
	 * back the ones deleted in between.
	 */
	private withoutCopying<T>(run: () => Promise<T>): Promise<T> {
		const result = this.longTermQuery.then(run);

		this.longTermQuery = result.catch(() => undefined);

		return result;
	}

	private buildLongTermQueries(schema: StorageMeasurementSchema, from: number, to: number): string[] {
		const fieldsOf = (isText: boolean): string[] =>
			Object.entries(schema.fields)
				.filter(([, type]) => [StorageFieldType.STRING, StorageFieldType.BOOLEAN].includes(type) === isText)
				.map(([name]) => name);
		const tags = schema.tags.map((tag) => `"${tag}"`);
		const summaries = fieldsOf(false).flatMap((name) => [
			`SUM("${name}") AS "${name}Sum"`,
			`COUNT("${name}") AS "${name}Count"`,
			`MIN("${name}") AS "${name}Min"`,
			`MAX("${name}") AS "${name}Max"`,
			`LAST("${name}") AS "${name}Last"`,
		]);
		const texts = fieldsOf(true).map((name) => `"${name}"`);
		const build = (fields: string[], groups: string[], rest = ''): string =>
			`SELECT ${fields.join(', ')} INTO "${LONG_TERM_HISTORY.retentionPolicy}"."${schema.measurement}" FROM "raw_24h"."${schema.measurement}" WHERE time >= ${from}ms AND time < ${to}ms${groups.length ? ` GROUP BY ${groups.join(', ')}` : ''}${rest}`;

		return [
			...(summaries.length
				? [build(summaries, [`time(${LONG_TERM_HISTORY.summaryMs / MINUTE_MS}m)`, ...tags], ' fill(none)')]
				: []),
			...(texts.length ? [build(texts, tags)] : []),
		];
	}

	// ─── Private Helpers ──────────────────────────────────────────────

	private runQuery<T>(query: string, options?: StorageQueryOptions): Promise<IResults<T>> {
		const run = (): Promise<IResults<T>> => this.getConnection().query<T>(query, toInfluxQueryOptions(options));

		return /^\s*DELETE\s/i.test(query) ? this.withoutCopying(run) : run();
	}

	private getConnection(): InfluxDB {
		if (!this.connection) {
			throw new Error('InfluxDB connection is not initialized');
		}

		return this.connection;
	}

	private async setupDatabase(): Promise<void> {
		const conn = this.getConnection();

		try {
			const databases = await conn.getDatabaseNames();

			if (!databases.includes(this.config.database)) {
				await conn.createDatabase(this.config.database);
				this.logger.log(`Database '${this.config.database}' created.`);
			}

			await this.ensureRetentionPolicies(this.config.database);
		} catch (error) {
			const err = error as Error;

			this.logger.error('Failed to connect to InfluxDB', { message: err.message, stack: err.stack });

			this.connection = null;
		}
	}

	private async ensureRetentionPolicies(database: string): Promise<void> {
		const existing = await this.listRetentionPoliciesClean(database);

		const byName = new Map(existing.map((rp) => [rp.name, rp]));

		if (!byName.has('raw_24h')) {
			await this.createRetentionPolicy('raw_24h', {
				database,
				duration: toPolicyDuration(LONG_TERM_HISTORY.singleValuesMs),
				replication: 1,
				isDefault: true,
			});
		}

		if (!byName.has('min_14d')) {
			await this.createRetentionPolicy('min_14d', { database, duration: '14d', replication: 1 });
		}

		if (!byName.get('raw_24h')?.default) {
			const cur = byName.get('raw_24h');

			if (typeof cur !== 'undefined') {
				await this.alterRetentionPolicy('raw_24h', {
					database,
					duration: cur.duration,
					replication: cur.replicaN,
					isDefault: true,
				});
			}
		}

		await this.ensureLongTermHistory(database, byName);
	}

	/**
	 * A database set up by hand may refuse this to the user of the gateway. Values are still stored then, as before there
	 * was a long-term history.
	 */
	private async ensureLongTermHistory(database: string, existing: Map<string, RetentionPolicyRow>): Promise<void> {
		const { retentionPolicy, singleValuesMs } = LONG_TERM_HISTORY;
		const raw = existing.get('raw_24h');
		const history = existing.get(retentionPolicy);
		const rawMs = raw ? parsePolicyDuration(raw.duration) : singleValuesMs;

		if (rawMs >= LONG_TERM_MS) {
			this.longTermHistory = undefined;

			return;
		}

		try {
			if (!history) {
				await this.createRetentionPolicy(retentionPolicy, {
					database,
					duration: toPolicyDuration(LONG_TERM_MS),
					replication: 1,
				});
			} else if (parsePolicyDuration(history.duration) < LONG_TERM_MS) {
				// A longer one is kept, as a shorter time would delete what it has
				await this.alterRetentionPolicy(retentionPolicy, {
					database,
					duration: toPolicyDuration(LONG_TERM_MS),
					replication: history.replicaN,
				});
			}

			if (raw && rawMs < singleValuesMs) {
				await this.alterRetentionPolicy('raw_24h', {
					database,
					duration: toPolicyDuration(singleValuesMs),
					replication: raw.replicaN,
					isDefault: true,
				});
			}

			const keptMs = Math.max(rawMs, singleValuesMs);

			this.longTermHistory = { ...LONG_TERM_HISTORY, singleValuesMs: keptMs };
			// Values are deleted a whole shard at a time, when the newest of it is too old. The history refuses those that are
			// older than its own time, with an hour left as a copy starts at a full one
			this.longTermOldestMs = Math.min(
				keptMs + (raw ? parsePolicyDuration(raw.shardGroupDuration) : HOUR_MS),
				LONG_TERM_MS - HOUR_MS,
			);
		} catch (error) {
			this.longTermHistory = undefined;
			this.logger.warn('Failed to set up the long-term history, values are kept for a day only', {
				message: (error as Error).message,
			});
		}
	}

	private async listRetentionPoliciesClean(db: string): Promise<RetentionPolicyRow[]> {
		const res = await this.showRetentionPolicies(db);

		if (isArrayOfRetentionPolicies(res)) {
			return res;
		}

		const raw = res as unknown as InfluxResults;
		const series = raw.results?.[0]?.series?.[0];

		if (series?.values && Array.isArray(series.values)) {
			return series.values.map((row: unknown[]): RetentionPolicyRow => {
				const v = Array.isArray(row) ? row : [];

				return {
					default: Boolean(v[0]),
					duration: safeToString(v[1]),
					name: safeToString(v[2]),
					replicaN: safeNumber(v[3]),
					shardGroupDuration: safeToString(v[4]),
				};
			});
		}

		return [];
	}

	private async listContinuousQueriesClean(db?: string): Promise<ContinuousQueryRow[]> {
		const res = await this.showContinuousQueries(db);

		if (isArrayOfContinuousQueries(res)) {
			return res;
		}

		const raw = res as unknown as InfluxResults;
		const series = raw.results?.[0]?.series?.[0];

		if (series?.values && Array.isArray(series.values)) {
			return series.values.map((row: unknown[]): ContinuousQueryRow => {
				const v = Array.isArray(row) ? row : [];

				return {
					name: safeToString(v[0]),
					query: safeToString(v[1]),
				};
			});
		}

		return [];
	}

	private normalizeCqForCompare(q: string, db: string): string {
		if (!q) return '';

		let s = q.trim();
		const m = s.match(/begin\s*([\s\S]*?)\s*end/i);

		if (m) s = m[1];

		const dbPrefix = new RegExp(String.raw`(?:"?${db}"?\.)`, 'gi');

		s = s.replace(dbPrefix, '');
		s = s.replace(/"/g, '');
		s = s.toLowerCase();
		s = s.replace(/\s+/g, ' ').trim();
		s = s
			.replace(/\s*,\s*/g, ',')
			.replace(/\(\s*/g, '(')
			.replace(/\s*\)/g, ')');

		return s;
	}

	private normalizeCqResample(q: string): string {
		if (!q) return '';

		const s = q.toLowerCase();

		const m = s.match(
			/resample\s+(?:every\s+(\S+))?(?:\s+for\s+(\S+))?|resample\s+(?:for\s+(\S+))?(?:\s+every\s+(\S+))?/i,
		);

		if (!m) return '';

		const every = (m[1] || m[4] || '').trim();
		const dur = (m[2] || m[3] || '').trim();

		return `every=${every};for=${dur}`;
	}
}
