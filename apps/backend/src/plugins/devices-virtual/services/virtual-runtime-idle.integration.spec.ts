import { AsyncLocalStorage } from 'node:async_hooks';
import { v4 as uuid } from 'uuid';

import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';

import { SqliteDataSource } from '../../../common/database/sqlite-data-source';
import {
	ChannelCategory,
	ConnectionState,
	DataTypeType,
	DeviceCategory,
	EventType,
	PermissionType,
	PropertyCategory,
} from '../../../modules/devices/devices.constants';
import { ChannelEntity, ChannelPropertyEntity, DeviceEntity } from '../../../modules/devices/entities/devices.entity';
import { DeviceConnectionStateService } from '../../../modules/devices/services/device-connection-state.service';
import { DeviceStructureLockService } from '../../../modules/devices/services/device-structure-lock.service';
import { PropertyMetadataService } from '../../../modules/devices/services/property-metadata.service';
import { PropertyProducerRegistryService } from '../../../modules/devices/services/property-producer.registry.service';
import { PropertyValueLockService } from '../../../modules/devices/services/property-value-lock.service';
import { PropertyValueSourceRegistryService } from '../../../modules/devices/services/property-value-source.registry.service';
import { PropertyValueService } from '../../../modules/devices/services/property-value.service';
import { ConfigureVirtualDewPointDto } from '../dto/dew-point-config.dto';
import { ConfigureVirtualAggregateDto, ConfigureVirtualLightGroupDto } from '../dto/producer-config.dto';
import { ConfigureVirtualTransformDto } from '../dto/transform-config.dto';
import {
	VirtualChannelEntity,
	VirtualChannelPropertyEntity,
	VirtualDeviceEntity,
	VirtualDeviceMode,
	VirtualValueOrigin,
} from '../entities/devices-virtual.entity';
import { VirtualAggregateOperator, VirtualLightGroupProfile } from '../entities/virtual-producer.entity';

import { VirtualAggregateRuntimeService } from './virtual-aggregate-runtime.service';
import { VirtualDependencyGraphService } from './virtual-dependency-graph.service';
import { VirtualDewPointConfigService } from './virtual-dew-point-config.service';
import { VirtualDewPointRuntimeService } from './virtual-dew-point-runtime.service';
import { DEW_POINT_FORMULA } from './virtual-dew-point.utils';
import { LIGHT_GROUP_COALESCE_MS, VirtualLightGroupStateService } from './virtual-light-group-state.service';
import { LIGHT_GROUP_MAXIMUM_AGE_MS } from './virtual-light-group.utils';
import { VirtualNumericTransformOperator } from './virtual-numeric-transform.utils';
import { VirtualProducerConfigService } from './virtual-producer-config.service';
import { VirtualProducerStateService } from './virtual-producer-state.service';
import { VIRTUAL_STRUCTURE_RELOAD_MS, VirtualStructureCache } from './virtual-structure-cache';
import { VirtualTransformConfigService } from './virtual-transform-config.service';
import { VirtualTransformResolver } from './virtual-transform-resolver';
import { VirtualTransformRuntimeService } from './virtual-transform-runtime.service';

jest.setTimeout(30_000);

const base = Date.parse('2026-10-13T10:00:00Z');

/** The cost of a virtual device while nothing changes, and what a value write of an unrelated device costs. */
describe('virtual runtimes with the structure in memory', () => {
	let database: SqliteDataSource;
	let events: EventEmitter2;
	let producers: PropertyProducerRegistryService;
	let values: PropertyValueService;
	let graph: VirtualDependencyGraphService;
	let metadata: PropertyMetadataService;
	let structure: DeviceStructureLockService;
	let state: VirtualProducerStateService;
	let statuses: Map<string, ConnectionState>;
	let connectivity: DeviceConnectionStateService;
	let queries: string[];
	const disposables: { onModuleDestroy(): void }[] = [];

	beforeEach(async () => {
		database = await new SqliteDataSource({
			type: 'sqlite',
			database: ':memory:',
			synchronize: true,
			entities: [__dirname + '/../../../**/*.entity.ts'],
		}).initialize();
		queries = [];
		database.subscribers.push({ beforeQuery: (event: { query: string }) => void queries.push(event.query) } as never);
		jest.useFakeTimers({ now: base, doNotFake: ['nextTick', 'setImmediate'] });
		events = new EventEmitter2();
		producers = new PropertyProducerRegistryService(events);
		values = new PropertyValueService(
			{
				isConnected: () => true,
				enqueueWritePoint: () => Promise.resolve(undefined),
				flushQueuedWrites: () => Promise.resolve(undefined),
				writePoints: () => Promise.resolve(undefined),
				query: () => Promise.resolve([]),
			} as never,
			new PropertyValueSourceRegistryService(),
			new PropertyValueLockService({} as never),
			producers,
			events,
		);
		graph = new VirtualDependencyGraphService(database);
		metadata = new PropertyMetadataService(database);
		structure = new DeviceStructureLockService();
		state = new VirtualProducerStateService(database, producers, graph, events);
		statuses = new Map();
		connectivity = {
			readLatest: ({ id }: DeviceEntity) => {
				const status = statuses.get(id) ?? ConnectionState.CONNECTED;
				return Promise.resolve({ status, online: status === ConnectionState.CONNECTED });
			},
		} as unknown as DeviceConnectionStateService;
		disposables.push(state, producers, metadata);
		await state.onModuleInit();
		await graph.onApplicationBootstrap();
	});

	afterEach(async () => {
		for (const disposable of disposables.splice(0).reverse()) disposable.onModuleDestroy();
		jest.restoreAllMocks();
		jest.useRealTimers();
		if (database?.isInitialized) await database.destroy();
	});

	const property = async (
		category: PropertyCategory,
		channelCategory: ChannelCategory,
		options: { mode?: VirtualDeviceMode; dataType?: DataTypeType; format?: number[]; device?: DeviceCategory } = {},
	): Promise<ChannelPropertyEntity> => {
		const deviceId = uuid(),
			channelId = uuid(),
			id = uuid();
		await database.manager.insert(options.mode ? VirtualDeviceEntity : DeviceEntity, {
			id: deviceId,
			name: 'Fixture',
			category: options.device ?? DeviceCategory.SENSOR,
			...(options.mode ? { mode: options.mode } : {}),
		} as never);
		await database.manager.insert(options.mode ? VirtualChannelEntity : ChannelEntity, {
			id: channelId,
			device: deviceId,
			name: 'Fixture',
			category: channelCategory,
		} as never);
		await database.manager.insert(options.mode ? VirtualChannelPropertyEntity : ChannelPropertyEntity, {
			id,
			channel: channelId,
			category,
			dataType: options.dataType ?? DataTypeType.FLOAT,
			permissions: [options.device ? PermissionType.READ_WRITE : PermissionType.READ_ONLY],
			...(options.format ? { format: options.format } : {}),
			...(options.mode ? { valueOrigin: VirtualValueOrigin.DERIVED, permissions: [PermissionType.READ_ONLY] } : {}),
		} as never);
		return database.manager.findOneOrFail(ChannelPropertyEntity, {
			where: { id },
			relations: ['channel', 'channel.device'],
		});
	};
	const temperature = (mode?: VirtualDeviceMode) =>
		property(PropertyCategory.TEMPERATURE, ChannelCategory.TEMPERATURE, { mode });
	const write = (target: ChannelPropertyEntity, value: number | boolean) =>
		values.writeSampleWithState(target, value, {
			sampledAt: new Date(),
			receivedAt: new Date(),
			provenance: 'live',
		});
	const channelOf = (target: ChannelPropertyEntity) => target.channel as ChannelEntity;
	const deviceOf = (target: ChannelPropertyEntity) => channelOf(target).device as DeviceEntity;
	/** Lets every query and promise that is already on its way finish, without moving the clock. */
	const drain = async () => {
		for (let turn = 0; turn < 50; turn++) await new Promise((resolve) => setImmediate(resolve));
	};
	/** Joins the evaluations that already run. */
	let idle: () => Promise<unknown>;
	const tick = async (ms = 1_000) => {
		jest.advanceTimersByTime(ms);
		await drain();
		await idle();
	};

	describe('light group', () => {
		let runtime: VirtualLightGroupStateService;
		let members: ChannelPropertyEntity[];
		let output: ChannelPropertyEntity;
		let unrelated: ChannelPropertyEntity;
		let evaluations: jest.SpyInstance;

		beforeEach(async () => {
			const light = (mode?: VirtualDeviceMode) =>
				property(PropertyCategory.ON, ChannelCategory.LIGHT, {
					mode,
					dataType: DataTypeType.BOOL,
					device: DeviceCategory.LIGHTING,
				});
			members = [await light(), await light()];
			unrelated = await light();
			output = await light(VirtualDeviceMode.ACTUATOR_GROUP);
			await new VirtualProducerConfigService(database, structure, graph, events, state).configureLightGroup(
				channelOf(output).id,
				Object.assign(new ConfigureVirtualLightGroupDto(), {
					expectedRevision: 0,
					profile: VirtualLightGroupProfile.LIGHT,
					members: members.map((member) => ({
						sourceChannelId: channelOf(member).id,
						bindings: [{ outputPropertyId: output.id, sourcePropertyId: member.id }],
					})),
				}),
			);
			runtime = new VirtualLightGroupStateService(
				database,
				values,
				producers,
				{} as never,
				graph,
				events,
				structure,
				new ConfigService(),
				metadata,
				connectivity,
			);
			disposables.push(runtime);
			idle = () => Promise.resolve(runtime['running']);
			for (const event of [EventType.CHANNEL_PROPERTY_SAMPLE_ACCEPTED, EventType.DEVICE_CONNECTION_CHANGED])
				events.on(event, (payload) => runtime.changed(payload as never));
			await runtime.onModuleInit();
			await write(members[0], true);
			await write(members[1], true);
			await tick();
			expect(producers.read(output.id)).toMatchObject({ value: true, producer: { quality: 'good' } });
			evaluations = jest.spyOn(runtime as never, 'evaluateGroup');
			queries.length = 0;
		});

		it('evaluates a burst of member samples once, without a query or a structure lock', async () => {
			const locks = [jest.spyOn(structure, 'runShared'), jest.spyOn(structure, 'runExclusive')];
			for (let index = 0; index < 20; index++) await write(members[index % 2], index % 2 === 0);
			expect(evaluations).not.toHaveBeenCalled();
			await tick(LIGHT_GROUP_COALESCE_MS);
			expect(evaluations).toHaveBeenCalledTimes(1);
			expect(runtime.getReportedState(channelOf(output).id)).toMatchObject({ onCount: 1, offCount: 1, mixed: true });
			expect(producers.read(output.id)).toMatchObject({ value: true, producer: { reasons: ['mixed'] } });
			expect(queries).toEqual([]);
			for (const lock of locks) expect(lock).not.toHaveBeenCalled();
		});

		it('evaluates nothing for the samples and connection changes of unrelated devices', async () => {
			for (let index = 0; index < 20; index++) await write(unrelated, index % 2 === 0);
			events.emit(EventType.DEVICE_CONNECTION_CHANGED, { device: { id: deviceOf(unrelated).id } });
			await tick(LIGHT_GROUP_COALESCE_MS * 2);
			expect(evaluations).not.toHaveBeenCalled();
			expect(queries).toEqual([]);
		});

		it('publishes and queries nothing on an idle tick, and still expires old member evidence', async () => {
			const published = jest.fn();
			events.on(EventType.CHANNEL_PROPERTY_VALUE_STATE_CHANGED, published);
			const revision = producers.version(runtime['leases'].get(output.id));
			for (let second = 0; second < 10; second++) await tick();
			expect(queries).toEqual([]);
			expect(published).not.toHaveBeenCalled();
			expect(producers.version(runtime['leases'].get(output.id))).toBe(revision);
			// No event tells that the evidence became too old: only the tick can see it.
			jest.setSystemTime(base + LIGHT_GROUP_MAXIMUM_AGE_MS + 1_000);
			await tick();
			expect(producers.read(output.id)?.value).toBeNull();
			expect(runtime.getReportedState(channelOf(output).id)?.unknownCount).toBe(2);
		});

		it('does not lose a member sample that arrives while an evaluation runs', async () => {
			let release: () => void;
			const gate = new Promise<void>((resolve) => (release = resolve));
			const publish = values.publishDerived.bind(values) as PropertyValueService['publishDerived'];
			const entered = jest.fn();
			jest.spyOn(values, 'publishDerived').mockImplementationOnce(async (...args) => {
				entered();
				await gate;
				return publish(...args);
			});
			await write(members[0], false);
			jest.advanceTimersByTime(LIGHT_GROUP_COALESCE_MS);
			await drain();
			expect(entered).toHaveBeenCalledTimes(1);
			await write(members[1], false);
			jest.advanceTimersByTime(LIGHT_GROUP_COALESCE_MS);
			release();
			await runtime['running'];
			await drain();
			await tick(LIGHT_GROUP_COALESCE_MS);
			expect(producers.read(output.id)).toMatchObject({ value: false, producer: { quality: 'good' } });
			expect(runtime.getReportedState(channelOf(output).id)).toMatchObject({ onCount: 0, offCount: 2 });
		});

		it('shows the new state only once its outputs are published', async () => {
			const seen: unknown[] = [];
			const publish = values.publishDerived.bind(values) as PropertyValueService['publishDerived'];
			jest.spyOn(values, 'publishDerived').mockImplementationOnce((...args) => {
				seen.push(runtime.getReportedState(channelOf(output).id)?.onCount);
				return publish(...args);
			});
			await write(members[0], false);
			await tick(LIGHT_GROUP_COALESCE_MS);
			expect(seen).toEqual([2]);
			expect(runtime.getReportedState(channelOf(output).id)).toMatchObject({ onCount: 1, offCount: 1 });
		});

		it('keeps the previous state while an output refuses the new one, and tries again', async () => {
			const refuse = jest.spyOn(values, 'publishDerived').mockResolvedValue({ changed: false, state: null });
			await write(members[0], false);
			await tick(LIGHT_GROUP_COALESCE_MS);
			expect(refuse).toHaveBeenCalledTimes(1);
			expect(runtime.getReportedState(channelOf(output).id)).toMatchObject({ onCount: 2 });
			refuse.mockRestore();
			await tick();
			expect(runtime.getReportedState(channelOf(output).id)).toMatchObject({ onCount: 1, offCount: 1 });
			expect(producers.read(output.id)).toMatchObject({ producer: { reasons: ['mixed'] } });
		});

		it('keeps a state whose structure changed during its publication to itself', async () => {
			const publish = values.publishDerived.bind(values) as PropertyValueService['publishDerived'];
			const during: unknown[] = [];
			jest.spyOn(values, 'publishDerived').mockImplementationOnce(async (...args) => {
				await database.manager.update(DeviceEntity, deviceOf(members[1]).id, { enabled: false });
				const result = await publish(...args);
				during.push(result.accepted, runtime.getReportedState(channelOf(output).id)?.onCount);
				return result;
			});
			await write(members[0], false);
			await tick(LIGHT_GROUP_COALESCE_MS);
			expect(during).toEqual([undefined, 2]);
			await tick();
			expect(runtime.getReportedState(channelOf(output).id)).toMatchObject({ offCount: 1, unknownCount: 1 });
		});

		it('starts the evaluation outside the lease of the value write', async () => {
			const lease = new AsyncLocalStorage<string>();
			const seen: (string | undefined)[] = [];
			const evaluate = runtime['evaluateGroup'].bind(runtime) as (...args: unknown[]) => Promise<void>;
			evaluations.mockImplementation((...args: unknown[]) => {
				seen.push(lease.getStore());
				return evaluate(...args);
			});
			await lease.run('value write', () => structure.runShared(() => write(members[0], false)));
			// The write is over and an exclusive writer gets in before the evaluation has even started.
			await structure.runExclusive(() => Promise.resolve());
			expect(seen).toEqual([]);
			await tick(LIGHT_GROUP_COALESCE_MS);
			expect(seen).toEqual([undefined]);
		});

		it('reads the structure again after it changed, and after the reload time at the latest', async () => {
			await database.manager.update(DeviceEntity, deviceOf(members[0]).id, { enabled: false });
			queries.length = 0;
			await tick();
			expect(queries.length).toBeGreaterThan(0);
			expect(runtime.getReportedState(channelOf(output).id)).toMatchObject({ unknownCount: 1 });
			queries.length = 0;
			await tick();
			expect(queries).toEqual([]);
			jest.setSystemTime(Date.now() + VIRTUAL_STRUCTURE_RELOAD_MS);
			await tick();
			expect(queries.length).toBeGreaterThan(0);
		});

		it('sees a member that went offline', async () => {
			const device = deviceOf(members[0]);
			statuses.set(device.id, ConnectionState.DISCONNECTED);
			events.emit(EventType.DEVICE_CONNECTION_CHANGED, { device });
			await tick(LIGHT_GROUP_COALESCE_MS);
			expect(runtime.getReportedState(channelOf(output).id)).toMatchObject({ unknownCount: 1 });
			expect(queries).toEqual([]);
		});
	});

	describe('measurements', () => {
		let sources: ChannelPropertyEntity[];
		let outputs: ChannelPropertyEntity[];
		let runtimes: { flush(): Promise<void> }[];
		let unrelated: ChannelPropertyEntity;

		beforeEach(async () => {
			unrelated = await temperature();
			const humidity = await property(PropertyCategory.HUMIDITY, ChannelCategory.HUMIDITY, {
				dataType: DataTypeType.UCHAR,
			});
			sources = [await temperature(), await temperature(), humidity];
			outputs = [
				await temperature(VirtualDeviceMode.SENSOR_AGGREGATE),
				await temperature(VirtualDeviceMode.SENSOR_TRANSFORM),
				await property(PropertyCategory.VALUE, ChannelCategory.ANALOG_INPUT, {
					mode: VirtualDeviceMode.SENSOR_TRANSFORM,
					format: [-45, 60],
				}),
			];
			const config = new ConfigService();
			const aggregate = new VirtualAggregateRuntimeService(
				database,
				producers,
				values,
				connectivity,
				graph,
				events,
				config,
				metadata,
			);
			const resolver = new VirtualTransformResolver();
			const transform = new VirtualTransformRuntimeService(
				database,
				producers,
				values,
				connectivity,
				graph,
				events,
				config,
				resolver,
				metadata,
			);
			const dewPoint = new VirtualDewPointRuntimeService(
				database,
				producers,
				values,
				graph,
				connectivity,
				events,
				config,
				metadata,
			);
			runtimes = [aggregate, transform, dewPoint];
			idle = flush;
			disposables.push(aggregate, transform, dewPoint);
			await new VirtualProducerConfigService(database, structure, graph, events, state).configureAggregate(
				outputs[0].id,
				Object.assign(new ConfigureVirtualAggregateDto(), {
					expectedRevision: 0,
					operator: VirtualAggregateOperator.MEAN,
					minimumValidInputs: 2,
					maximumAgeSeconds: 10,
					inputs: sources.slice(0, 2).map((source) => ({ sourcePropertyId: source.id })),
				}),
			);
			await new VirtualTransformConfigService(database, structure, graph, events, state, transform, resolver).configure(
				outputs[1].id,
				Object.assign(new ConfigureVirtualTransformDto(), {
					expectedRevision: 0,
					schemaVersion: 1,
					source: { sourcePropertyId: sources[0].id },
					quantity: 'temperature',
					unit: '°C',
					maximumAgeSeconds: 10,
					policy: {
						operator: VirtualNumericTransformOperator.AFFINE,
						scale: 2,
						offset: 1,
						inputRange: { minimum: -100, maximum: 100 },
						outputRange: { minimum: -200, maximum: 200 },
					},
				}),
			);
			await new VirtualDewPointConfigService(database, structure, graph, dewPoint, events).configure(
				outputs[2].id,
				Object.assign(new ConfigureVirtualDewPointDto(), {
					schemaVersion: 1,
					formulaVersion: DEW_POINT_FORMULA,
					expectedRevision: 0,
					expectedGraphRevision: await graph.revision(),
					maximumAgeSeconds: 10,
					maximumSkewSeconds: 2,
					sources: [
						{ role: 'dry_bulb', sourcePropertyId: sources[0].id },
						{ role: 'relative_humidity', sourcePropertyId: sources[2].id },
					],
				}),
			);
			await graph.refreshQuarantine();
			for (const runtime of [aggregate, transform, dewPoint]) await runtime.onApplicationBootstrap();
			await report();
			await tick();
			queries.length = 0;
		});
		const report = async () => {
			for (const [index, source] of sources.entries()) {
				await write(source, [20, 22, 50][index]);
				await flush();
			}
		};
		const flush = async () => {
			for (const runtime of runtimes) await runtime.flush();
		};
		const qualities = () => outputs.map((output) => producers.read(output.id)?.producer.quality);

		it('queries and publishes nothing on an idle tick', async () => {
			expect(qualities()).toEqual(['good', 'good', 'good']);
			const published = jest.fn();
			events.on(EventType.CHANNEL_PROPERTY_VALUE_STATE_CHANGED, published);
			for (let second = 0; second < 5; second++) await tick();
			expect(queries).toEqual([]);
			expect(published).not.toHaveBeenCalled();
			expect(qualities()).toEqual(['good', 'good', 'good']);
		});

		it('evaluates a new sample from the structure in memory', async () => {
			await write(sources[0], 30);
			await flush();
			expect(producers.read(outputs[0].id)?.value).toBe(26);
			expect(producers.read(outputs[1].id)?.value).toBe(61);
			expect(queries).toEqual([]);
		});

		it.each([0, 1, 2])('does not publish output %i from a source whose structure changed meanwhile', async (index) => {
			const publish = values.publishDerived.bind(values) as PropertyValueService['publishDerived'];
			const accepted: unknown[] = [];
			jest.spyOn(values, 'publishDerived').mockImplementation(async (...args) => {
				if (args[0].id !== outputs[index].id) return publish(...args);
				if (!accepted.length) await database.manager.update(DeviceEntity, deviceOf(sources[0]).id, { enabled: false });
				const result = await publish(...args);
				accepted.push(result.accepted);
				return result;
			});
			await write(sources[0], 21);
			await flush();
			expect(accepted[0]).toBeUndefined();
			await tick();
			expect(qualities()[index]).toBe('unavailable');
		});

		it.each([0, 1, 2])(
			'does not publish output %i when its configuration was read before the change',
			async (index) => {
				const structures = (runtimes[index] as unknown as { structures: VirtualStructureCache }).structures;
				const read = structures.read.bind(structures) as VirtualStructureCache['read'];
				let changed = false;
				jest.spyOn(structures, 'read').mockImplementation(async (key, load) => {
					if (!changed && key.startsWith('output:')) {
						changed = true;
						await database.manager.update(DeviceEntity, deviceOf(unrelated).id, { name: 'Renamed' });
					}
					return read(key, load);
				});
				const publish = values.publishDerived.bind(values) as PropertyValueService['publishDerived'];
				const accepted: unknown[] = [];
				jest.spyOn(values, 'publishDerived').mockImplementation(async (...args) => {
					const result = await publish(...args);
					if (args[0].id === outputs[index].id) accepted.push(result.accepted);
					return result;
				});
				await write(sources[0], 21);
				await flush();
				expect(changed).toBe(true);
				expect(accepted[0]).toBeUndefined();
				await tick();
				expect(accepted.at(-1)).toBe(true);
				expect(qualities()[index]).toBe('good');
			},
		);

		it('withdraws the outputs when their inputs expire, and publishes again with fresh ones', async () => {
			for (let second = 0; second < 11; second++) await tick();
			expect(qualities()).toEqual(['unavailable', 'unavailable', 'unavailable']);
			await report();
			expect(qualities()).toEqual(['good', 'good', 'good']);
			expect(queries).toEqual([]);
		});

		it('notices a source that went offline without an event', async () => {
			statuses.set(deviceOf(sources[0]).id, ConnectionState.DISCONNECTED);
			await tick();
			expect(qualities()).toEqual(['unavailable', 'unavailable', 'unavailable']);
			statuses.clear();
			await tick();
			expect(qualities().slice(0, 2)).toEqual(['good', 'good']);
		});

		it('reads a changed structure again', async () => {
			await database.manager.update(DeviceEntity, deviceOf(sources[0]).id, { enabled: false });
			await tick();
			expect(qualities()).toEqual(['unavailable', 'unavailable', 'unavailable']);
			queries.length = 0;
			await tick();
			expect(queries).toEqual([]);
		});
	});
});
