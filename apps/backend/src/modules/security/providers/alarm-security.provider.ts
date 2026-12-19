import { Injectable } from '@nestjs/common';

import { createExtensionLogger } from '../../../common/logger';
import { ChannelCategory, DeviceCategory, PropertyCategory } from '../../devices/devices.constants';
import { ChannelPropertyEntity, DeviceEntity } from '../../devices/entities/devices.entity';
import { DevicesService } from '../../devices/services/devices.service';
import { PropertyValueSourceRegistryService } from '../../devices/services/property-value-source.registry.service';
import { PropertyValueService } from '../../devices/services/property-value.service';
import { SecurityAggregationContext } from '../contracts/security-aggregation-context.type';
import { SecurityAlert, SecuritySignal } from '../contracts/security-signal.type';
import { SecurityStateProviderInterface } from '../contracts/security-state-provider.interface';
import {
	AlarmState,
	ArmedState,
	SECURITY_MODULE_NAME,
	SEVERITY_RANK,
	SecurityAlertType,
	Severity,
} from '../security.constants';
import { pickNewestEvent } from '../security.utils';

const ALARM_STATE_RANK: Record<AlarmState, number> = {
	[AlarmState.IDLE]: 0,
	[AlarmState.SILENCED]: 1,
	[AlarmState.PENDING]: 2,
	[AlarmState.TRIGGERED]: 3,
};

interface AlarmDeviceState {
	deviceId: string;
	hidden: boolean;
	// Each with the stable timestamp of the property that meets the condition, used for the alert
	// instead of Date.now() to ensure ack records don't become stale.
	measurements: Map<SecurityAlertType, Array<{ id: string; projected: boolean; timestamp: string | null }>>;
	armedState: ArmedState | null;
	alarmState: AlarmState | null;
	triggered: boolean;
	tampered: boolean;
	active: boolean | null;
	fault: number;
	lastEvent: SecuritySignal['lastEvent'] | undefined;
	/** Alert types that can be neither raised nor ruled out, because a property deciding it has no known value */
	undecided: SecurityAlertType[];
}

@Injectable()
export class AlarmSecurityProvider implements SecurityStateProviderInterface {
	private readonly logger = createExtensionLogger(SECURITY_MODULE_NAME, 'AlarmSecurityProvider');
	/** The intrusion last seen on each device: when it started, and the measurements that reported it, with their start */
	private readonly intrusions = new Map<string, { since: string; measurements: Set<string> }>();

	constructor(
		private readonly devicesService: DevicesService,
		private readonly valueSourceRegistry: PropertyValueSourceRegistryService,
		private readonly propertyValueService: PropertyValueService,
	) {}

	getKey(): string {
		return 'alarm';
	}

	async getSignals(context?: SecurityAggregationContext): Promise<SecuritySignal> {
		try {
			return await this.buildSignal(context);
		} catch (error) {
			this.logger.warn(`Failed to build alarm security signal: ${error}`);

			return {};
		}
	}

	private async buildSignal(context?: SecurityAggregationContext): Promise<SecuritySignal> {
		const allDevices: DeviceEntity[] = context?.devices ?? (await this.devicesService.findAll());
		const alarmDevices = allDevices
			.filter((device) => device.category === DeviceCategory.ALARM)
			.sort((a, b) => a.id.localeCompare(b.id));

		if (alarmDevices.length === 0) {
			return {};
		}

		const deviceStates = alarmDevices.map((device) => this.extractDeviceState(device));

		return this.aggregateStates(deviceStates);
	}

	private extractDeviceState(device: DeviceEntity): AlarmDeviceState {
		const alarmChannel = (device.channels ?? []).find((ch) => ch.category === ChannelCategory.ALARM);

		const properties = alarmChannel?.properties ?? [];

		const stateValue = this.getPropertyValue(properties, PropertyCategory.STATE);
		const alarmStateValue = this.getPropertyValue(properties, PropertyCategory.ALARM_STATE);
		const triggeredValue = this.getPropertyValue(properties, PropertyCategory.TRIGGERED);
		const tamperedValue = this.getPropertyValue(properties, PropertyCategory.TAMPERED);
		const activeValue = this.getPropertyValue(properties, PropertyCategory.ACTIVE);
		const faultValue = this.getPropertyValue(properties, PropertyCategory.FAULT);
		const lastEventValue = this.getPropertyValue(properties, PropertyCategory.LAST_EVENT);

		// armedState
		const armedState = this.parseArmedState(stateValue);

		// alarmState (priority: alarm_state > triggered > idle)
		let alarmState: AlarmState | null = null;

		if (alarmStateValue != null) {
			alarmState = this.parseAlarmState(alarmStateValue);
		}

		if (alarmState == null && (triggeredValue === true || triggeredValue === 'true')) {
			alarmState = AlarmState.TRIGGERED;
		}

		if (alarmState == null) {
			alarmState = AlarmState.IDLE;
		}

		// triggered (raw property, independent of alarmState derivation)
		const triggered = triggeredValue === true || triggeredValue === 'true';

		// tampered
		const tampered = tamperedValue === true || tamperedValue === 'true';

		// active
		let active: boolean | null = null;

		if (activeValue != null) {
			active = activeValue === true || activeValue === 'true';
		}

		// fault
		let fault = 0;

		if (faultValue != null) {
			const parsed = Number(faultValue);

			if (!Number.isNaN(parsed)) {
				fault = parsed;
			}
		}

		// lastEvent
		let lastEvent: SecuritySignal['lastEvent'] | undefined;

		if (lastEventValue != null) {
			lastEvent = this.parseLastEvent(lastEventValue, device.id);
		}

		// Resolve each active condition separately. A projection may share intrusion
		// with its source but carry its own tamper/fault, or only one of two active
		// intrusion measurements. Suppressing an entire device loses those alerts.
		const measurements: AlarmDeviceState['measurements'] = new Map();
		const add = (type: SecurityAlertType, category: PropertyCategory) => {
			const property = properties.find((candidate) => candidate.category === category);
			if (!property) {
				return;
			}
			let id = property.id;
			try {
				id = this.valueSourceRegistry.resolve(property);
			} catch (error) {
				// Identity resolution must never suppress an active safety condition.
				this.logger.warn(`Failed to resolve alarm measurement property=${property.id}: ${error}`);
			}
			const entries = measurements.get(type) ?? [];
			entries.push({
				id,
				projected: id !== property.id,
				timestamp: this.getPropertyTimestamp(properties, category),
			});
			measurements.set(type, entries);
		};
		if (alarmState === AlarmState.TRIGGERED && this.parseAlarmState(alarmStateValue) === AlarmState.TRIGGERED) {
			add(SecurityAlertType.INTRUSION, PropertyCategory.ALARM_STATE);
		}
		if (triggered) {
			add(SecurityAlertType.INTRUSION, PropertyCategory.TRIGGERED);
		}
		if (tampered) {
			add(SecurityAlertType.TAMPER, PropertyCategory.TAMPERED);
		}
		if (active === false) {
			add(SecurityAlertType.FAULT, PropertyCategory.ACTIVE);
		}
		if (fault > 0) {
			add(SecurityAlertType.FAULT, PropertyCategory.FAULT);
		}

		const hasNoValue = (category: PropertyCategory): boolean =>
			properties.some((property) => property.category === category) &&
			this.getPropertyValue(properties, category) == null;

		const undecided = (
			[
				[SecurityAlertType.INTRUSION, [PropertyCategory.ALARM_STATE, PropertyCategory.TRIGGERED]],
				[SecurityAlertType.TAMPER, [PropertyCategory.TAMPERED]],
				[SecurityAlertType.FAULT, [PropertyCategory.ACTIVE, PropertyCategory.FAULT]],
			] as const
		)
			.filter(([type, categories]) => !measurements.has(type) && categories.some(hasNoValue))
			.map(([type]) => type);

		return {
			deviceId: device.id,
			hidden: device.hidden === true,
			measurements,
			armedState,
			alarmState,
			triggered,
			tampered,
			active,
			fault,
			lastEvent,
			undecided,
		};
	}

	private aggregateStates(states: AlarmDeviceState[]): SecuritySignal {
		// armedState: first device (deterministic by sorted id)
		const armedState = states[0]?.armedState ?? null;

		// alarmState: most urgent state wins (triggered > pending > silenced > idle)
		let alarmState: AlarmState | null = null;
		let maxAlarmRank = -1;

		for (const s of states) {
			if (s.alarmState != null) {
				const rank = ALARM_STATE_RANK[s.alarmState];

				if (rank > maxAlarmRank) {
					maxAlarmRank = rank;
					alarmState = s.alarmState;
				}
			}
		}

		// Build alerts for exception states
		const activeAlerts: SecurityAlert[] = [];

		// Choose one presentation for every underlying measurement and alert type.
		// Visible projections win; hidden sources still win when no replacement
		// reports their condition. IDs remain device-based for acknowledgement compatibility.
		const owners = new Map<string, { state: AlarmDeviceState; projected: boolean; timestamp: string | null }>();
		const rank = (candidate: AlarmDeviceState, projected: boolean) => (candidate.hidden ? 2 : 0) + (projected ? 0 : 1);
		for (const state of states) {
			for (const [type, measurements] of state.measurements) {
				for (const measurement of measurements) {
					const key = `${type}:${measurement.id}`;
					const previous = owners.get(key);
					const timestamp = measurement.timestamp ?? state.lastEvent?.timestamp ?? null;
					const newestTimestamp =
						previous?.timestamp && (!timestamp || Date.parse(previous.timestamp) > Date.parse(timestamp))
							? previous.timestamp
							: timestamp;
					if (!previous || rank(state, measurement.projected) < rank(previous.state, previous.projected)) {
						owners.set(key, { state, projected: measurement.projected, timestamp: newestTimestamp });
					} else {
						previous.timestamp = newestTimestamp;
					}
				}
			}
		}
		const ownsAlert = (state: AlarmDeviceState, type: SecurityAlertType) =>
			(state.measurements.get(type) ?? []).some(({ id }) => owners.get(`${type}:${id}`)?.state === state);

		const alertTimestamp = (state: AlarmDeviceState, type: SecurityAlertType) => {
			const dated = (state.measurements.get(type) ?? [])
				.map(({ id }) => ({ id, owner: owners.get(`${type}:${id}`) }))
				.filter(({ owner }) => owner?.state === state)
				.flatMap(({ id, owner }) => (owner?.timestamp != null ? [{ id, timestamp: owner.timestamp }] : []))
				.sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));

			if (dated.length === 0) {
				return new Date().toISOString();
			}

			// A fault is dated by the newest measurement, as another fault code is a new fault
			return type === SecurityAlertType.INTRUSION ? this.intrusionSince(state.deviceId, dated) : dated[0].timestamp;
		};

		for (const s of states) {
			if (ownsAlert(s, SecurityAlertType.INTRUSION)) {
				activeAlerts.push({
					id: `alarm:${s.deviceId}:${SecurityAlertType.INTRUSION}`,
					type: SecurityAlertType.INTRUSION,
					severity: Severity.CRITICAL,
					timestamp: alertTimestamp(s, SecurityAlertType.INTRUSION),
					acknowledged: false,
					sourceDeviceId: s.deviceId,
				});
			}

			if (ownsAlert(s, SecurityAlertType.TAMPER)) {
				activeAlerts.push({
					id: `alarm:${s.deviceId}:${SecurityAlertType.TAMPER}`,
					type: SecurityAlertType.TAMPER,
					severity: Severity.CRITICAL,
					timestamp: alertTimestamp(s, SecurityAlertType.TAMPER),
					acknowledged: false,
					sourceDeviceId: s.deviceId,
				});
			}

			if (ownsAlert(s, SecurityAlertType.FAULT)) {
				activeAlerts.push({
					id: `alarm:${s.deviceId}:${SecurityAlertType.FAULT}`,
					type: SecurityAlertType.FAULT,
					severity: Severity.WARNING,
					timestamp: alertTimestamp(s, SecurityAlertType.FAULT),
					acknowledged: false,
					sourceDeviceId: s.deviceId,
				});
			}
		}

		// Compute severity from alerts
		let maxSeverity = Severity.INFO;

		for (const alert of activeAlerts) {
			if (SEVERITY_RANK[alert.severity] > SEVERITY_RANK[maxSeverity]) {
				maxSeverity = alert.severity;
			}
		}

		const activeAlertsCount = activeAlerts.length;
		const hasCriticalAlert = maxSeverity === Severity.CRITICAL;

		// lastEvent: newest
		let newestEvent: SecuritySignal['lastEvent'] | undefined;

		for (const s of states) {
			if (s.lastEvent != null) {
				newestEvent = pickNewestEvent(newestEvent, s.lastEvent);
			}
		}

		const signal: SecuritySignal = {
			armedState,
			alarmState,
			highestSeverity: maxSeverity,
			hasCriticalAlert,
			activeAlertsCount,
			activeAlerts,
			undecidedAlertIds: states.flatMap((s) => s.undecided.map((type) => `alarm:${s.deviceId}:${type}`)),
		};

		if (newestEvent != null) {
			signal.lastEvent = newestEvent;
		}

		return signal;
	}

	/**
	 * A panel reports one intrusion through two properties. It starts with the first of them and lasts until both are
	 * over: neither the second one joining nor the first one clearing starts a new intrusion. It is the same one as long
	 * as a measurement seen before still holds since the same time.
	 *
	 * @param measurements - The active ones, at least one, the newest first
	 */
	private intrusionSince(deviceId: string, measurements: { id: string; timestamp: string }[]): string {
		const keys = measurements.map(({ id, timestamp }) => `${id}:${timestamp}`);
		const first = measurements[measurements.length - 1].timestamp;
		const seen = this.intrusions.get(deviceId);
		const continues = seen !== undefined && keys.some((key) => seen.measurements.has(key));
		const since = continues && Date.parse(seen.since) < Date.parse(first) ? seen.since : first;

		this.intrusions.set(deviceId, { since, measurements: new Set(keys) });

		return since;
	}

	private getPropertyValue(
		properties: ChannelPropertyEntity[],
		category: PropertyCategory,
	): string | number | boolean | null {
		const prop = properties.find((p) => p.category === category);

		return prop?.value?.value ?? null;
	}

	/**
	 * Get a stable timestamp for a property: prefers the time it took its present value,
	 * which a repeat does not renew, then the InfluxDB lastUpdated value, then falls back to the entity's updatedAt / createdAt.
	 */
	private getPropertyTimestamp(properties: ChannelPropertyEntity[], category: PropertyCategory): string | null {
		const prop = properties.find((p) => p.category === category);

		if (prop == null) {
			return null;
		}

		const since = this.propertyValueService.readValueSince(prop);

		if (since != null) {
			return since;
		}

		// Prefer InfluxDB measurement timestamp
		if (prop.value?.lastUpdated != null) {
			return prop.value.lastUpdated;
		}

		// Fall back to entity-level timestamp
		const entityTs = prop.updatedAt ?? prop.createdAt;

		if (entityTs != null) {
			return entityTs instanceof Date ? entityTs.toISOString() : entityTs;
		}

		return null;
	}

	private parseArmedState(value: string | number | boolean | null): ArmedState | null {
		if (value == null) {
			return null;
		}

		const str = String(value);
		const valid: Record<string, ArmedState> = {
			disarmed: ArmedState.DISARMED,
			armed_home: ArmedState.ARMED_HOME,
			armed_away: ArmedState.ARMED_AWAY,
			armed_night: ArmedState.ARMED_NIGHT,
		};

		return valid[str] ?? null;
	}

	private parseAlarmState(value: string | number | boolean | null): AlarmState | null {
		if (value == null) {
			return null;
		}

		const str = String(value);
		const valid: Record<string, AlarmState> = {
			idle: AlarmState.IDLE,
			pending: AlarmState.PENDING,
			triggered: AlarmState.TRIGGERED,
			silenced: AlarmState.SILENCED,
		};

		return valid[str] ?? null;
	}

	private parseSeverity(value: unknown): Severity | undefined {
		if (typeof value !== 'string') {
			return undefined;
		}

		const valid: Record<string, Severity> = {
			info: Severity.INFO,
			warning: Severity.WARNING,
			critical: Severity.CRITICAL,
		};

		return valid[value];
	}

	private parseLastEvent(
		value: string | number | boolean | null,
		deviceId: string,
	): SecuritySignal['lastEvent'] | undefined {
		if (value == null) {
			return undefined;
		}

		try {
			const parsed: unknown = typeof value === 'string' ? JSON.parse(value) : value;

			if (typeof parsed === 'object' && parsed != null) {
				const obj = parsed as Record<string, unknown>;

				if (typeof obj.type === 'string' && (typeof obj.timestamp === 'string' || typeof obj.timestamp === 'number')) {
					// Heuristic: values < 1e12 (~Sep 2001 in ms) are treated as Unix seconds.
					// Safe for current alarm events; pre-2001 ms timestamps would be misinterpreted.
					const ts = typeof obj.timestamp === 'number' && obj.timestamp < 1e12 ? obj.timestamp * 1000 : obj.timestamp;

					return {
						type: obj.type,
						timestamp: new Date(ts).toISOString(),
						sourceDeviceId: typeof obj.sourceDeviceId === 'string' ? obj.sourceDeviceId : deviceId,
						severity: this.parseSeverity(obj.severity),
					};
				}
			}
		} catch {
			// Invalid JSON or format, skip
		}

		return undefined;
	}
}
