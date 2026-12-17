/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call */
/* Reason: The adapter connection and recovery hook are private implementation details exercised through their public API. */
import { StorageFieldType } from '../../../modules/storage/storage.types';

import { InfluxV1Storage } from './influx-v1.storage';

describe('InfluxV1Storage', () => {
	it('propagates database-not-found errors from strict queries while scheduling recovery', async () => {
		const storage = new InfluxV1Storage({ database: 'test' });
		const storageError = new Error('database not found: test');
		const query = jest.fn().mockRejectedValue(storageError);
		(storage as any).connection = { query };
		const setupDatabase = jest.spyOn(storage as any, 'setupDatabase').mockResolvedValue(undefined);

		await expect(storage.queryStrict('SELECT * FROM property_value')).rejects.toBe(storageError);
		expect(setupDatabase).toHaveBeenCalledTimes(1);
	});

	it('forwards the storage abort signal to the Influx v1 request', async () => {
		const storage = new InfluxV1Storage({ database: 'test' });
		const query = jest.fn().mockResolvedValue([]);
		(storage as any).connection = { query };
		const controller = new AbortController();

		await storage.queryStrict('SELECT * FROM property_value', { signal: controller.signal });

		expect(query).toHaveBeenCalledWith(
			'SELECT * FROM property_value',
			expect.objectContaining({ signal: controller.signal }),
		);
	});

	describe('long-term history', () => {
		const HOUR = 60 * 60 * 1000;
		const start = Date.parse('2025-01-02T00:02:00Z');
		let storage: InfluxV1Storage;
		let query: jest.Mock;
		let createRetentionPolicy: jest.Mock;

		/** Finish the copy under way, but start none */
		const settle = () => jest.advanceTimersByTimeAsync(0);
		const ranges = (kind: 'SUM' | 'stringValue') =>
			query.mock.calls
				.map(([text]: [string]) => text)
				.filter((text) => text.startsWith(kind === 'SUM' ? 'SELECT SUM' : 'SELECT "stringValue"'))
				.map((text) => /time >= (\d+)ms AND time < (\d+)ms/.exec(text))
				.map((match) => [Number(match?.[1]), Number(match?.[2])]);

		const run = async (available = true): Promise<void> => {
			jest.spyOn(storage as any, 'setupDatabase').mockImplementation(() => {
				(storage as any).connection = available ? { query } : null;

				return Promise.resolve();
			});
			await storage.initialize();
			await settle();
		};

		beforeEach(() => {
			jest.useFakeTimers().setSystemTime(start);
			query = jest.fn().mockResolvedValue([]);
			createRetentionPolicy = jest.fn().mockResolvedValue(undefined);
			storage = new InfluxV1Storage({ database: 'test' });
			storage.registerSchema({
				measurement: 'kept',
				fields: { stringValue: StorageFieldType.STRING, numberValue: StorageFieldType.FLOAT },
				tags: ['propertyId'],
				longTerm: true,
			});
			storage.registerSchema({
				measurement: 'other',
				fields: { numberValue: StorageFieldType.FLOAT },
				tags: ['propertyId'],
			});
		});

		afterEach(async () => {
			await storage.destroy();
			jest.useRealTimers();
			jest.restoreAllMocks();
		});

		it('copies summaries of the numbers and every text', async () => {
			await run();

			const from = Date.parse('2025-01-01T00:05:00Z');
			const range = `WHERE time >= ${from}ms AND time < ${from + HOUR}ms`;

			expect(query.mock.calls.slice(0, 2).map(([text]: [string]) => text)).toEqual([
				`SELECT SUM("numberValue") AS "numberValueSum", COUNT("numberValue") AS "numberValueCount", MIN("numberValue") AS "numberValueMin", MAX("numberValue") AS "numberValueMax", LAST("numberValue") AS "numberValueLast" INTO "history_31d"."kept" FROM "raw_24h"."kept" ${range} GROUP BY time(5m), "propertyId" fill(none)`,
				`SELECT "stringValue" INTO "history_31d"."kept" FROM "raw_24h"."kept" ${range} GROUP BY "propertyId"`,
			]);
			expect(query.mock.calls.filter(([text]: [string]) => text.includes('other'))).toEqual([]);
		});

		it('copies a measurement with one kind of fields and no tags', async () => {
			storage.registerSchema({
				measurement: 'kept',
				fields: { stringValue: StorageFieldType.STRING },
				tags: [],
				longTerm: true,
			});
			await run();

			expect(ranges('SUM')).toEqual([]);
			expect(query.mock.calls[0][0]).toMatch(/ms$/);
		});

		it('copies the whole minutes of a day at the start, an hour at a time', async () => {
			await run();

			const copied = ranges('SUM');

			expect(copied).toHaveLength(24);
			expect(copied[0][0]).toBe(Date.parse('2025-01-01T00:05:00Z'));
			expect(copied.at(-1)).toEqual([Date.parse('2025-01-01T23:05:00Z'), Date.parse('2025-01-01T23:55:00Z')]);
			expect(copied.slice(1).map(([from]) => from)).toEqual(copied.slice(0, -1).map(([, to]) => to));
			expect(ranges('stringValue')).toEqual(copied);
		});

		it('copies new values every five minutes, and the last hour again', async () => {
			await run();
			query.mockClear();
			await jest.advanceTimersByTimeAsync(5 * 60 * 1000);

			expect(ranges('SUM')).toEqual([
				[Date.parse('2025-01-01T22:55:00Z'), Date.parse('2025-01-01T23:55:00Z')],
				[Date.parse('2025-01-01T23:55:00Z'), Date.parse('2025-01-02T00:00:00Z')],
			]);
		});

		it('continues where a copy failed, but not with values that are deleted', async () => {
			query.mockImplementation((text: string) =>
				text.includes(`time >= ${Date.parse('2025-01-01T03:05:00Z')}ms`)
					? Promise.reject(new Error('timeout'))
					: Promise.resolve([]),
			);
			await run();
			expect(ranges('SUM').at(-1)?.[0]).toBe(Date.parse('2025-01-01T03:05:00Z'));

			query.mockReset().mockResolvedValue([]);
			await jest.advanceTimersByTimeAsync(5 * 60 * 1000);
			expect(ranges('SUM')[0][0]).toBe(Date.parse('2025-01-01T02:05:00Z'));

			query.mockReset().mockRejectedValue(new Error('offline'));
			await jest.advanceTimersByTimeAsync(48 * HOUR);
			query.mockReset().mockResolvedValue([]);
			await jest.advanceTimersByTimeAsync(5 * 60 * 1000);
			expect(ranges('SUM')[0][0]).toBe(Math.ceil((Date.now() - 24 * HOUR) / 300_000) * 300_000);
		});

		it('does not start a copy while another one runs', async () => {
			query.mockReturnValue(new Promise(() => undefined));
			await run();
			await jest.advanceTimersByTimeAsync(20 * 60 * 1000);

			expect(query).toHaveBeenCalledTimes(1);
		});

		it('stops with the storage, without a warning', async () => {
			const warn = jest.spyOn((storage as any).logger, 'warn');
			let finish: (rows: unknown[]) => void = () => undefined;

			query.mockReturnValue(new Promise((resolve) => (finish = resolve)));
			await run();
			await storage.destroy();
			expect(jest.getTimerCount()).toBe(0);
			finish([]);
			await jest.advanceTimersByTimeAsync(HOUR);

			expect(query).toHaveBeenCalledTimes(1);
			expect(warn).not.toHaveBeenCalled();
		});

		it('does not start without a connection', async () => {
			await run(false);
			await jest.advanceTimersByTimeAsync(HOUR);

			expect(query).not.toHaveBeenCalled();
			expect(jest.getTimerCount()).toBe(0);
		});

		describe('retention policies', () => {
			const policy = (name: string, duration: string) => ({
				name,
				default: name === 'raw_24h',
				duration,
				replicaN: 1,
			});
			const history = ['history_31d', { database: 'test', duration: '31d', replication: 1 }];
			const raw = ['raw_24h', { database: 'test', duration: '25h', replication: 1, isDefault: true }];
			let alterRetentionPolicy: jest.Mock;

			const ensure = async (policies: ReturnType<typeof policy>[]): Promise<void> => {
				createRetentionPolicy.mockClear();
				alterRetentionPolicy.mockClear();
				(storage as any).connection = {
					createRetentionPolicy,
					alterRetentionPolicy,
					query,
					getDatabaseNames: () => Promise.resolve(['test']),
					showRetentionPolicies: () => Promise.resolve(policies),
				};
				await (storage as any).ensureRetentionPolicies('test');
			};

			beforeEach(() => {
				alterRetentionPolicy = jest.fn().mockResolvedValue(undefined);
			});

			it('creates them with an hour more of single values than are read', async () => {
				await ensure([]);

				expect(createRetentionPolicy.mock.calls).toEqual([
					raw,
					['min_14d', { database: 'test', duration: '14d', replication: 1 }],
					history,
				]);
				expect(alterRetentionPolicy).not.toHaveBeenCalled();
			});

			it('adds the history and the hour to a database from before', async () => {
				await ensure([policy('raw_24h', '24h0m0s'), policy('min_14d', '336h0m0s')]);

				expect(createRetentionPolicy.mock.calls).toEqual([history]);
				expect(alterRetentionPolicy.mock.calls).toEqual([raw]);
			});

			it.each(['25h0m0s', '168h0m0s', '0s'])('does not change single values kept for %s', async (duration) => {
				await ensure([policy('raw_24h', duration), policy('min_14d', '336h0m0s'), policy('history_31d', '744h0m0s')]);

				expect(createRetentionPolicy).not.toHaveBeenCalled();
				expect(alterRetentionPolicy).not.toHaveBeenCalled();
			});

			it('goes on without a history when the database refuses it', async () => {
				const warn = jest.spyOn((storage as any).logger, 'warn').mockImplementation(() => undefined);

				createRetentionPolicy.mockRejectedValue(new Error('requires admin privilege'));
				jest
					.spyOn(storage as any, 'setupDatabase')
					.mockImplementation(() => ensure([policy('raw_24h', '24h0m0s'), policy('min_14d', '336h0m0s')]));
				expect(storage.longTermHistory).toBeDefined();
				await storage.initialize();
				await settle();

				expect(storage.isAvailable()).toBe(true);
				expect(storage.longTermHistory).toBeUndefined();
				expect(warn).toHaveBeenCalledTimes(1);
				expect(query).not.toHaveBeenCalled();
				expect(jest.getTimerCount()).toBe(0);
			});
		});
	});
});
