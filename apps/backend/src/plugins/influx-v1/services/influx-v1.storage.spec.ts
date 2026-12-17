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
		const start = Date.parse('2025-01-02T00:27:00Z');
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

			const from = Date.parse('2024-12-31T22:00:00Z');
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

		it('copies the whole minutes of all single values at the start, an hour at a time', async () => {
			await run();

			const copied = ranges('SUM');

			// The database has values for up to an hour longer than it has to, and the gateway may have been off until now
			expect(copied).toHaveLength(27);
			expect(copied[0][0]).toBe(Date.parse('2024-12-31T22:00:00Z'));
			expect(copied.at(-1)).toEqual([Date.parse('2025-01-02T00:00:00Z'), Date.parse('2025-01-02T00:20:00Z')]);
			expect(copied.slice(1).map(([from]) => from)).toEqual(copied.slice(0, -1).map(([, to]) => to));
			expect(ranges('stringValue')).toEqual(copied);
		});

		it('copies new values every five minutes, and the last hour again', async () => {
			await run();
			query.mockClear();
			await jest.advanceTimersByTimeAsync(5 * 60 * 1000);

			expect(ranges('SUM')).toEqual([
				[Date.parse('2025-01-01T23:20:00Z'), Date.parse('2025-01-02T00:20:00Z')],
				[Date.parse('2025-01-02T00:20:00Z'), Date.parse('2025-01-02T00:25:00Z')],
			]);
		});

		it('continues where a copy failed, but not with values that are deleted', async () => {
			query.mockImplementation((text: string) =>
				text.includes(`time >= ${Date.parse('2025-01-01T03:00:00Z')}ms`)
					? Promise.reject(new Error('timeout'))
					: Promise.resolve([]),
			);
			await run();
			expect(ranges('SUM').at(-1)?.[0]).toBe(Date.parse('2025-01-01T03:00:00Z'));

			query.mockReset().mockResolvedValue([]);
			await jest.advanceTimersByTimeAsync(5 * 60 * 1000);
			expect(ranges('SUM')[0][0]).toBe(Date.parse('2025-01-01T02:00:00Z'));

			query.mockReset().mockRejectedValue(new Error('offline'));
			await jest.advanceTimersByTimeAsync(48 * HOUR);
			query.mockReset().mockResolvedValue([]);
			await jest.advanceTimersByTimeAsync(5 * 60 * 1000);
			expect(ranges('SUM')[0][0]).toBe(Math.floor((Date.now() - 26 * HOUR) / HOUR) * HOUR);
		});

		it('does not start a copy while another one runs', async () => {
			query.mockReturnValue(new Promise(() => undefined));
			await run();
			await jest.advanceTimersByTimeAsync(20 * 60 * 1000);

			expect(query).toHaveBeenCalledTimes(1);
		});

		it.each<[string, () => Promise<unknown>]>([
			['a dropped measurement', () => storage.dropMeasurement('kept')],
			['a delete', () => storage.query('DELETE FROM kept')],
			['a strict delete', () => storage.queryStrict(' delete FROM kept')],
		])('does not bring back the values of %s', async (_, remove) => {
			const order: string[] = [];
			const finish: (() => void)[] = [];
			const wait = (name: string) => {
				order.push(name);

				return new Promise((resolve) => finish.push(() => resolve([])));
			};

			query.mockImplementation((text: string) => wait(text.includes('INTO') ? 'copy' : 'delete'));
			await run();
			(storage as any).connection.dropMeasurement = () => wait('delete');

			const removed = remove();

			// The query under way is finished first, and the copy goes on afterwards
			await settle();
			expect(order).toEqual(['copy']);
			finish[0]();
			await settle();
			expect(order).toEqual(['copy', 'delete']);
			finish[1]();
			await removed;
			await settle();
			expect(order).toEqual(['copy', 'delete', 'copy']);
		});

		it('reads while a copy runs, and deletes after one that failed', async () => {
			let fail: (error: Error) => void = () => undefined;

			jest.spyOn((storage as any).logger, 'warn').mockImplementation(() => undefined);
			query.mockReturnValueOnce(new Promise((_, reject) => (fail = reject)));
			await run();
			await storage.query('SELECT * FROM kept');
			expect(query).toHaveBeenCalledTimes(2);

			const removed = storage.query('DELETE FROM kept');

			fail(new Error('timeout'));
			await removed;
			expect(query.mock.calls.at(-1)?.[0]).toBe('DELETE FROM kept');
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
			const policy = (name: string, duration: string, shardGroupDuration = '1h0m0s') => ({
				name,
				default: name === 'raw_24h',
				duration,
				shardGroupDuration,
				replicaN: 1,
			});
			const history = ['history_31d', { database: 'test', duration: '744h', replication: 1 }];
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

			it('creates them with an hour more than a day of single values', async () => {
				await ensure([]);

				expect(createRetentionPolicy.mock.calls).toEqual([
					raw,
					['min_14d', { database: 'test', duration: '14d', replication: 1 }],
					history,
				]);
				expect(alterRetentionPolicy).not.toHaveBeenCalled();
			});

			it.each(['24h0m0s', '24h59m59s', '1h30m0s', '30m0s'])('adds the history and time to %s', async (duration) => {
				await ensure([policy('raw_24h', duration), policy('min_14d', '336h0m0s')]);

				expect(createRetentionPolicy.mock.calls).toEqual([history]);
				expect(alterRetentionPolicy.mock.calls).toEqual([raw]);
			});

			it('extends a history that is too short, but never shortens one', async () => {
				const ensureHistory = (duration: string) =>
					ensure([policy('raw_24h', '25h0m0s'), policy('min_14d', '336h0m0s'), policy('history_31d', duration)]);

				await ensureHistory('743h59m0s');
				expect(createRetentionPolicy).not.toHaveBeenCalled();
				expect(alterRetentionPolicy.mock.calls).toEqual([history]);

				for (const duration of ['744h0m0s', '8760h0m0s', '0s']) {
					await ensureHistory(duration);
					expect(alterRetentionPolicy).not.toHaveBeenCalled();
				}
			});

			it.each(['25h0m0s', '168h0m0s', '0s'])('does not change single values kept for %s', async (duration) => {
				await ensure([policy('raw_24h', duration), policy('min_14d', '336h0m0s'), policy('history_31d', '744h0m0s')]);

				expect(createRetentionPolicy).not.toHaveBeenCalled();
				expect(alterRetentionPolicy).not.toHaveBeenCalled();
			});

			it.each([
				['24h0m0s', '1h0m0s', 25, 26],
				['25h0m0s', '1h0m0s', 25, 26],
				['49h30m0s', '24h0m0s', 49.5, 73.5],
				['168h0m0s', '24h0m0s', 168, 192],
				// The history refuses values from before its 744 hours
				['720h0m0s', '24h0m0s', 720, 743],
				['743h30m0s', '24h0m0s', 743.5, 743],
			])(
				'copies and reads all that a policy of %s with shards of %s can have',
				async (duration, shard, read, copied) => {
					jest
						.spyOn(storage as any, 'setupDatabase')
						.mockImplementation(() =>
							ensure([
								policy('raw_24h', duration, shard),
								policy('min_14d', '336h0m0s'),
								policy('history_31d', '744h0m0s'),
							]),
						);
					await storage.initialize();
					await jest.advanceTimersByTimeAsync(1);

					expect(storage.longTermHistory?.singleValuesMs).toBe(read * HOUR);
					expect(ranges('SUM')[0][0]).toBe(Math.floor((start - copied * HOUR) / HOUR) * HOUR);
				},
			);

			it.each(['744h0m0s', '1000h0m0s', '0s'])('needs no history with every value for %s', async (duration) => {
				jest
					.spyOn(storage as any, 'setupDatabase')
					.mockImplementation(() => ensure([policy('raw_24h', duration), policy('min_14d', '336h0m0s')]));
				await storage.initialize();
				await jest.advanceTimersByTimeAsync(HOUR);

				expect(storage.longTermHistory).toBeUndefined();
				expect(createRetentionPolicy).not.toHaveBeenCalled();
				expect(alterRetentionPolicy).not.toHaveBeenCalled();
				expect(query).not.toHaveBeenCalled();
			});

			it('goes on without a history when the database refuses it', async () => {
				const warn = jest.spyOn((storage as any).logger, 'warn').mockImplementation(() => undefined);

				createRetentionPolicy.mockRejectedValue(new Error('requires admin privilege'));
				jest
					.spyOn(storage as any, 'setupDatabase')
					.mockImplementation(() => ensure([policy('raw_24h', '24h0m0s'), policy('min_14d', '336h0m0s')]));
				expect(storage.longTermHistory).toBeDefined();
				await storage.initialize();
				await jest.advanceTimersByTimeAsync(HOUR);

				expect(storage.isAvailable()).toBe(true);
				expect(storage.longTermHistory).toBeUndefined();
				expect(warn).toHaveBeenCalledTimes(1);
				expect(query).not.toHaveBeenCalled();
			});
		});
	});
});
