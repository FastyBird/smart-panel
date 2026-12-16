/*
eslint-disable @typescript-eslint/unbound-method
*/
/*
Reason: The mocking and test setup requires dynamic assignment and
handling of Jest mocks, which ESLint rules flag unnecessarily.
*/
import { Test, TestingModule } from '@nestjs/testing';

import { StorageService } from '../../storage/services/storage.service';
import { DataTypeType } from '../devices.constants';
import { ChannelPropertyEntity } from '../entities/devices.entity';

import { PropertyTimeseriesService, TIMESERIES_MAX_RAW_POINTS } from './property-timeseries.service';
import { PropertyValueSourceRegistryService } from './property-value-source.registry.service';

describe('PropertyTimeseriesService', () => {
	let service: PropertyTimeseriesService;
	let storageService: jest.Mocked<StorageService>;
	let module: TestingModule | undefined;

	const mockProperty: ChannelPropertyEntity = {
		id: 'prop-123',
		dataType: DataTypeType.FLOAT,
	} as ChannelPropertyEntity;

	beforeEach(async () => {
		jest.useFakeTimers().setSystemTime(new Date('2025-01-02T00:00:00Z'));

		const query = jest.fn();
		const mockStorageService = {
			query,
			queryStrict: query,
			readStrict: jest.fn((read: (ask: typeof query) => unknown) => read(query)),
		};

		module = await Test.createTestingModule({
			providers: [
				PropertyTimeseriesService,
				PropertyValueSourceRegistryService,
				{
					provide: StorageService,
					useValue: mockStorageService,
				},
			],
		}).compile();

		service = module.get<PropertyTimeseriesService>(PropertyTimeseriesService);
		storageService = module.get(StorageService);
	});

	afterEach(async () => {
		const moduleToClose = module;
		module = undefined;
		await moduleToClose?.close();
		jest.clearAllMocks();
		jest.useRealTimers();
	});

	describe('queryTimeseries', () => {
		it('should return timeseries data with points', async () => {
			const from = new Date('2025-01-01T10:00:00Z');
			const to = new Date('2025-01-01T22:00:00Z');

			storageService.query.mockResolvedValue([
				{
					time: { _nanoISO: '2025-01-01T10:00:00Z' },
					numberValue: 21.4,
					propertyId: 'prop-123',
				},
				{
					time: { _nanoISO: '2025-01-01T10:05:00Z' },
					numberValue: 21.6,
					propertyId: 'prop-123',
				},
			]);

			const result = await service.queryTimeseries(mockProperty, from, to, '5m');

			expect(result).toEqual({
				property: 'prop-123',
				from: '2025-01-01T10:00:00.000Z',
				to: '2025-01-01T22:00:00.000Z',
				bucket: '5m',
				points: [
					{ time: '2025-01-01T10:00:00Z', value: 21.4 },
					{ time: '2025-01-01T10:05:00Z', value: 21.6 },
				],
			});

			expect(storageService.query).toHaveBeenCalledWith(expect.stringContaining('property_value'));
			expect(storageService.query).toHaveBeenCalledWith(expect.stringContaining("propertyId = 'prop-123'"));
		});

		it('should accept normalized string timestamps from storage adapters', async () => {
			const from = new Date('2025-01-01T10:00:00Z');
			const to = new Date('2025-01-01T22:00:00Z');
			storageService.queryStrict.mockResolvedValue([
				{ time: '2025-01-01T10:00:00Z', numberValue: 21.4, propertyId: 'prop-123' },
			]);

			const result = await service.queryTimeseries(mockProperty, from, to, '5m');

			expect(result.points).toEqual([{ time: '2025-01-01T10:00:00Z', value: 21.4 }]);
		});

		it('should return empty points array when no data exists', async () => {
			const from = new Date('2025-01-01T10:00:00Z');
			const to = new Date('2025-01-01T22:00:00Z');

			storageService.query.mockResolvedValue([]);

			const result = await service.queryTimeseries(mockProperty, from, to);

			expect(result.points).toEqual([]);
			expect(result.property).toBe('prop-123');
		});

		it('should use default bucket when not specified', async () => {
			const from = new Date('2025-01-01T10:00:00Z');
			const to = new Date('2025-01-01T22:00:00Z'); // 12 hour range

			storageService.query.mockResolvedValue([]);

			const result = await service.queryTimeseries(mockProperty, from, to);

			// 12 hours should default to '5m' bucket
			expect(result.bucket).toBe('5m');
		});

		it('should handle boolean data type', async () => {
			const boolProperty: ChannelPropertyEntity = {
				id: 'prop-bool',
				dataType: DataTypeType.BOOL,
			} as ChannelPropertyEntity;

			const from = new Date('2025-01-01T10:00:00Z');
			const to = new Date('2025-01-01T11:00:00Z');

			storageService.query.mockResolvedValue([
				{
					time: { _nanoISO: '2025-01-01T10:00:00Z' },
					stringValue: 'true',
					propertyId: 'prop-bool',
				},
				{
					time: { _nanoISO: '2025-01-01T10:30:00Z' },
					stringValue: 'false',
					propertyId: 'prop-bool',
				},
			]);

			const result = await service.queryTimeseries(boolProperty, from, to);

			expect(result.points).toEqual([
				{ time: '2025-01-01T10:00:00Z', value: true },
				{ time: '2025-01-01T10:30:00Z', value: false },
			]);
		});

		it('should handle string data type', async () => {
			const stringProperty: ChannelPropertyEntity = {
				id: 'prop-string',
				dataType: DataTypeType.STRING,
			} as ChannelPropertyEntity;

			const from = new Date('2025-01-01T10:00:00Z');
			const to = new Date('2025-01-01T11:00:00Z');

			storageService.query.mockResolvedValue([
				{
					time: { _nanoISO: '2025-01-01T10:00:00Z' },
					stringValue: 'active',
					propertyId: 'prop-string',
				},
			]);

			const result = await service.queryTimeseries(stringProperty, from, to);

			expect(result.points).toEqual([{ time: '2025-01-01T10:00:00Z', value: 'active' }]);
		});

		it('should handle integer data type with rounding', async () => {
			const intProperty: ChannelPropertyEntity = {
				id: 'prop-int',
				dataType: DataTypeType.INT,
			} as ChannelPropertyEntity;

			const from = new Date('2025-01-01T10:00:00Z');
			const to = new Date('2025-01-01T11:00:00Z');

			storageService.query.mockResolvedValue([
				{
					time: { _nanoISO: '2025-01-01T10:00:00Z' },
					numberValue: 42.7,
					propertyId: 'prop-int',
				},
			]);

			const result = await service.queryTimeseries(intProperty, from, to);

			expect(result.points).toEqual([{ time: '2025-01-01T10:00:00Z', value: 43 }]);
		});

		it('should report a failed read of the range', async () => {
			const storageError = new Error('InfluxDB connection failed');

			storageService.query.mockRejectedValue(storageError);

			await expect(
				service.queryTimeseries(mockProperty, new Date('2025-01-01T10:00:00Z'), new Date('2025-01-01T22:00:00Z')),
			).rejects.toBe(storageError);
		});

		it('should report a failed read of the value before the range', async () => {
			const storageError = new Error('InfluxDB connection failed');

			storageService.query.mockImplementation((query: string) =>
				query.includes('DESC LIMIT 1') ? Promise.reject(storageError) : Promise.resolve([]),
			);

			await expect(
				service.queryTimeseries(
					mockProperty,
					new Date('2025-01-01T10:00:00Z'),
					new Date('2025-01-01T22:00:00Z'),
					undefined,
					true,
				),
			).rejects.toBe(storageError);
		});

		it('should return every point of a long range on request', async () => {
			storageService.query.mockResolvedValue([
				{ time: '2025-01-01T10:00:00.120Z', numberValue: 20 },
				{ time: '2025-01-01T10:00:07.450Z', numberValue: 30 },
			]);

			const result = await service.queryTimeseries(
				mockProperty,
				new Date('2025-01-01T00:00:00Z'),
				new Date('2025-01-02T00:00:00Z'),
				'raw',
			);

			expect(storageService.query).toHaveBeenCalledTimes(1);
			expect(storageService.query.mock.calls[0][0]).toContain('SELECT stringValue, numberValue');
			expect(storageService.query.mock.calls[0][0]).not.toContain('GROUP BY');
			expect(result.bucket).toBe('raw');
			expect(result.points).toEqual([
				{ time: '2025-01-01T10:00:00.120Z', value: 20 },
				{ time: '2025-01-01T10:00:07.450Z', value: 30 },
			]);
			expect(result).not.toHaveProperty('previous.time');
		});

		it.each([
			['2025-01-01T10:30:00Z', '1m'],
			['2025-01-02T10:00:00Z', '5m'],
			['2025-01-31T10:00:00Z', '1h'],
		])('should group a range until %s with too many points by %s', async (to, bucket) => {
			const rows = (count: number) =>
				Array.from({ length: count }, () => ({ time: '2025-01-01T10:00:00Z', numberValue: 1 }));
			const ask = () => service.queryTimeseries(mockProperty, new Date('2025-01-01T10:00:00Z'), new Date(to), 'raw');

			storageService.query.mockResolvedValue(rows(TIMESERIES_MAX_RAW_POINTS));
			expect((await ask()).bucket).toBe('raw');
			expect(storageService.query.mock.calls[0][0]).toContain(`LIMIT ${TIMESERIES_MAX_RAW_POINTS + 1}`);

			storageService.query
				.mockReset()
				.mockResolvedValueOnce(rows(TIMESERIES_MAX_RAW_POINTS + 1))
				.mockResolvedValueOnce(rows(2));
			const result = await ask();

			expect(result.bucket).toBe(bucket);
			expect(result.points).toHaveLength(2);
			expect(storageService.query.mock.calls[1][0]).toContain(`GROUP BY time(${bucket})`);
		});

		it('should keep every point of a short range without a bucket', async () => {
			// Such a request has always had single values as its answer
			const count = TIMESERIES_MAX_RAW_POINTS + 1;

			storageService.query.mockResolvedValue(
				Array.from({ length: count }, () => ({ time: '2025-01-01T10:00:00Z', numberValue: 1 })),
			);

			const result = await service.queryTimeseries(
				mockProperty,
				new Date('2025-01-01T10:00:00Z'),
				new Date('2025-01-01T11:00:00Z'),
			);

			expect(result.bucket).toBe('raw');
			expect(result.points).toHaveLength(count);
			expect(storageService.query).toHaveBeenCalledTimes(1);
			expect(storageService.query.mock.calls[0][0]).not.toContain('LIMIT');
		});

		it('should ask only for times the storage can hold', async () => {
			storageService.query.mockResolvedValue([]);

			const result = await service.queryTimeseries(
				mockProperty,
				new Date('1600-01-01T00:00:00Z'),
				new Date('9999-12-31T23:59:59Z'),
				'raw',
				true,
			);

			const [[points], [previous]] = storageService.query.mock.calls;

			expect(points).toContain('time >= -9223372036854ms AND time <= 9223372036854ms');
			expect(previous).toContain('time < -9223372036854ms');
			expect(result.from).toBe('1600-01-01T00:00:00.000Z');
			expect(result.to).toBe('9999-12-31T23:59:59.000Z');
		});

		it('should read the points and the value before them from the same storage', async () => {
			const rows = { primary: [{ time: '2025-01-01T10:00:00Z', numberValue: 1 }], fallback: [] };
			const asked: string[] = [];

			// The first storage fails on the value before the range only
			storageService.readStrict.mockImplementation(async (read) => {
				const from = (name: keyof typeof rows) =>
					read(<T>(query: string) => {
						asked.push(name);

						return name === 'primary' && query.includes('DESC LIMIT 1')
							? Promise.reject(new Error('timeout'))
							: Promise.resolve(rows[name] as T[]);
					});

				return from('primary').catch(() => from('fallback'));
			});

			const result = await service.queryTimeseries(
				mockProperty,
				new Date('2025-01-01T10:00:00Z'),
				new Date('2025-01-01T22:00:00Z'),
				'raw',
				true,
			);

			expect(result.points).toEqual([]);
			expect(result.previous).toBeNull();
			expect(asked).toEqual(['primary', 'primary', 'fallback', 'fallback']);
		});

		it('should return the lowest, highest and last number of a bucket', async () => {
			const row = { time: '2025-01-01T10:00:00Z', numberValue: 20.4, minValue: 9.6, maxValue: 30.2, lastValue: 0 };
			const ask = (dataType: DataTypeType) =>
				service.queryTimeseries(
					{ id: 'prop-123', dataType } as ChannelPropertyEntity,
					new Date('2025-01-01T10:00:00Z'),
					new Date('2025-01-01T22:00:00Z'),
					'5m',
				);

			storageService.query.mockResolvedValue([row]);

			expect((await ask(DataTypeType.FLOAT)).points).toEqual([
				{ time: '2025-01-01T10:00:00Z', value: 20.4, min: 9.6, max: 30.2, last: 0 },
			]);
			expect((await ask(DataTypeType.INT)).points).toEqual([
				{ time: '2025-01-01T10:00:00Z', value: 20, min: 10, max: 30, last: 0 },
			]);

			const query = storageService.query.mock.calls[0][0];

			for (const field of ['MIN(numberValue) AS minValue', 'MAX(numberValue) AS maxValue']) {
				expect(query).toContain(field);
			}
			expect(query).toContain('LAST(numberValue) AS lastValue');

			// A text has none
			storageService.query.mockResolvedValue([
				{ time: '2025-01-01T10:00:00Z', stringValue: 'good', numberValue: null, minValue: null, lastValue: null },
			]);

			expect(Object.keys((await ask(DataTypeType.ENUM)).points[0])).toEqual(['time', 'value']);
		});

		it('should return the value before the range on request', async () => {
			const from = new Date('2025-01-01T10:00:00Z');
			const ask = () => service.queryTimeseries(mockProperty, from, new Date('2025-01-01T22:00:00Z'), 'raw', true);

			storageService.query.mockImplementation((query: string) =>
				Promise.resolve(
					query.includes('DESC LIMIT 1') ? [{ time: '2024-11-02T08:15:30.500Z', numberValue: 19.5 }] : [],
				),
			);

			const result = await ask();

			expect(result.previous).toEqual({ time: '2024-11-02T08:15:30.500Z', value: 19.5 });
			expect(result.points).toEqual([]);
			// The range has the point at its start, and one a fraction of a millisecond older is still before it
			expect(storageService.query).toHaveBeenCalledWith(
				expect.stringContaining(`time < ${from.getTime()}ms ORDER BY time DESC`),
			);

			storageService.query.mockResolvedValue([]);

			expect((await ask()).previous).toBeNull();
		});

		it('should use raw data for short time ranges (< 1 hour)', async () => {
			const from = new Date('2025-01-01T10:00:00Z');
			const to = new Date('2025-01-01T10:30:00Z'); // 30 minutes

			storageService.query.mockResolvedValue([]);

			await service.queryTimeseries(mockProperty, from, to);

			const query = storageService.query.mock.calls[0][0];

			expect(query).toContain('SELECT stringValue, numberValue');
			expect(query).not.toContain('GROUP BY');
		});

		it('should use 1m bucket for ranges up to 6 hours', async () => {
			const from = new Date('2025-01-01T10:00:00Z');
			const to = new Date('2025-01-01T14:00:00Z'); // 4 hours

			storageService.query.mockResolvedValue([]);

			const result = await service.queryTimeseries(mockProperty, from, to);

			expect(result.bucket).toBe('1m');

			const query = storageService.query.mock.calls[0][0];

			expect(query).toContain('GROUP BY time(1m)');
		});

		it('should use 5m bucket for ranges up to 24 hours', async () => {
			const from = new Date('2025-01-01T10:00:00Z');
			const to = new Date('2025-01-01T22:00:00Z'); // 12 hours

			storageService.query.mockResolvedValue([]);

			const result = await service.queryTimeseries(mockProperty, from, to);

			expect(result.bucket).toBe('5m');
		});

		it('should use 15m bucket for ranges up to 7 days', async () => {
			const from = new Date('2025-01-01T00:00:00Z');
			const to = new Date('2025-01-03T00:00:00Z'); // 2 days

			storageService.query.mockResolvedValue([]);

			const result = await service.queryTimeseries(mockProperty, from, to);

			expect(result.bucket).toBe('15m');
		});

		it('should use 1h bucket for ranges longer than 7 days', async () => {
			const from = new Date('2025-01-01T00:00:00Z');
			const to = new Date('2025-01-15T00:00:00Z'); // 14 days

			storageService.query.mockResolvedValue([]);

			const result = await service.queryTimeseries(mockProperty, from, to);

			expect(result.bucket).toBe('1h');
		});

		it('should override default bucket when explicitly provided', async () => {
			const from = new Date('2025-01-01T10:00:00Z');
			const to = new Date('2025-01-01T22:00:00Z'); // would default to 5m

			storageService.query.mockResolvedValue([]);

			const result = await service.queryTimeseries(mockProperty, from, to, '15m');

			expect(result.bucket).toBe('15m');

			const query = storageService.query.mock.calls[0][0];

			expect(query).toContain('GROUP BY time(15m)');
		});

		it('queries history under the source key for a projected property', async () => {
			const registry = module.get<PropertyValueSourceRegistryService>(PropertyValueSourceRegistryService);

			registry.register({
				getType: () => 'virtual',
				resolve: () => 'source-prop',
			});

			const property = {
				id: 'virtual-prop',
				type: 'virtual',
				dataType: DataTypeType.FLOAT,
			} as unknown as ChannelPropertyEntity;

			storageService.query.mockResolvedValue([]);

			await service.queryTimeseries(property, new Date('2026-01-01'), new Date('2026-01-02'), undefined, true);

			// The range and the value before it
			expect(storageService.query).toHaveBeenCalledTimes(2);

			for (const [query] of storageService.query.mock.calls) {
				expect(query).toContain("propertyId = 'source-prop'");
			}
		});

		it('reports resolver failures', async () => {
			const registry = module.get<PropertyValueSourceRegistryService>(PropertyValueSourceRegistryService);
			const failure = new Error('resolver unavailable');
			registry.register({
				getType: () => 'throwing-source',
				resolve: () => {
					throw failure;
				},
			});
			const property = {
				id: 'projection-prop',
				type: 'throwing-source',
				dataType: DataTypeType.FLOAT,
			} as ChannelPropertyEntity;
			const from = new Date('2026-01-01');
			const to = new Date('2026-01-02');

			await expect(service.queryTimeseries(property, from, to)).rejects.toBe(failure);
			expect(storageService.query).not.toHaveBeenCalled();
		});
	});
});
