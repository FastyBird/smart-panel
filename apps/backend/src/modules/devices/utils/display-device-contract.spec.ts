import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
	RETERMINAL_DEVICE_DESCRIPTOR,
	RETERMINAL_DM_DEVICE_DESCRIPTOR,
} from '../../../plugins/devices-reterminal/devices-reterminal.constants';
import { ChannelCategory, DataTypeType, DeviceCategory, PermissionType, PropertyCategory } from '../devices.constants';
import { DeviceEntity } from '../entities/devices.entity';
import {
	type DeviceDataInput,
	DeviceValidationService,
	ValidationIssueType,
} from '../services/device-validation.service';
import type { DevicesService } from '../services/devices.service';

import {
	getAllowedChannels,
	getChannelSpec,
	getPropertyMetadata,
	getRequiredChannels,
	isChannelAllowed,
} from './schema.utils';

interface Fixture {
	name: string;
	category: DeviceCategory;
	channels: { category: ChannelCategory; identifier?: string; properties: Record<string, PermissionType> }[];
}

const fixtures = JSON.parse(
	readFileSync(join(__dirname, '../../../../../../spec/devices/fixtures/registered-displays.json'), 'utf8'),
) as Fixture[];

const validator = new DeviceValidationService({} as DevicesService);

function structure(fixture: Fixture): DeviceDataInput {
	return {
		category: fixture.category,
		channels: fixture.channels.map(({ category, properties }) => ({
			category,
			properties: Object.entries(properties).map(([key, mode]) => {
				const property = key as PropertyCategory;
				const metadata = getPropertyMetadata(category, property);

				expect(metadata).not.toBeNull();

				return { category: property, dataType: metadata.data_type, permissions: [mode] };
			}),
		})),
	};
}

describe('registered display device contract', () => {
	it.each(fixtures)('validates $name as both a structure and an entity', (fixture) => {
		const input = structure(fixture);

		expect(validator.validateDeviceStructure(input).issues).toEqual([]);
		expect(validator.validateDevice(Object.assign(new DeviceEntity(), input)).issues).toEqual([]);
	});

	it('keeps the existing host descriptors and assigns their onboard peripherals only once', () => {
		for (const descriptor of [RETERMINAL_DEVICE_DESCRIPTOR, RETERMINAL_DM_DEVICE_DESCRIPTOR]) {
			expect(descriptor.deviceCategory).toBe(DeviceCategory.TERMINAL);
			expect(
				validator.validateDeviceStructure({
					category: descriptor.deviceCategory,
					channels: descriptor.channels.map(({ category, bindings }) => ({ category, properties: bindings })),
				}).issues,
			).toEqual([]);
		}

		const host = fixtures.find(({ name }) => name === 'co-located-reterminal');
		const panel = fixtures.find(({ name }) => name === 'co-located-display');

		expect(host.channels.map((channel) => ({ identifier: channel.category, ...channel }))).toEqual(
			RETERMINAL_DEVICE_DESCRIPTOR.channels.map(({ category, identifier, bindings }) => ({
				category,
				identifier,
				properties: Object.fromEntries(bindings.map((binding) => [binding.category, binding.permissions[0]])),
			})),
		);
		expect(panel.channels.map(({ category }) => category)).toEqual([
			ChannelCategory.DEVICE_INFORMATION,
			ChannelCategory.SCREEN,
		]);
		expect(isChannelAllowed(DeviceCategory.TERMINAL, ChannelCategory.SCREEN)).toBe(false);
	});

	it('requires only information, keeps unsupported properties absent and excludes ambient roles', () => {
		expect(getRequiredChannels(DeviceCategory.DISPLAY)).toEqual([ChannelCategory.DEVICE_INFORMATION]);
		const legacy = fixtures.find(({ name }) => name === 'legacy-audio-flags');
		expect(legacy.channels.map(({ category }) => category)).toEqual([ChannelCategory.DEVICE_INFORMATION]);
		const audio = fixtures.find(({ name }) => name === 'audio-only');
		expect(audio.channels.find(({ category }) => category === ChannelCategory.MICROPHONE)?.properties).toEqual({
			active: 'wo',
		});

		for (const category of [ChannelCategory.TEMPERATURE, ChannelCategory.OCCUPANCY, ChannelCategory.MOTION]) {
			expect(isChannelAllowed(DeviceCategory.DISPLAY, category)).toBe(false);
		}
		expect(getPropertyMetadata(ChannelCategory.DIAGNOSTIC_TEMPERATURE, PropertyCategory.TEMPERATURE)).toBeNull();
		expect(getPropertyMetadata(ChannelCategory.PROXIMITY, PropertyCategory.DETECTED)).toMatchObject({
			data_type: DataTypeType.BOOL,
			permissions: ['ro'],
		});
	});

	it('preserves screen semantics and measurement units', () => {
		expect(getPropertyMetadata(ChannelCategory.SCREEN, PropertyCategory.STATE)).toMatchObject({
			permissions: ['ro'],
			format: ['awake', 'dimmed', 'asleep'],
		});
		expect(getPropertyMetadata(ChannelCategory.SCREEN, PropertyCategory.COMMAND)).toMatchObject({
			permissions: ['wo'],
			format: ['wake', 'sleep'],
		});
		expect(getPropertyMetadata(ChannelCategory.SCREEN, PropertyCategory.ON)?.data_type).toBe(DataTypeType.BOOL);
		expect(getPropertyMetadata(ChannelCategory.SCREEN, PropertyCategory.BRIGHTNESS)).toMatchObject({
			data_type: DataTypeType.UCHAR,
			unit: '%',
			format: [0, 100],
			step: 1,
		});
		expect(getPropertyMetadata(ChannelCategory.DIAGNOSTIC_TEMPERATURE, PropertyCategory.VALUE)).toMatchObject({
			data_type: DataTypeType.FLOAT,
			unit: '°C',
			format: [-40, 125],
			permissions: ['ro'],
		});
	});

	it('accepts a single screen function and rejects empty channels and ambiguous permission modes', () => {
		const input = structure(fixtures.find(({ name }) => name === 'co-located-display'));
		const screen = input.channels.find(({ category }) => category === ChannelCategory.SCREEN);

		screen.properties = [];
		expect(validator.validateDeviceStructure(input).isValid).toBe(false);
		const brightness = { category: PropertyCategory.BRIGHTNESS, permissions: [PermissionType.WRITE_ONLY] };
		screen.properties.push(brightness);
		expect(validator.validateDeviceStructure(input).issues).toEqual([]);
		brightness.permissions.push(PermissionType.READ_ONLY);
		expect(validator.validateDeviceStructure(input).isValid).toBe(false);
	});

	it('keeps the ordinary minimum permissions for audio on other devices', () => {
		const input = structure(fixtures.find(({ name }) => name === 'audio-only'));
		input.category = DeviceCategory.SPEAKER;
		input.channels = input.channels.filter(({ category }) => category !== ChannelCategory.MICROPHONE);

		expect(validator.validateDeviceStructure(input)).toMatchObject({
			isValid: true,
			issues: [{ type: ValidationIssueType.INVALID_PERMISSIONS, propertyCategory: PropertyCategory.VOLUME }],
		});
	});

	it('lists only real property categories and all required properties in each permission map', () => {
		for (const channel of getAllowedChannels(DeviceCategory.DISPLAY)) {
			const modes = getChannelSpec(DeviceCategory.DISPLAY, channel.category).propertyPermissions;
			for (const property of Object.keys(modes)) {
				expect(getPropertyMetadata(channel.category, property as PropertyCategory)).not.toBeNull();
			}
			for (const property of validator.getRequiredPropertiesForChannel(channel.category)) {
				expect(modes[property]).toBeDefined();
			}
		}
	});

	it.each([
		[ChannelCategory.SCREEN, PropertyCategory.COMMAND, PermissionType.READ_WRITE],
		[ChannelCategory.PROXIMITY, PropertyCategory.DETECTED, PermissionType.READ_WRITE],
		[ChannelCategory.BUTTON, PropertyCategory.EVENT, PermissionType.READ_ONLY],
		[ChannelCategory.MICROPHONE, PropertyCategory.ACTIVE, PermissionType.EVENT_ONLY],
		[ChannelCategory.MICROPHONE, PropertyCategory.VALUE, PermissionType.READ_ONLY],
		[ChannelCategory.SPEAKER, PropertyCategory.MUTE, PermissionType.READ_WRITE],
	] as const)('rejects %s.%s with mode %s on a display', (channel, property, mode) => {
		const input = structure(fixtures.find(({ name }) => name === 'sensor-equipped'));
		const target = input.channels.find(({ category }) => category === channel);
		target.properties = target.properties.filter(({ category }) => category !== property);
		target.properties.push({ category: property, permissions: [mode] });

		expect(validator.validateDeviceStructure(input)).toMatchObject({
			isValid: false,
			issues: [{ type: ValidationIssueType.INVALID_PERMISSIONS, propertyCategory: property }],
		});
	});
});
