import { Test, TestingModule } from '@nestjs/testing';

import { ChannelCategory, DeviceCategory, PropertyCategory } from '../../devices/devices.constants';
import { DevicesService } from '../../devices/services/devices.service';
import { PropertyValueSourceRegistryService } from '../../devices/services/property-value-source.registry.service';
import { PropertyValueService } from '../../devices/services/property-value.service';
import { AlarmState, ArmedState, SecurityAlertType, Severity } from '../security.constants';

import { AlarmSecurityProvider } from './alarm-security.provider';

function makeProperty(category: PropertyCategory, value: string | number | boolean | null) {
	return {
		id: `prop-${category}`,
		category,
		value: value != null ? { value } : null,
	};
}

function makeAlarmDevice(
	id: string,
	properties: ReturnType<typeof makeProperty>[],
	channelCategory: ChannelCategory = ChannelCategory.ALARM,
) {
	return {
		id,
		category: DeviceCategory.ALARM,
		channels: [
			{
				id: `channel-${id}`,
				category: channelCategory,
				properties: properties.map((property) => ({ ...property, id: `${id}:${property.id}` })),
			},
		],
	};
}

describe('AlarmSecurityProvider', () => {
	let module: TestingModule | undefined;
	let provider: AlarmSecurityProvider;
	let devicesService: { findAll: jest.Mock };
	let valueSourceRegistry: { resolve: jest.Mock };
	let propertyValueService: { readValueSince: jest.Mock };

	beforeEach(async () => {
		devicesService = { findAll: jest.fn().mockResolvedValue([]) };
		propertyValueService = { readValueSince: jest.fn().mockReturnValue(null) };
		valueSourceRegistry = { resolve: jest.fn((property: { id: string }) => property.id) };

		module = await Test.createTestingModule({
			providers: [
				AlarmSecurityProvider,
				{ provide: DevicesService, useValue: devicesService },
				{ provide: PropertyValueService, useValue: propertyValueService },
				{ provide: PropertyValueSourceRegistryService, useValue: valueSourceRegistry },
			],
		}).compile();

		provider = module.get<AlarmSecurityProvider>(AlarmSecurityProvider);
	});

	it('deduplicates source/projection alerts and prefers the visible projection in either input order', async () => {
		const source = { ...makeAlarmDevice('a-source', [makeProperty(PropertyCategory.TRIGGERED, true)]), hidden: true };
		const projection = makeAlarmDevice('z-projection', [makeProperty(PropertyCategory.TRIGGERED, true)]);
		valueSourceRegistry.resolve.mockImplementation((property: { id: string }) =>
			property.id.replace('z-projection:', 'a-source:'),
		);
		for (const devices of [
			[source, projection],
			[projection, source],
		]) {
			devicesService.findAll.mockResolvedValue(devices);
			const signal = await provider.getSignals();
			expect(signal.activeAlertsCount).toBe(1);
			expect(signal.activeAlerts?.[0].sourceDeviceId).toBe('z-projection');
			expect(signal.hasCriticalAlert).toBe(true);
		}
	});

	it('keeps independent hidden-source tamper and projected fault alerts', async () => {
		const source = {
			...makeAlarmDevice('source', [
				makeProperty(PropertyCategory.TRIGGERED, true),
				makeProperty(PropertyCategory.TAMPERED, true),
			]),
			hidden: true,
		};
		const projection = makeAlarmDevice('projection', [
			makeProperty(PropertyCategory.TRIGGERED, true),
			makeProperty(PropertyCategory.FAULT, 1),
		]);
		valueSourceRegistry.resolve.mockImplementation((property: { id: string; category: PropertyCategory }) =>
			property.category === PropertyCategory.TRIGGERED ? `shared:${property.category}` : property.id,
		);
		devicesService.findAll.mockResolvedValue([source, projection]);
		const signal = await provider.getSignals();
		expect(signal.activeAlertsCount).toBe(3);
		expect(signal.activeAlerts).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ sourceDeviceId: 'source', type: SecurityAlertType.TAMPER }),
				expect.objectContaining({ sourceDeviceId: 'projection', type: SecurityAlertType.INTRUSION }),
				expect.objectContaining({ sourceDeviceId: 'projection', type: SecurityAlertType.FAULT }),
			]),
		);
	});

	it('retains hidden alarms without a projection and distinct alarms with the same values', async () => {
		devicesService.findAll.mockResolvedValue([
			{ ...makeAlarmDevice('hidden', [makeProperty(PropertyCategory.TRIGGERED, true)]), hidden: true },
			makeAlarmDevice('visible', [makeProperty(PropertyCategory.TRIGGERED, true)]),
		]);
		const signal = await provider.getSignals();
		expect(signal.activeAlertsCount).toBe(2);
	});

	it('does not lose an independent intrusion measurement on a partly mapped hidden alarm', async () => {
		devicesService.findAll.mockResolvedValue([
			{
				...makeAlarmDevice('source', [
					makeProperty(PropertyCategory.ALARM_STATE, 'triggered'),
					makeProperty(PropertyCategory.TRIGGERED, true),
				]),
				hidden: true,
			},
			makeAlarmDevice('projection', [makeProperty(PropertyCategory.TRIGGERED, true)]),
		]);
		valueSourceRegistry.resolve.mockImplementation((property: { id: string }) =>
			property.id.replace('projection:', 'source:'),
		);
		const signal = await provider.getSignals();
		expect(signal.activeAlertsCount).toBe(2);
		expect(signal.activeAlerts?.map((alert) => alert.sourceDeviceId).sort()).toEqual(['projection', 'source']);
	});

	it('retains safety alerts when a value-source resolver fails', async () => {
		devicesService.findAll.mockResolvedValue([
			{ ...makeAlarmDevice('hidden', [makeProperty(PropertyCategory.TRIGGERED, true)]), hidden: true },
		]);
		valueSourceRegistry.resolve.mockImplementation(() => {
			throw new Error('unavailable resolver');
		});
		const signal = await provider.getSignals();
		expect(signal.activeAlertsCount).toBe(1);
		expect(signal.hasCriticalAlert).toBe(true);
	});

	it('uses the newest duplicate condition timestamp even when the projection names the alert', async () => {
		const source = { ...makeAlarmDevice('source', [makeProperty(PropertyCategory.TRIGGERED, true)]), hidden: true };
		const projection = makeAlarmDevice('projection', [makeProperty(PropertyCategory.TRIGGERED, true)]);
		Object.assign(source.channels[0].properties[0].value, { lastUpdated: '2026-10-12T10:00:00.000Z' });
		Object.assign(projection.channels[0].properties[0].value, { lastUpdated: '2026-10-12T09:00:00.000Z' });
		valueSourceRegistry.resolve.mockImplementation((property: { id: string }) =>
			property.id.replace('projection:', 'source:'),
		);
		devicesService.findAll.mockResolvedValue([source, projection]);
		const signal = await provider.getSignals();
		expect(signal.activeAlerts).toEqual([
			expect.objectContaining({ sourceDeviceId: 'projection', timestamp: '2026-10-12T10:00:00.000Z' }),
		]);
	});

	it.each([
		{ type: SecurityAlertType.INTRUSION, category: PropertyCategory.TRIGGERED, value: true },
		{ type: SecurityAlertType.TAMPER, category: PropertyCategory.TAMPERED, value: true },
		{ type: SecurityAlertType.FAULT, category: PropertyCategory.FAULT, value: 1 },
	])('keeps a $type alert timestamp stable when an unrelated lastEvent is newer', async ({ type, category, value }) => {
		const condition = makeProperty(category, value);
		Object.assign(condition.value, { lastUpdated: '2026-10-12T10:00:00.000Z' });
		const lastEvent = makeProperty(
			PropertyCategory.LAST_EVENT,
			JSON.stringify({ type: 'unrelated-event', timestamp: '2026-10-12T11:00:00.000Z' }),
		);
		devicesService.findAll.mockResolvedValue([makeAlarmDevice('dev-1', [condition, lastEvent])]);

		const signal = await provider.getSignals();

		expect(signal.activeAlerts).toEqual([expect.objectContaining({ type, timestamp: '2026-10-12T10:00:00.000Z' })]);
	});

	it('falls back to lastEvent when an active condition has no property timestamp', async () => {
		devicesService.findAll.mockResolvedValue([
			makeAlarmDevice('dev-1', [
				makeProperty(PropertyCategory.TRIGGERED, true),
				makeProperty(
					PropertyCategory.LAST_EVENT,
					JSON.stringify({ type: 'intrusion', timestamp: '2026-10-12T11:00:00.000Z' }),
				),
			]),
		]);

		const signal = await provider.getSignals();

		expect(signal.activeAlerts?.[0]).toEqual(
			expect.objectContaining({ type: SecurityAlertType.INTRUSION, timestamp: '2026-10-12T11:00:00.000Z' }),
		);
	});

	it('keeps the current-time fallback when neither the condition nor lastEvent has a timestamp', async () => {
		const before = new Date().toISOString();
		devicesService.findAll.mockResolvedValue([
			makeAlarmDevice('dev-1', [makeProperty(PropertyCategory.TRIGGERED, true)]),
		]);

		const signal = await provider.getSignals();

		const after = new Date().toISOString();
		const timestamp = signal.activeAlerts?.[0]?.timestamp;
		expect(timestamp).toBeDefined();
		expect(Date.parse(timestamp)).toBeGreaterThanOrEqual(Date.parse(before));
		expect(Date.parse(timestamp)).toBeLessThanOrEqual(Date.parse(after));
	});

	it('names the alerts that can not be decided while a property has no known value', async () => {
		const device = (tampered: boolean | null, triggered: boolean | null) =>
			makeAlarmDevice('a', [
				makeProperty(PropertyCategory.TAMPERED, tampered),
				makeProperty(PropertyCategory.TRIGGERED, triggered),
				makeProperty(PropertyCategory.ALARM_STATE, null),
			]);

		devicesService.findAll.mockResolvedValue([device(null, null)]);
		expect((await provider.getSignals()).undecidedAlertIds).toEqual(['alarm:a:intrusion', 'alarm:a:tamper']);

		// An alert that is raised is decided, whatever its other properties say
		devicesService.findAll.mockResolvedValue([device(false, true)]);
		expect((await provider.getSignals()).undecidedAlertIds).toEqual([]);
	});

	it('dates an intrusion by the property that raised it, not by one that says otherwise', async () => {
		const device = makeAlarmDevice('a', [
			makeProperty(PropertyCategory.TRIGGERED, false),
			makeProperty(PropertyCategory.ALARM_STATE, 'triggered'),
		]);
		devicesService.findAll.mockResolvedValue([device]);
		propertyValueService.readValueSince.mockImplementation((property: { category: PropertyCategory }) =>
			property.category === PropertyCategory.ALARM_STATE ? '2026-12-17T10:30:00.000Z' : '2026-12-17T10:00:00.000Z',
		);

		expect((await provider.getSignals()).activeAlerts?.[0].timestamp).toBe('2026-12-17T10:30:00.000Z');
	});

	it.each([
		['an intrusion', 'first', PropertyCategory.ALARM_STATE, 'triggered', PropertyCategory.TRIGGERED, true, '10:00'],
		['a fault', 'newest', PropertyCategory.ACTIVE, false, PropertyCategory.FAULT, 3, '10:30'],
	])('dates %s by the %s of its properties', async (_alert, _which, first, firstValue, second, secondValue, time) => {
		devicesService.findAll.mockResolvedValue([
			makeAlarmDevice('a', [makeProperty(first, firstValue), makeProperty(second, secondValue)]),
		]);
		propertyValueService.readValueSince.mockImplementation((property: { category: PropertyCategory }) =>
			property.category === first ? '2026-12-17T10:00:00.000Z' : '2026-12-17T10:30:00.000Z',
		);

		expect((await provider.getSignals()).activeAlerts?.[0].timestamp).toBe(`2026-12-17T${time}:00.000Z`);
	});

	it('keeps the start of an intrusion until all its properties are over', async () => {
		const since = async (triggeredSince: string | null, alarmStateSince: string | null) => {
			devicesService.findAll.mockResolvedValue([
				makeAlarmDevice('a', [
					makeProperty(PropertyCategory.TRIGGERED, triggeredSince !== null),
					makeProperty(PropertyCategory.ALARM_STATE, alarmStateSince !== null ? 'triggered' : 'idle'),
				]),
			]);
			propertyValueService.readValueSince.mockImplementation((property: { category: PropertyCategory }) =>
				property.category === PropertyCategory.TRIGGERED ? triggeredSince : alarmStateSince,
			);

			return (await provider.getSignals()).activeAlerts?.[0]?.timestamp;
		};

		const [first, second, third] = ['10:00', '10:30', '11:00'].map((time) => `2026-12-17T${time}:00.000Z`);

		expect(await since(first, null)).toBe(first);
		expect(await since(first, second)).toBe(first);
		expect(await since(null, second)).toBe(first);

		// Both were over in between, whether or not that was seen
		expect(await since(null, third)).toBe(third);
		expect(await since(null, null)).toBeUndefined();
		expect(await since(second, null)).toBe(second);
	});

	it('dates an alert by when the value started, not by its last repeat', async () => {
		const device = makeAlarmDevice('a', [makeProperty(PropertyCategory.TAMPERED, true)]);
		Object.assign(device.channels[0].properties[0].value ?? {}, { lastUpdated: '2026-12-17T10:30:00.000Z' });
		devicesService.findAll.mockResolvedValue([device]);
		propertyValueService.readValueSince.mockReturnValue('2026-12-17T10:00:00.000Z');

		expect((await provider.getSignals()).activeAlerts?.[0].timestamp).toBe('2026-12-17T10:00:00.000Z');
	});

	it('should return key "alarm"', () => {
		expect(provider.getKey()).toBe('alarm');
	});

	it('should return empty signal when no alarm devices exist', async () => {
		devicesService.findAll.mockResolvedValue([{ id: 'dev-1', category: DeviceCategory.LIGHTING, channels: [] }]);

		const signal = await provider.getSignals();

		expect(signal).toEqual({});
	});

	it('should map armedState from state property', async () => {
		devicesService.findAll.mockResolvedValue([
			makeAlarmDevice('dev-1', [makeProperty(PropertyCategory.STATE, 'armed_away')]),
		]);

		const signal = await provider.getSignals();

		expect(signal.armedState).toBe(ArmedState.ARMED_AWAY);
	});

	it('should return armedState null when state property missing', async () => {
		devicesService.findAll.mockResolvedValue([makeAlarmDevice('dev-1', [])]);

		const signal = await provider.getSignals();

		expect(signal.armedState).toBeNull();
	});

	it('should prefer alarm_state over triggered', async () => {
		devicesService.findAll.mockResolvedValue([
			makeAlarmDevice('dev-1', [
				makeProperty(PropertyCategory.ALARM_STATE, 'pending'),
				makeProperty(PropertyCategory.TRIGGERED, true),
			]),
		]);

		const signal = await provider.getSignals();

		expect(signal.alarmState).toBe(AlarmState.PENDING);
	});

	it('should use triggered=true when alarm_state missing', async () => {
		devicesService.findAll.mockResolvedValue([
			makeAlarmDevice('dev-1', [makeProperty(PropertyCategory.TRIGGERED, true)]),
		]);

		const signal = await provider.getSignals();

		expect(signal.alarmState).toBe(AlarmState.TRIGGERED);
	});

	it('should use triggered="true" string when alarm_state missing', async () => {
		devicesService.findAll.mockResolvedValue([
			makeAlarmDevice('dev-1', [makeProperty(PropertyCategory.TRIGGERED, 'true')]),
		]);

		const signal = await provider.getSignals();

		expect(signal.alarmState).toBe(AlarmState.TRIGGERED);
	});

	it('should default alarmState to idle when no alarm_state or triggered', async () => {
		devicesService.findAll.mockResolvedValue([
			makeAlarmDevice('dev-1', [makeProperty(PropertyCategory.STATE, 'disarmed')]),
		]);

		const signal = await provider.getSignals();

		expect(signal.alarmState).toBe(AlarmState.IDLE);
	});

	it('should compute severity critical when triggered', async () => {
		devicesService.findAll.mockResolvedValue([
			makeAlarmDevice('dev-1', [makeProperty(PropertyCategory.ALARM_STATE, 'triggered')]),
		]);

		const signal = await provider.getSignals();

		expect(signal.highestSeverity).toBe(Severity.CRITICAL);
		expect(signal.hasCriticalAlert).toBe(true);
		expect(signal.activeAlertsCount).toBe(1);
	});

	it('should compute severity critical when tampered', async () => {
		devicesService.findAll.mockResolvedValue([
			makeAlarmDevice('dev-1', [makeProperty(PropertyCategory.TAMPERED, true)]),
		]);

		const signal = await provider.getSignals();

		expect(signal.highestSeverity).toBe(Severity.CRITICAL);
		expect(signal.hasCriticalAlert).toBe(true);
	});

	it('should compute severity warning when fault > 0', async () => {
		devicesService.findAll.mockResolvedValue([makeAlarmDevice('dev-1', [makeProperty(PropertyCategory.FAULT, 3)])]);

		const signal = await provider.getSignals();

		expect(signal.highestSeverity).toBe(Severity.WARNING);
		expect(signal.hasCriticalAlert).toBe(false);
		expect(signal.activeAlertsCount).toBe(1);
	});

	it('should compute severity critical when triggered property is true even if alarm_state is pending', async () => {
		devicesService.findAll.mockResolvedValue([
			makeAlarmDevice('dev-1', [
				makeProperty(PropertyCategory.ALARM_STATE, 'pending'),
				makeProperty(PropertyCategory.TRIGGERED, true),
			]),
		]);

		const signal = await provider.getSignals();

		expect(signal.alarmState).toBe(AlarmState.PENDING);
		expect(signal.highestSeverity).toBe(Severity.CRITICAL);
		expect(signal.hasCriticalAlert).toBe(true);
	});

	it('should compute severity warning when active is false', async () => {
		devicesService.findAll.mockResolvedValue([
			makeAlarmDevice('dev-1', [makeProperty(PropertyCategory.ACTIVE, false)]),
		]);

		const signal = await provider.getSignals();

		expect(signal.highestSeverity).toBe(Severity.WARNING);
	});

	it('should compute severity info when all normal', async () => {
		devicesService.findAll.mockResolvedValue([
			makeAlarmDevice('dev-1', [
				makeProperty(PropertyCategory.STATE, 'disarmed'),
				makeProperty(PropertyCategory.ALARM_STATE, 'idle'),
				makeProperty(PropertyCategory.ACTIVE, true),
				makeProperty(PropertyCategory.FAULT, 0),
			]),
		]);

		const signal = await provider.getSignals();

		expect(signal.highestSeverity).toBe(Severity.INFO);
		expect(signal.hasCriticalAlert).toBe(false);
		expect(signal.activeAlertsCount).toBe(0);
	});

	describe('multi-device behavior', () => {
		it('should use triggered from any device as dominant alarmState', async () => {
			devicesService.findAll.mockResolvedValue([
				makeAlarmDevice('dev-1', [makeProperty(PropertyCategory.ALARM_STATE, 'idle')]),
				makeAlarmDevice('dev-2', [makeProperty(PropertyCategory.ALARM_STATE, 'triggered')]),
			]);

			const signal = await provider.getSignals();

			expect(signal.alarmState).toBe(AlarmState.TRIGGERED);
		});

		it('should take max severity across devices', async () => {
			devicesService.findAll.mockResolvedValue([
				makeAlarmDevice('dev-1', [makeProperty(PropertyCategory.FAULT, 1)]),
				makeAlarmDevice('dev-2', [makeProperty(PropertyCategory.TAMPERED, true)]),
			]);

			const signal = await provider.getSignals();

			expect(signal.highestSeverity).toBe(Severity.CRITICAL);
		});

		it('should use armedState from first device by sorted id', async () => {
			devicesService.findAll.mockResolvedValue([
				makeAlarmDevice('dev-b', [makeProperty(PropertyCategory.STATE, 'armed_home')]),
				makeAlarmDevice('dev-a', [makeProperty(PropertyCategory.STATE, 'armed_away')]),
			]);

			const signal = await provider.getSignals();

			expect(signal.armedState).toBe(ArmedState.ARMED_AWAY);
		});

		it('should pick most urgent alarmState across devices (pending > idle)', async () => {
			devicesService.findAll.mockResolvedValue([
				makeAlarmDevice('dev-1', [makeProperty(PropertyCategory.ALARM_STATE, 'idle')]),
				makeAlarmDevice('dev-2', [makeProperty(PropertyCategory.ALARM_STATE, 'pending')]),
			]);

			const signal = await provider.getSignals();

			expect(signal.alarmState).toBe(AlarmState.PENDING);
		});

		it('should count activeAlertsCount per device with issues', async () => {
			devicesService.findAll.mockResolvedValue([
				makeAlarmDevice('dev-1', [makeProperty(PropertyCategory.FAULT, 1)]),
				makeAlarmDevice('dev-2', [makeProperty(PropertyCategory.TAMPERED, true)]),
				makeAlarmDevice('dev-3', [makeProperty(PropertyCategory.ALARM_STATE, 'idle')]),
			]);

			const signal = await provider.getSignals();

			expect(signal.activeAlertsCount).toBe(2);
		});
	});

	describe('lastEvent', () => {
		it('should pass through valid last_event property', async () => {
			const event = JSON.stringify({
				type: 'intrusion',
				timestamp: '2025-06-15T12:00:00Z',
				sourceDeviceId: 'sensor-1',
				severity: 'critical',
			});

			devicesService.findAll.mockResolvedValue([
				makeAlarmDevice('dev-1', [makeProperty(PropertyCategory.LAST_EVENT, event)]),
			]);

			const signal = await provider.getSignals();

			expect(signal.lastEvent).toBeDefined();
			expect(signal.lastEvent?.type).toBe('intrusion');
			expect(signal.lastEvent?.timestamp).toBe('2025-06-15T12:00:00.000Z');
		});

		it('should ignore invalid last_event JSON', async () => {
			devicesService.findAll.mockResolvedValue([
				makeAlarmDevice('dev-1', [makeProperty(PropertyCategory.LAST_EVENT, 'not-json')]),
			]);

			const signal = await provider.getSignals();

			expect(signal.lastEvent).toBeUndefined();
		});

		it('should handle numeric timestamp in seconds (Unix epoch)', async () => {
			// 1718449200 seconds = 2024-06-15T11:00:00.000Z
			const event = JSON.stringify({ type: 'intrusion', timestamp: 1718449200 });

			devicesService.findAll.mockResolvedValue([
				makeAlarmDevice('dev-1', [makeProperty(PropertyCategory.LAST_EVENT, event)]),
			]);

			const signal = await provider.getSignals();

			expect(signal.lastEvent).toBeDefined();
			expect(signal.lastEvent?.timestamp).toBe('2024-06-15T11:00:00.000Z');
		});

		it('should handle numeric timestamp in milliseconds', async () => {
			// 1718449200000 ms = 2024-06-15T11:00:00.000Z
			const event = JSON.stringify({ type: 'intrusion', timestamp: 1718449200000 });

			devicesService.findAll.mockResolvedValue([
				makeAlarmDevice('dev-1', [makeProperty(PropertyCategory.LAST_EVENT, event)]),
			]);

			const signal = await provider.getSignals();

			expect(signal.lastEvent).toBeDefined();
			expect(signal.lastEvent?.timestamp).toBe('2024-06-15T11:00:00.000Z');
		});

		it('should discard invalid severity in last_event', async () => {
			const event = JSON.stringify({
				type: 'intrusion',
				timestamp: '2025-06-15T12:00:00Z',
				severity: 'banana',
			});

			devicesService.findAll.mockResolvedValue([
				makeAlarmDevice('dev-1', [makeProperty(PropertyCategory.LAST_EVENT, event)]),
			]);

			const signal = await provider.getSignals();

			expect(signal.lastEvent).toBeDefined();
			expect(signal.lastEvent?.severity).toBeUndefined();
		});

		it('should pick newest lastEvent across devices', async () => {
			devicesService.findAll.mockResolvedValue([
				makeAlarmDevice('dev-1', [
					makeProperty(PropertyCategory.LAST_EVENT, JSON.stringify({ type: 'old', timestamp: '2025-01-01T00:00:00Z' })),
				]),
				makeAlarmDevice('dev-2', [
					makeProperty(PropertyCategory.LAST_EVENT, JSON.stringify({ type: 'new', timestamp: '2025-06-15T12:00:00Z' })),
				]),
			]);

			const signal = await provider.getSignals();

			expect(signal.lastEvent?.type).toBe('new');
		});
	});

	it('should never throw, return empty signal on error', async () => {
		devicesService.findAll.mockRejectedValue(new Error('DB connection failed'));

		const signal = await provider.getSignals();

		expect(signal).toEqual({});
	});

	it('should handle device with no alarm channel gracefully', async () => {
		devicesService.findAll.mockResolvedValue([
			{
				id: 'dev-1',
				category: DeviceCategory.ALARM,
				channels: [{ id: 'ch-1', category: ChannelCategory.GENERIC, properties: [] }],
			},
		]);

		const signal = await provider.getSignals();

		expect(signal.armedState).toBeNull();
		expect(signal.alarmState).toBe(AlarmState.IDLE);
		expect(signal.highestSeverity).toBe(Severity.INFO);
	});

	it('should handle invalid armedState value gracefully', async () => {
		devicesService.findAll.mockResolvedValue([
			makeAlarmDevice('dev-1', [makeProperty(PropertyCategory.STATE, 'unknown_state')]),
		]);

		const signal = await provider.getSignals();

		expect(signal.armedState).toBeNull();
	});

	it('should fall back to triggered when alarm_state has invalid value', async () => {
		devicesService.findAll.mockResolvedValue([
			makeAlarmDevice('dev-1', [
				makeProperty(PropertyCategory.ALARM_STATE, 'bogus_value'),
				makeProperty(PropertyCategory.TRIGGERED, true),
			]),
		]);

		const signal = await provider.getSignals();

		expect(signal.alarmState).toBe(AlarmState.TRIGGERED);
	});

	it('should fall back to idle when alarm_state has invalid value and not triggered', async () => {
		devicesService.findAll.mockResolvedValue([
			makeAlarmDevice('dev-1', [makeProperty(PropertyCategory.ALARM_STATE, 'bogus_value')]),
		]);

		const signal = await provider.getSignals();

		expect(signal.alarmState).toBe(AlarmState.IDLE);
	});

	// --- activeAlerts specific tests ---

	describe('activeAlerts', () => {
		it('should emit intrusion alert when triggered', async () => {
			devicesService.findAll.mockResolvedValue([
				makeAlarmDevice('dev-1', [makeProperty(PropertyCategory.ALARM_STATE, 'triggered')]),
			]);

			const signal = await provider.getSignals();

			expect(signal.activeAlerts).toBeDefined();
			expect(signal.activeAlerts).toHaveLength(1);

			const alert = signal.activeAlerts?.[0];
			expect(alert?.id).toBe(`alarm:dev-1:${SecurityAlertType.INTRUSION}`);
			expect(alert?.type).toBe(SecurityAlertType.INTRUSION);
			expect(alert?.severity).toBe(Severity.CRITICAL);
			expect(alert?.acknowledged).toBe(false);
		});

		it('should emit tamper alert when tampered', async () => {
			devicesService.findAll.mockResolvedValue([
				makeAlarmDevice('dev-1', [makeProperty(PropertyCategory.TAMPERED, true)]),
			]);

			const signal = await provider.getSignals();

			const tamperAlerts = (signal.activeAlerts ?? []).filter((a) => a.type === SecurityAlertType.TAMPER);
			expect(tamperAlerts).toHaveLength(1);
			expect(tamperAlerts[0].id).toBe(`alarm:dev-1:${SecurityAlertType.TAMPER}`);
			expect(tamperAlerts[0].severity).toBe(Severity.CRITICAL);
		});

		it('should emit fault alert when fault > 0', async () => {
			devicesService.findAll.mockResolvedValue([makeAlarmDevice('dev-1', [makeProperty(PropertyCategory.FAULT, 3)])]);

			const signal = await provider.getSignals();

			const faultAlerts = (signal.activeAlerts ?? []).filter((a) => a.type === SecurityAlertType.FAULT);
			expect(faultAlerts).toHaveLength(1);
			expect(faultAlerts[0].id).toBe(`alarm:dev-1:${SecurityAlertType.FAULT}`);
			expect(faultAlerts[0].severity).toBe(Severity.WARNING);
		});

		it('should emit fault alert when active is false', async () => {
			devicesService.findAll.mockResolvedValue([
				makeAlarmDevice('dev-1', [makeProperty(PropertyCategory.ACTIVE, false)]),
			]);

			const signal = await provider.getSignals();

			const faultAlerts = (signal.activeAlerts ?? []).filter((a) => a.type === SecurityAlertType.FAULT);
			expect(faultAlerts).toHaveLength(1);
		});

		it('should emit no alerts when all normal', async () => {
			devicesService.findAll.mockResolvedValue([
				makeAlarmDevice('dev-1', [
					makeProperty(PropertyCategory.STATE, 'disarmed'),
					makeProperty(PropertyCategory.ALARM_STATE, 'idle'),
					makeProperty(PropertyCategory.ACTIVE, true),
					makeProperty(PropertyCategory.FAULT, 0),
				]),
			]);

			const signal = await provider.getSignals();

			expect(signal.activeAlerts).toEqual([]);
		});

		it('should emit multiple alerts for multiple exception states on same device', async () => {
			devicesService.findAll.mockResolvedValue([
				makeAlarmDevice('dev-1', [
					makeProperty(PropertyCategory.ALARM_STATE, 'triggered'),
					makeProperty(PropertyCategory.TAMPERED, true),
				]),
			]);

			const signal = await provider.getSignals();

			expect(signal.activeAlerts?.length).toBeGreaterThanOrEqual(2);

			const types = (signal.activeAlerts ?? []).map((a) => a.type);
			expect(types).toContain(SecurityAlertType.INTRUSION);
			expect(types).toContain(SecurityAlertType.TAMPER);
		});

		it('should produce deterministic alert IDs', async () => {
			devicesService.findAll.mockResolvedValue([
				makeAlarmDevice('dev-1', [makeProperty(PropertyCategory.ALARM_STATE, 'triggered')]),
			]);

			const signal1 = await provider.getSignals();
			const signal2 = await provider.getSignals();

			expect(signal1.activeAlerts?.[0].id).toBe(signal2.activeAlerts?.[0].id);
		});

		it('should include sourceDeviceId in alerts', async () => {
			devicesService.findAll.mockResolvedValue([
				makeAlarmDevice('dev-abc', [makeProperty(PropertyCategory.TAMPERED, true)]),
			]);

			const signal = await provider.getSignals();

			expect(signal.activeAlerts?.[0].sourceDeviceId).toBe('dev-abc');
		});
	});

	afterEach(async () => {
		const moduleToClose = module;
		module = undefined;
		await moduleToClose?.close();
	});
});
