import { Characteristic, Service } from '@homebridge/hap-nodejs';
import { EventEmitter2 } from '@nestjs/event-emitter';

import { HomeKitEventListener } from '../../../plugins/devices-homekit/listeners/homekit-event.listener';
import {
	CharacteristicBinding,
	HomeKitMapperContext,
} from '../../../plugins/devices-homekit/mappers/homekit-mapper.interface';
import { LightbulbMapper } from '../../../plugins/devices-homekit/mappers/lightbulb.mapper';
import { HomeKitMapperRegistryService } from '../../../plugins/devices-homekit/services/homekit-mapper-registry.service';
import { VirtualProjectionListener } from '../../../plugins/devices-virtual/listeners/virtual-projection.listener';
import { VirtualPropertyIndexService } from '../../../plugins/devices-virtual/services/virtual-property-index.service';
import { DEVICES_WLED_TYPE } from '../../../plugins/devices-wled/devices-wled.constants';
import { WledState } from '../../../plugins/devices-wled/interfaces/wled.interface';
import { WledDeviceMapperService } from '../../../plugins/devices-wled/services/device-mapper.service';
import {
	ChannelCategory,
	DataTypeType,
	DeviceCategory,
	EventType,
	PermissionType,
	PropertyCategory,
} from '../devices.constants';
import { UpdateChannelPropertyDto } from '../dto/update-channel-property.dto';
import { ChannelEntity, ChannelPropertyEntity, DeviceEntity } from '../entities/devices.entity';
import { IDevicePlatform, IDevicePropertyData } from '../platforms/device.platform';

import { ChannelsPropertiesTypeMapperService } from './channels.properties-type-mapper.service';
import { ChannelsPropertiesService } from './channels.properties.service';
import { ChannelsService } from './channels.service';
import { CommandLatencyTraceCollectorService } from './command-latency-trace-collector.service';
import { CompositePropertyCommandRegistryService } from './composite-property-command.registry.service';
import { DeviceStructureLockService } from './device-structure-lock.service';
import { DevicesService } from './devices.service';
import { PlatformRegistryService } from './platform.registry.service';
import { PropertyCommandDispatchService } from './property-command-dispatch.service';
import { PropertyCommandWindowService } from './property-command-window.service';
import { PropertyMetadataService } from './property-metadata.service';
import { PropertyStateCoordinatorService } from './property-state-coordinator.service';
import { PropertyValueSourceRegistryService } from './property-value-source.registry.service';
import { PropertyValueService } from './property-value.service';

class SourceProperty extends ChannelPropertyEntity {
	get type(): string {
		return 'convergence-source';
	}
}

class AliasProperty extends ChannelPropertyEntity {
	get type(): string {
		return 'convergence-alias';
	}
}

/**
 * Source-near integration coverage for #1032's automated portion.
 *
 * It owns the deterministic command -> provider report -> projection -> HomeKit path. Route,
 * authorization, PATCH, MCP, room, and scene coverage remains in their respective owning suites;
 * Raspberry Pi latency and client evidence remain the open hardware/release portion of #1032.
 */
describe('property command convergence integration', () => {
	let events: EventEmitter2;
	let source: SourceProperty;
	let aliasA: AliasProperty;
	let aliasB: AliasProperty;
	let channel: ChannelEntity;
	let device: DeviceEntity;
	let properties: Map<string, ChannelPropertyEntity>;
	let history: Array<string | number | boolean | null>;
	let writeWithState: jest.Mock;
	let windows: PropertyCommandWindowService;
	let channelsProperties: ChannelsPropertiesService;
	let commandDispatch: PropertyCommandDispatchService;
	let traceCollector: CommandLatencyTraceCollectorService;
	let platform: jest.Mocked<Pick<IDevicePlatform, 'processBatch'>>;

	const makeProperty = <T extends ChannelPropertyEntity>(PropertyClass: new () => T, id: string): T => {
		const property = new PropertyClass();
		property.id = id;
		property.category = PropertyCategory.ON;
		property.permissions = [PermissionType.READ_WRITE];
		property.dataType = DataTypeType.BOOL;
		property.identifier = null;
		property.name = id;
		property.unit = null;
		property.format = null;
		property.invalid = null;
		property.step = null;
		property.value = { value: false, lastUpdated: null, trend: null };
		property.channel = channel;

		return property;
	};

	const update = (property: ChannelPropertyEntity, value: boolean): IDevicePropertyData => ({
		device,
		channel,
		property,
		value,
	});

	beforeEach(() => {
		events = new EventEmitter2();
		device = new DeviceEntity();
		device.id = 'convergence-device';
		device.name = 'Convergence light';
		device.category = DeviceCategory.LIGHTING;
		channel = new ChannelEntity();
		channel.id = 'convergence-channel';
		channel.category = ChannelCategory.LIGHT;
		channel.device = device;
		source = makeProperty(SourceProperty, 'convergence-source');
		aliasA = makeProperty(AliasProperty, 'convergence-alias-a');
		aliasB = makeProperty(AliasProperty, 'convergence-alias-b');
		// The HomeKit mapper binds the virtual alias, while provider reports use its
		// canonical source. The second alias exercises fan-out projection.
		channel.properties = [aliasA];
		device.channels = [channel];
		properties = new Map([
			[source.id, source],
			[aliasA.id, aliasA],
			[aliasB.id, aliasB],
		]);
		history = [];
		windows = new PropertyCommandWindowService();
		traceCollector = new CommandLatencyTraceCollectorService({
			runId: 'integration-run',
			sourcePropertyId: source.id,
			projectionPropertyId: aliasA.id,
		});

		const valueSources = new PropertyValueSourceRegistryService();
		valueSources.register({
			getType: () => 'convergence-alias',
			resolve: () => source.id,
		});
		interface PropertyQuery {
			innerJoinAndSelect: () => PropertyQuery;
			where: (_query: string, values: { id: string }) => PropertyQuery;
			callListeners: () => PropertyQuery;
			getOne: () => Promise<ChannelPropertyEntity | null>;
		}
		const queryBuilder = (): PropertyQuery => {
			let id = '';
			const query: PropertyQuery = {
				innerJoinAndSelect: () => query,
				where: (_query, values) => {
					id = values.id;
					return query;
				},
				callListeners: () => query,
				getOne: () => Promise.resolve(properties.get(id) ?? null),
			};

			return query;
		};
		const repository = { createQueryBuilder: jest.fn(queryBuilder) };
		const mapper = {
			getMapping: jest.fn(() => ({
				type: 'convergence-source',
				class: SourceProperty,
				createDto: class {},
				updateDto: UpdateChannelPropertyDto,
			})),
		};
		writeWithState = jest.fn((property: ChannelPropertyEntity, value: boolean) => {
			const previous = property.value?.value ?? null;
			const changed = previous !== value;
			const state = { value, lastUpdated: new Date().toISOString(), trend: null };
			property.value = state;
			if (changed) {
				history.push(value);
			}
			return { changed, state };
		});
		const propertyValueService = {
			readLatest: (property: ChannelPropertyEntity) => Promise.resolve(properties.get(property.id)?.value ?? null),
			writeWithState,
			writeLiveWithState: jest.fn(writeWithState),
			writeSampleWithState: jest.fn(writeWithState),
			isSampleAdmissible: () => true,
			flushHistory: jest.fn().mockResolvedValue(undefined),
		};
		const structureLocks = new DeviceStructureLockService();
		const propertyState = new PropertyStateCoordinatorService();

		channelsProperties = new ChannelsPropertiesService(
			repository as never,
			mapper as unknown as ChannelsPropertiesTypeMapperService,
			propertyValueService as unknown as PropertyValueService,
			valueSources,
			structureLocks,
			propertyState,
			windows,
			{ manager: {}, getRepository: jest.fn() } as never,
			events,
			traceCollector,
		);
		jest.spyOn(channelsProperties, 'findOne').mockImplementation((id) => Promise.resolve(properties.get(id) ?? null));

		platform = { processBatch: jest.fn().mockResolvedValue(true) };
		commandDispatch = new PropertyCommandDispatchService(
			{ findOne: (id: string) => Promise.resolve(properties.get(id) ?? null) } as unknown as PropertyMetadataService,
			propertyValueService as unknown as PropertyValueService,
			{
				findOne: jest.fn((id: string) => Promise.resolve(id === channel.id ? channel : null)),
			} as unknown as ChannelsService,
			{
				findOne: jest.fn((id: string) => Promise.resolve(id === device.id ? device : null)),
			} as unknown as DevicesService,
			{
				get: jest.fn(() => platform),
				usesAuthoritativePropertyReadback: jest.fn(() => false),
			} as unknown as PlatformRegistryService,
			valueSources,
			structureLocks,
			propertyState,
			windows,
			traceCollector,
		);

		const projection = new VirtualProjectionListener(
			{
				findBySourceProperty: jest.fn((id: string) => (id === source.id ? [aliasA, aliasB] : [])),
			} as unknown as VirtualPropertyIndexService,
			events,
		);
		events.on(EventType.CHANNEL_PROPERTY_VALUE_SET, (property: ChannelPropertyEntity) =>
			projection.handlePropertyValueSet(property),
		);
	});

	afterEach(() => {
		jest.useRealTimers();
	});

	it('holds a delayed source report until confirmation and projects only the confirmed value to a bound HomeKit alias', async () => {
		let releaseHomeKitDispatch: () => void = () => undefined;
		let resolveCommandDispatch: () => void = () => undefined;
		const commandDispatched = new Promise<void>((resolve) => {
			resolveCommandDispatch = resolve;
		});
		const bindings: CharacteristicBinding[] = [];
		const homeKitDispatcher = {
			dispatch: jest.fn(async (propertyId: string, value: unknown) => {
				expect(propertyId).toBe(aliasA.id);
				await commandDispatch.dispatchBatch([update(aliasA, Boolean(value))]);
				resolveCommandDispatch();
				await new Promise<void>((resolve) => {
					releaseHomeKitDispatch = resolve;
				});
			}),
		};
		const context: HomeKitMapperContext = {
			commandDispatcher: homeKitDispatcher as never,
			registerBinding: (binding) => bindings.push(binding),
			registerPropertyListener: jest.fn(),
		};
		const accessory = new LightbulbMapper().buildAccessory(device, context);
		const characteristic = accessory?.getService(Service.Lightbulb)?.getCharacteristic(Characteristic.On);
		if (characteristic === undefined) {
			throw new Error('Lightbulb On characteristic was not built');
		}
		const updateValue = jest.spyOn(characteristic, 'updateValue');
		const homeKitListener = new HomeKitEventListener({
			notePropertyEvent: jest.fn(),
			getBindingsForProperty: jest.fn((id: string) => (id === aliasA.id ? bindings : [])),
			getListenersForProperty: jest.fn(() => []),
		} as unknown as HomeKitMapperRegistryService);
		events.on(EventType.CHANNEL_PROPERTY_VALUE_SET, (property: ChannelPropertyEntity) =>
			homeKitListener.handlePropertyValueSet(property),
		);
		const published: Array<{ id: string; value: unknown }> = [];
		events.on(EventType.CHANNEL_PROPERTY_VALUE_SET, (property: ChannelPropertyEntity) =>
			published.push({ id: property.id, value: property.value?.value }),
		);

		const set = characteristic.handleSetRequest(true);
		await commandDispatched;
		expect(await characteristic.handleGetRequest()).toBe(true);
		expect(platform.processBatch).toHaveBeenCalledWith([expect.objectContaining({ property: aliasA, value: true })]);

		await channelsProperties.update(source.id, { type: source.type, value: false });
		expect(history).toEqual([]);
		expect(published).toEqual([]);
		expect(writeWithState).not.toHaveBeenCalled();
		expect(updateValue).not.toHaveBeenCalledWith(false);
		const retainedAliasAValue = aliasA.value;
		const retainedAliasBValue = aliasB.value;

		await channelsProperties.update(source.id, { type: source.type, value: true });
		expect(history).toEqual([true]);
		expect(published).toEqual([
			{ id: aliasA.id, value: true },
			{ id: aliasB.id, value: true },
			{ id: source.id, value: true },
		]);
		// Projection events carry the confirmed state as detached snapshots. The index's retained
		// entities stay unchanged; downstream consumers observe the emitted snapshots above.
		expect(aliasA.value).toBe(retainedAliasAValue);
		expect(aliasB.value).toBe(retainedAliasBValue);
		expect(aliasA.value?.value).toBe(false);
		expect(aliasB.value?.value).toBe(false);
		expect(updateValue).not.toHaveBeenCalledWith(false);

		releaseHomeKitDispatch();
		await set;
		expect(await characteristic.handleGetRequest()).toBe(true);
	});

	it('publishes one unchanged same-value confirmation to the source and each virtual alias', async () => {
		const published: Array<{ id: string; value: unknown }> = [];
		events.on(EventType.CHANNEL_PROPERTY_VALUE_SET, (property: ChannelPropertyEntity) =>
			published.push({ id: property.id, value: property.value?.value }),
		);

		await commandDispatch.dispatchBatch([update(aliasA, false)]);
		await channelsProperties.update(source.id, { type: source.type, value: false });
		await channelsProperties.update(source.id, { type: source.type, value: false });

		expect(history).toEqual([]);
		expect(published).toEqual([
			{ id: aliasA.id, value: false },
			{ id: aliasB.id, value: false },
			{ id: source.id, value: false },
		]);
		expect(writeWithState).toHaveBeenCalledTimes(2);
		expect(windows.get(source.id)?.state).toBe('confirmed_grace');
	});

	const recover = () =>
		(
			channelsProperties as unknown as { recoverExpiredCommandWindows: () => Promise<void> }
		).recoverExpiredCommandWindows();

	it('stores and publishes a change that follows a confirmation at once and that nothing contradicts', async () => {
		jest.useFakeTimers();
		const published: unknown[] = [];
		events.on(EventType.CHANNEL_PROPERTY_VALUE_SET, (property: ChannelPropertyEntity) => {
			if (property.id === source.id) published.push(property.value?.value);
		});

		await commandDispatch.dispatchBatch([update(source, true)]);
		await channelsProperties.update(source.id, { type: source.type, value: true });
		// Somebody uses the wall switch within the grace period; a push-only device reports it once.
		await channelsProperties.update(source.id, { type: source.type, value: false });
		expect(published).toEqual([true]);

		jest.advanceTimersByTime(1_500);
		await recover();

		expect(published).toEqual([true, false]);
		expect(history).toEqual([true, false]);
	});

	it('does not put an older held value back over a newer report that is off the command step', async () => {
		jest.useFakeTimers();
		source.dataType = DataTypeType.FLOAT;
		source.step = 0.5;
		source.value = { value: 20, lastUpdated: null, trend: null };
		await commandDispatch.dispatchBatch([{ ...update(source, true), value: 22.5 }], { ttlMs: 3_000 });
		await channelsProperties.update(source.id, { type: source.type, value: 20 });
		await channelsProperties.update(source.id, { type: source.type, value: 22.3 });

		jest.advanceTimersByTime(3_000);
		await recover();

		expect(source.value?.value).toBe(22.3);
	});

	it('publishes a recovered value although storing it took longer than the recovery may wait', async () => {
		jest.useFakeTimers();
		const published: unknown[] = [];
		events.on(EventType.CHANNEL_PROPERTY_VALUE_SET, (property: ChannelPropertyEntity) => {
			if (property.id === source.id) published.push(property.value?.value);
		});
		await commandDispatch.dispatchBatch([update(source, true)], { ttlMs: 100 });
		await channelsProperties.update(source.id, { type: source.type, value: false });
		jest.advanceTimersByTime(100);
		const write = writeWithState.getMockImplementation() as (...args: unknown[]) => unknown;
		writeWithState.mockImplementationOnce((...args: unknown[]) => {
			jest.advanceTimersByTime(60_000);
			return write(...args);
		});

		await recover();

		expect(published).toEqual([false]);
	});

	it('reconciles one held direct-source report after expiry without replaying it through projections before recovery', async () => {
		jest.useFakeTimers();
		jest.setSystemTime(new Date('2026-09-09T12:00:00.000Z'));
		const published: string[] = [];
		events.on(EventType.CHANNEL_PROPERTY_VALUE_SET, (property: ChannelPropertyEntity) => published.push(property.id));

		await commandDispatch.dispatchBatch([update(source, true)], { ttlMs: 100 });
		await channelsProperties.update(source.id, { type: source.type, value: false });
		expect(history).toEqual([]);
		expect(published).toEqual([]);

		jest.advanceTimersByTime(100);
		await (
			channelsProperties as unknown as { recoverExpiredCommandWindows: () => Promise<void> }
		).recoverExpiredCommandWindows();

		expect(history).toEqual([]);
		expect(published).toEqual([aliasA.id, aliasB.id, source.id]);
		expect(windows.get(source.id)).toBeNull();
		expect(writeWithState).toHaveBeenCalledTimes(1);
	});

	it('recovers an evidence-less composite report without confirming its generation', async () => {
		jest.useFakeTimers();
		jest.setSystemTime(new Date('2026-09-09T12:00:00.000Z'));
		const confirmations = jest.fn();
		windows.observeConfirmation(confirmations);
		await commandDispatch.dispatchBatch([update(source, true)], { ttlMs: 100, requiresLiveEvidence: true });
		await channelsProperties.update(source.id, { type: source.type, value: true });
		expect(windows.get(source.id)?.state).toBe('pending');
		expect(windows.get(source.id)?.heldReceipt?.value).toBe(true);
		expect(writeWithState).not.toHaveBeenCalled();
		expect(history).toEqual([]);
		expect(confirmations).not.toHaveBeenCalled();

		jest.advanceTimersByTime(100);
		await (
			channelsProperties as unknown as { recoverExpiredCommandWindows: () => Promise<void> }
		).recoverExpiredCommandWindows();
		expect(windows.get(source.id)).toBeNull();
		expect(history).toEqual([true]);
		expect(source.value?.value).toBe(true);
		// Recovery uses ordinary storage writes, never the live/evidenced provider path.
		expect(writeWithState).toHaveBeenCalledTimes(1);
		expect(confirmations).not.toHaveBeenCalled();
		const values = (
			channelsProperties as unknown as {
				propertyValueService: { writeLiveWithState: jest.Mock; writeSampleWithState: jest.Mock };
			}
		).propertyValueService;
		expect(values.writeLiveWithState).not.toHaveBeenCalled();
		expect(values.writeSampleWithState).not.toHaveBeenCalled();
	});

	it('keeps one outer server invocation across the type-less value-only fallback', async () => {
		const mapper = (channelsProperties as unknown as { propertiesMapperService: { getMapping: jest.Mock } })
			.propertiesMapperService;
		mapper.getMapping.mockReturnValue({
			type: source.type,
			class: SourceProperty,
			createDto: class {},
			updateDto: UpdateChannelPropertyDto,
			beforeUpdate: jest.fn(),
		});
		const dataSource = (channelsProperties as unknown as { dataSource: { getRepository: jest.Mock } }).dataSource;
		dataSource.getRepository.mockReturnValue({ save: jest.fn().mockResolvedValue(source) });
		traceCollector.observeCommand({
			requestId: 'fallback-request',
			intentId: 'fallback-intent',
			properties: [{ property: aliasA.id, value: true }],
		});
		await commandDispatch.dispatchBatch([update(aliasA, true)], { intentId: 'fallback-intent' });

		await channelsProperties.update(source.id, { value: true } as UpdateChannelPropertyDto);

		const complete = traceCollector.getCaptures().filter((capture) => capture.status === 'complete');
		expect(complete).toHaveLength(1);
		expect(complete[0]?.records.filter((record) => record.stage === 'update-entry')).toHaveLength(1);
		expect(complete[0]?.records.filter((record) => record.stage === 'source-publication')).toHaveLength(1);
	});
	it('requires causal live provider evidence for composite windows while preserving ordinary convergence', async () => {
		await commandDispatch.dispatchBatch([update(source, true)], { requiresLiveEvidence: true });
		const window = windows.get(source.id);
		await channelsProperties.update(source.id, { type: source.type, value: true });
		expect(windows.get(source.id)?.state).toBe('pending');
		expect(source.value?.value).toBe(false);
		expect(history).toEqual([]);
		const now = new Date();
		await channelsProperties.update(
			source.id,
			{ type: source.type, value: true },
			{
				sampleEvidence: {
					sampledAt: now,
					receivedAt: now,
					observedAt: new Date(window.openedAt - 1),
					provenance: 'live',
				},
			},
		);
		expect(windows.get(source.id)?.state).toBe('pending');
		await channelsProperties.update(
			source.id,
			{ type: source.type, value: true },
			{ sampleEvidence: { sampledAt: now, receivedAt: now, observedAt: now, provenance: 'live' } },
		);
		expect(windows.get(source.id)?.state).toBe('confirmed_grace');
		expect(source.value?.value).toBe(true);
	});
	it('confirms a composite leaf through the production WLED mapper and causal core sample admission', async () => {
		device.enabled = true;
		Object.assign(device, { mac: 'aabbccddeeff' });
		channel.identifier = 'light';
		source.identifier = 'on';
		Object.defineProperty(source, 'type', { value: DEVICES_WLED_TYPE });
		jest
			.spyOn(channelsProperties, 'findOneBy')
			.mockImplementation((_field, value) => Promise.resolve(value === 'on' ? source : null));
		const mapper = new WledDeviceMapperService(
			{ findOneBy: () => Promise.resolve(device) } as never,
			{ findAll: () => Promise.resolve([channel]) } as never,
			channelsProperties,
			{} as never,
			{} as never,
			{} as never,
		);
		const registry = new CompositePropertyCommandRegistryService();
		registry.register({
			canHandle: (property) => property.id === aliasB.id,
			plan: () =>
				Promise.resolve({
					revision: 1,
					children: [{ memberId: 'wled', update: update(source, true) }],
					isCurrent: () => Promise.resolve(true),
				}),
		});
		Object.assign(commandDispatch, { composites: registry });
		Object.assign(platform, {
			prepareCompositeBatch: (targets: IDevicePropertyData[]) =>
				Promise.resolve({
					updates: targets,
					isCurrent: () => true,
					dispatch: (isAdmitted: () => boolean) =>
						isAdmitted() ? platform.processBatch(targets) : Promise.resolve(false),
				}),
		});
		platform.processBatch.mockImplementation(async () => {
			const now = new Date();
			await mapper.updateDeviceState('wled', { on: true, mainSegment: 0, segments: [] } as WledState, {
				mac: 'aabbccddeeff',
				fullSnapshot: false,
				evidence: { sampledAt: now, receivedAt: now, observedAt: now, provenance: 'live', isCurrent: () => true },
			});
			return true;
		});
		const result = await commandDispatch.dispatchBatch([update(aliasB, true)], { ttlMs: 200 });
		expect(result.composite.status).toBe('confirmed');
		expect(result.composite.children[0]).toMatchObject({ memberId: 'wled', status: 'confirmed' });
		expect(history).toEqual([true]);
	});
});
