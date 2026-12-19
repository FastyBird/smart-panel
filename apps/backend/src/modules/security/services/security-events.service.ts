import { Injectable, OnModuleInit } from '@nestjs/common';

import { createExtensionLogger } from '../../../common/logger';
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
export class SecurityEventsService implements OnModuleInit {
	private readonly logger = createExtensionLogger(SECURITY_MODULE_NAME, 'SecurityEventsService');

	private lastKnownAlertIds = new Map<string, SecurityAlertModel>();
	// Undefined until a check knew the state: what it finds first is not a change
	private lastKnownArmedState: ArmedState | null | undefined;
	private lastKnownAlarmState: AlarmState | null | undefined;
	private initialized = false;
	/** Tells an alert that started in this run of the backend from one that held before it */
	private readonly startedAt = Date.now();
	private transitionLock: Promise<void> = Promise.resolve();

	// Alert ids whose notification resolve() call rejected. `lastKnownAlertIds` already
	// dropped them the moment they were detected resolved, so without this they would never
	// be revisited - retried independently on every later poll until it succeeds.
	private pendingAlertResolutions = new Set<string>();

	// Alerts whose notification was not stored (a failed write, or the source's rate limit). Retried on every later
	// check until it is, unless somebody acknowledged the alert. One that ended meanwhile is only then resolved.
	private pendingAlertRaises = new Set<string>();

	// The severity the notification of each alert has, or is to have. See notificationSeverity().
	private readonly notificationSeverities = new Map<string, Severity>();

	// Waiting raises of alerts that were notified before and have become more severe, with the severity they had then
	private readonly pendingRises = new Map<string, Severity>();

	// Whether the home has an alarm whose armed state was known once
	private armedStateSeen = false;

	// Alerts that could not be decided since the start. One of them that turns out active may have started before it.
	private undecidedSinceStart = new Set<string>();

	// Whether the first check could not read everything, and no complete one followed. Any alert may then be an old one.
	private incompleteSinceStart = false;

	constructor(
		private readonly storageService: StorageService,
		private readonly notifications: NotificationsService,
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

	/**
	 * Records what changed since the previous call and notifies it.
	 *
	 * @param armedState - Undefined while it is not known, which is neither a state nor a change
	 * @param alarmState - Undefined while it is not known, as above
	 * @param undecidedAlertIds - Alerts that can be neither raised nor ruled out, as their values are not known
	 * @param reoccurredAlertIds - Alerts that were acknowledged and have started again since, without ending in between
	 * @param incomplete - Whether a read failed, so an alert that is missing may still hold
	 * @returns Whether a notification could not be stored or closed, so the caller has to check again
	 */
	async recordAlertTransitions(
		activeAlerts: SecurityAlertModel[],
		armedState: ArmedState | null | undefined,
		alarmState: AlarmState | null | undefined,
		undecidedAlertIds: string[] = [],
		reoccurredAlertIds: string[] = [],
		incomplete = false,
	): Promise<boolean> {
		// Serialize concurrent calls to prevent duplicate event generation
		return this.withTransitionLock(async () => {
			// An alert that is missing after a failed read is as undecided as one whose value is not known
			const activeIds = new Set(activeAlerts.map((alert) => alert.id));
			const missingIds = incomplete ? [...this.lastKnownAlertIds.keys()].filter((id) => !activeIds.has(id)) : [];
			const undecidedIds = [...undecidedAlertIds, ...missingIds];

			if (!this.initialized) {
				this.incompleteSinceStart = incomplete;
			}

			await this.doRecordAlertTransitions(activeAlerts, armedState, alarmState, undecidedIds, reoccurredAlertIds);

			if (this.incompleteSinceStart) {
				undecidedAlertIds.forEach((id) => this.undecidedSinceStart.add(id));
			}

			this.incompleteSinceStart &&= incomplete;

			return this.pendingAlertRaises.size > 0 || this.pendingAlertResolutions.size > 0;
		});
	}

	private async withTransitionLock<T>(run: () => Promise<T> | T): Promise<T> {
		const previous = this.transitionLock;
		let resolve: () => void = () => {};
		this.transitionLock = new Promise<void>((r) => (resolve = r));

		try {
			await previous;

			return await run();
		} finally {
			resolve();
		}
	}

	private async doRecordAlertTransitions(
		activeAlerts: SecurityAlertModel[],
		armedState: ArmedState | null | undefined,
		alarmState: AlarmState | null | undefined,
		undecidedAlertIds: string[],
		reoccurredAlertIds: string[],
	): Promise<void> {
		const undecided = new Set(undecidedAlertIds);

		this.armedStateSeen ||= armedState != null;

		if (!this.initialized) {
			this.undecidedSinceStart = new Set(undecided);

			await this.seedSnapshot(activeAlerts, armedState, alarmState);

			return;
		}

		const points: StoragePoint[] = [];

		// Detect raised alerts
		const currentIds = new Set(activeAlerts.map((a) => a.id));

		// Retry any resolution a previous poll failed to persist, but only while the alert is
		// still gone - one that has come back since is handled by the raise below instead, which
		// closes the old issue before it opens a new one.
		await this.retryPendingAlertResolutions(currentIds);

		// The acknowledgement is reset after this, which can fail. The same occurrence is then named again.
		const reoccurred = new Set(reoccurredAlertIds.filter((id) => !this.isAlreadyRaised(id, activeAlerts)));

		for (const alert of activeAlerts) {
			// An acknowledged alert was raised before: its value only became known again after a restart
			if (!this.lastKnownAlertIds.has(alert.id) && !alert.acknowledged) {
				const maybeOld = this.incompleteSinceStart || this.undecidedSinceStart.has(alert.id);

				if (!maybeOld || this.startedInThisRun(alert)) {
					points.push(this.buildRaisedPoint(alert));
				}

				this.requestRaise(alert, armedState);
			} else if (reoccurred.has(alert.id)) {
				points.push(this.buildRaisedPoint(alert));

				// The open issue belongs to the occurrence that was acknowledged: a repeat would only be added to it
				this.pendingAlertResolutions.add(alert.id);
				this.requestRaise(alert, armedState);
			} else {
				this.followSeverity(alert, armedState);
			}
		}

		await this.submitPendingAlertRaises(activeAlerts, undecided);

		// Once an alert was decided, its next raise is a new one
		for (const id of this.undecidedSinceStart) {
			if (!undecided.has(id)) {
				this.undecidedSinceStart.delete(id);
			}
		}

		// Detect resolved alerts. One whose values became unknown has not ended, and one that ended before its
		// notification was stored still has to be notified: both stay in the snapshot.
		const keptAlerts: SecurityAlertModel[] = [];

		for (const [id, prev] of this.lastKnownAlertIds) {
			if (currentIds.has(id)) {
				continue;
			}

			if (undecided.has(id) || this.pendingAlertRaises.has(id)) {
				keptAlerts.push(prev);
			} else {
				points.push(
					this.buildPoint(SecurityEventType.ALERT_RESOLVED, {
						severity: prev.severity ?? undefined,
						alertId: id,
						alertType: prev.type ?? undefined,
						sourceDeviceId: prev.sourceDeviceId ?? undefined,
					}),
				);

				this.notificationSeverities.delete(id);
				await this.resolveAlertNotification(id);
			}
		}

		// Detect armed state change
		if (armedState !== undefined && this.hasChanged(this.lastKnownArmedState, armedState)) {
			points.push(
				this.buildPoint(SecurityEventType.ARMED_STATE_CHANGED, {
					payload: JSON.stringify({ from: this.lastKnownArmedState, to: armedState }),
				}),
			);
		}

		// Detect alarm state change
		if (alarmState !== undefined && this.hasChanged(this.lastKnownAlarmState, alarmState)) {
			points.push(
				this.buildPoint(SecurityEventType.ALARM_STATE_CHANGED, {
					severity: alarmState === AlarmState.TRIGGERED ? Severity.CRITICAL : undefined,
					payload: JSON.stringify({ from: this.lastKnownAlarmState, to: alarmState }),
				}),
			);
		}

		// Always advance the snapshot so we never re-detect the same transitions,
		// even if persistence fails (event recording is best-effort).
		this.updateSnapshot([...keptAlerts, ...activeAlerts], armedState, alarmState);

		if (points.length > 0) {
			await this.writePoints(points);
		}
	}

	/**
	 * Records that an alert was acknowledged. A notification still waiting for a retry is given up at once: the alert
	 * may end before the next check, which then no longer finds its acknowledgement.
	 *
	 * @param alertTime - The time of the acknowledged occurrence. A later one that was raised meanwhile is left alone.
	 */
	async recordAcknowledgement(
		alertId: string,
		alertType?: string,
		sourceDeviceId?: string,
		severity?: Severity,
		alertTime?: Date,
	): Promise<void> {
		await this.withTransitionLock(() => {
			const known = this.lastKnownAlertIds.get(alertId);

			if (known === undefined || (alertTime !== undefined && this.startedAfter(known, alertTime))) {
				return;
			}

			known.acknowledged = true;
			this.giveUpRaise(alertId);
		});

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
	private notificationSeverity(alert: SecurityAlertModel, armedState: ArmedState | null | undefined): Severity {
		const armed = armedState == null ? this.armedStateSeen : armedState !== ArmedState.DISARMED;

		return armed && alert.type === SecurityAlertType.ENTRY_OPEN && alert.severity === Severity.INFO
			? Severity.WARNING
			: alert.severity;
	}

	/** Has the alert notified as a new one */
	private requestRaise(alert: SecurityAlertModel, armedState: ArmedState | null | undefined): void {
		this.pendingAlertRaises.add(alert.id);
		this.pendingRises.delete(alert.id);
		this.notificationSeverities.set(alert.id, this.notificationSeverity(alert, armedState));
	}

	private giveUpRaise(alertId: string): void {
		this.pendingAlertRaises.delete(alertId);
		this.pendingRises.delete(alertId);
	}

	/**
	 * Follows the severity of an alert that was active before. One that became more severe is notified
	 * again: channels only send new notifications, and they may have held the first one back as not severe
	 * enough. If the rise is over before that was accepted, the notification from before it still fits.
	 */
	private followSeverity(alert: SecurityAlertModel, armedState: ArmedState | null | undefined): void {
		// These are only info while the alarm is known to be disarmed. When its state cannot be read for a moment
		// they rise, although nothing happened. They are weighed again once the state is known.
		if (armedState == null && this.armedStateSeen && ARMED_STATE_ALERT_TYPES.has(alert.type)) {
			return;
		}

		const severity = this.notificationSeverity(alert, armedState);
		const previous = this.notificationSeverities.get(alert.id) ?? severity;
		const risesFrom = this.pendingRises.get(alert.id);

		this.notificationSeverities.set(alert.id, severity);

		if (risesFrom !== undefined) {
			if (SEVERITY_RANK[severity] <= SEVERITY_RANK[risesFrom]) {
				this.giveUpRaise(alert.id);
			}
		} else if (SEVERITY_RANK[severity] > SEVERITY_RANK[previous] && !this.pendingAlertRaises.has(alert.id)) {
			this.pendingAlertRaises.add(alert.id);
			this.pendingRises.set(alert.id, previous);
		}
	}

	/**
	 * Raises the notification an alert needs to reach the admin outside the app - the bridge that carries
	 * it to Discord/Slack/webhook channels. The minimum severity of a channel applies. Smoke, CO, gas and
	 * water have a rate budget of their own, and so have other critical alerts: a burst of camera alerts
	 * must not use up theirs. notify() never throws, so this needs no try/catch of its own: it answers
	 * null for a notification it did not store, which is kept for a retry.
	 *
	 * An issue that is still open for the alert is replaced: added to it, the raise would not reach the
	 * channels. While the issue of an earlier occurrence could not be closed, the raise waits for that.
	 */
	private async notifyAlertRaised(alert: SecurityAlertModel): Promise<void> {
		if (this.pendingAlertResolutions.has(alert.id)) {
			await this.resolveAlertNotification(alert.id);

			if (this.pendingAlertResolutions.has(alert.id)) {
				this.pendingAlertRaises.add(alert.id);

				return;
			}
		}

		const severity = this.notificationSeverities.get(alert.id) ?? alert.severity;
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

		if (notification === null) {
			this.pendingAlertRaises.add(alert.id);
		} else {
			this.giveUpRaise(alert.id);
		}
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
	private async resolveAlertNotification(alertId: string): Promise<void> {
		try {
			await this.notifications.resolve(SECURITY_MODULE_NAME, `alert:${alertId}`);

			this.pendingAlertResolutions.delete(alertId);
		} catch (error) {
			this.pendingAlertResolutions.add(alertId);

			this.logger.error(`Failed to resolve the notification for alert=${alertId}: ${error}`);
		}
	}

	/**
	 * Retries every resolution a previous poll failed to persist. Skips an id that is active
	 * again in this same poll: {@link notifyAlertRaised} closes its old issue before the new raise.
	 */
	private async retryPendingAlertResolutions(currentIds: Set<string>): Promise<void> {
		for (const alertId of this.pendingAlertResolutions) {
			if (!currentIds.has(alertId)) {
				await this.resolveAlertNotification(alertId);
			}
		}
	}

	/**
	 * Submits the new notifications and those that were not stored before, the most severe first. Also those of
	 * alerts that ended meanwhile, unless they were notified before and only a rise was waiting. Gives up those whose
	 * alert was acknowledged.
	 */
	private async submitPendingAlertRaises(activeAlerts: SecurityAlertModel[], undecided: Set<string>): Promise<void> {
		const active = new Map(activeAlerts.map((alert) => [alert.id, alert]));
		const rank = (id: string): number => SEVERITY_RANK[this.notificationSeverities.get(id) ?? Severity.INFO];

		for (const alertId of [...this.pendingAlertRaises].sort((a, b) => rank(b) - rank(a))) {
			const alert = active.get(alertId);

			if (alert === undefined && undecided.has(alertId)) {
				continue;
			}

			const waiting = alert ?? this.lastKnownAlertIds.get(alertId);

			if (waiting === undefined || waiting.acknowledged || (alert === undefined && this.pendingRises.has(alertId))) {
				this.giveUpRaise(alertId);
			} else {
				await this.notifyAlertRaised(waiting);
			}
		}
	}

	private hasChanged<T>(previous: T | undefined, next: T): boolean {
		return previous !== undefined && previous !== next;
	}

	/** Whether the alert is the occurrence the last check left unacknowledged, so it was raised by then */
	private isAlreadyRaised(alertId: string, activeAlerts: SecurityAlertModel[]): boolean {
		const known = this.lastKnownAlertIds.get(alertId);

		return (
			known !== undefined &&
			!known.acknowledged &&
			activeAlerts.some((alert) => alert.id === alertId && alert.timestamp === known.timestamp)
		);
	}

	/** Compares whole seconds, as the acknowledgements do */
	private startedAfter(alert: SecurityAlertModel, time: Date): boolean {
		const startedAt = new Date(alert.timestamp);
		startedAt.setMilliseconds(0);

		return startedAt > time;
	}

	private startedInThisRun(alert: SecurityAlertModel): boolean {
		return new Date(alert.timestamp).getTime() >= this.startedAt;
	}

	private buildRaisedPoint(alert: SecurityAlertModel): StoragePoint {
		return this.buildPoint(SecurityEventType.ALERT_RAISED, {
			severity: alert.severity ?? undefined,
			alertId: alert.id,
			alertType: alert.type ?? undefined,
			sourceDeviceId: alert.sourceDeviceId ?? undefined,
		});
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

	/**
	 * Takes over the state found at start-up. It is not recorded as a transition, with one exception: an alert that
	 * started since this process did.
	 *
	 * Every active alert nobody acknowledged is notified. The notifications module closes all open issues at start-up
	 * and relies on their source to raise those that still hold, and an alert may have started while the backend was down.
	 */
	private async seedSnapshot(
		activeAlerts: SecurityAlertModel[],
		armedState: ArmedState | null | undefined,
		alarmState: AlarmState | null | undefined,
	): Promise<void> {
		this.updateSnapshot(activeAlerts, armedState, alarmState);
		this.initialized = true;

		const raised = activeAlerts.filter((alert) => !alert.acknowledged);

		for (const alert of raised) {
			this.requestRaise(alert, armedState);
		}

		await this.submitPendingAlertRaises(activeAlerts, new Set());

		const started = raised.filter((alert) => this.startedInThisRun(alert));

		if (started.length > 0) {
			await this.writePoints(started.map((alert) => this.buildRaisedPoint(alert)));
		}
	}

	private updateSnapshot(
		activeAlerts: SecurityAlertModel[],
		armedState: ArmedState | null | undefined,
		alarmState: AlarmState | null | undefined,
	): void {
		this.lastKnownAlertIds = new Map(activeAlerts.map((a) => [a.id, a]));

		if (armedState !== undefined) {
			this.lastKnownArmedState = armedState;
		}

		if (alarmState !== undefined) {
			this.lastKnownAlarmState = alarmState;
		}
	}
}
