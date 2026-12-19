import { Test, TestingModule } from '@nestjs/testing';

import { ChannelCategory, DeviceCategory, PropertyCategory } from '../../devices/devices.constants';
import { ChannelEntity, ChannelPropertyEntity, DeviceEntity } from '../../devices/entities/devices.entity';
import { PropertyValueState } from '../../devices/models/property-value-state.model';
import { ChannelsPropertiesService } from '../../devices/services/channels.properties.service';
import { DevicesService } from '../../devices/services/devices.service';
import { PropertyValueSourceRegistryService } from '../../devices/services/property-value-source.registry.service';
import { PropertyValueService } from '../../devices/services/property-value.service';
import { ArmedState, SecurityAlertType, Severity } from '../security.constants';
import { DetectionRulesLoaderService } from '../spec/detection-rules-loader.service';
import { ResolvedSensorRule } from '../spec/detection-rules.types';

import { SecuritySensorsProvider } from './security-sensors.provider';

let propertySequence = 0;

function createProperty(category: PropertyCategory, value: string | number | boolean | null): ChannelPropertyEntity {
	const prop = new ChannelPropertyEntity();
	prop.id = `property-${++propertySequence}`;
	prop.category = category;
	prop.value = value != null ? new PropertyValueState(value) : null;

	return prop;
}

let channelSequence = 0;

function createChannel(category: ChannelCategory, properties: ChannelPropertyEntity[], id?: string): ChannelEntity {
	const channel = new ChannelEntity();
	// Identified, because a sensor is identified by the channel it is reported from — see
	// SecuritySensorsProvider.identifySensor(). A fixture without one is not a channel any pass would
	// meet.
	channel.id = id ?? `channel-${++channelSequence}`;
	channel.category = category;
	channel.properties = properties;

	return channel;
}

function createDetectedChannel(category: ChannelCategory, detected: string | number | boolean | null): ChannelEntity {
	return createChannel(category, [createProperty(PropertyCategory.DETECTED, detected)]);
}

function createDevice(id: string, channels: ChannelEntity[], category = DeviceCategory.GENERIC): DeviceEntity {
	const device = new DeviceEntity();
	device.id = id;
	device.category = category;
	device.channels = channels;

	return device;
}

/**
 * Build a default rules map matching the builtin YAML for testing.
 */
function buildDefaultRules(): Map<string, ResolvedSensorRule[]> {
	const rules = new Map<string, Omit<ResolvedSensorRule, 'subtype' | 'when'>>();

	rules.set(ChannelCategory.SMOKE, {
		channelCategory: ChannelCategory.SMOKE,
		alertType: SecurityAlertType.SMOKE,
		severity: Severity.CRITICAL,
		properties: [{ property: PropertyCategory.DETECTED, operator: 'eq', value: true }],
	});

	rules.set(ChannelCategory.CARBON_MONOXIDE, {
		channelCategory: ChannelCategory.CARBON_MONOXIDE,
		alertType: SecurityAlertType.CO,
		severity: Severity.CRITICAL,
		properties: [
			{ property: PropertyCategory.DETECTED, operator: 'eq', value: true },
			{ property: PropertyCategory.CONCENTRATION, operator: 'gt', value: 35 },
		],
	});

	rules.set(ChannelCategory.LEAK, {
		channelCategory: ChannelCategory.LEAK,
		alertType: SecurityAlertType.WATER_LEAK,
		severity: Severity.CRITICAL,
		properties: [{ property: PropertyCategory.DETECTED, operator: 'eq', value: true }],
	});

	rules.set(ChannelCategory.GAS, {
		channelCategory: ChannelCategory.GAS,
		alertType: SecurityAlertType.GAS,
		severity: Severity.CRITICAL,
		properties: [
			{ property: PropertyCategory.DETECTED, operator: 'eq', value: true },
			{ property: PropertyCategory.STATUS, operator: 'in', value: ['warning', 'alarm'] },
		],
	});

	rules.set(ChannelCategory.MOTION, {
		channelCategory: ChannelCategory.MOTION,
		alertType: SecurityAlertType.INTRUSION,
		severity: Severity.WARNING,
		properties: [{ property: PropertyCategory.DETECTED, operator: 'eq', value: true }],
	});

	rules.set(ChannelCategory.OCCUPANCY, {
		channelCategory: ChannelCategory.OCCUPANCY,
		alertType: SecurityAlertType.INTRUSION,
		severity: Severity.WARNING,
		properties: [{ property: PropertyCategory.DETECTED, operator: 'eq', value: true }],
	});

	rules.set(ChannelCategory.CONTACT, {
		channelCategory: ChannelCategory.CONTACT,
		alertType: SecurityAlertType.ENTRY_OPEN,
		severity: Severity.INFO,
		properties: [{ property: PropertyCategory.DETECTED, operator: 'eq', value: true }],
	});

	return new Map(Array.from(rules, ([category, rule]) => [category, [{ ...rule, subtype: null, when: [] }]]));
}

/**
 * The real rules: the builtin YAML, loaded by the real loader, without any user file.
 */
function loadBuiltinRules(): Map<string, ResolvedSensorRule[]> {
	const previous = process.env.SECURITY_SPEC_PATH;

	process.env.SECURITY_SPEC_PATH = '/nonexistent/security-spec-path';

	try {
		const loader = new DetectionRulesLoaderService();

		loader.loadAllRules();

		return loader.getSensorRules();
	} finally {
		if (previous === undefined) {
			delete process.env.SECURITY_SPEC_PATH;
		} else {
			process.env.SECURITY_SPEC_PATH = previous;
		}
	}
}

function createTypedDetectionChannel(
	category: ChannelCategory.OBJECT_DETECTION | ChannelCategory.SOUND_DETECTION,
	type: string | null,
	detected: boolean,
	id?: string,
): ChannelEntity {
	const typeProperty =
		category === ChannelCategory.OBJECT_DETECTION ? PropertyCategory.OBJECT_TYPE : PropertyCategory.SOUND_TYPE;

	return createChannel(
		category,
		[createProperty(PropertyCategory.DETECTED, detected), createProperty(typeProperty, type)],
		id,
	);
}

function createCamera(id: string, name: string, channels: ChannelEntity[]): DeviceEntity {
	const device = createDevice(id, channels, DeviceCategory.CAMERA);

	device.name = name;

	return device;
}

describe('SecuritySensorsProvider', () => {
	let module: TestingModule | undefined;
	let provider: SecuritySensorsProvider;
	let testingModule: TestingModule;
	let channelsPropertiesService: { findOne: jest.Mock };
	let devicesService: { findAll: jest.Mock };
	let propertyValueService: { readValueSince: jest.Mock };
	let rulesLoader: { getSensorRules: jest.Mock };

	beforeEach(async () => {
		devicesService = { findAll: jest.fn().mockResolvedValue([]) };
		rulesLoader = { getSensorRules: jest.fn().mockReturnValue(buildDefaultRules()) };

		channelsPropertiesService = { findOne: jest.fn().mockResolvedValue(null) };
		// Not known by default, so the time of the reading stands in
		propertyValueService = { readValueSince: jest.fn().mockReturnValue(null) };

		module = await Test.createTestingModule({
			providers: [
				SecuritySensorsProvider,
				{ provide: DevicesService, useValue: devicesService },
				{ provide: DetectionRulesLoaderService, useValue: rulesLoader },
				// Only reached for a projected property whose channel is outside the pass — see the bounded
				// case below. Answers nothing by default, which is the fallback every other case takes.
				{ provide: ChannelsPropertiesService, useValue: channelsPropertiesService },
				// The real registry: with no plugin registered it answers every property with its own id,
				// which is what "this device owns its sensor" means and is the state of every case below
				// that does not deliberately project one.
				PropertyValueSourceRegistryService,
				{ provide: PropertyValueService, useValue: propertyValueService },
			],
		}).compile();

		testingModule = module;
		provider = module.get<SecuritySensorsProvider>(SecuritySensorsProvider);
	});

	it('should return key "security_sensors"', () => {
		expect(provider.getKey()).toBe('security_sensors');
	});

	it('should return empty signal when no devices exist', async () => {
		const signal = await provider.getSignals();

		expect(signal.activeAlertsCount).toBe(0);
		expect(signal.highestSeverity).toBe(Severity.INFO);
		expect(signal.hasCriticalAlert).toBe(false);
		expect(signal.lastEvent).toBeUndefined();
		expect(signal.activeAlerts).toEqual([]);
	});

	it('should return empty signal when no sensors are triggered', async () => {
		devicesService.findAll.mockResolvedValue([
			createDevice('d1', [createDetectedChannel(ChannelCategory.SMOKE, false)]),
		]);

		const signal = await provider.getSignals();

		expect(signal.activeAlertsCount).toBe(0);
		expect(signal.hasCriticalAlert).toBe(false);
		expect(signal.activeAlerts).toEqual([]);
	});

	describe('alerts that can not be decided', () => {
		const undecided = async (channel: ChannelEntity): Promise<string[] | undefined> => {
			devicesService.findAll.mockResolvedValue([createDevice('d1', [channel])]);

			return (await provider.getSignals()).undecidedAlertIds;
		};

		it('names the alert of a sensor without a known value', async () => {
			expect(await undecided(createDetectedChannel(ChannelCategory.SMOKE, null))).toEqual(['sensor:d1:smoke']);
		});

		it.each([true, false])('names none when the sensor reported %s', async (detected) => {
			expect(await undecided(createDetectedChannel(ChannelCategory.SMOKE, detected))).toEqual([]);
		});

		it('names none for a property the channel does not have', async () => {
			expect(await undecided(createChannel(ChannelCategory.SMOKE, []))).toEqual([]);
		});

		it('names the alert while one of several triggers has no known value', async () => {
			const channel = (concentration: number | null) =>
				createChannel(ChannelCategory.CARBON_MONOXIDE, [
					createProperty(PropertyCategory.DETECTED, false),
					createProperty(PropertyCategory.CONCENTRATION, concentration),
				]);

			expect(await undecided(channel(null))).toEqual(['sensor:d1:co']);
			expect(await undecided(channel(5))).toEqual([]);
		});

		it('names the alerts a guard without a known value may still let through', async () => {
			rulesLoader.getSensorRules.mockReturnValue(loadBuiltinRules());

			const channel = (type: string | null, detected: boolean | null) =>
				createChannel(ChannelCategory.OBJECT_DETECTION, [
					createProperty(PropertyCategory.DETECTED, detected),
					createProperty(PropertyCategory.OBJECT_TYPE, type),
				]);

			expect(await undecided(channel(null, true))).toContain('sensor:d1:intrusion:person');
			expect(await undecided(channel('person', null))).toEqual(['sensor:d1:intrusion:person']);
			// The trigger alone rules every one of them out
			expect(await undecided(channel(null, false))).toEqual([]);
		});
	});

	it('should map smoke sensor to critical severity', async () => {
		devicesService.findAll.mockResolvedValue([
			createDevice('d1', [createDetectedChannel(ChannelCategory.SMOKE, true)]),
		]);

		const signal = await provider.getSignals();

		expect(signal.activeAlertsCount).toBe(1);
		expect(signal.highestSeverity).toBe(Severity.CRITICAL);
		expect(signal.hasCriticalAlert).toBe(true);
		expect(signal.lastEvent?.type).toBe('smoke');
		expect(signal.lastEvent?.severity).toBe(Severity.CRITICAL);
		expect(signal.lastEvent?.sourceDeviceId).toBe('d1');
	});

	it('should map CO sensor to critical severity', async () => {
		devicesService.findAll.mockResolvedValue([
			createDevice('d1', [createDetectedChannel(ChannelCategory.CARBON_MONOXIDE, true)]),
		]);

		const signal = await provider.getSignals();

		expect(signal.activeAlertsCount).toBe(1);
		expect(signal.highestSeverity).toBe(Severity.CRITICAL);
		expect(signal.hasCriticalAlert).toBe(true);
		expect(signal.lastEvent?.type).toBe('co');
	});

	it('should map leak sensor to critical severity', async () => {
		devicesService.findAll.mockResolvedValue([createDevice('d1', [createDetectedChannel(ChannelCategory.LEAK, true)])]);

		const signal = await provider.getSignals();

		expect(signal.activeAlertsCount).toBe(1);
		expect(signal.highestSeverity).toBe(Severity.CRITICAL);
		expect(signal.hasCriticalAlert).toBe(true);
		expect(signal.lastEvent?.type).toBe('water_leak');
	});

	it('should map gas sensor to critical severity', async () => {
		devicesService.findAll.mockResolvedValue([createDevice('d1', [createDetectedChannel(ChannelCategory.GAS, true)])]);

		const signal = await provider.getSignals();

		expect(signal.activeAlertsCount).toBe(1);
		expect(signal.highestSeverity).toBe(Severity.CRITICAL);
		expect(signal.hasCriticalAlert).toBe(true);
		expect(signal.lastEvent?.type).toBe('gas');
	});

	it('should keep configured severity for motion sensor when armedState is null (unknown)', async () => {
		devicesService.findAll.mockResolvedValue([
			createDevice('d1', [createDetectedChannel(ChannelCategory.MOTION, true)]),
		]);

		const signal = await provider.getSignals();

		expect(signal.activeAlertsCount).toBe(1);
		expect(signal.highestSeverity).toBe(Severity.WARNING);
		expect(signal.hasCriticalAlert).toBe(false);
		expect(signal.lastEvent?.type).toBe('intrusion');
		expect(signal.lastEvent?.severity).toBe(Severity.WARNING);
	});

	it('should downgrade motion sensor to info severity when explicitly disarmed', async () => {
		devicesService.findAll.mockResolvedValue([
			createDevice('d1', [createDetectedChannel(ChannelCategory.MOTION, true)]),
		]);

		const signal = await provider.getSignals({ armedState: ArmedState.DISARMED });

		expect(signal.activeAlertsCount).toBe(1);
		expect(signal.highestSeverity).toBe(Severity.INFO);
		expect(signal.lastEvent?.type).toBe('intrusion');
		expect(signal.lastEvent?.severity).toBe(Severity.INFO);
	});

	it('should map motion sensor to warning severity when armed', async () => {
		devicesService.findAll.mockResolvedValue([
			createDevice('d1', [createDetectedChannel(ChannelCategory.MOTION, true)]),
		]);

		const signal = await provider.getSignals({ armedState: ArmedState.ARMED_AWAY });

		expect(signal.activeAlertsCount).toBe(1);
		expect(signal.highestSeverity).toBe(Severity.WARNING);
		expect(signal.hasCriticalAlert).toBe(false);
		expect(signal.lastEvent?.type).toBe('intrusion');
		expect(signal.lastEvent?.severity).toBe(Severity.WARNING);
	});

	it('should keep configured severity for occupancy sensor when armedState is null (unknown)', async () => {
		devicesService.findAll.mockResolvedValue([
			createDevice('d1', [createDetectedChannel(ChannelCategory.OCCUPANCY, true)]),
		]);

		const signal = await provider.getSignals();

		expect(signal.activeAlertsCount).toBe(1);
		expect(signal.highestSeverity).toBe(Severity.WARNING);
		expect(signal.lastEvent?.type).toBe('intrusion');
	});

	it('should downgrade occupancy sensor to info severity when explicitly disarmed', async () => {
		devicesService.findAll.mockResolvedValue([
			createDevice('d1', [createDetectedChannel(ChannelCategory.OCCUPANCY, true)]),
		]);

		const signal = await provider.getSignals({ armedState: ArmedState.DISARMED });

		expect(signal.activeAlertsCount).toBe(1);
		expect(signal.highestSeverity).toBe(Severity.INFO);
		expect(signal.lastEvent?.type).toBe('intrusion');
	});

	it('should map occupancy sensor to warning severity when armed', async () => {
		devicesService.findAll.mockResolvedValue([
			createDevice('d1', [createDetectedChannel(ChannelCategory.OCCUPANCY, true)]),
		]);

		const signal = await provider.getSignals({ armedState: ArmedState.ARMED_HOME });

		expect(signal.activeAlertsCount).toBe(1);
		expect(signal.highestSeverity).toBe(Severity.WARNING);
		expect(signal.lastEvent?.type).toBe('intrusion');
	});

	it('should map contact sensor to info severity', async () => {
		devicesService.findAll.mockResolvedValue([
			createDevice('d1', [createDetectedChannel(ChannelCategory.CONTACT, true)]),
		]);

		const signal = await provider.getSignals();

		expect(signal.activeAlertsCount).toBe(1);
		expect(signal.highestSeverity).toBe(Severity.INFO);
		expect(signal.hasCriticalAlert).toBe(false);
		expect(signal.lastEvent?.type).toBe('entry_open');
		expect(signal.lastEvent?.severity).toBe(Severity.INFO);
	});

	it('should compute max severity across multiple sensors', async () => {
		devicesService.findAll.mockResolvedValue([
			createDevice('d1', [createDetectedChannel(ChannelCategory.CONTACT, true)]),
			createDevice('d2', [createDetectedChannel(ChannelCategory.MOTION, true)]),
			createDevice('d3', [createDetectedChannel(ChannelCategory.SMOKE, true)]),
		]);

		const signal = await provider.getSignals();

		expect(signal.activeAlertsCount).toBe(3);
		expect(signal.highestSeverity).toBe(Severity.CRITICAL);
		expect(signal.hasCriticalAlert).toBe(true);
	});

	it('should sum active alerts count correctly', async () => {
		devicesService.findAll.mockResolvedValue([
			createDevice('d1', [createDetectedChannel(ChannelCategory.SMOKE, true)]),
			createDevice('d2', [createDetectedChannel(ChannelCategory.LEAK, true)]),
			createDevice('d3', [createDetectedChannel(ChannelCategory.MOTION, true)]),
			createDevice('d4', [createDetectedChannel(ChannelCategory.CONTACT, true)]),
		]);

		const signal = await provider.getSignals();

		expect(signal.activeAlertsCount).toBe(4);
	});

	it('should select lastEvent deterministically (highest severity first, then device ID)', async () => {
		devicesService.findAll.mockResolvedValue([
			createDevice('d2', [createDetectedChannel(ChannelCategory.SMOKE, true)]),
			createDevice('d1', [createDetectedChannel(ChannelCategory.SMOKE, true)]),
		]);

		const signal = await provider.getSignals();

		// Both critical, d1 comes first alphabetically by id
		expect(signal.lastEvent?.sourceDeviceId).toBe('d1');
	});

	it('should detect security channels on non-sensor devices', async () => {
		const device = new DeviceEntity();
		device.id = 'd1';
		device.category = DeviceCategory.GENERIC;
		device.channels = [createDetectedChannel(ChannelCategory.SMOKE, true)];

		devicesService.findAll.mockResolvedValue([device]);

		const signal = await provider.getSignals();

		expect(signal.activeAlertsCount).toBe(1);
		expect(signal.hasCriticalAlert).toBe(true);
		expect(signal.activeAlerts?.[0].type).toBe(SecurityAlertType.SMOKE);
	});

	it('should ignore channels without matching property', async () => {
		const channel = new ChannelEntity();
		channel.category = ChannelCategory.SMOKE;
		channel.properties = [createProperty(PropertyCategory.GENERIC, true)];

		devicesService.findAll.mockResolvedValue([createDevice('d1', [channel])]);

		const signal = await provider.getSignals();

		expect(signal.activeAlertsCount).toBe(0);
	});

	it('should ignore channels with null property value', async () => {
		devicesService.findAll.mockResolvedValue([
			createDevice('d1', [createDetectedChannel(ChannelCategory.SMOKE, null)]),
		]);

		const signal = await provider.getSignals();

		expect(signal.activeAlertsCount).toBe(0);
	});

	it('should handle string "true" as detected', async () => {
		devicesService.findAll.mockResolvedValue([
			createDevice('d1', [createDetectedChannel(ChannelCategory.SMOKE, 'true')]),
		]);

		const signal = await provider.getSignals();

		expect(signal.activeAlertsCount).toBe(1);
	});

	it('should handle numeric 1 as detected', async () => {
		devicesService.findAll.mockResolvedValue([createDevice('d1', [createDetectedChannel(ChannelCategory.SMOKE, 1)])]);

		const signal = await provider.getSignals();

		expect(signal.activeAlertsCount).toBe(1);
	});

	it('should return empty signal on error (never throw)', async () => {
		devicesService.findAll.mockRejectedValue(new Error('DB error'));

		const signal = await provider.getSignals();

		expect(signal.activeAlertsCount).toBe(0);
		expect(signal.highestSeverity).toBe(Severity.INFO);
		expect(signal.hasCriticalAlert).toBe(false);
		expect(signal.activeAlerts).toEqual([]);
	});

	it('should ignore non-security channel categories', async () => {
		const channel = new ChannelEntity();
		channel.category = ChannelCategory.GENERIC;
		channel.properties = [createProperty(PropertyCategory.DETECTED, true)];

		devicesService.findAll.mockResolvedValue([createDevice('d1', [channel])]);

		const signal = await provider.getSignals();

		expect(signal.activeAlertsCount).toBe(0);
	});

	// --- activeAlerts specific tests ---

	it('should emit activeAlerts with deterministic IDs', async () => {
		devicesService.findAll.mockResolvedValue([
			createDevice('d1', [createDetectedChannel(ChannelCategory.SMOKE, true)]),
			createDevice('d2', [createDetectedChannel(ChannelCategory.LEAK, true)]),
		]);

		const signal = await provider.getSignals();

		expect(signal.activeAlerts).toHaveLength(2);

		const ids = (signal.activeAlerts ?? []).map((a) => a.id);
		expect(ids).toContain(`sensor:d1:${SecurityAlertType.SMOKE}`);
		expect(ids).toContain(`sensor:d2:${SecurityAlertType.WATER_LEAK}`);
	});

	it('should set acknowledged=false on all alerts', async () => {
		devicesService.findAll.mockResolvedValue([
			createDevice('d1', [createDetectedChannel(ChannelCategory.SMOKE, true)]),
		]);

		const signal = await provider.getSignals();

		for (const alert of signal.activeAlerts ?? []) {
			expect(alert.acknowledged).toBe(false);
		}
	});

	it('should produce stable alert IDs across calls', async () => {
		devicesService.findAll.mockResolvedValue([
			createDevice('d1', [createDetectedChannel(ChannelCategory.SMOKE, true)]),
		]);

		const signal1 = await provider.getSignals();
		const signal2 = await provider.getSignals();

		expect(signal1.activeAlerts?.[0].id).toBe(signal2.activeAlerts?.[0].id);
	});

	it('should include sourceDeviceId in alerts', async () => {
		devicesService.findAll.mockResolvedValue([
			createDevice('dev-abc', [createDetectedChannel(ChannelCategory.SMOKE, true)]),
		]);

		const signal = await provider.getSignals();

		expect(signal.activeAlerts?.[0].sourceDeviceId).toBe('dev-abc');
	});

	it('should match activeAlertsCount to activeAlerts.length', async () => {
		devicesService.findAll.mockResolvedValue([
			createDevice('d1', [createDetectedChannel(ChannelCategory.SMOKE, true)]),
			createDevice('d2', [createDetectedChannel(ChannelCategory.MOTION, true)]),
			createDevice('d3', [createDetectedChannel(ChannelCategory.CONTACT, true)]),
		]);

		const signal = await provider.getSignals();

		expect(signal.activeAlertsCount).toBe(signal.activeAlerts?.length);
	});

	// --- Channel-based discovery tests ---

	it('should generate critical alert from thermostat device with smoke channel', async () => {
		devicesService.findAll.mockResolvedValue([
			createDevice('d1', [createDetectedChannel(ChannelCategory.SMOKE, true)], DeviceCategory.THERMOSTAT),
		]);

		const signal = await provider.getSignals();

		expect(signal.activeAlertsCount).toBe(1);
		expect(signal.hasCriticalAlert).toBe(true);
		expect(signal.activeAlerts?.[0].type).toBe(SecurityAlertType.SMOKE);
		expect(signal.activeAlerts?.[0].sourceDeviceId).toBe('d1');
	});

	it('should never generate alerts for environment-only channels', async () => {
		const tempChannel = new ChannelEntity();
		tempChannel.category = ChannelCategory.TEMPERATURE;
		tempChannel.properties = [createProperty(PropertyCategory.DETECTED, true)];

		const humidityChannel = new ChannelEntity();
		humidityChannel.category = ChannelCategory.HUMIDITY;
		humidityChannel.properties = [createProperty(PropertyCategory.DETECTED, true)];

		devicesService.findAll.mockResolvedValue([createDevice('d1', [tempChannel, humidityChannel])]);

		const signal = await provider.getSignals();

		expect(signal.activeAlertsCount).toBe(0);
		expect(signal.activeAlerts).toEqual([]);
	});

	it('should only alert on security channels when device has mixed channels', async () => {
		const smokeChannel = createDetectedChannel(ChannelCategory.SMOKE, true);

		const tempChannel = new ChannelEntity();
		tempChannel.category = ChannelCategory.TEMPERATURE;
		tempChannel.properties = [createProperty(PropertyCategory.DETECTED, true)];

		devicesService.findAll.mockResolvedValue([createDevice('d1', [smokeChannel, tempChannel])]);

		const signal = await provider.getSignals();

		expect(signal.activeAlertsCount).toBe(1);
		expect(signal.activeAlerts?.[0].type).toBe(SecurityAlertType.SMOKE);
	});

	it('should produce same alert ID regardless of device category', async () => {
		devicesService.findAll.mockResolvedValue([
			createDevice('d1', [createDetectedChannel(ChannelCategory.SMOKE, true)], DeviceCategory.SENSOR),
		]);
		const signal1 = await provider.getSignals();

		devicesService.findAll.mockResolvedValue([
			createDevice('d1', [createDetectedChannel(ChannelCategory.SMOKE, true)], DeviceCategory.THERMOSTAT),
		]);
		const signal2 = await provider.getSignals();

		expect(signal1.activeAlerts?.[0].id).toBe(signal2.activeAlerts?.[0].id);
		expect(signal1.activeAlerts?.[0].id).toBe(`sensor:d1:${SecurityAlertType.SMOKE}`);
	});

	// --- Rule-based detection: multi-property fallback ---

	it('should trigger CO alert via concentration threshold when detected is absent', async () => {
		// CO channel with only concentration property (no "detected" property)
		const channel = createChannel(ChannelCategory.CARBON_MONOXIDE, [
			createProperty(PropertyCategory.CONCENTRATION, 50),
		]);

		devicesService.findAll.mockResolvedValue([createDevice('d1', [channel])]);

		const signal = await provider.getSignals();

		expect(signal.activeAlertsCount).toBe(1);
		expect(signal.activeAlerts?.[0].type).toBe(SecurityAlertType.CO);
		expect(signal.hasCriticalAlert).toBe(true);
	});

	it('should NOT trigger CO alert when concentration is below threshold', async () => {
		const channel = createChannel(ChannelCategory.CARBON_MONOXIDE, [
			createProperty(PropertyCategory.CONCENTRATION, 20),
		]);

		devicesService.findAll.mockResolvedValue([createDevice('d1', [channel])]);

		const signal = await provider.getSignals();

		expect(signal.activeAlertsCount).toBe(0);
	});

	it('should prefer detected=true over concentration threshold (priority order)', async () => {
		// Both properties present: detected=true should win (it comes first in rules)
		const channel = createChannel(ChannelCategory.CARBON_MONOXIDE, [
			createProperty(PropertyCategory.DETECTED, true),
			createProperty(PropertyCategory.CONCENTRATION, 20), // Below threshold
		]);

		devicesService.findAll.mockResolvedValue([createDevice('d1', [channel])]);

		const signal = await provider.getSignals();

		expect(signal.activeAlertsCount).toBe(1);
		expect(signal.activeAlerts?.[0].type).toBe(SecurityAlertType.CO);
	});

	it('should trigger gas alert via status "in" operator', async () => {
		const channel = createChannel(ChannelCategory.GAS, [createProperty(PropertyCategory.STATUS, 'alarm')]);

		devicesService.findAll.mockResolvedValue([createDevice('d1', [channel])]);

		const signal = await provider.getSignals();

		expect(signal.activeAlertsCount).toBe(1);
		expect(signal.activeAlerts?.[0].type).toBe(SecurityAlertType.GAS);
	});

	it('should NOT trigger gas alert when status is not in the list', async () => {
		const channel = createChannel(ChannelCategory.GAS, [createProperty(PropertyCategory.STATUS, 'normal')]);

		devicesService.findAll.mockResolvedValue([createDevice('d1', [channel])]);

		const signal = await provider.getSignals();

		expect(signal.activeAlertsCount).toBe(0);
	});

	it('should return empty signal when rules map is empty', async () => {
		rulesLoader.getSensorRules.mockReturnValue(new Map());

		devicesService.findAll.mockResolvedValue([
			createDevice('d1', [createDetectedChannel(ChannelCategory.SMOKE, true)]),
		]);

		const signal = await provider.getSignals();

		expect(signal.activeAlertsCount).toBe(0);
		expect(signal.activeAlerts).toEqual([]);
	});
	// -- one physical sensor, several devices presenting it ---------------------------------------
	//
	// A virtual device that projects a physical sensor has a channel of that category too, and the
	// projection's value *is* the source's, so the walk reads one detector off two devices and files
	// two alerts under different ids. `mergeAlerts` de-duplicates by id downstream and cannot help,
	// because the ids differ precisely because the devices do.

	/** A property that reads another property's series, the way a projection does. */
	const projecting = (
		category: PropertyCategory,
		value: string | number | boolean,
		sourceId: string,
	): ChannelPropertyEntity => {
		const property = createProperty(category, value);

		property.id = `${sourceId}-projection`;
		// `type` is a getter on the entity, as it is on every plugin's subclass, so the discriminator the
		// registry keys on is shadowed rather than assigned.
		Object.defineProperty(property, 'type', { value: 'virtual-test' });
		(property as unknown as { sourcePropertyId: string }).sourcePropertyId = sourceId;

		return property;
	};

	const registerProjections = (module: TestingModule): void => {
		module.get(PropertyValueSourceRegistryService).register({
			getType: () => 'virtual-test',
			resolve: (property) => (property as unknown as { sourcePropertyId?: string }).sourcePropertyId ?? null,
		});
	};

	it('counts one sensor once, however many devices present it', async () => {
		registerProjections(testingModule);

		const source = createProperty(PropertyCategory.DETECTED, true);
		source.id = 'smoke-detector';

		devicesService.findAll.mockResolvedValue([
			createDevice('physical', [createChannel(ChannelCategory.SMOKE, [source], 'physical-smoke')]),
			createDevice('virtual', [
				createChannel(ChannelCategory.SMOKE, [projecting(PropertyCategory.DETECTED, true, 'smoke-detector')]),
			]),
		]);

		const signal = await provider.getSignals();

		expect(signal.activeAlertsCount).toBe(1);
	});

	// Splitting hides a source device once nothing of it is left unprojected, which is exactly when its
	// projection should speak for it: an alert naming a device that appears nowhere is one nobody can
	// act on.
	it('names the visible device rather than the hidden one', async () => {
		registerProjections(testingModule);

		const source = createProperty(PropertyCategory.DETECTED, true);
		source.id = 'smoke-detector';

		const physical = createDevice('physical', [createChannel(ChannelCategory.SMOKE, [source], 'physical-smoke')]);

		physical.hidden = true;

		devicesService.findAll.mockResolvedValue([
			physical,
			createDevice('virtual', [
				createChannel(ChannelCategory.SMOKE, [projecting(PropertyCategory.DETECTED, true, 'smoke-detector')]),
			]),
		]);

		const signal = await provider.getSignals();

		expect(signal.activeAlerts).toEqual([expect.objectContaining({ sourceDeviceId: 'virtual' })]);
	});

	// A partially split device stays visible for the channels it kept, but the sensor in question is
	// the one the operator deliberately moved into a room device.
	it('names the projection when both devices are visible', async () => {
		registerProjections(testingModule);

		const source = createProperty(PropertyCategory.DETECTED, true);
		source.id = 'smoke-detector';

		devicesService.findAll.mockResolvedValue([
			createDevice('physical', [createChannel(ChannelCategory.SMOKE, [source], 'physical-smoke')]),
			createDevice('virtual', [
				createChannel(ChannelCategory.SMOKE, [projecting(PropertyCategory.DETECTED, true, 'smoke-detector')]),
			]),
		]);

		const signal = await provider.getSignals();

		expect(signal.activeAlerts).toEqual([expect.objectContaining({ sourceDeviceId: 'virtual' })]);
	});

	// Nothing is dropped by de-duplication: suppressing a smoke alarm because somebody hid its device
	// is not de-duplication, and two detectors are two alerts however they are arranged.
	it('keeps a hidden device’s own sensor, and keeps two sensors two', async () => {
		const hidden = createDevice('hidden', [createDetectedChannel(ChannelCategory.SMOKE, true)]);

		hidden.hidden = true;

		devicesService.findAll.mockResolvedValue([
			hidden,
			createDevice('other', [createDetectedChannel(ChannelCategory.LEAK, true)]),
		]);

		const signal = await provider.getSignals();

		expect(signal.activeAlertsCount).toBe(2);
		expect(signal.activeAlerts.map((alert) => alert.sourceDeviceId).sort()).toEqual(['hidden', 'other']);
	});
	// The reviewer's case, and the reason identity cannot be the property that matched: the built-in CO
	// rule checks `detected` before `concentration`, so the physical channel matches on one and a
	// projection that took only the concentration matches on the other. Keyed by whichever matched,
	// they would be two sensors — and would collapse into one again the moment the readings changed.
	it('counts one sensor once when each device matches on a different property', async () => {
		registerProjections(testingModule);

		const detected = createProperty(PropertyCategory.DETECTED, true);
		const concentration = createProperty(PropertyCategory.CONCENTRATION, 40);

		devicesService.findAll.mockResolvedValue([
			createDevice('physical', [
				createChannel(ChannelCategory.CARBON_MONOXIDE, [detected, concentration], 'physical-co'),
			]),
			// Took the concentration and kept a local `detected` of its own, which reads false.
			createDevice('virtual', [
				createChannel(ChannelCategory.CARBON_MONOXIDE, [
					createProperty(PropertyCategory.DETECTED, false),
					projecting(PropertyCategory.CONCENTRATION, 40, concentration.id),
				]),
			]),
		]);

		const signal = await provider.getSignals();

		expect(signal.activeAlertsCount).toBe(1);
		expect(signal.activeAlerts).toEqual([expect.objectContaining({ sourceDeviceId: 'virtual' })]);
	});
	// Two sensors of one category on one device share an alert id by construction, and the id is what
	// survives downstream. The timestamp is not decoration on a life-safety path:
	// `SecurityStateListener.syncAckRecords()` reads it to decide whether an alert is a new occurrence,
	// so keeping the older of two smoke alerts leaves the second showing as acknowledged because the
	// first was.
	it('keeps the newest of two alerts that share an id', async () => {
		const older = createProperty(PropertyCategory.DETECTED, true);
		const newer = createProperty(PropertyCategory.DETECTED, true);

		older.value = new PropertyValueState(true, '2026-08-01T10:00:00.000Z');
		newer.value = new PropertyValueState(true, '2026-08-01T11:00:00.000Z');

		devicesService.findAll.mockResolvedValue([
			createDevice('d1', [
				createChannel(ChannelCategory.SMOKE, [older], 'smoke-a'),
				createChannel(ChannelCategory.SMOKE, [newer], 'smoke-b'),
			]),
		]);

		const signal = await provider.getSignals();

		expect(signal.activeAlertsCount).toBe(1);
		expect(signal.activeAlerts[0].timestamp).toBe('2026-08-01T11:00:00.000Z');
	});

	// `aggregateBounded()` hands the provider a scoped device set, so a hidden or out-of-scope source
	// device is simply not in it. Two virtual devices projecting different properties of one hidden
	// channel would then fall back to two property ids and be counted twice — while the same pair
	// counts once at home. A sensor's identity cannot depend on which pass is asking.
	it('counts one sensor once even when its source device is outside the pass', async () => {
		registerProjections(testingModule);

		// The source channel is nowhere in the devices below; only the read-back can place it.
		channelsPropertiesService.findOne.mockImplementation((id: string) =>
			Promise.resolve(
				id === 'co-detected' || id === 'co-concentration' ? { id, channel: { id: 'hidden-co-channel' } } : null,
			),
		);

		const signal = await provider.getSignals({
			devices: [
				createDevice('virtual-a', [
					createChannel(ChannelCategory.CARBON_MONOXIDE, [projecting(PropertyCategory.DETECTED, true, 'co-detected')]),
				]),
				createDevice('virtual-b', [
					createChannel(ChannelCategory.CARBON_MONOXIDE, [
						projecting(PropertyCategory.CONCENTRATION, 40, 'co-concentration'),
					]),
				]),
			],
			armedState: null,
		});

		expect(signal.activeAlertsCount).toBe(1);
	});
	// Who names the sensor and when it happened are separate questions, and answering them together got
	// the second one wrong. A rule with alternatives lets one device trigger on a fresh reading while
	// another still matches a stale one — so the projection can win the naming while the physical
	// channel holds the newer occurrence, and carrying the winner's stale timestamp would leave a new
	// life-safety event looking like the acknowledged one.
	it('carries the newest occurrence even when another device names the sensor', async () => {
		registerProjections(testingModule);

		const detected = createProperty(PropertyCategory.DETECTED, true);
		const concentration = createProperty(PropertyCategory.CONCENTRATION, 40);

		detected.value = new PropertyValueState(true, '2026-08-01T11:00:00.000Z');
		concentration.value = new PropertyValueState(40, '2026-08-01T10:00:00.000Z');

		const projectedConcentration = projecting(PropertyCategory.CONCENTRATION, 40, concentration.id);

		projectedConcentration.value = new PropertyValueState(40, '2026-08-01T10:00:00.000Z');

		devicesService.findAll.mockResolvedValue([
			createDevice('physical', [
				createChannel(ChannelCategory.CARBON_MONOXIDE, [detected, concentration], 'physical-co'),
			]),
			createDevice('virtual', [createChannel(ChannelCategory.CARBON_MONOXIDE, [projectedConcentration])]),
		]);

		const signal = await provider.getSignals();

		expect(signal.activeAlerts).toEqual([
			expect.objectContaining({ sourceDeviceId: 'virtual', timestamp: '2026-08-01T11:00:00.000Z' }),
		]);
	});

	// -- camera detections, per type ---------------------------------------------------------------
	//
	// Object and sound detections are one channel per type, and the builtin rules guard each one on its
	// type. These cases run the real builtin YAML through the real loader, so they also prove the defaults.

	describe('camera detections', () => {
		beforeEach(() => {
			rulesLoader.getSensorRules.mockReturnValue(loadBuiltinRules());
		});

		it('keeps motion, person and glass break on one camera as three alerts', async () => {
			devicesService.findAll.mockResolvedValue([
				createCamera('cam', 'Front door', [
					createDetectedChannel(ChannelCategory.MOTION, true),
					createTypedDetectionChannel(ChannelCategory.OBJECT_DETECTION, 'person', true),
					createTypedDetectionChannel(ChannelCategory.OBJECT_DETECTION, 'animal', false),
					createTypedDetectionChannel(ChannelCategory.SOUND_DETECTION, 'glass_break', true),
				]),
			]);

			const signal = await provider.getSignals({ armedState: ArmedState.ARMED_AWAY });

			expect(signal.activeAlertsCount).toBe(3);
			expect(signal.activeAlerts?.map((alert) => [alert.id, alert.type, alert.severity]).sort()).toEqual([
				['sensor:cam:intrusion', SecurityAlertType.INTRUSION, Severity.WARNING],
				['sensor:cam:intrusion:glass_break', SecurityAlertType.INTRUSION, Severity.CRITICAL],
				['sensor:cam:intrusion:person', SecurityAlertType.INTRUSION, Severity.WARNING],
			]);
			expect(signal.hasCriticalAlert).toBe(true);
		});

		it('raises no alert for an animal-only detection', async () => {
			devicesService.findAll.mockResolvedValue([
				createCamera('cam', 'Garden', [
					createTypedDetectionChannel(ChannelCategory.OBJECT_DETECTION, 'animal', true),
					createTypedDetectionChannel(ChannelCategory.OBJECT_DETECTION, 'person', false),
				]),
			]);

			const signal = await provider.getSignals({ armedState: ArmedState.ARMED_AWAY });

			expect(signal.activeAlertsCount).toBe(0);
			expect(signal.activeAlerts).toEqual([]);
		});

		it('raises no alert for the default no-alert types', async () => {
			devicesService.findAll.mockResolvedValue([
				createCamera('cam', 'Porch', [
					...['animal', 'package', 'face', 'license_plate', 'unknown'].map((type) =>
						createTypedDetectionChannel(ChannelCategory.OBJECT_DETECTION, type, true),
					),
					...['siren', 'baby_cry', 'speech', 'dog_bark', 'car_horn', 'unknown'].map((type) =>
						createTypedDetectionChannel(ChannelCategory.SOUND_DETECTION, type, true),
					),
				]),
			]);

			const signal = await provider.getSignals({ armedState: ArmedState.ARMED_AWAY });

			expect(signal.activeAlerts).toEqual([]);
		});

		it('raises the vehicle and burglar alarm defaults', async () => {
			devicesService.findAll.mockResolvedValue([
				createCamera('cam', 'Driveway', [
					createTypedDetectionChannel(ChannelCategory.OBJECT_DETECTION, 'vehicle', true),
					createTypedDetectionChannel(ChannelCategory.SOUND_DETECTION, 'burglar_alarm', true),
				]),
			]);

			const signal = await provider.getSignals({ armedState: ArmedState.ARMED_AWAY });

			expect(signal.activeAlerts?.map((alert) => [alert.id, alert.severity]).sort()).toEqual([
				['sensor:cam:intrusion:burglar_alarm', Severity.CRITICAL],
				['sensor:cam:intrusion:vehicle', Severity.INFO],
			]);
		});

		it('raises an animal alert once a user override promotes it', async () => {
			const rules = loadBuiltinRules();

			rules.get(ChannelCategory.OBJECT_DETECTION)?.push({
				channelCategory: ChannelCategory.OBJECT_DETECTION,
				subtype: 'animal',
				alertType: SecurityAlertType.INTRUSION,
				severity: Severity.INFO,
				when: [{ property: PropertyCategory.OBJECT_TYPE, operator: 'eq', value: 'animal' }],
				properties: [{ property: PropertyCategory.DETECTED, operator: 'eq', value: true }],
			});
			rulesLoader.getSensorRules.mockReturnValue(rules);

			devicesService.findAll.mockResolvedValue([
				createCamera('cam', 'Garden', [createTypedDetectionChannel(ChannelCategory.OBJECT_DETECTION, 'animal', true)]),
			]);

			const signal = await provider.getSignals({ armedState: ArmedState.ARMED_AWAY });

			expect(signal.activeAlerts).toEqual([
				expect.objectContaining({
					id: 'sensor:cam:intrusion:animal',
					severity: Severity.INFO,
					message: 'Animal detected by Garden',
				}),
			]);
		});

		it('does not trigger when the type is missing or different, or nothing is detected', async () => {
			devicesService.findAll.mockResolvedValue([
				createCamera('cam', 'Front door', [
					createTypedDetectionChannel(ChannelCategory.OBJECT_DETECTION, null, true),
					createChannel(ChannelCategory.OBJECT_DETECTION, [createProperty(PropertyCategory.DETECTED, true)]),
					createTypedDetectionChannel(ChannelCategory.OBJECT_DETECTION, 'person', false),
					createTypedDetectionChannel(ChannelCategory.SOUND_DETECTION, 'siren', true),
				]),
			]);

			const signal = await provider.getSignals({ armedState: ArmedState.ARMED_AWAY });

			expect(signal.activeAlerts).toEqual([]);
		});

		it('keeps two per-type rules of one alert type matching one channel as two alerts', async () => {
			const rules = loadBuiltinRules();

			rules.get(ChannelCategory.OBJECT_DETECTION)?.push({
				channelCategory: ChannelCategory.OBJECT_DETECTION,
				subtype: 'anyone',
				alertType: SecurityAlertType.INTRUSION,
				severity: Severity.CRITICAL,
				when: [{ property: PropertyCategory.OBJECT_TYPE, operator: 'in', value: ['person', 'vehicle'] }],
				properties: [{ property: PropertyCategory.DETECTED, operator: 'eq', value: true }],
			});
			rulesLoader.getSensorRules.mockReturnValue(rules);

			devicesService.findAll.mockResolvedValue([
				createCamera('cam', 'Front door', [
					createTypedDetectionChannel(ChannelCategory.OBJECT_DETECTION, 'person', true),
				]),
			]);

			const signal = await provider.getSignals({ armedState: ArmedState.ARMED_AWAY });

			expect(signal.activeAlerts?.map((alert) => [alert.id, alert.severity, alert.message]).sort()).toEqual([
				['sensor:cam:intrusion:anyone', Severity.CRITICAL, 'Anyone detected by Front door'],
				['sensor:cam:intrusion:person', Severity.WARNING, 'Person detected by Front door'],
			]);
		});

		describe('occurrence time of a guarded rule', () => {
			const setReadings = (detected: [boolean, string], distance: [number, string] | null): void => {
				detectedProperty.value = new PropertyValueState(...detected);

				if (distance !== null) {
					distanceProperty.value = new PropertyValueState(...distance);
				}

				devicesService.findAll.mockResolvedValue([
					createCamera('cam', 'Hall', [
						createChannel(
							ChannelCategory.MOTION,
							distance === null ? [detectedProperty] : [detectedProperty, distanceProperty],
							'motion',
						),
					]),
				]);
			};

			const alertTimes = async (): Promise<string[]> => {
				const signal = await provider.getSignals({ armedState: ArmedState.ARMED_AWAY });

				return (signal.activeAlerts ?? []).map((alert) => alert.timestamp);
			};

			const seeGuardNotMatching = async (): Promise<void> => {
				setReadings([true, '2026-12-17T10:00:00.000Z'], [1, '2026-12-17T10:00:00.000Z']);
				expect(await alertTimes()).toEqual([]);
			};

			let detectedProperty: ChannelPropertyEntity;
			let distanceProperty: ChannelPropertyEntity;

			beforeEach(() => {
				const rules = loadBuiltinRules();

				rules.set(ChannelCategory.MOTION, [
					{
						channelCategory: ChannelCategory.MOTION,
						subtype: 'near',
						alertType: SecurityAlertType.INTRUSION,
						severity: Severity.WARNING,
						when: [{ property: PropertyCategory.DISTANCE, operator: 'gte', value: 2 }],
						properties: [{ property: PropertyCategory.DETECTED, operator: 'eq', value: true }],
					},
				]);
				rulesLoader.getSensorRules.mockReturnValue(rules);

				detectedProperty = createProperty(PropertyCategory.DETECTED, true);
				distanceProperty = createProperty(PropertyCategory.DISTANCE, 3);
			});

			it('is when the guard started matching after the trigger', async () => {
				await seeGuardNotMatching();

				setReadings([true, '2026-12-17T10:00:00.000Z'], [3, '2026-12-17T10:05:00.000Z']);
				expect(await alertTimes()).toEqual(['2026-12-17T10:05:00.000Z']);
			});

			it('does not move when a matching guard is reported again', async () => {
				await seeGuardNotMatching();

				setReadings([true, '2026-12-17T10:00:00.000Z'], [3, '2026-12-17T10:05:00.000Z']);
				expect(await alertTimes()).toEqual(['2026-12-17T10:05:00.000Z']);

				// The same value again, then another value that still matches.
				setReadings([true, '2026-12-17T10:00:00.000Z'], [3, '2026-12-17T10:06:00.000Z']);
				expect(await alertTimes()).toEqual(['2026-12-17T10:05:00.000Z']);

				setReadings([true, '2026-12-17T10:00:00.000Z'], [4, '2026-12-17T10:07:00.000Z']);
				expect(await alertTimes()).toEqual(['2026-12-17T10:05:00.000Z']);
			});

			it('moves when the guard stops matching and starts again', async () => {
				await seeGuardNotMatching();

				setReadings([true, '2026-12-17T10:00:00.000Z'], [3, '2026-12-17T10:05:00.000Z']);
				await alertTimes();

				setReadings([true, '2026-12-17T10:00:00.000Z'], [1, '2026-12-17T10:06:00.000Z']);
				expect(await alertTimes()).toEqual([]);

				setReadings([true, '2026-12-17T10:00:00.000Z'], [3, '2026-12-17T10:07:00.000Z']);
				expect(await alertTimes()).toEqual(['2026-12-17T10:07:00.000Z']);
			});

			it('is the trigger time when the trigger comes after the guard', async () => {
				setReadings([false, '2026-12-17T10:00:00.000Z'], [3, '2026-12-17T10:05:00.000Z']);
				expect(await alertTimes()).toEqual([]);

				setReadings([true, '2026-12-17T10:08:00.000Z'], [3, '2026-12-17T10:09:00.000Z']);
				expect(await alertTimes()).toEqual(['2026-12-17T10:08:00.000Z']);
			});

			it('does not move after a pass that did not load the guard property', async () => {
				await seeGuardNotMatching();

				setReadings([true, '2026-12-17T10:00:00.000Z'], [3, '2026-12-17T10:05:00.000Z']);
				await alertTimes();

				setReadings([true, '2026-12-17T10:00:00.000Z'], null);
				expect(await alertTimes()).toEqual([]);

				setReadings([true, '2026-12-17T10:00:00.000Z'], [3, '2026-12-17T10:06:00.000Z']);
				expect(await alertTimes()).toEqual(['2026-12-17T10:05:00.000Z']);
			});

			it('is the trigger time when the guard already matched when first seen, as after a restart', async () => {
				setReadings([true, '2026-12-17T10:00:00.000Z'], [3, '2026-12-17T10:30:00.000Z']);
				expect(await alertTimes()).toEqual(['2026-12-17T10:00:00.000Z']);

				setReadings([true, '2026-12-17T10:00:00.000Z'], [3, '2026-12-17T10:31:00.000Z']);
				expect(await alertTimes()).toEqual(['2026-12-17T10:00:00.000Z']);
			});

			it('does not move when a matching trigger is reported again', async () => {
				setReadings([false, '2026-12-17T10:00:00.000Z'], [3, '2026-12-17T10:00:00.000Z']);
				expect(await alertTimes()).toEqual([]);

				setReadings([true, '2026-12-17T10:08:00.000Z'], [3, '2026-12-17T10:00:00.000Z']);
				expect(await alertTimes()).toEqual(['2026-12-17T10:08:00.000Z']);

				setReadings([true, '2026-12-17T10:09:00.000Z'], [3, '2026-12-17T10:00:00.000Z']);
				expect(await alertTimes()).toEqual(['2026-12-17T10:08:00.000Z']);
			});

			it('moves when the trigger stops matching and starts again', async () => {
				setReadings([true, '2026-12-17T10:08:00.000Z'], [3, '2026-12-17T10:00:00.000Z']);
				expect(await alertTimes()).toEqual(['2026-12-17T10:08:00.000Z']);

				setReadings([false, '2026-12-17T10:09:00.000Z'], [3, '2026-12-17T10:00:00.000Z']);
				expect(await alertTimes()).toEqual([]);

				setReadings([true, '2026-12-17T10:10:00.000Z'], [3, '2026-12-17T10:00:00.000Z']);
				expect(await alertTimes()).toEqual(['2026-12-17T10:10:00.000Z']);
			});

			it('does not move after an overlapping pass that read an older state', async () => {
				await seeGuardNotMatching();

				setReadings([true, '2026-12-17T10:00:00.000Z'], [3, '2026-12-17T10:05:00.000Z']);
				expect(await alertTimes()).toEqual(['2026-12-17T10:05:00.000Z']);

				// The older reading arrives late, then the device repeats its current value.
				setReadings([true, '2026-12-17T10:00:00.000Z'], [1, '2026-12-17T10:00:00.000Z']);
				await alertTimes();

				setReadings([true, '2026-12-17T10:00:00.000Z'], [3, '2026-12-17T10:06:00.000Z']);
				expect(await alertTimes()).toEqual(['2026-12-17T10:05:00.000Z']);
			});

			it('is the latest trigger reading for a rule without a subtype or a guard when the start of the value is not known', async () => {
				rulesLoader.getSensorRules.mockReturnValue(loadBuiltinRules());

				setReadings([true, '2026-12-17T10:00:00.000Z'], null);
				expect(await alertTimes()).toEqual(['2026-12-17T10:00:00.000Z']);

				setReadings([true, '2026-12-17T10:01:00.000Z'], null);
				expect(await alertTimes()).toEqual(['2026-12-17T10:01:00.000Z']);
			});

			it('is when the value started, for a rule without a subtype or a guard that is reported again', async () => {
				rulesLoader.getSensorRules.mockReturnValue(loadBuiltinRules());
				propertyValueService.readValueSince.mockReturnValue('2026-12-17T10:00:00.000Z');

				setReadings([true, '2026-12-17T10:01:00.000Z'], null);
				expect(await alertTimes()).toEqual(['2026-12-17T10:00:00.000Z']);

				setReadings([true, '2026-12-17T10:02:00.000Z'], null);
				expect(await alertTimes()).toEqual(['2026-12-17T10:00:00.000Z']);

				// Another value, such as a rising concentration, is a new occurrence
				propertyValueService.readValueSince.mockReturnValue('2026-12-17T10:03:00.000Z');
				expect(await alertTimes()).toEqual(['2026-12-17T10:03:00.000Z']);
			});

			it('is when the guard started matching, also when that was before a restart', async () => {
				propertyValueService.readValueSince.mockImplementation((property: ChannelPropertyEntity) =>
					property.id === distanceProperty.id ? '2026-12-17T10:05:00.000Z' : '2026-12-17T10:00:00.000Z',
				);

				setReadings([true, '2026-12-17T10:30:00.000Z'], [3, '2026-12-17T10:30:00.000Z']);
				expect(await alertTimes()).toEqual(['2026-12-17T10:05:00.000Z']);
			});

			it('is the newest start among the matching triggers of a rule without a subtype or a guard', async () => {
				const detected = createProperty(PropertyCategory.DETECTED, true);
				const concentration = createProperty(PropertyCategory.CONCENTRATION, 60);

				rulesLoader.getSensorRules.mockReturnValue(loadBuiltinRules());
				devicesService.findAll.mockResolvedValue([
					createDevice('d1', [createChannel(ChannelCategory.CARBON_MONOXIDE, [detected, concentration])]),
				]);
				propertyValueService.readValueSince.mockImplementation((property: ChannelPropertyEntity) =>
					property.id === concentration.id ? '2026-12-17T10:05:00.000Z' : '2026-12-17T10:00:00.000Z',
				);

				const signal = await provider.getSignals();

				expect(signal.activeAlerts?.map((alert) => alert.timestamp)).toEqual(['2026-12-17T10:05:00.000Z']);
			});

			it('is when the trigger started when it was reported again before the first pass, as after a restart', async () => {
				propertyValueService.readValueSince.mockImplementation((property: ChannelPropertyEntity) =>
					property.id === detectedProperty.id ? '2026-12-17T10:00:00.000Z' : null,
				);

				setReadings([true, '2026-12-17T10:30:00.000Z'], [3, '2026-12-17T10:30:00.000Z']);
				expect(await alertTimes()).toEqual(['2026-12-17T10:00:00.000Z']);
			});

			it('is forgotten with the deleted guard property', async () => {
				await seeGuardNotMatching();

				setReadings([true, '2026-12-17T10:00:00.000Z'], [3, '2026-12-17T10:05:00.000Z']);
				await alertTimes();

				provider.handlePropertyDeleted(distanceProperty);

				setReadings([true, '2026-12-17T10:00:00.000Z'], [3, '2026-12-17T10:06:00.000Z']);
				expect(await alertTimes()).toEqual(['2026-12-17T10:00:00.000Z']);
			});
		});

		it('lowers person and glass break alerts to info when disarmed, like motion', async () => {
			devicesService.findAll.mockResolvedValue([
				createCamera('cam', 'Front door', [
					createDetectedChannel(ChannelCategory.MOTION, true),
					createTypedDetectionChannel(ChannelCategory.OBJECT_DETECTION, 'person', true),
					createTypedDetectionChannel(ChannelCategory.SOUND_DETECTION, 'glass_break', true),
				]),
			]);

			const signal = await provider.getSignals({ armedState: ArmedState.DISARMED });

			expect(signal.activeAlerts?.map((alert) => alert.severity)).toEqual([
				Severity.INFO,
				Severity.INFO,
				Severity.INFO,
			]);
			expect(signal.hasCriticalAlert).toBe(false);
		});

		it('names the detection type and the device in the message', async () => {
			devicesService.findAll.mockResolvedValue([
				createCamera('cam', 'Front door', [
					createDetectedChannel(ChannelCategory.MOTION, true),
					createTypedDetectionChannel(ChannelCategory.OBJECT_DETECTION, 'person', true),
					createTypedDetectionChannel(ChannelCategory.SOUND_DETECTION, 'glass_break', true),
				]),
			]);

			const signal = await provider.getSignals({ armedState: ArmedState.ARMED_AWAY });
			const messages = new Map(signal.activeAlerts?.map((alert) => [alert.id, alert.message]));

			expect(messages.get('sensor:cam:intrusion:person')).toBe('Person detected by Front door');
			expect(messages.get('sensor:cam:intrusion:glass_break')).toBe('Glass break detected by Front door');
			// An alert of an existing rule keeps today's output: no message.
			expect(messages.get('sensor:cam:intrusion')).toBeUndefined();
		});

		it('keeps the alert ids of every existing rule', async () => {
			devicesService.findAll.mockResolvedValue([
				createDevice('dev', [
					createDetectedChannel(ChannelCategory.SMOKE, true),
					createDetectedChannel(ChannelCategory.CARBON_MONOXIDE, true),
					createDetectedChannel(ChannelCategory.LEAK, true),
					createDetectedChannel(ChannelCategory.GAS, true),
					createDetectedChannel(ChannelCategory.CONTACT, true),
				]),
				createDevice('motion-dev', [createDetectedChannel(ChannelCategory.MOTION, true)]),
				createDevice('occupancy-dev', [createDetectedChannel(ChannelCategory.OCCUPANCY, true)]),
			]);

			const signal = await provider.getSignals({ armedState: ArmedState.ARMED_AWAY });

			expect(signal.activeAlerts?.map((alert) => alert.id).sort()).toEqual([
				'sensor:dev:co',
				'sensor:dev:entry_open',
				'sensor:dev:gas',
				'sensor:dev:smoke',
				'sensor:dev:water_leak',
				'sensor:motion-dev:intrusion',
				'sensor:occupancy-dev:intrusion',
			]);
			expect(signal.activeAlerts?.every((alert) => alert.message === undefined)).toBe(true);
		});

		it('counts a projected person channel once with its source', async () => {
			registerProjections(testingModule);

			const detected = createProperty(PropertyCategory.DETECTED, true);
			const objectType = createProperty(PropertyCategory.OBJECT_TYPE, 'person');

			devicesService.findAll.mockResolvedValue([
				createCamera('cam', 'Front door', [
					createChannel(ChannelCategory.OBJECT_DETECTION, [detected, objectType], 'cam-person'),
				]),
				createDevice(
					'virtual',
					[
						createChannel(ChannelCategory.OBJECT_DETECTION, [
							projecting(PropertyCategory.DETECTED, true, detected.id),
							projecting(PropertyCategory.OBJECT_TYPE, 'person', objectType.id),
						]),
					],
					DeviceCategory.CAMERA,
				),
			]);

			const signal = await provider.getSignals({ armedState: ArmedState.ARMED_AWAY });

			expect(signal.activeAlerts).toEqual([
				expect.objectContaining({ id: 'sensor:virtual:intrusion:person', sourceDeviceId: 'virtual' }),
			]);
		});

		it('raises no alert for a doorbell ring', async () => {
			const doorbell = createDevice(
				'bell',
				[createChannel(ChannelCategory.DOORBELL, [createProperty(PropertyCategory.EVENT, 'single_press')])],
				DeviceCategory.DOORBELL,
			);

			devicesService.findAll.mockResolvedValue([doorbell]);

			const signal = await provider.getSignals({ armedState: ArmedState.ARMED_AWAY });

			expect(signal.activeAlerts).toEqual([]);
		});
	});

	afterEach(async () => {
		const moduleToClose = module;
		module = undefined;
		await moduleToClose?.close();
	});
});
