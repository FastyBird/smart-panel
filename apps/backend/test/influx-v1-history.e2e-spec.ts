import { DataTypeType, PropertyStorageSchema } from '../src/modules/devices/devices.constants';
import { ChannelPropertyEntity } from '../src/modules/devices/entities/devices.entity';
import { PropertyTimeseriesService } from '../src/modules/devices/services/property-timeseries.service';
import { PropertyValueSourceRegistryService } from '../src/modules/devices/services/property-value-source.registry.service';
import { StorageService } from '../src/modules/storage/services/storage.service';
import { InfluxV1Storage } from '../src/plugins/influx-v1/services/influx-v1.storage';

/** The long-term history of property values with a real InfluxDB 1.8, which CI starts */
describe('InfluxDB 1 long-term history (e2e)', () => {
	const MINUTE = 60 * 1000;
	const HOUR = 60 * MINUTE;
	const database = `history_test_${process.pid}`;
	const now = Date.now();
	const level = { id: 'level', dataType: DataTypeType.FLOAT } as ChannelPropertyEntity;
	const door = { id: 'door', dataType: DataTypeType.BOOL } as ChannelPropertyEntity;

	// A value every 70 seconds, and a door that opens for a second every 40 minutes, for 20 hours
	const levels = Array.from({ length: 1000 }, (_, index) => ({
		time: now - 20 * HOUR + index * 70_000,
		value: 20 + ((index * 7) % 13) / 4,
	}));
	const states = Array.from({ length: 60 }, (_, index) => ({
		time: now - 20 * HOUR + Math.floor(index / 2) * 40 * MINUTE + (index % 2) * 1000,
		value: index % 2 === 0,
	}));

	let storage: InfluxV1Storage;
	let service: PropertyTimeseriesService;

	const copy = () => (storage as unknown as { updateLongTermHistory(): Promise<void> }).updateLongTermHistory();

	/** Like a gateway that starts again */
	const copyAfterRestart = async () => {
		const restarted = new InfluxV1Storage({ host: '127.0.0.1', database });

		restarted.registerSchema(PropertyStorageSchema);
		await restarted.initialize();
		await (restarted as unknown as { updateLongTermHistory(): Promise<void> }).updateLongTermHistory();
		await restarted.destroy();
	};

	/** Ask as if it were some hours later. The database still has the single values, so a read from there would show */
	const askAfter = async (hours: number, ...args: Parameters<PropertyTimeseriesService['queryTimeseries']>) => {
		const clock = jest.spyOn(Date, 'now').mockReturnValue(now + hours * HOUR);

		try {
			return await service.queryTimeseries(...args);
		} finally {
			clock.mockRestore();
		}
	};

	const expectedGroups = (from: number, to: number, width: number) => {
		const groups = new Map<number, number[]>();

		for (const { time, value } of levels) {
			if (time >= from && time <= to) {
				const start = Math.floor(time / width) * width;

				groups.set(start, [...(groups.get(start) ?? []), value]);
			}
		}

		return [...groups].map(([time, values]) => ({
			time,
			min: Math.min(...values),
			max: Math.max(...values),
			last: values.at(-1),
			mean: values.reduce((sum, value) => sum + value, 0) / values.length,
		}));
	};

	beforeAll(async () => {
		storage = new InfluxV1Storage({ host: '127.0.0.1', database });
		storage.registerSchema(PropertyStorageSchema);

		// The values are there before the gateway first keeps a long-term history
		const start = jest
			.spyOn(storage as unknown as { startLongTermHistory(): void }, 'startLongTermHistory')
			.mockImplementation(() => undefined);

		await storage.initialize();
		start.mockRestore();
		expect(storage.isAvailable()).toBe(true);

		await storage.writePoints([
			...levels.map(({ time, value }) => ({
				measurement: 'property_value',
				tags: { propertyId: level.id },
				fields: { numberValue: value },
				timestamp: new Date(time),
			})),
			...states.map(({ time, value }) => ({
				measurement: 'property_value',
				tags: { propertyId: door.id },
				fields: { stringValue: String(value) },
				timestamp: new Date(time),
			})),
		]);
		await copy();

		const storageService = new StorageService({
			getModuleConfig: () => ({ primaryStorage: storage.name, fallbackStorage: 'none' }),
		} as never);

		storageService.registerPlugin(storage.name, storage);
		service = new PropertyTimeseriesService(storageService, new PropertyValueSourceRegistryService());
	}, 60_000);

	afterAll(async () => {
		await storage.dropDatabase(database).catch(() => undefined);
		await storage.destroy();
	});

	// After 15 hours the older part comes from the long-term history, after 72 all of it
	it.each([15, 72])('has every change of a state after %d hours', async (hours) => {
		const { bucket, points } = await askAfter(hours, door, new Date(now - 6 * 24 * HOUR), new Date(now), 'raw');

		expect(bucket).toBe('raw');
		expect(points.map(({ time, value }) => ({ time: new Date(time).getTime(), value }))).toEqual(states);
	});

	it.each([15, 72])('has the numbers in groups after %d hours', async (hours) => {
		const from = now - 6 * 24 * HOUR;
		const { bucket, points } = await askAfter(hours, level, new Date(from), new Date(now), 'raw');
		const expected = expectedGroups(from, now, 5 * MINUTE);

		expect(bucket).toBe('5m');
		expect(points.map(({ time, min, max, last }) => ({ time: new Date(time).getTime(), min, max, last }))).toEqual(
			expected.map(({ time, min, max, last }) => ({ time, min, max, last })),
		);
		points.forEach(({ value }, index) => expect(value).toBeCloseTo(expected[index].mean, 9));
	});

	it('has longer groups of the summaries', async () => {
		// The last summary of the range is not complete
		const to = Math.floor(now / (5 * MINUTE)) * 5 * MINUTE;
		const { points } = await askAfter(72, level, new Date(now - 6 * 24 * HOUR), new Date(to), '1h');
		const expected = expectedGroups(0, to - 1, HOUR);

		expect(points.map(({ min, max, last }) => ({ min, max, last }))).toEqual(
			expected.map(({ min, max, last }) => ({ min, max, last })),
		);
		// The five minutes have four or five values, so the mean of their means would be another one
		points.forEach(({ value }, index) => expect(value).toBeCloseTo(expected[index].mean, 9));
	});

	it('has no numbers from after a range', async () => {
		const start = Math.floor((now - 10 * HOUR) / HOUR) * HOUR;
		const read = async (from: number, to: number) =>
			(await askAfter(72, level, new Date(from), new Date(to), '5m')).points.map(({ time, last }) => ({
				time: new Date(time).getTime(),
				last,
			}));
		const until = (end: number) => expectedGroups(start, end - 1, 5 * MINUTE).map(({ time, last }) => ({ time, last }));

		expect(await read(start, start + 12 * MINUTE)).toEqual(until(start + 10 * MINUTE));
		expect(await read(start, start + 10 * MINUTE)).toEqual(until(start + 10 * MINUTE));
		expect(await read(start, start + 15 * MINUTE - 1)).toEqual(until(start + 15 * MINUTE));
		expect(await read(start + MINUTE, start + 4 * MINUTE)).toEqual([]);
	});

	it('keeps the single values of a database from before for an hour more', async () => {
		const raw = async () => (await storage.showRetentionPolicies(database)).find(({ name }) => name === 'raw_24h');

		await storage.alterRetentionPolicy('raw_24h', { database, duration: '24h', replication: 1, isDefault: true });
		expect((await raw())?.duration).toBe('24h0m0s');

		await (storage as unknown as { setupDatabase(): Promise<void> }).setupDatabase();
		expect(await raw()).toMatchObject({ duration: '25h0m0s', shardGroupDuration: '1h0m0s', default: true });
	});

	it('copies the values of the last hour before they are deleted, after a longer stop', async () => {
		const late = { id: 'late', dataType: DataTypeType.BOOL } as ChannelPropertyEntity;
		const time = now - 24.5 * HOUR;

		await storage.writePoints([
			{
				measurement: 'property_value',
				tags: { propertyId: late.id },
				fields: { stringValue: 'true' },
				timestamp: new Date(time),
			},
		]);

		await copyAfterRestart();

		const { points } = await askAfter(72, late, new Date(now - 6 * 24 * HOUR), new Date(now), 'raw');

		expect(points.map((point) => new Date(point.time).getTime())).toEqual([time]);
	});

	it('has the values that are not copied yet, up to the oldest the database is sure to have', async () => {
		const recent = { id: 'recent', dataType: DataTypeType.BOOL } as ChannelPropertyEntity;
		const oldest = Math.floor((now - 25 * HOUR) / HOUR) * HOUR;
		const keepFor = (duration: string) =>
			storage.alterRetentionPolicy('raw_24h', { database, duration, replication: 1, isDefault: true });

		// A new value this old is refused, but one from before is kept as long as its whole hour
		await keepFor('48h');
		await storage.writePoints([
			{
				measurement: 'property_value',
				tags: { propertyId: recent.id },
				fields: { stringValue: 'true' },
				timestamp: new Date(oldest),
			},
		]);
		await keepFor('25h');

		const { points } = await askAfter(0, recent, new Date(now - 6 * 24 * HOUR), new Date(now), 'raw');
		const { previous } = await askAfter(0, recent, new Date(oldest + 1), new Date(now), 'raw', true);

		expect(points.map(({ time }) => new Date(time).getTime())).toEqual([oldest]);
		expect(new Date(previous?.time ?? 0).getTime()).toBe(oldest);

		await copyAfterRestart();
		expect((await askAfter(72, recent, new Date(oldest), new Date(now), 'raw')).points).toHaveLength(1);
	});

	it('copies the values that a database with days in one piece has for longer than it has to', async () => {
		const old = { id: 'old', dataType: DataTypeType.BOOL } as ChannelPropertyEntity;
		const own = `${database}_days`;
		const time = now - 7 * 24 * HOUR - 2 * HOUR;
		const days = new InfluxV1Storage({ host: '127.0.0.1', database: own });
		const restarted = new InfluxV1Storage({ host: '127.0.0.1', database: own });
		const keepFor = (duration: string) =>
			days.alterRetentionPolicy('raw_24h', { database: own, duration, replication: 1, isDefault: true });

		try {
			await days.initialize();
			await days.dropRetentionPolicy('raw_24h', own);
			await days.createRetentionPolicy('raw_24h', { database: own, duration: '8d', replication: 1, isDefault: true });
			await days.writePoints([
				{
					measurement: 'property_value',
					tags: { propertyId: old.id },
					fields: { stringValue: 'true' },
					timestamp: new Date(time),
				},
			]);
			await keepFor('7d');

			restarted.registerSchema(PropertyStorageSchema);
			await restarted.initialize();
			await (restarted as unknown as { updateLongTermHistory(): Promise<void> }).updateLongTermHistory();

			const rows = await restarted.query<{ time: Date }>('SELECT * FROM property_value', {
				retentionPolicy: 'history_31d',
			});

			expect(rows.map((row) => new Date(row.time).getTime())).toEqual([time]);
		} finally {
			await days.dropDatabase(own).catch(() => undefined);
			await restarted.destroy();
			await days.destroy();
		}
	});

	it('copies from a database that keeps every value for almost as long as the history', async () => {
		const own = `${database}_month`;
		const month = new InfluxV1Storage({ host: '127.0.0.1', database: own });
		const restarted = new InfluxV1Storage({ host: '127.0.0.1', database: own });
		// The history refuses the first one, which must not keep the others from it
		const times = [now - 745 * HOUR, now - 742 * HOUR + MINUTE, now - 2 * 24 * HOUR];

		try {
			await month.initialize();
			await month.dropRetentionPolicy('raw_24h', own);
			await month.createRetentionPolicy('raw_24h', { database: own, duration: '32d', replication: 1, isDefault: true });
			await month.writePoints(
				times.map((time) => ({
					measurement: 'property_value',
					tags: { propertyId: 'old' },
					fields: { stringValue: 'true' },
					timestamp: new Date(time),
				})),
			);
			await month.alterRetentionPolicy('raw_24h', { database: own, duration: '743h', replication: 1, isDefault: true });

			restarted.registerSchema(PropertyStorageSchema);
			await restarted.initialize();
			await (restarted as unknown as { updateLongTermHistory(): Promise<void> }).updateLongTermHistory();

			const rows = await restarted.query<{ time: Date }>('SELECT * FROM property_value', {
				retentionPolicy: 'history_31d',
			});

			expect(rows.map((row) => new Date(row.time).getTime())).toEqual(times.slice(1));
		} finally {
			await month.dropDatabase(own).catch(() => undefined);
			await restarted.destroy();
			await month.destroy();
		}
	});

	it('has the value before a range', async () => {
		const from = states[21].time + 10 * MINUTE;
		const state = await askAfter(72, door, new Date(from), new Date(now), 'raw', true);

		expect(new Date(state.previous?.time ?? 0).getTime()).toBe(states[21].time);
		expect(state.previous?.value).toBe(false);

		// The last value of the five minutes before those the range starts in
		const number = await askAfter(72, level, new Date(from), new Date(now), 'raw', true);
		const start = Math.floor(from / (5 * MINUTE)) * 5 * MINUTE;

		expect(number.previous?.value).toBe(levels.filter(({ time }) => time < start).at(-1)?.value);
	});

	it('does not change when the values are copied again', async () => {
		const read = () =>
			storage.query('SELECT * FROM property_value ORDER BY time ASC', { retentionPolicy: 'history_31d' });
		const before = JSON.stringify(await read());

		await copy();
		expect(JSON.stringify(await read())).toBe(before);
	});

	it('reads a range at the limits of the time InfluxDB has', async () => {
		const { points } = await askAfter(0, door, new Date('1600-01-01'), new Date('9999-01-01'), 'raw', true);

		expect(points).toHaveLength(states.length);
	});

	// Last, as it deletes the values
	it('deletes the long-term history of a property with its values', async () => {
		await storage.query(`DELETE FROM property_value WHERE propertyId = '${door.id}'`);

		const from = new Date(now - 6 * 24 * HOUR);

		expect((await askAfter(72, door, from, new Date(now), 'raw')).points).toEqual([]);
		expect((await askAfter(72, level, from, new Date(now), 'raw')).points).not.toEqual([]);

		await storage.dropMeasurement('property_value');
		expect((await askAfter(72, level, from, new Date(now), 'raw')).points).toEqual([]);
	});
});
