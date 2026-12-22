import { Logger } from '@nestjs/common';

import {
	ChannelCategory,
	DataTypeType,
	PermissionType,
	PropertyCategory,
} from '../../../modules/devices/devices.constants';
import { PropertyValueState } from '../../../modules/devices/models/property-value-state.model';
import { ChannelsPropertiesService } from '../../../modules/devices/services/channels.properties.service';
import { ChannelsService } from '../../../modules/devices/services/channels.service';
import { ENTITY_MAIN_STATE_ATTRIBUTE } from '../devices-home-assistant.constants';
import {
	HomeAssistantChannelEntity,
	HomeAssistantChannelPropertyEntity,
	HomeAssistantDeviceEntity,
} from '../entities/devices-home-assistant.entity';
import { TransformerRegistry } from '../mappings/transformers/transformer.registry';
import { VirtualPropertyService } from '../services/virtual-property.service';

import { ButtonEntityMapperService } from './button.entity.mapper.service';
import { ClimateEntityMapperService } from './climate.entity.mapper.service';
import { CoverEntityMapperService } from './cover.entity.mapper.service';
import { LightEntityMapperService } from './light.entity.mapper.service';
import { MapperService } from './mapper.service';
import { SwitchEntityMapperService } from './switch.entity.mapper.service';
import { UniversalEntityMapperService } from './universal.entity.mapper.service';

type PropertySeed = [
	id: string,
	channel: ChannelCategory,
	category: PropertyCategory,
	entityId: string,
	attribute: string,
	extra?: Partial<HomeAssistantChannelPropertyEntity>,
];

const ON = ENTITY_MAIN_STATE_ATTRIBUTE;

/** The real domain mappers behind the real service: which Home Assistant calls one command becomes. */
describe('Home Assistant commands', () => {
	beforeAll(() => {
		jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
	});
	afterAll(() => jest.restoreAllMocks());

	const map = async (seeds: PropertySeed[], values: Record<string, string | number | boolean>) => {
		const channels = new Map<ChannelCategory, HomeAssistantChannelEntity>();
		const properties = seeds.map(([id, category, property, haEntityId, haAttribute, extra]) => {
			const channel =
				channels.get(category) ?? Object.assign(new HomeAssistantChannelEntity(), { id: category, category });
			channels.set(category, channel);
			return Object.assign(new HomeAssistantChannelPropertyEntity(), {
				id,
				channel,
				category: property,
				haEntityId,
				haAttribute,
				haTransformer: null,
				dataType: property === PropertyCategory.ON ? DataTypeType.BOOL : DataTypeType.FLOAT,
				permissions: [PermissionType.READ_WRITE],
				value: null,
				...extra,
			});
		});
		const channelsService = {
			findAll: () => Promise.resolve([...channels.values()]),
		} as unknown as ChannelsService;
		const mapper = new MapperService(
			channelsService,
			{ findAll: () => Promise.resolve(properties) } as unknown as ChannelsPropertiesService,
			new UniversalEntityMapperService(channelsService),
			{} as VirtualPropertyService,
			new TransformerRegistry(),
		);
		for (const domain of [
			LightEntityMapperService,
			SwitchEntityMapperService,
			ClimateEntityMapperService,
			CoverEntityMapperService,
			ButtonEntityMapperService,
		])
			mapper.registerMapper(new domain(channelsService));
		return (await mapper.mapToHA({ id: 'd' } as HomeAssistantDeviceEntity, new Map(Object.entries(values)))).map(
			({ entityId, service, attributes, properties: sent }) => ({
				entityId,
				service,
				attributes: Object.fromEntries(attributes ?? []),
				sent: sent.map(({ id }) => id),
			}),
		);
	};

	it.each([
		['light', ChannelCategory.LIGHT],
		['switch', ChannelCategory.SWITCHER],
	])('turns a %s on and off as requested', async (domain, channel) => {
		const seeds: PropertySeed[] = [['on', channel, PropertyCategory.ON, `${domain}.a`, ON]];
		const call = (service: string) => [{ entityId: `${domain}.a`, service, attributes: {}, sent: ['on'] }];

		await expect(map(seeds, { on: true })).resolves.toEqual(call('turn_on'));
		await expect(map(seeds, { on: false })).resolves.toEqual(call('turn_off'));
	});

	it('leaves the other entities of the device alone', async () => {
		const seeds: PropertySeed[] = [
			['first', ChannelCategory.SWITCHER, PropertyCategory.ON, 'switch.a', ON],
			['second', ChannelCategory.OUTLET, PropertyCategory.ON, 'switch.b', ON],
			['press', ChannelCategory.GENERIC, PropertyCategory.GENERIC, 'button.reboot', ON],
			['light', ChannelCategory.LIGHT, PropertyCategory.ON, 'light.a', ON],
		];

		await expect(map(seeds, { first: true })).resolves.toEqual([
			{ entityId: 'switch.a', service: 'turn_on', attributes: {}, sent: ['first'] },
		]);
	});

	describe('light', () => {
		const seeds: PropertySeed[] = [
			['on', ChannelCategory.LIGHT, PropertyCategory.ON, 'light.a', ON],
			['brightness', ChannelCategory.LIGHT, PropertyCategory.BRIGHTNESS, 'light.a', 'brightness'],
			['hue', ChannelCategory.LIGHT, PropertyCategory.HUE, 'light.a', 'hs_color'],
		];

		it('reports only the values the call carries', async () => {
			// Without a saturation property there is no colour Home Assistant would accept.
			await expect(map(seeds, { brightness: 100, hue: 120 })).resolves.toEqual([
				{ entityId: 'light.a', service: 'turn_on', attributes: { brightness: 255 }, sent: ['brightness'] },
			]);
			await expect(map(seeds, { hue: 120 })).resolves.toEqual([]);
		});

		it('sends a brightness commanded together with OFF neither with it nor after it', async () => {
			await expect(map(seeds, { on: false, brightness: 100 })).resolves.toEqual([
				{ entityId: 'light.a', service: 'turn_off', attributes: {}, sent: ['on'] },
			]);
		});
	});

	it('sends one colour of a light and does not acknowledge the others', async () => {
		const seeds: PropertySeed[] = [
			['on', ChannelCategory.LIGHT, PropertyCategory.ON, 'light.a', ON],
			['hue', ChannelCategory.LIGHT, PropertyCategory.HUE, 'light.a', 'hs_color'],
			['saturation', ChannelCategory.LIGHT, PropertyCategory.SATURATION, 'light.a', 'hs_color'],
			['kelvin', ChannelCategory.LIGHT, PropertyCategory.COLOR_TEMPERATURE, 'light.a', 'color_temp_kelvin'],
		];

		await expect(map(seeds, { hue: 120, saturation: 50, kelvin: 3000 })).resolves.toEqual([
			{
				entityId: 'light.a',
				service: 'turn_on',
				attributes: { hs_color: [120, 50] },
				sent: ['hue', 'saturation'],
			},
		]);
		await expect(map(seeds, { kelvin: 3000 })).resolves.toEqual([
			{ entityId: 'light.a', service: 'turn_on', attributes: { color_temp_kelvin: 3000 }, sent: ['kelvin'] },
		]);
	});

	describe('climate', () => {
		const heater: PropertySeed[] = [
			['heating', ChannelCategory.HEATER, PropertyCategory.ON, 'climate.a', ON],
			['heat_to', ChannelCategory.HEATER, PropertyCategory.TEMPERATURE, 'climate.a', 'temperature'],
		];
		const mode = (hvac_mode: string, sent: string[]) => ({
			entityId: 'climate.a',
			service: 'set_hvac_mode',
			attributes: { hvac_mode },
			sent,
		});
		const temperature = (attributes: Record<string, number>, sent: string[]) => ({
			entityId: 'climate.a',
			service: 'set_temperature',
			attributes,
			sent,
		});

		it('sends the mode and the setpoint of one command', async () => {
			await expect(map(heater, { heat_to: 21, heating: true })).resolves.toEqual([
				mode('heat', ['heating']),
				temperature({ temperature: 21 }, ['heat_to']),
			]);
			await expect(map(heater, { heat_to: 21, heating: false })).resolves.toEqual([
				temperature({ temperature: 21 }, ['heat_to']),
				mode('off', ['heating']),
			]);
		});

		it('sends one shared setpoint once and leaves out a contradicting one', async () => {
			const seeds: PropertySeed[] = [
				...heater,
				['cool_to', ChannelCategory.COOLER, PropertyCategory.TEMPERATURE, 'climate.a', 'temperature'],
			];

			await expect(map(seeds, { heat_to: 21, cool_to: 21 })).resolves.toEqual([
				temperature({ temperature: 21 }, ['heat_to', 'cool_to']),
			]);
			await expect(map(seeds, { heat_to: 21, cool_to: 25 })).resolves.toEqual([
				temperature({ temperature: 21 }, ['heat_to']),
			]);
		});

		it('sends both limits of a range together', async () => {
			const seeds: PropertySeed[] = [
				['heat_to', ChannelCategory.HEATER, PropertyCategory.TEMPERATURE, 'climate.a', 'target_temp_low'],
				['cool_to', ChannelCategory.COOLER, PropertyCategory.TEMPERATURE, 'climate.a', 'target_temp_high'],
			];

			await expect(map(seeds, { heat_to: 20, cool_to: 25 })).resolves.toEqual([
				temperature({ target_temp_low: 20, target_temp_high: 25 }, ['heat_to', 'cool_to']),
			]);
		});

		it('adds the current value of the other limit, and sends no limit alone', async () => {
			const seeds = (high: number | null): PropertySeed[] => [
				['heat_to', ChannelCategory.HEATER, PropertyCategory.TEMPERATURE, 'climate.a', 'target_temp_low'],
				[
					'cool_to',
					ChannelCategory.COOLER,
					PropertyCategory.TEMPERATURE,
					'climate.a',
					'target_temp_high',
					{ value: new PropertyValueState(high) },
				],
			];

			await expect(map(seeds(26), { heat_to: 20 })).resolves.toEqual([
				temperature({ target_temp_low: 20, target_temp_high: 26 }, ['heat_to']),
			]);
			await expect(map(seeds(null), { heat_to: 20 })).resolves.toEqual([]);
		});
	});

	it('sends the position and the tilt of a cover', async () => {
		const seeds: PropertySeed[] = [
			['position', ChannelCategory.WINDOW_COVERING, PropertyCategory.POSITION, 'cover.a', 'current_position'],
			['tilt', ChannelCategory.WINDOW_COVERING, PropertyCategory.TILT, 'cover.a', 'current_tilt_position'],
		];

		await expect(map(seeds, { position: 40, tilt: 10 })).resolves.toEqual([
			{ entityId: 'cover.a', service: 'set_cover_position', attributes: { position: 40 }, sent: ['position'] },
			{ entityId: 'cover.a', service: 'set_cover_tilt_position', attributes: { tilt_position: 10 }, sent: ['tilt'] },
		]);
	});
});
