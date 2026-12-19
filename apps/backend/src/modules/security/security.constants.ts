export const SECURITY_MODULE_PREFIX = 'security';

export const SECURITY_MODULE_NAME = 'security-module';

export const SECURITY_MODULE_API_TAG_NAME = 'Security module';

export const SECURITY_MODULE_API_TAG_DESCRIPTION =
	'A collection of endpoints that provide security-related functionalities, such as retrieving armed state, alarm state, and active alerts.';

export const SECURITY_STATE_PROVIDERS = Symbol('SECURITY_STATE_PROVIDERS');

export enum EventType {
	/** The whole security status, emitted on every recalculation */
	SECURITY_STATUS = 'security:status',
	/**
	 * One transition of the armed state or of the alarm state (`SecurityStateChangedPayload`), emitted only
	 * when the state actually changed
	 */
	SECURITY_STATE_CHANGED = 'SecurityModule.State.Changed',
}

export enum ArmedState {
	DISARMED = 'disarmed',
	ARMED_HOME = 'armed_home',
	ARMED_AWAY = 'armed_away',
	ARMED_NIGHT = 'armed_night',
}

export enum AlarmState {
	IDLE = 'idle',
	PENDING = 'pending',
	TRIGGERED = 'triggered',
	SILENCED = 'silenced',
}

export enum Severity {
	INFO = 'info',
	WARNING = 'warning',
	CRITICAL = 'critical',
}

export const SEVERITY_RANK: Record<Severity, number> = {
	[Severity.INFO]: 0,
	[Severity.WARNING]: 1,
	[Severity.CRITICAL]: 2,
};

export enum SecurityEventType {
	ALERT_RAISED = 'alert_raised',
	ALERT_RESOLVED = 'alert_resolved',
	ALERT_ACKNOWLEDGED = 'alert_acknowledged',
	ALARM_STATE_CHANGED = 'alarm_state_changed',
	ARMED_STATE_CHANGED = 'armed_state_changed',
}

export const SECURITY_STATE_DEBOUNCE_MS = 150;

/** The longest a steady stream of changes can hold a recalculation back */
export const SECURITY_STATE_MAX_WAIT_MS = 1_000;

/** When a check runs again after one that could not read the acknowledgements or store a notification */
export const SECURITY_STATE_RETRY_MS = 30_000;

/** How often the first check after a start looks whether the primary storage is connected */
export const SECURITY_STARTUP_POLL_MS = 500;

/** How long the first check waits for the primary storage before it runs with the values known by then */
export const SECURITY_STARTUP_MAX_WAIT_MS = 30_000;

export const SECURITY_EVENTS_MAX_ROWS = 200;

export const SECURITY_EVENTS_DEFAULT_LIMIT = 50;

export enum SecurityAlertType {
	INTRUSION = 'intrusion',
	ENTRY_OPEN = 'entry_open',
	SMOKE = 'smoke',
	CO = 'co',
	WATER_LEAK = 'water_leak',
	GAS = 'gas',
	TAMPER = 'tamper',
	FAULT = 'fault',
	DEVICE_OFFLINE = 'device_offline',
}

/** Alerts about immediate danger: no other alert may keep their notification from being sent */
export const LIFE_SAFETY_ALERT_TYPES: ReadonlySet<SecurityAlertType> = new Set([
	SecurityAlertType.SMOKE,
	SecurityAlertType.CO,
	SecurityAlertType.GAS,
	SecurityAlertType.WATER_LEAK,
]);
