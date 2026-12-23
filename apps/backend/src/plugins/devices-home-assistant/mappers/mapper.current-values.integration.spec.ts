import { DataSource } from 'typeorm';

import {
	ChannelCategory,
	DataTypeType,
	PermissionType,
	PropertyCategory,
} from '../../../modules/devices/devices.constants';
import { PropertyValueState } from '../../../modules/devices/models/property-value-state.model';
import { ChannelsPropertiesService } from '../../../modules/devices/services/channels.properties.service';
import { ChannelsService } from '../../../modules/devices/services/channels.service';
import { PropertyValueService } from '../../../modules/devices/services/property-value.service';
import { ChannelPropertyEntitySubscriber } from '../../../modules/devices/subscribers/channel-property-entity.subscriber';
import { ClimateEntityAttribute, ENTITY_MAIN_STATE_ATTRIBUTE } from '../devices-home-assistant.constants';
import {
	HomeAssistantChannelEntity,
	HomeAssistantChannelPropertyEntity,
	HomeAssistantDeviceEntity,
} from '../entities/devices-home-assistant.entity';
import { TransformerRegistry } from '../mappings/transformers/transformer.registry';
import { VirtualPropertyService } from '../services/virtual-property.service';

import { ClimateEntityMapperService } from './climate.entity.mapper.service';
import { MapperService } from './mapper.service';
import { UniversalEntityMapperService } from './universal.entity.mapper.service';

/** A call for one property of a thermostat also needs the current value of its counterpart, which no command carries. */
describe('Home Assistant climate commands with properties from the database', () => {
	let database: DataSource;
	let mapper: MapperService;
	let device: HomeAssistantDeviceEntity;
	let ids: Record<'heaterOn' | 'low' | 'coolerOn' | 'high', string>;

	beforeEach(async () => {
		database = await new DataSource({
			type: 'sqlite',
			database: ':memory:',
			synchronize: true,
			entities: [__dirname + '/../../../**/*.entity.ts'],
		}).initialize();
		device = await database.manager.save(HomeAssistantDeviceEntity, { name: 'Thermostat', haDeviceId: 'ha-device' });
		ids = { heaterOn: '', low: '', coolerOn: '', high: '' };
		const channels: HomeAssistantChannelEntity[] = [];

		for (const [category, on, setpoint, attribute] of [
			[ChannelCategory.HEATER, 'heaterOn', 'low', ClimateEntityAttribute.TARGET_TEMP_LOW],
			[ChannelCategory.COOLER, 'coolerOn', 'high', ClimateEntityAttribute.TARGET_TEMP_HIGH],
		] as const) {
			const channel = await database.manager.save(HomeAssistantChannelEntity, { device, name: category, category });
			const add = async (property: PropertyCategory, dataType: DataTypeType, haAttribute: string) =>
				(
					await database.manager.save(HomeAssistantChannelPropertyEntity, {
						channel,
						category: property,
						dataType,
						permissions: [PermissionType.READ_WRITE],
						haEntityId: 'climate.a',
						haAttribute,
					})
				).id;
			ids[on] = await add(PropertyCategory.ON, DataTypeType.BOOL, ENTITY_MAIN_STATE_ATTRIBUTE);
			ids[setpoint] = await add(PropertyCategory.TEMPERATURE, DataTypeType.FLOAT, attribute);
			channels.push(channel);
		}

		const values = new Map<string, string | number | boolean>([
			[ids.heaterOn, true],
			[ids.low, 20],
			[ids.coolerOn, true],
			[ids.high, 25],
		]);
		new ChannelPropertyEntitySubscriber(
			{
				readLatest: ({ id }: { id: string }) => Promise.resolve(new PropertyValueState(values.get(id) ?? null)),
			} as unknown as PropertyValueService,
			null as never,
			database,
		);
		const properties = new ChannelsPropertiesService(
			database.getRepository(HomeAssistantChannelPropertyEntity),
			{ getMapping: () => ({ class: HomeAssistantChannelPropertyEntity }) } as never,
			null as never,
			null as never,
			null as never,
			null as never,
			null as never,
			database,
			null as never,
			null as never,
		);
		const channelsService = { findAll: () => Promise.resolve(channels) } as unknown as ChannelsService;
		mapper = new MapperService(
			channelsService,
			properties,
			new UniversalEntityMapperService(channelsService),
			{} as VirtualPropertyService,
			new TransformerRegistry(),
		);
		mapper.registerMapper(new ClimateEntityMapperService(channelsService));
	});

	afterEach(async () => {
		await database.destroy();
	});

	const send = async (property: keyof typeof ids, value: number | boolean) =>
		(await mapper.mapToHA(device, new Map([[ids[property], value]]))).map(({ service, attributes }) => [
			service,
			Object.fromEntries(attributes ?? []),
		]);

	it('sends the other limit of the range as it is', async () => {
		await expect(send('low', 21)).resolves.toEqual([
			['set_temperature', { target_temp_low: 21, target_temp_high: 25 }],
		]);
		await expect(send('high', 26)).resolves.toEqual([
			['set_temperature', { target_temp_low: 20, target_temp_high: 26 }],
		]);
	});

	it('keeps the other function of the unit running', async () => {
		await expect(send('heaterOn', false)).resolves.toEqual([['set_hvac_mode', { hvac_mode: 'cool' }]]);
		await expect(send('coolerOn', false)).resolves.toEqual([['set_hvac_mode', { hvac_mode: 'heat' }]]);
		await expect(send('heaterOn', true)).resolves.toEqual([['set_hvac_mode', { hvac_mode: 'heat_cool' }]]);
	});
});
