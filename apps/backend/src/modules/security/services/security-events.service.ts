import { Injectable, OnModuleInit } from '@nestjs/common';

import { createExtensionLogger } from '../../../common/logger';
import {
	NotificationActionType,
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
	SECURITY_EVENTS_DEFAULT_LIMIT,
	SECURITY_EVENTS_MAX_ROWS,
	SECURITY_MODULE_NAME,
	SecurityAlertType,
	SecurityEventType,
	Severity,
} from '../security.constants';

const MEASUREMENT_NAME = 'security_event';

/** Alerts of a danger to life or to the house. Other alerts, such as a burst of camera detections, must not delay them. */
const LIFE_SAFETY_ALERT_TYPES: ReadonlySet<SecurityAlertType> = new Set([
	SecurityAlertType.SMOKE,
	SecurityAlertType.CO,
	SecurityAlertType.GAS,
	SecurityAlertType.WATER_LEAK,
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

		await this.retryPendingAlertRaises(activeAlerts, undecided, reoccurred);

		for (const alert of activeAlerts) {
			// An acknowledged alert was raised before: its value only became known again after a restart
			if (!this.lastKnownAlertIds.has(alert.id) && !alert.acknowledged) {
				const maybeOld = this.incompleteSinceStart || this.undecidedSinceStart.has(alert.id);

				if (!maybeOld || this.startedInThisRun(alert)) {
					points.push(this.buildRaisedPoint(alert));
				}

				await this.notifyAlertRaised(alert);
			} else if (reoccurred.has(alert.id)) {
				points.push(this.buildRaisedPoint(alert));

				// The open issue belongs to the occurrence that was acknowledged: a repeat would only be added to it
				this.pendingAlertResolutions.add(alert.id);
				await this.notifyAlertRaised(alert);
			}
		}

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
			this.pendingAlertRaises.delete(alertId);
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
	 * Raises the notification a smoke, CO or other life-safety alert needs to reach the admin
	 * outside the app - the bridge that carries it to Discord/Slack/webhook channels. Always
	 * `critical` regardless of the alert's own `severity`: every security alert type here
	 * (intrusion, smoke, CO, gas, water leak, tamper, fault, device offline) is something the
	 * administrator must see. notify() never throws, so this needs no try/catch of its own: it
	 * answers null for a notification it did not store, which is kept for a retry.
	 *
	 * A life-safety alert is sent with priority, so the other alerts can not use up its rate budget.
	 *
	 * While the issue of an earlier occurrence could not be closed, the raise waits for that: added
	 * to the old issue, it would not reach the channels.
	 */
	private async notifyAlertRaised(alert: SecurityAlertModel): Promise<void> {
		if (this.pendingAlertResolutions.has(alert.id)) {
			await this.resolveAlertNotification(alert.id);

			if (this.pendingAlertResolutions.has(alert.id)) {
				this.pendingAlertRaises.add(alert.id);

				return;
			}
		}

		const notification = await this.notifications.notify({
			source: SECURITY_MODULE_NAME,
			kind: NotificationKind.ISSUE,
			key: `alert:${alert.id}`,
			severity: NotificationSeverity.CRITICAL,
			title: `Security alert: ${alert.type}`,
			// Per-type alerts name what was detected and where ("Person detected by Front door").
			...(alert.message ? { message: alert.message } : {}),
			actions: [{ type: NotificationActionType.LINK, label: 'Open security', url: '/security', primary: true }],
			data: { alert_type: alert.type, source_device_id: alert.sourceDeviceId ?? null },
			priority: LIFE_SAFETY_ALERT_TYPES.has(alert.type),
		});

		if (notification === null) {
			this.pendingAlertRaises.add(alert.id);
		} else {
			this.pendingAlertRaises.delete(alert.id);
		}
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
	 * Retries the notifications that were not stored, also those of alerts that ended meanwhile, and gives up those
	 * whose alert was acknowledged. An alert that started again is left out: its raise follows, and covers both.
	 */
	private async retryPendingAlertRaises(
		activeAlerts: SecurityAlertModel[],
		undecided: Set<string>,
		reoccurred: Set<string>,
	): Promise<void> {
		const active = new Map(activeAlerts.map((alert) => [alert.id, alert]));

		for (const alertId of [...this.pendingAlertRaises]) {
			const alert = active.get(alertId);

			if (reoccurred.has(alertId) || (alert === undefined && undecided.has(alertId))) {
				continue;
			}

			const waiting = alert ?? this.lastKnownAlertIds.get(alertId);

			if (waiting === undefined || waiting.acknowledged) {
				this.pendingAlertRaises.delete(alertId);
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
			await this.notifyAlertRaised(alert);
		}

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
