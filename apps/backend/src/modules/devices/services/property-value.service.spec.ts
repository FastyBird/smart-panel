/*
eslint-disable @typescript-eslint/unbound-method,
@typescript-eslint/no-unsafe-assignment
*/
/*
Reason: The mocking and test setup requires dynamic assignment and
handling of Jest mocks, which ESLint rules flag unnecessarily.
*/
import { Logger } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';

import { type StorageBackendBinding, StorageService } from '../../storage/services/storage.service';
import { StoragePoint, StorageQueryOptions } from '../../storage/storage.types';
import { DataTypeType } from '../devices.constants';
import { ChannelPropertyEntity } from '../entities/devices.entity';
import { PropertyValueState } from '../models/property-value-state.model';

import { PropertyProducerRegistryService } from './property-producer.registry.service';
import { PropertyValueLockService } from './property-value-lock.service';
import { PropertyValueSourceRegistryService } from './property-value-source.registry.service';
import { PropertyValueService } from './property-value.service';

describe('PropertyValueService', () => {
	let module: TestingModule | undefined;
	let service: PropertyValueService;
	let storageService: jest.Mocked<StorageService>;

	beforeEach(async () => {
		const mockStorageService = {
			writePoints: jest.fn(),
			enqueueWritePoint: jest.fn(),
			flushQueuedWrites: jest.fn().mockResolvedValue(undefined),
			writePointsStrict: jest.fn(),
			query: jest.fn(),
			queryStrict: jest.fn(),
			queryActiveStrict: jest.fn(),
			queryActiveStrictBound: jest.fn(),
			isConnected: jest.fn().mockReturnValue(true),
		};

		module = await Test.createTestingModule({
			providers: [
				PropertyValueService,
				PropertyProducerRegistryService,
				{
					provide: PropertyValueLockService,
					useValue: {
						isEnabled: jest.fn().mockReturnValue(false),
						runExclusive: jest.fn(
							<T>(_key: string, operation: (lease: { assertOwned(): Promise<void> }) => Promise<T>) =>
								operation({ assertOwned: jest.fn().mockResolvedValue(undefined) }),
						),
					},
				},
				{
					provide: StorageService,
					useValue: mockStorageService,
				},
				PropertyValueSourceRegistryService,
			],
		}).compile();

		service = module.get<PropertyValueService>(PropertyValueService);
		storageService = module.get<StorageService>(StorageService) as jest.Mocked<StorageService>;

		jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
	});

	afterEach(async () => {
		const moduleToClose = module;
		module = undefined;
		await moduleToClose?.close();
		jest.clearAllMocks();
	});

	describe('readValueSince', () => {
		const STORED_AT = '2026-12-01T10:00:00.000Z';
		const load = async (): Promise<ChannelPropertyEntity> => {
			const property = { id: 'since-property', dataType: DataTypeType.BOOL, invalid: null } as ChannelPropertyEntity;

			property.value = await service.readLatest(property);

			return property;
		};

		beforeEach(() => {
			storageService.query.mockResolvedValue([{ time: new Date(STORED_AT), stringValue: 'true' }]);
		});

		it('is the time of the stored sample, also after the device repeated the value', async () => {
			const property = await load();

			expect(service.readValueSince(property)).toBe(STORED_AT);

			await service.write(property, true);

			expect(property.value?.lastUpdated).not.toBe(STORED_AT);
			expect(service.readValueSince(property)).toBe(STORED_AT);
		});

		it('is the time of the report that changed the value', async () => {
			const before = await load();

			await service.write(before, false);

			// The entity still holds the value it was loaded with
			expect(service.readValueSince(before)).toBeNull();

			const after = await load();

			expect(after.value?.value).toBe(false);
			expect(service.readValueSince(after)).toBe(after.value?.lastUpdated);
		});

		it('is the time of the first real report after a replay that was only displayed', async () => {
			storageService.query.mockResolvedValue([{ time: new Date(STORED_AT), stringValue: 'false' }]);

			const property = await load();
			const replayed = service['writeDisplayOnly'](property, property.id, true, property.value, Date.parse(STORED_AT));

			expect(replayed.changed).toBe(true);

			await service.write(property, true);

			const confirmed = await load();

			expect(service.readValueSince(confirmed)).toBe(confirmed.value?.lastUpdated);
			expect(service.readValueSince(confirmed)).not.toBe(STORED_AT);
		});

		it('is not known for a value that was never read', () => {
			expect(service.readValueSince({ id: 'other-property' } as ChannelPropertyEntity)).toBeNull();
		});
	});

	describe('current input freshness diagnostics', () => {
		const property = {
			id: 'freshness-property',
			dataType: DataTypeType.FLOAT,
			invalid: null,
			format: null,
			step: null,
		} as ChannelPropertyEntity;
		it('reports derived expiry and revoked lifecycle without mutating producer admission or emitting expiry', () => {
			const producers = module.get(PropertyProducerRegistryService);
			let current = true;
			const lease = producers.register(property, 3, { isCurrent: () => current, reason: 'graph_validation_pending' });
			const now = Date.now();
			expect(
				producers.commit(
					lease,
					new PropertyValueState(21),
					{
						quality: 'degraded',
						reasons: ['partial'],
						sampledAt: new Date(now - 500),
						evaluatedAt: new Date(now),
						expiresAt: new Date(now + 1000),
					},
					producers.version(lease),
				),
			).toBe(true);
			const version = producers.version(lease);
			expect(service.readSampleFreshness(property, 10000, new Date(now + 2000))).toMatchObject({
				status: 'stale',
				quality: 'degraded',
				age_seconds: 2.5,
				expires_at: new Date(now + 1000).toISOString(),
			});
			expect(producers.version(lease)).toBe(version);
			expect(producers.readDiagnosticState(property.id).producer.quality).toBe('degraded');
			current = false;
			expect(service.readSampleFreshness(property, 10000, new Date(now))).toMatchObject({
				status: 'unavailable',
				sampled_at: null,
				age_seconds: null,
				reasons: ['graph_validation_pending'],
			});
			expect(producers.version(lease)).toBe(version);
		});
		it('never turns a cached/historical value into a live sample', async () => {
			await service.write(property, 21, new Date());
			expect(service.readSampleFreshness(property, 10000)).toMatchObject({
				status: 'unavailable',
				sampled_at: null,
				age_seconds: null,
			});
		});
		it.each([false, true])('keeps revoked samples out of cold history (shared locks %s)', async (shared) => {
			const lock = module.get(PropertyValueLockService);
			jest.mocked(lock.isEnabled).mockReturnValue(shared);
			const now = Date.now();
			const history: { time: Date; numberValue: number }[] = [];
			storageService.queryStrict.mockResolvedValue(history);
			storageService.query.mockResolvedValue(history);
			const save = (point: StoragePoint) => {
				history.unshift({ time: point.timestamp, numberValue: Number(point.fields.numberValue) });
				return Promise.resolve();
			};
			storageService.enqueueWritePoint.mockImplementation(save);
			storageService.writePoints.mockImplementation(([point]) => save(point));
			const evidence = { sampledAt: new Date(now), receivedAt: new Date(now), provenance: 'live' as const };
			const revalidate = jest.fn().mockResolvedValueOnce(true).mockResolvedValueOnce(false);
			await expect(service.writeSampleWithState(property, 45, { ...evidence, revalidate })).resolves.toEqual({
				changed: false,
				state: null,
			});
			expect(history).toEqual([]);
			const cold = () => new PropertyValueService(storageService, module.get(PropertyValueSourceRegistryService), lock);
			await expect(cold().readLatest(property)).resolves.toBeNull();
			await expect(
				cold().writeSampleWithState(property, 21, {
					...evidence,
					sampledAt: new Date(now - 1000),
					revalidate: () => Promise.resolve(true),
				}),
			).resolves.toMatchObject({ changed: true });
			expect(history).toEqual([{ time: new Date(now - 1000), numberValue: 21 }]);
			expect(storageService.enqueueWritePoint).toHaveBeenCalledTimes(shared ? 0 : 1);
			expect(storageService.writePoints).toHaveBeenCalledTimes(shared ? 1 : 0);
			expect((await cold().readLatest(property)).value).toBe(21);
		});
		it('replaces a future storage timestamp only with a newly authorized live gateway sample', async () => {
			const now = Date.now();
			const history = [{ time: new Date(now + 60000), numberValue: 45 }];
			storageService.queryStrict.mockResolvedValue(history);
			storageService.query.mockResolvedValue(history);
			const evidence = {
				sampledAt: new Date(now),
				receivedAt: new Date(now),
				provenance: 'live' as const,
				revalidate: () => Promise.resolve(true),
			};
			const granted = { ...evidence, gatewayClockGrant: true as const };
			const denied = { changed: false, state: null };
			await expect(service.writeSampleWithState(property, 21, evidence)).resolves.toEqual(denied);
			await expect(service.writeSampleWithState(property, 21, { ...granted, replay: true })).resolves.toEqual(denied);
			await expect(
				service.writeSampleWithState(property, 21, { ...granted, revalidate: () => Promise.resolve(false) }),
			).resolves.toEqual(denied);
			expect(storageService.enqueueWritePoint).not.toHaveBeenCalled();
			await expect(service.writeSampleWithState(property, 21, granted)).resolves.toMatchObject({ changed: true });
			await expect(
				service.writeSampleWithState(property, 22, { ...granted, sampledAt: new Date(now - 1) }),
			).resolves.toEqual(denied);
			expect(service.readQualifiedSample(property, 60000)?.value).toBe(21);
		});
		it('preserves the equal-value cache until clock recovery passes the final grant check', async () => {
			const target = Object.assign(new ChannelPropertyEntity(), property);
			const now = Date.now();
			const future = new Date(now + 60000);
			await service.write(target, 45, future);
			const evidence = { sampledAt: new Date(now), receivedAt: new Date(now), provenance: 'live' as const };
			const revalidate = jest.fn().mockResolvedValueOnce(true).mockResolvedValueOnce(false);
			await expect(
				service.writeSampleWithState(target, 45, { ...evidence, gatewayClockGrant: true, revalidate }),
			).resolves.toEqual({ changed: false, state: null });
			expect(revalidate).toHaveBeenCalledTimes(2);
			expect((await service.readLatest(target)).lastUpdated).toBe(future.toISOString());
			await service.writeSampleWithState(target, 45, { ...evidence, revalidate: () => Promise.resolve(true) });
			target.value = await service.readLatest(target);
			expect(target.value.lastUpdated).toBe(future.toISOString());
			expect(service.readValueSince(target)).toBe(future.toISOString());
		});
		it('preserves sample age, accepts equal reports, and removes faulted live authority', async () => {
			const now = Date.now();
			const report = (value: number | null, at: number) =>
				service.writeSampleWithState(property, value, {
					sampledAt: new Date(at),
					receivedAt: new Date(at),
					provenance: 'live',
				});
			await report(21, now - 20000);
			expect(service.readSampleFreshness(property, 10000, new Date(now))).toMatchObject({
				status: 'stale',
				age_seconds: 20,
				sampled_at: new Date(now - 20000).toISOString(),
			});
			await report(21, now);
			expect(service.readSampleFreshness(property, 10000, new Date(now))).toMatchObject({
				status: 'fresh',
				age_seconds: 0,
			});
			await report(null, now);
			expect(service.readSampleFreshness(property, 10000, new Date(now))).toMatchObject({
				status: 'unavailable',
				sampled_at: null,
				age_seconds: null,
			});
		});
	});

	describe('write', () => {
		it('should write a string value to storage and cache', async () => {
			const property: ChannelPropertyEntity = {
				id: 'test-property-id',
				dataType: DataTypeType.STRING,
			} as ChannelPropertyEntity;

			await service.write(property, 'test-value');

			expect(storageService.writePoints).toHaveBeenCalledWith([
				{
					measurement: 'property_value',
					tags: { propertyId: property.id },
					fields: { stringValue: 'test-value' },
					timestamp: expect.any(Date),
				},
			]);
		});

		it('preserves a provider measurement timestamp in storage and cache', async () => {
			const property = {
				id: 'timestamped-property-id',
				dataType: DataTypeType.INT,
				invalid: null,
				format: null,
				step: null,
			} as ChannelPropertyEntity;
			const measuredAt = new Date('2026-08-24T10:01:02.345Z');

			await expect(service.write(property, 42, measuredAt)).resolves.toBe(true);

			expect(storageService.writePoints).toHaveBeenCalledWith([expect.objectContaining({ timestamp: measuredAt })]);
			expect(await service.readLatest(property)).toEqual(
				expect.objectContaining({
					value: 42,
					lastUpdated: measuredAt.toISOString(),
				}),
			);
		});

		it('does not cache a strict value until storage persists it', async () => {
			const property = {
				id: 'strict-property-id',
				dataType: DataTypeType.INT,
				invalid: null,
				format: null,
				step: null,
			} as ChannelPropertyEntity;
			storageService.writePointsStrict
				.mockRejectedValueOnce(new Error('storage unavailable'))
				.mockResolvedValueOnce(undefined);

			await expect(service.writeStrict(property, 42)).rejects.toThrow('storage unavailable');
			expect(service['valuesMap'].has(property.id)).toBe(false);

			await expect(service.writeStrict(property, 42)).resolves.toBe(true);
			expect(service['valuesMap'].get(property.id)).toEqual(expect.objectContaining({ value: 42 }));
			expect(storageService.writePointsStrict).toHaveBeenCalledTimes(2);
		});

		it('serializes a normal write behind an in-flight strict write for the same property', async () => {
			const property = {
				id: 'strict-property-id',
				dataType: DataTypeType.INT,
				invalid: null,
				format: null,
				step: null,
			} as ChannelPropertyEntity;
			let enterStrictWrite: () => void = () => {};
			const strictEntered = new Promise<void>((resolve) => {
				enterStrictWrite = resolve;
			});
			let resolveStrictWrite: () => void = () => {};
			storageService.writePointsStrict.mockImplementation(
				() =>
					new Promise<void>((resolve) => {
						resolveStrictWrite = resolve;
						enterStrictWrite();
					}),
			);
			storageService.writePoints.mockResolvedValue();
			const strictWrite = service.writeStrict(property, 42);
			const normalWrite = service.write(property, 200);

			await strictEntered;
			expect(storageService.writePoints).not.toHaveBeenCalled();
			resolveStrictWrite();

			await expect(strictWrite).resolves.toBe(true);
			await expect(normalWrite).resolves.toBe(true);
			expect(service['valuesMap'].get(property.id)).toEqual(expect.objectContaining({ value: 200 }));
			expect(service['recentValuesMap'].get(property.id)).toEqual([42, 200]);
		});

		it('keeps ordinary writers outside the persisted comparison-to-write boundary', async () => {
			const property = {
				id: 'strict-property-id',
				dataType: DataTypeType.INT,
				invalid: null,
				format: null,
				step: null,
			} as ChannelPropertyEntity;
			const storageBinding = {} as StorageBackendBinding;
			storageService.queryActiveStrictBound.mockResolvedValue({
				rows: [{ numberValue: 10 }],
				binding: storageBinding,
			});
			storageService.writePointsStrict.mockResolvedValue();
			storageService.writePoints.mockResolvedValue();
			let enterBeforeWrite: () => void = () => {};
			const beforeWriteEntered = new Promise<void>((resolve) => {
				enterBeforeWrite = resolve;
			});
			let releaseBeforeWrite: () => void = () => {};
			const beforeWrite = jest.fn(
				() =>
					new Promise<void>((resolve) => {
						releaseBeforeWrite = resolve;
						enterBeforeWrite();
					}),
			);
			const reconciliation = service.writeStrictIfPersistedDifferent(
				property,
				42,
				new PropertyValueState(10),
				beforeWrite,
			);
			await beforeWriteEntered;
			const normalWrite = service.write(property, 200);

			await Promise.resolve();
			expect(storageService.writePointsStrict).not.toHaveBeenCalled();
			expect(storageService.writePoints).not.toHaveBeenCalled();
			releaseBeforeWrite();

			await expect(reconciliation).resolves.toEqual({
				changed: true,
				state: expect.objectContaining({ value: 42, lastUpdated: expect.any(String) }),
			});
			await expect(normalWrite).resolves.toBe(true);
			expect(storageService.writePointsStrict).toHaveBeenCalledWith(expect.any(Array), storageBinding);
			expect(storageService.writePoints).toHaveBeenCalledTimes(1);
			expect(service['valuesMap'].get(property.id)).toEqual(expect.objectContaining({ value: 200 }));
		});

		it('does not replace a persisted value that changed after the adoption snapshot', async () => {
			const property = {
				id: 'strict-property-id',
				dataType: DataTypeType.INT,
				invalid: null,
				format: null,
				step: null,
			} as ChannelPropertyEntity;
			storageService.queryActiveStrictBound.mockResolvedValue({
				rows: [{ numberValue: 20 }],
				binding: {} as StorageBackendBinding,
			});
			const assertOwnership = jest.fn().mockResolvedValue(undefined);

			await expect(
				service.writeStrictIfPersistedDifferent(property, 42, new PropertyValueState(10), assertOwnership),
			).resolves.toEqual({
				changed: false,
				state: expect.objectContaining({ value: 20 }),
			});

			expect(assertOwnership).toHaveBeenCalledTimes(1);
			expect(storageService.writePointsStrict).not.toHaveBeenCalled();
		});

		it('should log an error when an unsupported data type is used', async () => {
			const loggerErrorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
			const property: ChannelPropertyEntity = {
				id: 'test-property-id',
				dataType: 'unsupported_type' as DataTypeType,
			} as ChannelPropertyEntity;

			await service.write(property, 'value');

			expect(loggerErrorSpy).toHaveBeenCalledWith(
				expect.stringContaining('[PropertyValueService] Unsupported data type'),
				undefined,
				expect.objectContaining({ tag: 'devices-module' }),
			);
		});
	});

	describe('readLatest', () => {
		it('should return cached value if available', async () => {
			const property: ChannelPropertyEntity = {
				id: 'test-property-id',
				dataType: DataTypeType.INT,
			} as ChannelPropertyEntity;

			service['valuesMap'].set('test-property-id', new PropertyValueState(42));

			const result = await service.readLatest(property);

			expect(result?.value).toBe(42);
			expect(storageService.query).not.toHaveBeenCalled();
		});

		it('should query storage if cached value is missing', async () => {
			const property: ChannelPropertyEntity = {
				id: 'test-property-id',
				dataType: DataTypeType.INT,
			} as ChannelPropertyEntity;

			storageService.query.mockResolvedValue([{ numberValue: 100 }]);

			const result = await service.readLatest(property);

			expect(result?.value).toBe(100);
			expect(storageService.query).toHaveBeenCalledWith(expect.stringContaining('SELECT * FROM property_value'));
		});

		it('should return null if no value is found in storage', async () => {
			const property: ChannelPropertyEntity = {
				id: 'test-property-id',
				dataType: DataTypeType.STRING,
			} as ChannelPropertyEntity;

			storageService.query.mockResolvedValue([]);

			const result = await service.readLatest(property);

			expect(result).toBeNull();
			expect(storageService.query).toHaveBeenCalled();
		});

		it('should reject a strict read when storage is disconnected', async () => {
			const property = {
				id: 'test-property-id',
				dataType: DataTypeType.STRING,
			} as ChannelPropertyEntity;
			storageService.isConnected.mockReturnValue(false);

			await expect(service.readLatestStrict(property)).rejects.toThrow('storage is unavailable');
		});

		it('should reject a strict read when the storage query fails', async () => {
			const property = {
				id: 'test-property-id',
				dataType: DataTypeType.STRING,
			} as ChannelPropertyEntity;
			storageService.queryStrict.mockRejectedValue(new Error('database detail'));

			await expect(service.readLatestStrict(property)).rejects.toThrow('database detail');
		});

		it('should use a cached value for a strict read while storage is disconnected', async () => {
			const property = {
				id: 'test-property-id',
				dataType: DataTypeType.INT,
			} as ChannelPropertyEntity;
			service['valuesMap'].set(property.id, new PropertyValueState(42));
			storageService.isConnected.mockReturnValue(false);

			await expect(service.readLatestStrict(property)).resolves.toEqual(expect.objectContaining({ value: 42 }));
		});

		it('should bypass and refresh a stale process cache for an authoritative persisted read', async () => {
			const property = {
				id: 'test-property-id',
				dataType: DataTypeType.INT,
			} as ChannelPropertyEntity;
			service['valuesMap'].set(property.id, new PropertyValueState(42));
			const storageBinding = {} as StorageBackendBinding;
			storageService.queryActiveStrictBound.mockResolvedValue({
				rows: [{ numberValue: 100 }],
				binding: storageBinding,
			});

			await expect(service.readLatestPersisted(property)).resolves.toEqual(expect.objectContaining({ value: 100 }));
			expect(storageService.queryActiveStrictBound).toHaveBeenCalledWith(
				expect.stringContaining('SELECT * FROM property_value'),
			);
			expect(storageService.queryStrict).not.toHaveBeenCalled();
			expect(service['valuesMap'].get(property.id)).toEqual(expect.objectContaining({ value: 100 }));
		});

		it('clears stale value and trend caches after an authoritative storage miss', async () => {
			const property = {
				id: 'test-property-id',
				dataType: DataTypeType.INT,
			} as ChannelPropertyEntity;
			service['valuesMap'].set(property.id, new PropertyValueState(42));
			service['recentValuesMap'].set(property.id, [40, 42]);
			storageService.queryActiveStrictBound.mockResolvedValue({
				rows: [],
				binding: {} as StorageBackendBinding,
			});

			await expect(service.readLatestPersisted(property)).resolves.toBeNull();
			expect(service['valuesMap'].has(property.id)).toBe(false);
			expect(service['recentValuesMap'].has(property.id)).toBe(false);
		});

		it('does not replace a cache entry published while an authoritative query is in flight', async () => {
			const property = {
				id: 'test-property-id',
				dataType: DataTypeType.INT,
				invalid: null,
			} as ChannelPropertyEntity;
			let resolveQuery: (rows: Array<{ numberValue: number }>) => void = () => {};
			storageService.queryActiveStrictBound.mockImplementation(
				() =>
					new Promise((resolve) => {
						resolveQuery = (rows) => resolve({ rows, binding: {} as StorageBackendBinding });
					}),
			);
			service['valuesMap'].set(property.id, new PropertyValueState(42));
			const persistedRead = service.readLatestPersisted(property);

			await expect(service.write(property, 200)).resolves.toBe(true);
			resolveQuery([{ numberValue: 100 }]);

			await expect(persistedRead).resolves.toEqual(expect.objectContaining({ value: 100 }));
			expect(service['valuesMap'].get(property.id)).toEqual(expect.objectContaining({ value: 200 }));
		});

		it('does not clear a cache entry published while an authoritative miss is in flight', async () => {
			const property = {
				id: 'test-property-id',
				dataType: DataTypeType.INT,
				invalid: null,
			} as ChannelPropertyEntity;
			let resolveQuery: (rows: Array<{ numberValue: number }>) => void = () => {};
			storageService.queryActiveStrictBound.mockImplementation(
				() =>
					new Promise((resolve) => {
						resolveQuery = (rows) => resolve({ rows, binding: {} as StorageBackendBinding });
					}),
			);
			service['valuesMap'].set(property.id, new PropertyValueState(42));
			const persistedRead = service.readLatestPersisted(property);

			await expect(service.write(property, 200)).resolves.toBe(true);
			resolveQuery([]);

			await expect(persistedRead).resolves.toBeNull();
			expect(service['valuesMap'].get(property.id)).toEqual(expect.objectContaining({ value: 200 }));
		});

		it('returns the backend binding with an authoritative persisted snapshot', async () => {
			const property = {
				id: 'test-property-id',
				dataType: DataTypeType.INT,
			} as ChannelPropertyEntity;
			const storageBinding = {} as StorageBackendBinding;
			storageService.queryActiveStrictBound.mockResolvedValue({
				rows: [{ numberValue: 100 }],
				binding: storageBinding,
			});

			await expect(service.readLatestPersistedSnapshot(property)).resolves.toEqual({
				state: expect.objectContaining({ value: 100 }),
				storageBinding,
			});
		});

		it('should batch strict reads for every uncached property', async () => {
			const properties = [
				{ id: 'property-a', dataType: DataTypeType.INT },
				{ id: 'property-b', dataType: DataTypeType.BOOL },
			] as ChannelPropertyEntity[];
			storageService.queryStrict.mockResolvedValue([
				{ propertyId: 'property-a', numberValue: 12, time: '2026-08-06T12:00:00Z' },
				{ propertyId: 'property-a', numberValue: 10, time: '2026-08-06T11:59:00Z' },
				{ propertyId: 'property-b', stringValue: 'true', time: '2026-08-06T12:01:00Z' },
			]);

			const result = await service.readLatestManyStrict(properties);

			expect(result.get('property-a')).toEqual(expect.objectContaining({ value: 12, trend: 'rising' }));
			expect(result.get('property-b')).toEqual(expect.objectContaining({ value: true }));
			expect(storageService.queryStrict).toHaveBeenCalledTimes(1);
			expect(storageService.queryStrict).toHaveBeenCalledWith(expect.stringContaining('GROUP BY "propertyId"'));
		});

		it('should only batch uncached source keys', async () => {
			const properties = [
				{ id: 'property-a', dataType: DataTypeType.INT },
				{ id: 'property-b', dataType: DataTypeType.INT },
			] as ChannelPropertyEntity[];
			service['valuesMap'].set('property-a', new PropertyValueState(5));
			storageService.queryStrict.mockResolvedValue([{ propertyId: 'property-b', numberValue: 7 }]);

			const result = await service.readLatestManyStrict(properties);

			expect(result.get('property-a')?.value).toBe(5);
			expect(result.get('property-b')?.value).toBe(7);
			expect(storageService.queryStrict).toHaveBeenCalledWith(expect.not.stringContaining("propertyId = 'property-a'"));
		});
	});

	describe('readLatestManyBounded', () => {
		const makeProperties = (count: number): ChannelPropertyEntity[] =>
			Array.from(
				{ length: count },
				(_, index) =>
					({
						id: `property-${index}`,
						dataType: DataTypeType.INT,
					}) as ChannelPropertyEntity,
			);
		const waitForAbort = (_query: string, options?: StorageQueryOptions): Promise<never> =>
			new Promise((_, reject) => {
				const signal = options?.signal;

				if (!signal) {
					reject(new Error('Expected a storage abort signal'));
					return;
				}
				if (signal.aborted) {
					reject(signal.reason instanceof Error ? signal.reason : new Error('Storage query aborted'));
					return;
				}

				signal.addEventListener(
					'abort',
					() => reject(signal.reason instanceof Error ? signal.reason : new Error('Storage query aborted')),
					{ once: true },
				);
			});

		it('returns an empty complete result without consulting storage', async () => {
			await expect(service.readLatestManyBounded([])).resolves.toEqual({
				items: [],
				requestedCount: 0,
				availableCount: 0,
				unknownCount: 0,
				complete: true,
				storageStatus: 'not_needed',
				cacheCount: 0,
				storageCount: 0,
				missingCount: 0,
				unprocessedCount: 0,
				oldestLastUpdated: null,
				newestLastUpdated: null,
				freshnessUnknownCount: 0,
			});
			expect(storageService.isConnected).not.toHaveBeenCalled();
		});

		it('preserves complete cache-only values while storage is disconnected', async () => {
			const properties = makeProperties(2);
			service['valuesMap'].set(properties[0].id, new PropertyValueState(10, '2026-08-15T10:00:00.000Z'));
			service['valuesMap'].set(properties[1].id, new PropertyValueState(20, null));
			storageService.isConnected.mockReturnValue(false);

			const result = await service.readLatestManyBounded(properties);

			expect(result).toMatchObject({
				requestedCount: 2,
				availableCount: 2,
				unknownCount: 0,
				complete: true,
				storageStatus: 'not_needed',
				cacheCount: 2,
				storageCount: 0,
				freshnessUnknownCount: 1,
			});
			expect(result.items.map((item) => [item.propertyId, item.status, item.source])).toEqual([
				['property-0', 'available', 'cache'],
				['property-1', 'available', 'cache'],
			]);
			expect(storageService.isConnected).not.toHaveBeenCalled();
		});

		it('keeps cached coverage and marks only unresolved values when storage is disconnected', async () => {
			const properties = makeProperties(2);
			service['valuesMap'].set(properties[0].id, new PropertyValueState(10, '2026-08-15T10:00:00.000Z'));
			storageService.isConnected.mockReturnValue(false);

			const result = await service.readLatestManyBounded(properties);

			expect(result).toMatchObject({
				availableCount: 1,
				unknownCount: 1,
				complete: false,
				storageStatus: 'disconnected',
				cacheCount: 1,
				unprocessedCount: 1,
			});
			expect(result.items[1]).toEqual({
				propertyId: 'property-1',
				sourcePropertyId: 'property-1',
				status: 'unprocessed',
				source: null,
				state: null,
			});
			expect(storageService.queryStrict).not.toHaveBeenCalled();
		});

		it('treats a cached null value as missing rather than a false scalar', async () => {
			const [property] = makeProperties(1);
			service['valuesMap'].set(property.id, new PropertyValueState(null, '2026-08-15T10:00:00.000Z'));

			const result = await service.readLatestManyBounded([property]);

			expect(result).toMatchObject({
				availableCount: 0,
				unknownCount: 1,
				complete: false,
				storageStatus: 'not_needed',
				cacheCount: 1,
				missingCount: 1,
			});
			expect(result.items[0]).toMatchObject({ status: 'missing', source: 'cache', state: { value: null } });
		});

		it('rechecks the cache before reporting an unresolved disconnected value', async () => {
			const [property] = makeProperties(1);
			storageService.isConnected.mockImplementation(() => {
				service['valuesMap'].set(property.id, new PropertyValueState(9, '2026-08-15T10:00:00.000Z'));

				return false;
			});

			const result = await service.readLatestManyBounded([property]);

			expect(result.items[0]).toMatchObject({ status: 'available', source: 'cache', state: { value: 9 } });
			expect(result).toMatchObject({
				availableCount: 1,
				unknownCount: 0,
				storageStatus: 'disconnected',
				complete: true,
			});
		});

		it('distinguishes a completed storage miss from an unprocessed value', async () => {
			const [property] = makeProperties(1);
			storageService.queryStrict.mockResolvedValue([]);

			const result = await service.readLatestManyBounded([property]);

			expect(result).toMatchObject({
				availableCount: 0,
				unknownCount: 1,
				complete: false,
				storageStatus: 'available',
				storageCount: 1,
				missingCount: 1,
				unprocessedCount: 0,
			});
			expect(result.items[0]).toEqual({
				propertyId: property.id,
				sourcePropertyId: property.id,
				status: 'missing',
				source: 'storage',
				state: null,
			});
		});

		it('keeps a newer concurrent cache value instead of an older storage row', async () => {
			const [property] = makeProperties(1);
			storageService.queryStrict.mockImplementation(() => {
				service['valuesMap'].set(property.id, new PropertyValueState(42, '2026-08-15T12:00:00.000Z'));

				return Promise.resolve([{ propertyId: property.id, numberValue: 10, time: '2026-08-15T11:00:00.000Z' }]);
			});

			const result = await service.readLatestManyBounded([property]);

			expect(result.items[0]).toMatchObject({ status: 'available', source: 'cache', state: { value: 42 } });
			expect(service['valuesMap'].get(property.id)?.value).toBe(42);
		});

		it('uses a newer storage row and computes its numeric trend before caching', async () => {
			const [property] = makeProperties(1);
			storageService.queryStrict.mockImplementation(() => {
				service['valuesMap'].set(property.id, new PropertyValueState(5, '2026-08-15T10:00:00.000Z'));

				return Promise.resolve([
					{ propertyId: property.id, numberValue: 12, time: '2026-08-15T12:00:00.000Z' },
					{ propertyId: property.id, numberValue: 10, time: '2026-08-15T11:00:00.000Z' },
				]);
			});

			const result = await service.readLatestManyBounded([property]);

			expect(result.items[0]).toMatchObject({
				status: 'available',
				source: 'storage',
				state: { value: 12, trend: 'rising' },
			});
			expect(service['valuesMap'].get(property.id)).toMatchObject({ value: 12, trend: 'rising' });
		});

		it('refreshes a completed chunk when a later chunk observes a newer cache write', async () => {
			const properties = makeProperties(51);
			storageService.queryStrict.mockResolvedValueOnce([]).mockImplementationOnce(() => {
				service['valuesMap'].set(properties[0].id, new PropertyValueState(99, '2026-08-15T12:00:00.000Z'));

				return Promise.resolve([]);
			});

			const result = await service.readLatestManyBounded(properties);

			expect(storageService.queryStrict).toHaveBeenCalledTimes(2);
			expect(result.items[0]).toMatchObject({ status: 'available', source: 'cache', state: { value: 99 } });
			expect(result).toMatchObject({
				availableCount: 1,
				missingCount: 50,
				cacheCount: 1,
				storageCount: 50,
			});
		});

		it('deduplicates projected source keys and preserves logical property order', async () => {
			const registry = module.get<PropertyValueSourceRegistryService>(PropertyValueSourceRegistryService);
			registry.register({
				getType: () => 'virtual',
				resolve: (property) => (property.type === 'virtual' ? 'source-property' : null),
			});
			const properties = [
				{ id: 'projection-a', type: 'virtual', dataType: DataTypeType.INT },
				{ id: 'projection-b', type: 'virtual', dataType: DataTypeType.INT },
			] as ChannelPropertyEntity[];
			storageService.queryStrict.mockResolvedValue([
				{ propertyId: 'source-property', numberValue: 7, time: '2026-08-15T12:00:00.000Z' },
			]);

			const result = await service.readLatestManyBounded(properties);

			expect(storageService.queryStrict).toHaveBeenCalledTimes(1);
			expect(storageService.queryStrict).toHaveBeenCalledWith(
				expect.stringContaining("propertyId = 'source-property'"),
				expect.objectContaining({ signal: expect.any(AbortSignal) }),
			);
			expect((storageService.queryStrict.mock.calls[0][0].match(/propertyId =/g) ?? []).length).toBe(1);
			expect(result.items.map((item) => [item.propertyId, item.sourcePropertyId, item.state?.value])).toEqual([
				['projection-a', 'source-property', 7],
				['projection-b', 'source-property', 7],
			]);
		});

		it('accepts exactly 500 properties and reads distinct sources in sequential chunks of at most 50', async () => {
			const properties = makeProperties(500);
			storageService.queryStrict.mockResolvedValue([]);

			const result = await service.readLatestManyBounded(properties);

			expect(result.requestedCount).toBe(500);
			expect(storageService.queryStrict).toHaveBeenCalledTimes(10);
			for (const [query] of storageService.queryStrict.mock.calls) {
				expect((query.match(/propertyId =/g) ?? []).length).toBe(50);
			}
		});

		it('rejects 501 properties before consulting storage', async () => {
			await expect(service.readLatestManyBounded(makeProperties(501))).rejects.toThrow(
				'At most 500 property values may be read at once',
			);
			expect(storageService.isConnected).not.toHaveBeenCalled();
			expect(storageService.queryStrict).not.toHaveBeenCalled();
		});

		it('retains completed chunks and marks the remainder when a later storage chunk fails', async () => {
			const properties = makeProperties(51);
			storageService.queryStrict
				.mockResolvedValueOnce(properties.slice(0, 50).map((property) => ({ propertyId: property.id, numberValue: 1 })))
				.mockRejectedValueOnce(new Error('storage failed'));

			const result = await service.readLatestManyBounded(properties);

			expect(result).toMatchObject({
				availableCount: 50,
				unknownCount: 1,
				storageStatus: 'failed',
				storageCount: 50,
				unprocessedCount: 1,
				complete: false,
			});
			expect(result.items[50].status).toBe('unprocessed');
		});

		it('retains completed chunks and stops scheduling after a later chunk times out', async () => {
			jest.useFakeTimers();
			jest.setSystemTime(new Date('2026-08-15T12:00:00.000Z'));
			try {
				const properties = makeProperties(101);
				storageService.queryStrict
					.mockResolvedValueOnce(
						properties.slice(0, 50).map((property) => ({ propertyId: property.id, numberValue: 1 })),
					)
					.mockImplementationOnce(waitForAbort);
				const read = service.readLatestManyBounded(properties);

				await jest.advanceTimersByTimeAsync(750);

				await expect(read).resolves.toMatchObject({
					availableCount: 50,
					unknownCount: 51,
					storageStatus: 'timed_out',
					storageCount: 50,
					unprocessedCount: 51,
					complete: false,
				});
				expect(storageService.queryStrict).toHaveBeenCalledTimes(2);
			} finally {
				jest.useRealTimers();
			}
		});

		it('enforces the hard 750 ms ceiling even when a caller supplies a later deadline', async () => {
			jest.useFakeTimers();
			jest.setSystemTime(new Date('2026-08-15T12:00:00.000Z'));
			try {
				const [property] = makeProperties(1);
				let receivedSignal: AbortSignal | undefined;
				storageService.queryStrict.mockImplementation((query, options) => {
					receivedSignal = options?.signal;

					return waitForAbort(query, options);
				});
				const read = service.readLatestManyBounded([property], {
					deadlineAt: new Date('2026-08-15T13:00:00.000Z'),
				});

				await jest.advanceTimersByTimeAsync(750);

				await expect(read).resolves.toMatchObject({
					storageStatus: 'timed_out',
					availableCount: 0,
					unprocessedCount: 1,
					complete: false,
				});
				expect(storageService.queryStrict).toHaveBeenCalledTimes(1);
				expect(receivedSignal?.aborted).toBe(true);
			} finally {
				jest.useRealTimers();
			}
		});
	});

	describe('delete', () => {
		it('should delete property data from storage and cache', async () => {
			const property: ChannelPropertyEntity = {
				id: 'test-property-id',
			} as ChannelPropertyEntity;

			await service.delete(property);

			expect(storageService.query).toHaveBeenCalledWith(
				"DELETE FROM property_value WHERE propertyId = 'test-property-id'",
			);
		});

		it('strictly deletes only measurements written since a rollback snapshot and clears caches', async () => {
			const property = { id: 'test-property-id' } as ChannelPropertyEntity;
			const since = new Date('2026-08-12T20:00:00.000Z');
			service['valuesMap'].set(property.id, new PropertyValueState(42));
			service['recentValuesMap'].set(property.id, [40, 42]);

			await service.deleteSinceStrict(property, since);

			expect(storageService.queryStrict).toHaveBeenCalledWith(
				"DELETE FROM property_value WHERE propertyId = 'test-property-id' AND time >= '2026-08-12T20:00:00.001Z'",
			);
			expect(service['valuesMap'].has(property.id)).toBe(false);
			expect(service['recentValuesMap'].has(property.id)).toBe(false);
		});
	});

	describe('validation', () => {
		it('should reject enum value not in allowed list', async () => {
			const property: ChannelPropertyEntity = {
				id: 'test-enum-property',
				dataType: DataTypeType.ENUM,
				format: ['on', 'off', 'auto'],
			} as ChannelPropertyEntity;

			const result = await service.write(property, 'invalid');

			expect(result).toBe(false);
			expect(storageService.writePoints).not.toHaveBeenCalled();
		});

		it('should accept enum value in allowed list', async () => {
			const property: ChannelPropertyEntity = {
				id: 'test-enum-property',
				dataType: DataTypeType.ENUM,
				format: ['on', 'off', 'auto'],
			} as ChannelPropertyEntity;

			const result = await service.write(property, 'on');

			expect(result).toBe(true);
			expect(storageService.writePoints).toHaveBeenCalled();
		});

		it('should reject numeric value below minimum', async () => {
			const property: ChannelPropertyEntity = {
				id: 'test-numeric-property',
				dataType: DataTypeType.INT,
				format: [0, 100],
			} as ChannelPropertyEntity;

			const result = await service.write(property, -5);

			expect(result).toBe(false);
			expect(storageService.writePoints).not.toHaveBeenCalled();
		});

		it('should reject numeric value above maximum', async () => {
			const property: ChannelPropertyEntity = {
				id: 'test-numeric-property',
				dataType: DataTypeType.INT,
				format: [0, 100],
			} as ChannelPropertyEntity;

			const result = await service.write(property, 150);

			expect(result).toBe(false);
			expect(storageService.writePoints).not.toHaveBeenCalled();
		});

		it('should accept numeric value within range', async () => {
			const property: ChannelPropertyEntity = {
				id: 'test-numeric-property',
				dataType: DataTypeType.INT,
				format: [0, 100],
			} as ChannelPropertyEntity;

			const result = await service.write(property, 50);

			expect(result).toBe(true);
			expect(storageService.writePoints).toHaveBeenCalled();
		});

		it('should accept any value when format is null', async () => {
			const property: ChannelPropertyEntity = {
				id: 'test-no-format-property',
				dataType: DataTypeType.STRING,
				format: null,
			} as ChannelPropertyEntity;

			const result = await service.write(property, 'any-value');

			expect(result).toBe(true);
			expect(storageService.writePoints).toHaveBeenCalled();
		});

		it('should accept boundary values for numeric range', async () => {
			const property: ChannelPropertyEntity = {
				id: 'test-boundary-property',
				dataType: DataTypeType.FLOAT,
				format: [0, 100],
			} as ChannelPropertyEntity;

			// Test min boundary
			const resultMin = await service.write(property, 0);
			expect(resultMin).toBe(true);

			// Clear cache for next test
			service['valuesMap'].clear();

			// Test max boundary
			const resultMax = await service.write(property, 100);
			expect(resultMax).toBe(true);
		});

		it('should validate with only minimum defined [min, null]', async () => {
			const property: ChannelPropertyEntity = {
				id: 'test-min-only-property',
				dataType: DataTypeType.INT,
				format: [0, null] as unknown as number[],
			} as ChannelPropertyEntity;

			// Should reject below min
			const resultBelow = await service.write(property, -5);
			expect(resultBelow).toBe(false);

			// Should accept at min
			const resultAtMin = await service.write(property, 0);
			expect(resultAtMin).toBe(true);

			// Clear cache
			service['valuesMap'].clear();

			// Should accept above min (no max constraint)
			const resultAbove = await service.write(property, 999999);
			expect(resultAbove).toBe(true);
		});

		it('should validate with only maximum defined [null, max]', async () => {
			const property: ChannelPropertyEntity = {
				id: 'test-max-only-property',
				dataType: DataTypeType.INT,
				format: [null, 100] as unknown as number[],
			} as ChannelPropertyEntity;

			// Should accept below max (no min constraint)
			const resultBelow = await service.write(property, -999999);
			expect(resultBelow).toBe(true);

			// Clear cache
			service['valuesMap'].clear();

			// Should accept at max
			const resultAtMax = await service.write(property, 100);
			expect(resultAtMax).toBe(true);

			// Clear cache
			service['valuesMap'].clear();

			// Should reject above max
			const resultAbove = await service.write(property, 101);
			expect(resultAbove).toBe(false);
		});

		it('should validate with single element format [min]', async () => {
			const property: ChannelPropertyEntity = {
				id: 'test-single-element-property',
				dataType: DataTypeType.INT,
				format: [10],
			} as ChannelPropertyEntity;

			// Should reject below min
			const resultBelow = await service.write(property, 5);
			expect(resultBelow).toBe(false);

			// Should accept at min
			const resultAtMin = await service.write(property, 10);
			expect(resultAtMin).toBe(true);

			// Clear cache
			service['valuesMap'].clear();

			// Should accept above min (no max constraint)
			const resultAbove = await service.write(property, 1000);
			expect(resultAbove).toBe(true);
		});
	});

	describe('value source dereferencing', () => {
		const linked = (): ChannelPropertyEntity =>
			({
				id: 'virtual-prop',
				type: 'virtual',
				dataType: DataTypeType.FLOAT,
				format: null,
				invalid: null,
			}) as unknown as ChannelPropertyEntity;

		const source = (): ChannelPropertyEntity =>
			({
				id: 'source-prop',
				type: 'shelly-ng',
				dataType: DataTypeType.FLOAT,
				format: null,
				invalid: null,
			}) as unknown as ChannelPropertyEntity;

		beforeEach(() => {
			const registry = module.get<PropertyValueSourceRegistryService>(PropertyValueSourceRegistryService);

			registry.register({
				getType: () => 'virtual',
				resolve: (p) => (p.id === 'virtual-prop' ? 'source-prop' : null),
			});
		});

		// The mirror of the delete() guard covered further down, and the reason it has to exist: the
		// source's series is the *source device's* history, and a write pushed through a projection
		// would be persisted into it as a real measurement the hardware never reported.
		//
		// Asserted against what the source's series actually holds afterwards, not merely against the
		// return value: the failure mode is silent corruption of another device's data — its latest
		// value, its trend and everything derived from them — which a boolean says nothing about.
		it('refuses to write through a projected property, leaving the source series untouched', async () => {
			// A genuine reading from the source device, which is what its series legitimately holds.
			await service.write(source(), 21.5);

			storageService.writePoints.mockClear();

			const written = await service.write(linked(), 40);

			expect(written).toBe(false);
			expect(storageService.writePoints).not.toHaveBeenCalled();

			// Latest value and trend cache both still describe the source's own reading.
			const state = await service.readLatest(linked());

			expect(state?.value).toBe(21.5);
			expect(service['recentValuesMap'].get('source-prop')).toEqual([21.5]);
			expect(storageService.query).not.toHaveBeenCalled();
		});

		it('still writes its own series for a non-projected property of the same type', async () => {
			const owned = {
				id: 'owned-virtual-prop',
				type: 'virtual',
				dataType: DataTypeType.FLOAT,
				format: null,
				invalid: null,
			} as unknown as ChannelPropertyEntity;

			// The registered source resolves only `virtual-prop`, so this one falls back to its own id —
			// the owned / orphaned states, which do store a value of their own.
			await expect(service.write(owned, 12.5)).resolves.toBe(true);

			expect(storageService.writePoints).toHaveBeenCalledWith([
				expect.objectContaining({ tags: { propertyId: 'owned-virtual-prop' } }),
			]);
		});

		it('reads the value written by the source property', async () => {
			const sourceProperty = source();

			await service.write(sourceProperty, 21.5);

			const state = await service.readLatest(linked());

			expect(state?.value).toBe(21.5);
			// served from the shared cache, so storage is never queried
			expect(storageService.query).not.toHaveBeenCalled();
		});

		// The post-restart path, and the only one that actually proves readLatest() dereferences.
		// Every other test in this block is served from the shared in-memory `valuesMap` before
		// storage is ever reached, so reverting readLatest()'s storage query from the resolved key back
		// to `property.id` would leave them all green while breaking the thing the design promises: a
		// linked property must see the source's *persisted* history once the process has restarted and
		// the cache is cold.
		it('queries the source key, not its own id, when the cache is cold', async () => {
			service['valuesMap'].clear();

			storageService.query.mockResolvedValue([{ numberValue: 21.5, time: '2026-07-31T12:00:00.000Z' }]);

			const state = await service.readLatest(linked());

			expect(state?.value).toBe(21.5);
			expect(storageService.query).toHaveBeenCalledTimes(1);
			expect(storageService.query).toHaveBeenCalledWith(expect.stringContaining("propertyId = 'source-prop'"));
			expect(storageService.query).not.toHaveBeenCalledWith(expect.stringContaining("propertyId = 'virtual-prop'"));
		});

		it('caches a cold storage read under the source key, so a sibling projection reuses it', async () => {
			service['valuesMap'].clear();

			storageService.query.mockResolvedValue([{ numberValue: 21.5, time: '2026-07-31T12:00:00.000Z' }]);

			await service.readLatest(linked());

			// A second projection of the same source — or the source itself — must hit the cache the
			// first read populated, rather than re-querying under a different key.
			const again = await service.readLatest(linked());

			expect(again?.value).toBe(21.5);
			expect(storageService.query).toHaveBeenCalledTimes(1);
		});

		it('does not delete the source series when a projected property is deleted', async () => {
			await service.delete(linked());

			expect(storageService.query).not.toHaveBeenCalled();
		});

		it('deletes its own series for a non-projected property', async () => {
			const own = {
				id: 'own-prop',
				type: 'shelly-ng',
				dataType: DataTypeType.FLOAT,
			} as unknown as ChannelPropertyEntity;

			await service.delete(own);

			expect(storageService.query).toHaveBeenCalledWith(
				expect.stringContaining("DELETE FROM property_value WHERE propertyId = 'own-prop'"),
			);
		});
	});

	describe('value source resolver failures', () => {
		const registerThrowingSource = (failure: unknown): void => {
			module.get<PropertyValueSourceRegistryService>(PropertyValueSourceRegistryService).register({
				getType: () => 'throwing-source',
				resolve: () => {
					throw failure;
				},
			});
		};
		const projected = (): ChannelPropertyEntity =>
			({
				id: 'projection-property',
				type: 'throwing-source',
				dataType: DataTypeType.FLOAT,
			}) as ChannelPropertyEntity;

		it('contains best-effort writes and never writes under the projection id', async () => {
			registerThrowingSource(new Error('resolver unavailable'));

			await expect(service.write(projected(), 42)).resolves.toBe(false);
			await expect(service.writeWithState(projected(), 43)).resolves.toEqual({ changed: false, state: null });
			await expect(service.writeLiveWithState(projected(), 44)).resolves.toEqual({ changed: false, state: null });
			expect(storageService.writePoints).not.toHaveBeenCalled();
			expect(storageService.enqueueWritePoint).not.toHaveBeenCalled();
		});

		it('contains best-effort reads and deletes without querying or deleting the projection id', async () => {
			registerThrowingSource(new Error('resolver unavailable'));

			await expect(service.readLatest(projected())).resolves.toBeNull();
			await expect(service.delete(projected())).resolves.toBeUndefined();
			const bounded = await service.readLatestManyBounded([projected()]);

			expect(bounded.items[0]).toMatchObject({
				status: 'unprocessed',
				source: null,
				sourcePropertyId: null,
			});
			expect(bounded.storageStatus).toBe('failed');
			expect(storageService.query).not.toHaveBeenCalled();
		});

		it('preserves resolver errors on strict operations', async () => {
			const failure = new Error('resolver unavailable');
			registerThrowingSource(failure);

			await expect(service.writeStrict(projected(), 42)).rejects.toBe(failure);
			await expect(service.readLatestStrict(projected())).rejects.toBe(failure);
			await expect(service.deleteSinceStrict(projected(), new Date())).rejects.toBe(failure);
		});

		it.each([null, undefined, 'resolver unavailable'])(
			'contains non-Error resolver throws (%p)',
			async (failure: unknown) => {
				registerThrowingSource(failure);

				await expect(service.write(projected(), 42)).resolves.toBe(false);
				await expect(service.readLatest(projected())).resolves.toBeNull();
				await expect(service.delete(projected())).resolves.toBeUndefined();
				const bounded = await service.readLatestManyBounded([projected()]);

				expect(bounded.items[0]).toMatchObject({ status: 'unprocessed', sourcePropertyId: null });
				await expect(service.writeStrict(projected(), 43)).rejects.toBe(failure);
				await expect(service.readLatestStrict(projected())).rejects.toBe(failure);
				expect(storageService.writePoints).not.toHaveBeenCalled();
				expect(storageService.enqueueWritePoint).not.toHaveBeenCalled();
				expect(storageService.query).not.toHaveBeenCalled();
				expect(storageService.queryStrict).not.toHaveBeenCalled();
			},
		);
	});
});
