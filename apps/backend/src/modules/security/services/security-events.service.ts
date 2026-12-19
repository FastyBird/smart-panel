import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { EventEmitterReadinessWatcher } from '@nestjs/event-emitter';

import { createExtensionLogger } from '../../../common/logger';
import { NotificationEntity } from '../../notifications/entities/notifications.entity';
import {
	NotificationActionType,
	NotificationBudget,
	NotificationKind,
	NotificationSeverity,
} from '../../notifications/notifications.constants';
import { NotificationsService } from '../../notifications/services/notifications.service';
import { StorageService } from '../../storage/services/storage.service';
import { StorageFieldType, StoragePoint } from '../../storage/storage.types';
import { SecurityAlertModel } from '../models/security-status.model';
import {
	AlarmState,
	ArmedState,
	LIFE_SAFETY_ALERT_TYPES,
	SECURITY_EVENTS_DEFAULT_LIMIT,
	SECURITY_EVENTS_MAX_ROWS,
	SECURITY_MODULE_NAME,
	SECURITY_NOTIFICATION_RETRY_MS,
	SEVERITY_RANK,
	SecurityAlertType,
	SecurityEventType,
	Severity,
} from '../security.constants';

const MEASUREMENT_NAME = 'security_event';

const NOTIFICATION_SEVERITIES: Record<Severity, NotificationSeverity> = {
	[Severity.INFO]: NotificationSeverity.INFO,
	[Severity.WARNING]: NotificationSeverity.WARNING,
	[Severity.CRITICAL]: NotificationSeverity.CRITICAL,
};

/** Alerts whose severity depends on whether the alarm is armed */
const ARMED_STATE_ALERT_TYPES: ReadonlySet<SecurityAlertType> = new Set([
	SecurityAlertType.INTRUSION,
	SecurityAlertType.ENTRY_OPEN,
]);

interface PendingRaise {
	/** What to send it as, see notificationSeverity() */
	severity: Severity;

	/** The severity of the open notification, if the alert has become more severe than that */
	risesFrom: Severity | null;

	/** Whether the alert was notified before, and it is not known yet if that notification is still open */
	unchecked: boolean;
}

interface EventsQuery {
	limit?: number;
	since?: Date;
	severity?: Severity;
	type?: SecurityEventType;
}

export interface SecurityEventRecord {
	id: string;
	timestamp: Date;
	eventType: SecurityEventType;
	severity: Severity | null;
	alertId: string | null;
	alertType: string | null;
	sourceDeviceId: string | null;
	payload: Record<string, unknown> | null;
}

@Injectable()
export class SecurityEventsService implements OnModuleInit, OnModuleDestroy {
	private readonly logger = createExtensionLogger(SECURITY_MODULE_NAME, 'SecurityEventsService');

	private lastKnownAlertIds = new Map<string, SecurityAlertModel>();
	private lastKnownArmedState: ArmedState | null = null;
	private lastKnownAlarmState: AlarmState | null = null;
	private initialized = false;
	private transitionLock: Promise<void> = Promise.resolve();

	// Alert ids whose notification resolve() call rejected. `lastKnownAlertIds` already
	// dropped them the moment they were detected resolved, so without this they would never
	// be revisited - retried independently on every later poll until it succeeds.
	private pendingAlertResolutions = new Set<string>();

	// Active alerts whose notification is still to be accepted, by alert id. `notify()` refuses a
	// call when the rate limit is used up or the write fails, and the snapshot advances either way.
	private readonly pendingRaises = new Map<string, PendingRaise>();
	private retryTimer: NodeJS.Timeout | null = null;
	private eventsReady = false;
	private destroyed = false;

	// The severity each active alert was last weighed at. Kept apart from the snapshot because a rise
	// that only comes from losing sight of the armed state is not taken over, see weighKnownAlert().
	private readonly weighedSeverities = new Map<string, Severity>();
	private armedStateSeen = false;

	constructor(
		private readonly storageService: StorageService,
		private readonly notifications: NotificationsService,
		private readonly eventsReadiness: EventEmitterReadinessWatcher,
	) {}

	onModuleInit(): void {
		this.storageService.registerSchema({
			measurement: MEASUREMENT_NAME,
			fields: {
				alertId: StorageFieldType.STRING,
				alertType: StorageFieldType.STRING,
				sourceDeviceId: StorageFieldType.STRING,
				payload: StorageFieldType.STRING,
			},
			tags: ['eventType', 'severity'],
		});

		this.logger.debug('Security events storage schema registered');
	}

	onModuleDestroy(): void {
		this.destroyed = true;

		if (this.retryTimer !== null) {
			clearTimeout(this.retryTimer);
			this.retryTimer = null;
		}
	}

	async findRecent(query: EventsQuery = {}): Promise<SecurityEventRecord[]> {
		if (!this.storageService.isConnected()) {
			return [];
		}

		const limit = Math.min(Math.max(query.limit ?? SECURITY_EVENTS_DEFAULT_LIMIT, 1), SECURITY_EVENTS_MAX_ROWS);

		const conditions: string[] = [];

		if (query.since != null) {
			conditions.push(`time >= '${query.since.toISOString()}'`);
		}

		if (query.severity != null && Object.values(Severity).includes(query.severity)) {
			conditions.push(`severity = '${query.severity}'`);
		}

		if (query.type != null && Object.values(SecurityEventType).includes(query.type)) {
			conditions.push(`eventType = '${query.type}'`);
		}

		const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

		const influxQuery = `
			SELECT eventType, severity, alertId, alertType, sourceDeviceId, payload
			FROM ${MEASUREMENT_NAME}
			${whereClause}
			ORDER BY time DESC
			LIMIT ${limit}
		`;

		try {
			const results = await this.storageService.query<{
				time: Date;
				eventType: string;
				severity: string | null;
				alertId: string | null;
				alertType: string | null;
				sourceDeviceId: string | null;
				payload: string | null;
			}>(influxQuery);

			return results.map((r) => ({
				id: `evt_${r.time.getTime()}_${r.eventType ?? 'unknown'}_${r.alertId || 'system'}`,
				timestamp: r.time,
				eventType: (r.eventType as SecurityEventType) ?? SecurityEventType.ALERT_RAISED,
				severity: (r.severity as Severity) ?? null,
				alertId: r.alertId ?? null,
				alertType: r.alertType ?? null,
				sourceDeviceId: r.sourceDeviceId ?? null,
				payload: r.payload ? this.parsePayload(r.payload) : null,
			}));
		} catch (error) {
			this.logger.warn(`Failed to query security events: ${error}`);

			return [];
		}
	}

	async recordAlertTransitions(
		activeAlerts: SecurityAlertModel[],
		armedState: ArmedState | null,
		alarmState: AlarmState | null,
	): Promise<void> {
		await this.runExclusive(() => this.doRecordAlertTransitions(activeAlerts, armedState, alarmState));
	}

	/** Serializes the passes, so that concurrent calls cannot record or notify the same alert twice */
	private async runExclusive(task: () => Promise<void>): Promise<void> {
		const previous = this.transitionLock;
		let resolve: () => void = () => {};
		this.transitionLock = new Promise<void>((r) => (resolve = r));

		try {
			await previous;
			await task();
		} finally {
			resolve();
		}
	}

	private async doRecordAlertTransitions(
		activeAlerts: SecurityAlertModel[],
		armedState: ArmedState | null,
		alarmState: AlarmState | null,
	): Promise<void> {
		this.armedStateSeen ||= armedState !== null;

		if (!this.initialized) {
			this.seedSnapshot(activeAlerts, armedState, alarmState);
			await this.keepOpenNotifications();
			this.submitOnceEventsAreReady();

			return;
		}

		const points: StoragePoint[] = [];

		// Detect raised alerts
		const currentIds = new Set(activeAlerts.map((a) => a.id));

		// Retry any resolution a previous poll failed to persist, but only while the alert is
		// still gone - one that has come back since is handled by the raise loop below instead,
		// which re-opens the same key rather than this retrying a resolve out from under it.
		await this.retryPendingAlertResolutions(currentIds);

		for (const alert of activeAlerts) {
			if (!this.lastKnownAlertIds.has(alert.id)) {
				points.push(
					this.buildPoint(SecurityEventType.ALERT_RAISED, {
						severity: alert.severity ?? undefined,
						alertId: alert.id,
						alertType: alert.type ?? undefined,
						sourceDeviceId: alert.sourceDeviceId ?? undefined,
					}),
				);

				const severity = this.notificationSeverity(alert, armedState);

				this.pendingRaises.set(alert.id, { severity, risesFrom: null, unchecked: false });
				this.weighedSeverities.set(alert.id, severity);
			} else {
				this.weighKnownAlert(alert, armedState);
			}
		}

		// Detect resolved alerts
		for (const [id, prev] of this.lastKnownAlertIds) {
			if (!currentIds.has(id)) {
				points.push(
					this.buildPoint(SecurityEventType.ALERT_RESOLVED, {
						severity: prev.severity ?? undefined,
						alertId: id,
						alertType: prev.type ?? undefined,
						sourceDeviceId: prev.sourceDeviceId ?? undefined,
					}),
				);

				this.pendingRaises.delete(id);
				this.weighedSeverities.delete(id);

				await this.resolveAlertNotification(id);
			}
		}

		// Detect armed state change
		if (armedState !== this.lastKnownArmedState) {
			points.push(
				this.buildPoint(SecurityEventType.ARMED_STATE_CHANGED, {
					payload: JSON.stringify({ from: this.lastKnownArmedState, to: armedState }),
				}),
			);
		}

		// Detect alarm state change
		if (alarmState !== this.lastKnownAlarmState) {
			points.push(
				this.buildPoint(SecurityEventType.ALARM_STATE_CHANGED, {
					severity: alarmState === AlarmState.TRIGGERED ? Severity.CRITICAL : undefined,
					payload: JSON.stringify({ from: this.lastKnownAlarmState, to: alarmState }),
				}),
			);
		}

		// Always advance the snapshot so we never re-detect the same transitions,
		// even if persistence fails (event recording is best-effort).
		this.updateSnapshot(activeAlerts, armedState, alarmState);

		await this.submitPendingRaises();

		if (points.length > 0) {
			await this.writePoints(points);
		}
	}

	async recordAcknowledgement(
		alertId: string,
		alertType?: string,
		sourceDeviceId?: string,
		severity?: Severity,
	): Promise<void> {
		const point = this.buildPoint(SecurityEventType.ALERT_ACKNOWLEDGED, {
			severity,
			alertId,
			alertType,
			sourceDeviceId,
		});

		await this.writePoints([point]);
	}

	/**
	 * The severity of the alert, but an entry opened while the alarm is armed is at least a warning. The
	 * detection rules report it as info at all times, and channels do not send info by default. An alarm
	 * whose state cannot be read counts as armed.
	 */
	private notificationSeverity(alert: SecurityAlertModel, armedState: ArmedState | null): Severity {
		const armed = armedState === null ? this.armedStateSeen : armedState !== ArmedState.DISARMED;

		return armed && alert.type === SecurityAlertType.ENTRY_OPEN && alert.severity === Severity.INFO
			? Severity.WARNING
			: alert.severity;
	}

	/**
	 * Follows the severity of an alert that was active before. A rise is submitted as a new
	 * notification: updating the open one would not reach the channels, which only send new ones, and
	 * they may have held the first one back as not severe enough.
	 */
	private weighKnownAlert(alert: SecurityAlertModel, armedState: ArmedState | null): void {
		const severity = this.notificationSeverity(alert, armedState);
		const previous = this.weighedSeverities.get(alert.id) ?? severity;
		const pending = this.pendingRaises.get(alert.id);
		const change = SEVERITY_RANK[severity] - SEVERITY_RANK[previous];

		// These are only info while the alarm is known to be disarmed. When its state cannot be read for a moment
		// they rise, although nothing happened, and before it was first read they may look less severe than they
		// were before the start. They are weighed again once the state is known.
		if (armedState === null && ARMED_STATE_ALERT_TYPES.has(alert.type) && (this.armedStateSeen || change < 0)) {
			return;
		}

		this.weighedSeverities.set(alert.id, severity);

		if (pending === undefined) {
			if (change > 0) {
				this.pendingRaises.set(alert.id, { severity, risesFrom: previous, unchecked: false });
			}
		} else if (pending.risesFrom !== null && SEVERITY_RANK[severity] <= SEVERITY_RANK[pending.risesFrom]) {
			// The rise is over before it was accepted. The notification from before it should still be open, which is
			// looked up first: it is gone if it could not be restored after the new one failed.
			this.pendingRaises.set(alert.id, { severity, risesFrom: null, unchecked: true });
		} else {
			pending.severity = severity;
		}
	}

	/** Looks for the notifications of the alerts that are active at start, before the boot cleanup closes them */
	private async keepOpenNotifications(): Promise<void> {
		for (const [alertId, pending] of this.pendingRaises) {
			const alert = this.lastKnownAlertIds.get(alertId);

			if (alert !== undefined) {
				await this.keepOpenNotification(alert, pending);
			}
		}
	}

	/**
	 * Looks for the notification of an alert that may have been notified before. If it is still open, the
	 * alert is only pending if it has become more severe since.
	 */
	private async keepOpenNotification(alert: SecurityAlertModel, pending: PendingRaise): Promise<void> {
		let open: NotificationEntity | null;

		try {
			open = await this.notifications.keepOpen(SECURITY_MODULE_NAME, `alert:${alert.id}`);
		} catch (error) {
			this.logger.warn(`Failed to look up the notification for alert=${alert.id}: ${error}`);

			return;
		}

		pending.unchecked = false;

		const sentAs = Object.values(Severity).find((value) => NOTIFICATION_SEVERITIES[value] === open?.severity);

		if (sentAs === undefined) {
			return;
		}

		if (SEVERITY_RANK[pending.severity] > SEVERITY_RANK[sentAs]) {
			pending.risesFrom = sentAs;

			return;
		}

		this.pendingRaises.delete(alert.id);

		// Until the armed state is known, what was sent before says more than the alert does
		if (this.lastKnownArmedState === null && ARMED_STATE_ALERT_TYPES.has(alert.type)) {
			this.weighedSeverities.set(alert.id, sentAs);
		}
	}

	/** Channels hear about a new notification through an event, which nobody receives before the start is over */
	private submitOnceEventsAreReady(): void {
		const submit = (): void => {
			this.eventsReady = true;

			void this.runExclusive(() => this.submitPendingRaises());
		};

		this.eventsReadiness.waitUntilReady().then(submit, submit);
	}

	/**
	 * Submits every raise that is still to be accepted, the most severe first, and tries again later for as long as one is
	 * left and its alert is active.
	 */
	private async submitPendingRaises(): Promise<void> {
		if (!this.eventsReady || this.destroyed) {
			return;
		}

		const raises = [...this.pendingRaises].sort(
			([, a], [, b]) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity],
		);

		for (const [alertId, pending] of raises) {
			const alert = this.lastKnownAlertIds.get(alertId);

			if (alert === undefined) {
				this.pendingRaises.delete(alertId);

				continue;
			}

			if (pending.unchecked) {
				await this.keepOpenNotification(alert, pending);
			}

			if (pending.unchecked || !this.pendingRaises.has(alertId)) {
				continue;
			}

			if (await this.notifyAlertRaised(alert, pending.severity)) {
				this.pendingRaises.delete(alertId);
			}
		}

		if (this.pendingRaises.size > 0) {
			this.scheduleRetry();
		}
	}

	private scheduleRetry(): void {
		if (this.retryTimer !== null || this.destroyed) {
			return;
		}

		this.retryTimer = setTimeout(() => {
			this.retryTimer = null;

			void this.runExclusive(() => this.submitPendingRaises());
		}, SECURITY_NOTIFICATION_RETRY_MS);

		this.retryTimer.unref();
	}

	/**
	 * Raises the notification an alert needs to reach the admin outside the app - the bridge that
	 * carries it to Discord/Slack/webhook channels. The minimum severity of a channel
	 * applies. Smoke, CO, gas and water have a rate budget of their own, and so have other critical
	 * alerts: a burst of camera alerts must not use up theirs.
	 *
	 * Replaces a notification that is still open: one from before the alert became more severe, or one
	 * of an earlier occurrence that could not be resolved. Updating it would not reach the channels.
	 *
	 * notify() never throws, so this needs no try/catch of its own. Returns whether it was accepted.
	 */
	private async notifyAlertRaised(alert: SecurityAlertModel, severity: Severity): Promise<boolean> {
		const notification = await this.notifications.notify(
			{
				source: SECURITY_MODULE_NAME,
				kind: NotificationKind.ISSUE,
				key: `alert:${alert.id}`,
				severity: NOTIFICATION_SEVERITIES[severity],
				title: `Security alert: ${alert.type}`,
				// Per-type alerts name what was detected and where ("Person detected by Front door").
				...(alert.message ? { message: alert.message } : {}),
				actions: [{ type: NotificationActionType.LINK, label: 'Open security', url: '/security', primary: true }],
				data: { alert_type: alert.type, source_device_id: alert.sourceDeviceId ?? null },
			},
			{ budget: this.budgetOf(alert, severity), replace: true },
		);

		return notification !== null;
	}

	private budgetOf(alert: SecurityAlertModel, severity: Severity): NotificationBudget {
		if (LIFE_SAFETY_ALERT_TYPES.has(alert.type)) {
			return NotificationBudget.LIFE_SAFETY;
		}

		return severity === Severity.CRITICAL ? NotificationBudget.CRITICAL : NotificationBudget.DEFAULT;
	}

	/**
	 * Closes the notification {@link notifyAlertRaised} opened. Unlike notify(), resolve() can
	 * throw - caught and logged here so a storage hiccup on the resolve never breaks the
	 * transition detection loop or leaves later alerts in this same batch unprocessed. The
	 * pending marker is set only on the success path, so a rejected call leaves the alert in
	 * {@link pendingAlertResolutions} for {@link retryPendingAlertResolutions} to retry on the
	 * next poll, rather than the issue staying open forever.
	 */
	private async resolveAlertNotification(alertId: string): Promise<boolean> {
		try {
			await this.notifications.resolve(SECURITY_MODULE_NAME, `alert:${alertId}`);

			this.pendingAlertResolutions.delete(alertId);

			return true;
		} catch (error) {
			this.pendingAlertResolutions.add(alertId);

			this.logger.error(`Failed to resolve the notification for alert=${alertId}: ${error}`);

			return false;
		}
	}

	/**
	 * Retries every resolution a previous poll failed to persist. Skips an id that is active
	 * again in this same poll: the raise loop above already re-opens that key, and resolving it
	 * here as well would close the very issue that raise just (re-)opened.
	 */
	private async retryPendingAlertResolutions(currentIds: Set<string>): Promise<void> {
		for (const alertId of this.pendingAlertResolutions) {
			if (!currentIds.has(alertId)) {
				await this.resolveAlertNotification(alertId);
			}
		}
	}

	private buildPoint(
		eventType: SecurityEventType,
		data: {
			severity?: Severity;
			alertId?: string;
			alertType?: string;
			sourceDeviceId?: string;
			payload?: string;
		},
	): StoragePoint {
		const tags: Record<string, string> = { eventType };

		if (data.severity != null) {
			tags.severity = data.severity;
		}

		const fields: Record<string, string> = {};

		if (data.alertId) {
			fields.alertId = data.alertId;
		}

		if (data.alertType) {
			fields.alertType = data.alertType;
		}

		if (data.sourceDeviceId) {
			fields.sourceDeviceId = data.sourceDeviceId;
		}

		if (data.payload) {
			fields.payload = data.payload;
		}

		return {
			measurement: MEASUREMENT_NAME,
			tags,
			fields,
		};
	}

	private async writePoints(points: StoragePoint[]): Promise<void> {
		if (!this.storageService.isConnected()) {
			return;
		}

		try {
			await this.storageService.writePoints(points);
		} catch (error) {
			this.logger.warn(`Failed to write security events to storage: ${error}`);
		}
	}

	private parsePayload(value: string): Record<string, unknown> | null {
		try {
			return JSON.parse(value) as Record<string, unknown>;
		} catch {
			return null;
		}
	}

	private seedSnapshot(
		activeAlerts: SecurityAlertModel[],
		armedState: ArmedState | null,
		alarmState: AlarmState | null,
	): void {
		this.updateSnapshot(activeAlerts, armedState, alarmState);

		for (const alert of activeAlerts) {
			const severity = this.notificationSeverity(alert, armedState);

			this.pendingRaises.set(alert.id, { severity, risesFrom: null, unchecked: true });
			this.weighedSeverities.set(alert.id, severity);
		}

		this.initialized = true;
	}

	private updateSnapshot(
		activeAlerts: SecurityAlertModel[],
		armedState: ArmedState | null,
		alarmState: AlarmState | null,
	): void {
		this.lastKnownAlertIds = new Map(activeAlerts.map((a) => [a.id, a]));
		this.lastKnownArmedState = armedState;
		this.lastKnownAlarmState = alarmState;
	}
}
