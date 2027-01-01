import { DataSource, QueryRunner } from 'typeorm';

import { TestingModule } from '@nestjs/testing';

import { buildDisplayHome, timestamp } from '../../../../test/fixtures/display-scope/home';
import { addDevices, createDisplayScopeFixture } from '../../../../test/fixtures/display-scope/sqlite';
import { ShellyV1DeviceEntity } from '../../../plugins/devices-shelly-v1/entities/devices-shelly-v1.entity';
import { DEVICES_VIRTUAL_PLUGIN_NAME } from '../../../plugins/devices-virtual/devices-virtual.constants';
import {
	VirtualChannelPropertyEntity,
	VirtualDeviceEntity,
	VirtualDeviceMode,
	VirtualValueOrigin,
} from '../../../plugins/devices-virtual/entities/devices-virtual.entity';
import {
	VirtualDewPointConfigEntity,
	VirtualDewPointSourceEntity,
} from '../../../plugins/devices-virtual/entities/virtual-dew-point.entity';
import {
	VirtualAggregateConfigEntity,
	VirtualAggregateInputEntity,
	VirtualGraphRevisionEntity,
	VirtualLightGroupBindingEntity,
	VirtualLightGroupConfigEntity,
	VirtualLightGroupMemberEntity,
} from '../../../plugins/devices-virtual/entities/virtual-producer.entity';
import {
	VirtualTransformConfigEntity,
	VirtualTransformSourceEntity,
} from '../../../plugins/devices-virtual/entities/virtual-transform.entity';
import { VirtualDependencyGraphService } from '../../../plugins/devices-virtual/services/virtual-dependency-graph.service';
import { DEW_POINT_FORMULA } from '../../../plugins/devices-virtual/services/virtual-dew-point.utils';
import { VirtualNumericTransformOperator } from '../../../plugins/devices-virtual/services/virtual-numeric-transform.utils';
import { VirtualValueSourceService } from '../../../plugins/devices-virtual/services/virtual-value-source.service';
import { VirtualTransformMetadataSubscriber } from '../../../plugins/devices-virtual/subscribers/virtual-transform-metadata.subscriber';
import { PagesDeviceDetailPlugin } from '../../../plugins/pages-device-detail/pages-device-detail.plugin';
import { SimulatorChannelEntity, SimulatorDeviceEntity } from '../../../plugins/simulator/entities/simulator.entity';
import { SIMULATOR_PLUGIN_NAME } from '../../../plugins/simulator/simulator.constants';
import { ZoneSpaceEntity } from '../../../plugins/spaces-home-control/entities/zone-space.entity';
import { AutomationEntity } from '../../automations/entities/automations.entity';
import { AutomationsService } from '../../automations/services/automations.service';
import { DataSourceEntity } from '../../dashboard/entities/dashboard.entity';
import { DataSourcesTypeMapperService } from '../../dashboard/services/data-source-type-mapper.service';
import { DisplayContentScopeService } from '../../dashboard/services/display-content-scope.service';
import { PagesTypeMapperService } from '../../dashboard/services/pages-type-mapper.service';
import { TilesTypeMapperService } from '../../dashboard/services/tiles-type-mapper.service';
import { SceneActionEntity, SceneEntity } from '../../scenes/entities/scenes.entity';
import { StorageService } from '../../storage/services/storage.service';
import {
	ChannelCategory,
	ConnectionState,
	DEVICES_MODULE_NAME,
	DeviceCategory,
	PermissionType,
	PropertyCategory,
} from '../devices.constants';
import { DeviceZoneEntity } from '../entities/device-zone.entity';
import {
	ChannelControlEntity,
	ChannelEntity,
	ChannelPropertyEntity,
	DeviceControlEntity,
	DeviceEntity,
} from '../entities/devices.entity';
import { PropertyValueState } from '../models/property-value-state.model';
import { ChannelPropertyEntitySubscriber } from '../subscribers/channel-property-entity.subscriber';
import { DeviceEntitySubscriber } from '../subscribers/device-entity.subscriber';
import * as propertyMetadata from '../utils/property-metadata.utils';

import { ChannelsControlsService } from './channels.controls.service';
import { DeviceConnectionStateService } from './device-connection-state.service';
import { DeviceValidationService, ValidationIssueSeverity, ValidationIssueType } from './device-validation.service';
import { DevicesControlsService } from './devices.controls.service';
import { DevicesService } from './devices.service';
import {
	DISPLAY_DEVICE_BATCH_ROW_LIMIT,
	DISPLAY_DEVICE_BATCH_SIZE,
	DisplayDevicesService,
} from './display-devices.service';
import { PropertyProducerRegistryService } from './property-producer.registry.service';
import { PropertyValueLockService } from './property-value-lock.service';
import { PropertyValueSourceRegistryService } from './property-value-source.registry.service';
import { PropertyValueService } from './property-value.service';

describe('Display devices with SQLite and the DDS-3 selection', () => {
	const home = buildDisplayHome();
	const [source, kitchen, hall, outdoor, bell, porch] = home.devices;
	const disabled = new Set<string>();
	let db: DataSource;
	let module: TestingModule;
	let transaction: QueryRunner;
	let service: DisplayDevicesService;
	let resolver: DisplayContentScopeService;
	let graph: VirtualDependencyGraphService;
	const producers = new PropertyProducerRegistryService();
	const sources = new PropertyValueSourceRegistryService();
	const query = jest.fn((sql: string) => {
		if (sql.includes('device_status'))
			return home.devices
				.filter(({ id }) => sql.includes(id))
				.map(({ id }) => ({ deviceId: id, online: true, status: ConnectionState.CONNECTED, time: timestamp }));
		return home.devices.flatMap(({ channels }) =>
			channels.flatMap(({ properties }) =>
				properties.flatMap((p) => {
					if (!sql.includes(p.id) || !('value' in p)) return [];
					const value = p.value.value;
					return [{ propertyId: p.id, time: timestamp, numberValue: Number(value), stringValue: String(value) }];
				}),
			),
		);
	});
	const storage = { isConnected: () => true, query, queryStrict: query } as unknown as StorageService;
	const values = new PropertyValueService(storage, sources, new PropertyValueLockService({} as never), producers);
	const connections = new DeviceConnectionStateService(storage);

	beforeAll(async () => {
		({ db, module } = await createDisplayScopeFixture(home, disabled, {
			entities: [
				AutomationEntity,
				SceneEntity,
				SceneActionEntity,
				DataSourceEntity,
				ShellyV1DeviceEntity,
				VirtualDewPointConfigEntity,
				VirtualDewPointSourceEntity,
				VirtualTransformConfigEntity,
				VirtualTransformSourceEntity,
				VirtualAggregateConfigEntity,
				VirtualAggregateInputEntity,
				VirtualGraphRevisionEntity,
				VirtualLightGroupBindingEntity,
				VirtualLightGroupConfigEntity,
				VirtualLightGroupMemberEntity,
			],
			providers: [
				AutomationsService,
				DisplayContentScopeService,
				PagesTypeMapperService,
				TilesTypeMapperService,
				DataSourcesTypeMapperService,
				PagesDeviceDetailPlugin,
				DisplayDevicesService,
				DeviceValidationService,
				DevicesService,
				{ provide: PropertyValueService, useValue: values },
				{ provide: DeviceConnectionStateService, useValue: connections },
				{ provide: PropertyValueSourceRegistryService, useValue: sources },
			],
		}));
		graph = new VirtualDependencyGraphService(db);
		sources.register(new VirtualValueSourceService(graph));
		new DeviceEntitySubscriber(connections, db);
		new ChannelPropertyEntitySubscriber(values, connections, db);
		new VirtualTransformMetadataSubscriber(db);
		service = module.get(DisplayDevicesService);
		resolver = module.get(DisplayContentScopeService);
	});

	beforeEach(async () => {
		transaction = db.createQueryRunner();
		await transaction.startTransaction();
		await graph.refreshQuarantine();
		query.mockClear();
	});

	afterEach(async () => {
		jest.restoreAllMocks();
		disabled.clear();
		if (transaction?.isTransactionActive) await transaction.rollbackTransaction();
		await transaction?.release();
	});

	afterAll(async () => {
		producers.onModuleDestroy();
		await module?.close();
		if (db?.isInitialized) await db.destroy();
	});

	it.each(['kitchen', 'hall'] as const)('hydrates only the %s selection in one batch', async (panel) => {
		const { deviceIds } = await resolver.resolve(home.displays[panel].id);
		const expected = home.devices.filter((device) => home.expected[panel].present.includes(device.id));
		expect(deviceIds).toEqual(expected.map(({ id }) => id));
		const sql = jest.spyOn(db.logger, 'logQuery');
		const readValues = jest.spyOn(values, 'readLatestManyStrict');
		const readStatuses = jest.spyOn(connections, 'readLatestManyStrict');
		const result = await service.read(deviceIds);
		expect(sql).toHaveBeenCalledTimes(4);
		expect(readStatuses).toHaveBeenCalledTimes(1);
		expect(readValues).toHaveBeenCalledTimes(1);
		expect(query.mock.calls.length).toBeLessThanOrEqual(2);
		expect(result.unavailableCount).toBe(0);
		expect(result.devices.map(({ id }) => id)).toEqual(deviceIds);
		expect(result.validation.devices.map(({ deviceId }) => deviceId)).toEqual(deviceIds);
		expect(result.validation.summary.totalDevices).toBe(deviceIds.length);
		for (const id of home.expected[panel].absent) expect(JSON.stringify(result)).not.toContain(id);
		for (const channel of source.channels) expect(JSON.stringify(result)).not.toContain(channel.properties[0].id);
		if (panel === 'kitchen') {
			expect(result.devices[0]).toMatchObject({ type: 'virtual', mode: 'projection' });
			expect(result.devices[0].channels[0].properties[0]).toMatchObject({
				valueOrigin: 'source',
				isLinked: true,
				permissions: ['rw'],
				value: { value: true, lastUpdated: timestamp },
			});
		}
		expect(result.devices.find(({ id }) => id === outdoor.id).channels[0].properties[0]).toMatchObject({
			unit: '°C',
			value: { value: 18.5, lastUpdated: timestamp },
		});
	});

	it('matches the repository graph, both control lists and validation for the same authorized IDs', async () => {
		const { deviceIds } = await resolver.resolve(home.displays.kitchen.id);
		const deviceControls = new DevicesControlsService(db.getRepository(DeviceControlEntity), db, null);
		const channelControls = new ChannelsControlsService(db.getRepository(ChannelControlEntity), db, null);
		const validator = module.get(DeviceValidationService);
		const zone = await db.getRepository(ZoneSpaceEntity).save({ name: 'Outdoor zone' });
		await db.getRepository(DeviceZoneEntity).insert({ deviceId: outdoor.id, zoneId: zone.id });
		await db.getRepository(ChannelEntity).update(outdoor.channels[1].id, { parentId: outdoor.channels[0].id });
		await db.getRepository(ChannelPropertyEntity).update(outdoor.channels[0].properties[0].id, {
			identifier: 'reading',
			name: 'Outdoor temperature',
			step: 0.1,
			format: [-20, 45],
			invalid: '-99',
		});
		const { devices, validation } = await service.read(deviceIds);
		const order = (a: { id: string }, b: { id: string }) => a.id.localeCompare(b.id);
		for (const [i, id] of deviceIds.entries()) {
			const device = await module.get(DevicesService).findOne(id);
			device.channels.sort(order);
			const controls = (await deviceControls.findAll(id)).sort(order);
			expect(devices[i]).toMatchObject({
				id,
				type: device.type,
				category: device.category,
				name: device.name,
				identifier: device.identifier,
				roomId: device.roomId,
				zoneIds: device.zoneIds.sort(),
				status: device.status,
				enabled: device.enabled,
			});
			expect(devices[i].controls).toEqual(controls.map((control) => ({ ...control, device: id })));
			expect(devices[i].channels).toHaveLength(device.channels.length);
			for (const [j, channel] of device.channels.entries()) {
				const actual = devices[i].channels[j];
				const controls = (await channelControls.findAll(channel.id)).sort(order);
				expect(actual).toMatchObject({
					id: channel.id,
					type: channel.type,
					name: channel.name,
					category: channel.category,
					identifier: channel.identifier,
					parent: channel.parentId,
					device: id,
				});
				expect(actual.controls).toEqual(controls.map((control) => ({ ...control, channel: channel.id })));
				expect(actual.properties).toHaveLength(channel.properties.length);
				for (const [k, p] of channel.properties.sort(order).entries()) {
					expect(actual.properties[k]).toMatchObject({
						id: p.id,
						type: p.type,
						channel: channel.id,
						category: p.category,
						name: p.name,
						identifier: p.identifier,
						unit: p.unit,
						value: p.value,
						dataType: p.dataType,
						permissions: p.permissions,
						step: p.step,
						invalid: p.invalid,
						format: p.format,
					});
				}
			}
			expect(validation.devices[i]).toEqual(validator.validateDevice(device));
		}
	});

	it('rechecks hidden, disabled and removed devices after selection without disclosing stale IDs', async () => {
		const { deviceIds } = await resolver.resolve(home.displays.kitchen.id);
		const repository = db.getRepository(DeviceEntity);
		await repository.update(kitchen.id, { hidden: true });
		await repository.update(outdoor.id, { enabled: false });
		await repository.delete(porch.id);
		const result = await service.read([...deviceIds, source.id, source.id]);
		expect(result.unavailableCount).toBe(4);
		expect(result.devices.map(({ id }) => id)).toEqual([bell.id]);
		expect(result.validation.summary.totalDevices).toBe(1);
		for (const item of [source, kitchen, outdoor, porch]) {
			expect(JSON.stringify(result)).not.toContain(item.id);
			for (const channel of item.channels) expect(JSON.stringify(result)).not.toContain(channel.id);
		}
	});

	it('requires independent occurrence grants on a projected input and its active source', async () => {
		const projection = kitchen.channels[1].properties[0].id;
		const backing = source.channels[1].properties[0].id;
		const properties = db.getRepository(ChannelPropertyEntity);
		const observe = async () => {
			const watch = { readable: new Set<string>(), inputs: new Set<string>(), dependencies: new Set<string>() };
			await service.read([kitchen.id], watch);
			expect(watch.inputs.has(backing)).toBe(false);
			return { input: watch.inputs.has(projection), value: watch.readable.has(projection) };
		};
		expect(await observe()).toEqual({ input: true, value: true });
		await properties.update(projection, { permissions: [PermissionType.WRITE_ONLY] });
		expect(await observe()).toEqual({ input: false, value: false });
		await properties.update(projection, { permissions: [PermissionType.EVENT_ONLY] });
		expect(await observe()).toEqual({ input: true, value: false });
		await properties.update(backing, { permissions: [PermissionType.WRITE_ONLY] });
		expect(await observe()).toEqual({ input: false, value: false });
		await properties.update(backing, { permissions: [PermissionType.EVENT_ONLY] });
		expect(await observe()).toEqual({ input: true, value: false });
		await db.getRepository(DeviceEntity).update(source.id, { enabled: false });
		expect(await observe()).toEqual({ input: false, value: false });
	});

	it('omits disabled owners, orphaned values and hidden source references even with a warm cache', async () => {
		const linked = () => service.read([kitchen.id]);
		expect((await linked()).devices[0].channels[0].properties[0].value.value).toBe(true);
		await db.getRepository(DeviceEntity).update(source.id, { enabled: false });
		expect((await linked()).devices[0].channels[0].properties[0].value).toBeNull();
		await db.getRepository(DeviceEntity).update(source.id, { enabled: true });
		await db
			.getRepository(ChannelPropertyEntity)
			.update(source.channels[0].properties[0].id, { permissions: [PermissionType.WRITE_ONLY] });
		expect((await linked()).devices[0].channels[0].properties[0].value).toBeNull();
		await db.getRepository(DeviceEntity).delete(source.id);
		await graph.refreshQuarantine();
		const result = await linked();
		expect(result.devices[0].channels[0].properties[0]).toMatchObject({ isLinked: false, value: null });
		disabled.add(DEVICES_VIRTUAL_PLUGIN_NAME);
		expect(await linked()).toMatchObject({ devices: [], validation: { devices: [] }, unavailableCount: 1 });
		disabled.add(DEVICES_MODULE_NAME);
		expect((await service.read([hall.id])).devices).toEqual([]);
	});

	it('counts only active integrations toward the Master limit, including devices after a full inactive page', async () => {
		const inactive = Array.from({ length: 501 }, (_, i) => ({
			id: '00000000-0000-4000-8000-' + String(i).padStart(12, '0'),
			name: 'Inactive ' + i,
		}));
		for (let i = 0; i < inactive.length; i += 50) {
			await db.getRepository(SimulatorDeviceEntity).insert(inactive.slice(i, i + 50));
		}
		disabled.add(SIMULATOR_PLUGIN_NAME);
		const statuses = jest.spyOn(connections, 'readLatestManyStrict');
		expect(await service.readMaster([kitchen.room_id])).toMatchObject({
			totalDevices: 1,
			rooms: [{ spaceId: kitchen.room_id, totalDevices: 1 }],
		});
		expect(statuses).toHaveBeenCalledTimes(1);
		expect(statuses).toHaveBeenCalledWith([expect.objectContaining({ id: kitchen.id })]);

		disabled.clear();
		// The fixture already has six visible devices. Leave 495 additional devices, then 494.
		const devices = db.getRepository(DeviceEntity);
		await devices.update(
			inactive.slice(0, 6).map(({ id }) => id),
			{ enabled: false },
		);
		await expect(service.readMaster([])).rejects.toThrow('Master summary exceeds device limit');
		expect(statuses).toHaveBeenCalledTimes(1);
		await devices.update(inactive[6].id, { hidden: true });
		expect((await service.readMaster([])).totalDevices).toBe(500);
	});

	it.each([
		{ quantity: undefined, unit: '°C', expected: 18.5 },
		{ quantity: 'temperature', unit: '°F', expected: -7.5 },
		{ quantity: 'dew_point', unit: '°C', expected: null },
		{ quantity: 'temperature', unit: 'unknown', expected: null },
	])('reports only ambient Celsius in Master for $quantity in $unit', async ({ quantity, unit, expected }) => {
		jest.spyOn(propertyMetadata, 'resolvePropertyUnit').mockImplementation((property) => {
			Object.assign(property, { measurementQuantity: quantity });
			return unit;
		});
		const summary = await service.readMaster([outdoor.room_id]);
		expect(summary.rooms[0]).toMatchObject({ onlineDevices: 2, temperature: expected });
	});

	it('skips a dew point and continues to the next ambient reading in the same room', async () => {
		jest.spyOn(propertyMetadata, 'resolvePropertyUnit').mockImplementation((property) => {
			if (property.id === outdoor.channels[0].properties[0].id) {
				Object.assign(property, { measurementQuantity: 'dew_point' });
				return '°C';
			}
			return '°F';
		});
		const summary = await service.readMaster([outdoor.room_id]);
		expect(summary.rooms[0].temperature).toBe(-7.5);
	});

	it('does not fetch credentials, expose plugin configuration, or read a write-only command value', async () => {
		const device = await db.getRepository(ShellyV1DeviceEntity).save({
			name: 'Shelly',
			hostname: 'private.invalid',
			password: 'fixture-only',
		});
		const command = hall.channels[0].properties[0];
		await db.getRepository(ChannelPropertyEntity).update(command.id, { permissions: [PermissionType.WRITE_ONLY] });
		const sql = jest.spyOn(db.logger, 'logQuery');
		const read = jest.spyOn(values, 'readLatestManyStrict');
		const result = await service.read([device.id, hall.id, bell.id]);
		expect(result.devices.find(({ id }) => id === device.id)).toMatchObject({
			type: 'devices-shelly-v1',
			channels: [],
			controls: [],
		});
		expect(JSON.stringify(result)).not.toMatch(
			/hostname|private\.invalid|password|fixture-only|autoSimulate|behaviorMode/,
		);
		for (const [statement] of sql.mock.calls) expect(statement).not.toMatch(/password|hostname/i);
		expect(read.mock.calls[0][0].map(({ id }) => id)).not.toContain(command.id);
		expect(result.devices.find(({ id }) => id === hall.id).channels[0].properties[0]).toMatchObject({
			id: command.id,
			value: null,
			permissions: ['wo'],
		});
		expect(result.devices.find(({ id }) => id === bell.id).channels[0].properties[0]).toMatchObject({
			value: null,
			permissions: ['ev'],
		});
	});

	it('reports a foreign parent without exposing its ID or promoting its child to a required root channel', async () => {
		const foreign = source.channels[0].id;
		await db.getRepository(ChannelEntity).update(hall.channels[0].id, { parentId: foreign });
		await db.getRepository(ChannelEntity).delete(hall.channels[1].id);
		await db.getRepository(ChannelPropertyEntity).delete(hall.channels[2].properties[0].id);
		const result = await service.read([hall.id]);
		const [first, last] = result.devices[0].channels;
		expect(first.parent).toBeNull();
		expect(last.properties).toEqual([]);
		for (const id of [foreign, hall.channels[1].id, hall.channels[2].properties[0].id])
			expect(JSON.stringify(result)).not.toContain(id);
		const validation = result.validation.devices[0];
		expect(validation.isValid).toBe(false);
		expect(validation.issues.find(({ type }) => type === ValidationIssueType.INVALID_PARENT)).toMatchObject({
			severity: ValidationIssueSeverity.ERROR,
			channelId: first.id,
		});
		expect(validation.issues).toContainEqual(
			expect.objectContaining({ type: ValidationIssueType.MISSING_CHANNEL, channelCategory: ChannelCategory.LIGHT }),
		);
	});

	it('retains the self-reference error but omits the circular link from the display', async () => {
		const id = hall.channels[0].id;
		await db.getRepository(ChannelEntity).update(id, { parentId: id });
		const result = await service.read([hall.id]);
		expect(result.devices[0].channels[0].parent).toBeNull();
		expect(result.validation.devices[0].issues).toContainEqual(
			expect.objectContaining({
				type: ValidationIssueType.INVALID_PARENT,
				channelId: id,
				severity: ValidationIssueSeverity.ERROR,
			}),
		);
		expect(result.validation.summary.invalidDevices).toBe(1);
	});

	it('counts duplicate children by their original parent without leaking foreign IDs in warnings', async () => {
		const channels = db.getRepository(ChannelEntity);
		const [first, second] = source.channels;
		const [, battery, illuminance] = hall.channels;
		await channels.update(battery.id, { parentId: first.id, category: ChannelCategory.ILLUMINANCE });
		await channels.update(illuminance.id, { parentId: second.id });
		const separate = await service.read([hall.id]);
		expect(
			separate.validation.devices[0].issues.some(({ type }) => type === ValidationIssueType.DUPLICATE_CHANNEL),
		).toBe(false);
		expect(JSON.stringify(separate)).not.toContain(first.id);
		expect(JSON.stringify(separate)).not.toContain(second.id);

		await channels.update(illuminance.id, { parentId: first.id });
		const shared = await service.read([hall.id]);
		const issues = shared.validation.devices[0].issues;
		expect(issues.filter(({ type }) => type === ValidationIssueType.INVALID_PARENT)).toHaveLength(2);
		expect(issues.find(({ type }) => type === ValidationIssueType.DUPLICATE_CHANNEL)).toMatchObject({
			channelCategory: ChannelCategory.ILLUMINANCE,
			expected: '1',
			actual: '2',
		});
		expect(JSON.stringify(shared)).not.toContain(first.id);

		const device = await module.get(DevicesService).findOne(hall.id);
		const full = module.get(DeviceValidationService).validateDevice(device);
		expect(full.issues.find(({ type }) => type === ValidationIssueType.INVALID_PARENT)?.actual).toBe(first.id);
		expect(shared.validation.summary).toEqual(module.get(DeviceValidationService).calculateSummary([full]));
	});

	it('rejects invalid device, channel and property ownership in validation', async () => {
		const validator = module.get(DeviceValidationService);
		const result = validator.validateDevice(await module.get(DevicesService).findOne(hall.id));
		const issue = {
			type: ValidationIssueType.INVALID_DATA_TYPE,
			severity: ValidationIssueSeverity.WARNING,
			message: 'invalid',
		};
		for (const bad of [
			{ ...result, deviceId: kitchen.id },
			{ ...result, issues: [{ ...issue, channelId: kitchen.channels[0].id }] },
			{
				...result,
				issues: [{ ...issue, channelId: hall.channels[0].id, propertyId: hall.channels[1].properties[0].id }],
			},
		]) {
			jest.spyOn(validator, 'validateDevice').mockReturnValueOnce(bad);
			await expect(service.read([hall.id])).rejects.toThrow('validation reference');
		}
	});

	it('honors graph invalidation while preserving the public projection and its controls', async () => {
		graph.invalidateValidation();
		const result = await service.read([kitchen.id]);
		const channel = result.devices[0].channels[0];
		expect(channel.controls.map(({ id }) => id)).toEqual([kitchen.channels[0].controls[0].id]);
		expect(channel.properties[0].value).toMatchObject({
			value: null,
			producer: { quality: 'unavailable', reasons: ['graph_validation_pending'] },
		});
	});

	it('preserves empty sets and rejects failed controls, incomplete statuses and value failures', async () => {
		const sql = jest.spyOn(db.logger, 'logQuery');
		expect(await service.read([])).toMatchObject({
			devices: [],
			validation: { devices: [], summary: { totalDevices: 0 } },
			unavailableCount: 0,
		});
		await expect(service.read([''])).rejects.toThrow(TypeError);
		expect(sql).not.toHaveBeenCalled();
		await db.getRepository(DeviceControlEntity).delete(hall.controls[0].id);
		await db.getRepository(ChannelControlEntity).delete(hall.channels[0].controls[0].id);
		const result = await service.read([hall.id]);
		expect(result.devices[0].controls).toEqual([]);
		expect(result.devices[0].channels[0].controls).toEqual([]);
		jest.spyOn(connections, 'readLatestManyStrict').mockResolvedValueOnce(new Map());
		await expect(service.read([hall.id])).rejects.toThrow('status read');
		jest.spyOn(values, 'readLatestManyStrict').mockRejectedValueOnce(new Error('value read failed'));
		await expect(service.read([hall.id])).rejects.toThrow('value read failed');
		jest.spyOn(values, 'readLatestManyStrict').mockResolvedValueOnce(new Map());
		await expect(service.read([hall.id])).rejects.toThrow('property value read');
		await db.query('DROP TABLE devices_module_channels_controls');
		await expect(service.read([hall.id])).rejects.toThrow('no such table');
	});

	it('preserves live producer freshness and derived metadata without exposing a stored value after expiry', async () => {
		const id = kitchen.channels[1].properties[0].id;
		const second = kitchen.channels[2].properties[0].id;
		await db.getRepository(VirtualDeviceEntity).update(kitchen.id, {
			category: DeviceCategory.SENSOR,
			mode: VirtualDeviceMode.SENSOR_TRANSFORM,
		});
		await db.getRepository(ChannelEntity).update([kitchen.channels[1].id, kitchen.channels[2].id], {
			category: ChannelCategory.ANALOG_INPUT,
		});
		await db.getRepository(VirtualChannelPropertyEntity).update([id, second], {
			category: PropertyCategory.VALUE,
			valueOrigin: VirtualValueOrigin.DERIVED,
			sourcePropertyId: null,
		});
		await db.getRepository(VirtualTransformConfigEntity).insert({
			outputPropertyId: second,
			configuredAt: new Date(),
			maximumAgeSeconds: 60,
			revision: 1,
			quantity: 'distance',
			unit: 'mm',
			policy: {
				operator: VirtualNumericTransformOperator.AFFINE,
				scale: 2,
				offset: 0,
				inputRange: { minimum: 0, maximum: 10 },
				outputRange: { minimum: 0, maximum: 20 },
			},
		});
		await db.getRepository(VirtualDewPointConfigEntity).insert({
			outputPropertyId: id,
			formulaVersion: DEW_POINT_FORMULA,
			maximumAgeSeconds: 30,
			maximumSkewSeconds: 5,
			revision: 1,
			configuredAt: new Date(),
		});
		await graph.refreshQuarantine();
		const property = await db.getRepository(VirtualChannelPropertyEntity).findOneByOrFail({ id });
		const sql = jest.spyOn(db.logger, 'logQuery');
		const read = async () => (await service.read([kitchen.id])).devices[0].channels[1].properties[0];
		const initial = await service.read([kitchen.id]);
		expect(initial.devices[0].channels[2].properties[0]).toMatchObject({ measurementQuantity: 'distance', unit: 'mm' });
		expect(JSON.stringify(initial)).not.toMatch(/operator|inputRange|outputRange/);
		expect(initial.devices[0].channels[1].properties[0]).toMatchObject({
			measurementQuantity: 'dew_point',
			unit: '°C',
			valueOrigin: 'derived',
			value: null,
		});
		expect(sql).toHaveBeenCalledTimes(4);
		const lease = producers.register(property, 2);
		try {
			const sampled = new Date();
			const expiry = new Date(sampled.getTime() + 30000);
			expect(
				producers.commit(
					lease,
					new PropertyValueState(11, null, 'rising'),
					{
						quality: 'degraded',
						reasons: ['limited'],
						sampledAt: sampled,
						evaluatedAt: sampled,
						expiresAt: expiry,
					},
					producers.version(lease),
				),
			).toBe(true);
			const fresh = await read();
			expect(fresh.value).toMatchObject({
				value: 11,
				trend: 'rising',
				lastUpdated: sampled.toISOString(),
				producer: { quality: 'degraded', reasons: ['limited'], revision: 2, expiresAt: expiry.toISOString() },
			});
			jest.spyOn(Date, 'now').mockReturnValue(expiry.getTime());
			expect((await read()).value).toMatchObject({
				value: null,
				producer: { quality: 'unavailable', reasons: ['expired'] },
			});
			expect(fresh.value.value).toBe(11);
		} finally {
			producers.unregister(lease);
		}
	});

	it('keeps queries constant within each sorted batch, including repeated IDs, more channels and unrelated rooms', async () => {
		const more = buildDisplayHome(true).devices.slice(home.devices.length);
		await addDevices(db, more);
		const sql = jest.spyOn(db.logger, 'logQuery');
		const measure = async (ids: string[], count: number) => {
			sql.mockClear();
			const result = await service.read(ids);
			expect(sql).toHaveBeenCalledTimes(count);
			expect(result.devices.map(({ id }) => id)).toEqual([...new Set(ids)].sort());
			return result;
		};
		const ids = more.slice(0, DISPLAY_DEVICE_BATCH_SIZE * 2 + 1).map(({ id }) => id);
		const large = await measure(
			[...home.devices.slice(1), ...more].map(({ id }) => id),
			28,
		);
		expect(large.devices.flatMap(({ channels }) => channels)).toHaveLength(150);
		await measure([ids[0]], 4);
		await db
			.getRepository(SimulatorChannelEntity)
			.insert(Array.from({ length: 60 }, (_, i) => ({ name: 'Extra ' + i, device: ids[0] })));
		const first = await measure([ids[1], ids[0], ids[1]], 4);
		expect(first.devices[0].channels).toHaveLength(63);
		await measure(ids.slice(0, DISPLAY_DEVICE_BATCH_SIZE), 4);
		await measure(ids.slice(0, DISPLAY_DEVICE_BATCH_SIZE + 1), 8);
		const all = await measure(ids, 12);
		expect(await measure([...ids, ...ids].reverse(), 12)).toEqual(all);
		const { deviceIds } = await resolver.resolve(home.displays.kitchen.id);
		await measure(deviceIds, 4);
	});

	it('fails the whole read on overflow in a later batch, without truncating the controls', async () => {
		const rows = Array.from({ length: DISPLAY_DEVICE_BATCH_SIZE + 1 }, (_, i) => ({
			id: '00002055-0001-4000-8000-' + String(i).padStart(12, '0'),
			name: 'Empty ' + i,
		}));
		await db.getRepository(SimulatorDeviceEntity).insert(rows);
		const device = rows[DISPLAY_DEVICE_BATCH_SIZE].id;
		const ids = rows.map(({ id }) => id);
		const controls = db.getRepository(DeviceControlEntity);
		await controls.insert(
			Array.from({ length: DISPLAY_DEVICE_BATCH_ROW_LIMIT }, (_, i) => ({ device, name: 'Control ' + i })),
		);
		expect((await service.read(ids)).devices[DISPLAY_DEVICE_BATCH_SIZE].controls).toHaveLength(
			DISPLAY_DEVICE_BATCH_ROW_LIMIT,
		);
		await controls.insert({ device, name: 'Overflow' });
		await expect(service.read(ids)).rejects.toThrow(RangeError);
	});
});
