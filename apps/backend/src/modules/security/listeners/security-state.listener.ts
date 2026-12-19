import { Repository } from 'typeorm';

import { Injectable, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { EventEmitter2, OnEvent } from '@nestjs/event-emitter';
import { InjectRepository } from '@nestjs/typeorm';

import { createExtensionLogger } from '../../../common/logger';
import { ChannelCategory, EventType as DevicesEventType, PropertyCategory } from '../../devices/devices.constants';
import { ChannelEntity, ChannelPropertyEntity, DeviceEntity } from '../../devices/entities/devices.entity';
import { StorageService } from '../../storage/services/storage.service';
import { SecurityStateChangedPayload } from '../contracts/security-state-changed.type';
import { SecurityAlertModel, SecurityStatusModel } from '../models/security-status.model';
import {
	AlarmState,
	ArmedState,
	EventType,
	SECURITY_MODULE_NAME,
	SECURITY_STARTUP_MAX_WAIT_MS,
	SECURITY_STARTUP_POLL_MS,
	SECURITY_STATE_DEBOUNCE_MS,
	SECURITY_STATE_MAX_WAIT_MS,
	SECURITY_STATE_RETRY_MS,
	SecurityAlertType,
} from '../security.constants';
import { SecurityAggregatorService } from '../services/security-aggregator.service';
import { SecurityAlertAckService } from '../services/security-alert-ack.service';
import { SecurityEventsService } from '../services/security-events.service';
import { DetectionRulesLoaderService } from '../spec/detection-rules-loader.service';

/**
 * Property categories that can impact security state.
 */
const SECURITY_PROPERTY_CATEGORIES: PropertyCategory[] = [
	PropertyCategory.STATE,
	PropertyCategory.ALARM_STATE,
	PropertyCategory.TRIGGERED,
	PropertyCategory.TAMPERED,
	PropertyCategory.ACTIVE,
	PropertyCategory.FAULT,
	PropertyCategory.LAST_EVENT,
	PropertyCategory.DETECTED,
	PropertyCategory.CONCENTRATION,
	PropertyCategory.STATUS,
	PropertyCategory.OBJECT_TYPE,
	PropertyCategory.SOUND_TYPE,
];

/**
 * Channel categories relevant to security monitoring.
 */
const SECURITY_CHANNEL_CATEGORIES: ChannelCategory[] = [
	ChannelCategory.ALARM,
	ChannelCategory.SMOKE,
	ChannelCategory.CARBON_MONOXIDE,
	ChannelCategory.LEAK,
	ChannelCategory.GAS,
	ChannelCategory.MOTION,
	ChannelCategory.OCCUPANCY,
	ChannelCategory.CONTACT,
	ChannelCategory.OBJECT_DETECTION,
	ChannelCategory.SOUND_DETECTION,
];

type SecurityStateTransitionValue<K extends 'armed' | 'alarm'> = K extends 'armed'
	? ArmedState | null
	: AlarmState | null;

/** The armed and the alarm state; undefined when it is not known, which is different from there being none */
interface KnownSecurityStates {
	armed: ArmedState | null | undefined;
	alarm: AlarmState | null | undefined;
}

@Injectable()
export class SecurityStateListener implements OnApplicationBootstrap, OnModuleDestroy {
	private readonly logger = createExtensionLogger(SECURITY_MODULE_NAME, 'SecurityStateListener');

	private debounceTimer: NodeJS.Timeout | null = null;
	/** When the first change still waiting for a recalculation arrived, on the monotonic clock */
	private pendingSince: number | null = null;
	/** Whether a run is waiting for the current one; it reads the state only once it starts */
	private runQueued = false;
	private processingLock: Promise<void> = Promise.resolve();
	/** Whether the stored values could be read; until then only reported ones are known. See knownStatesOf(). */
	private valuesLoaded = false;
	private destroyed = false;
	/** Alerts seen while the acknowledgements could not be read or the alerts not be recorded, by id. Kept, as they may end before the next check. */
	private readonly unconfirmedAlerts = new Map<string, SecurityAlertModel>();
	private startupTimer: NodeJS.Timeout | null = null;
	private retryTimer: NodeJS.Timeout | null = null;
	/** The armed and the alarm state last known; a state is missing until a read knew it */
	private readonly knownStates = new Map<'armed' | 'alarm', ArmedState | AlarmState | null>();

	constructor(
		@InjectRepository(ChannelEntity)
		private readonly channelRepository: Repository<ChannelEntity>,
		private readonly aggregator: SecurityAggregatorService,
		private readonly eventsService: SecurityEventsService,
		private readonly ackService: SecurityAlertAckService,
		private readonly eventEmitter: EventEmitter2,
		private readonly rulesLoader: DetectionRulesLoaderService,
		private readonly storageService: StorageService,
	) {}

	/** A fixed security category, or one a loaded detection rule reads (a custom guard on `distance`, say) */
	private isSecurityChannel(category: ChannelCategory): boolean {
		return (
			SECURITY_CHANNEL_CATEGORIES.includes(category) || this.rulesLoader.getWatchedCategories().channels.has(category)
		);
	}

	private isSecurityProperty(category: PropertyCategory): boolean {
		return (
			SECURITY_PROPERTY_CATEGORIES.includes(category) ||
			this.rulesLoader.getWatchedCategories().properties.has(category)
		);
	}

	/**
	 * Starts the first full check once the primary storage is connected.
	 *
	 * The storage plugins are managed services, started while the application bootstraps. Before that no property has a
	 * value, so a check would find no alert and no armed state, and take that for the state of the home. The wait is
	 * bounded: without the primary storage, alerts still have to work with the values devices report.
	 *
	 * A change reported during the wait is checked at once, so an alarm that ends before the storage connects is not
	 * lost. Such a check does not take what has no value yet for a state. See knownStatesOf().
	 */
	onApplicationBootstrap(): void {
		const deadline = performance.now() + SECURITY_STARTUP_MAX_WAIT_MS;

		const startWhenReady = (): void => {
			if (!this.storageService.isPrimaryAvailable() && performance.now() < deadline) {
				this.startupTimer = setTimeout(startWhenReady, SECURITY_STARTUP_POLL_MS);
				// A CLI command boots the application too, and never starts the storage
				this.startupTimer.unref();

				return;
			}

			this.startupTimer = null;
			void this.enqueueStateChange();
		};

		startWhenReady();
	}

	onModuleDestroy(): void {
		this.destroyed = true;

		if (this.startupTimer != null) {
			clearTimeout(this.startupTimer);
			this.startupTimer = null;
		}

		if (this.retryTimer != null) {
			clearTimeout(this.retryTimer);
			this.retryTimer = null;
		}

		if (this.debounceTimer != null) {
			clearTimeout(this.debounceTimer);
			this.debounceTimer = null;
		}
	}

	/**
	 * Kept as its own handler rather than folded into the decorator list below, because
	 * CHANNEL_PROPERTY_VALUE_SET is the one property event a *projection* is ever re-emitted for
	 * (VirtualProjectionListener) — so it is the only place a projection-specific policy could live,
	 * and this is the record that the policy is deliberately "none".
	 *
	 * ## Why a projected value-set is not skipped
	 *
	 * It used to be, on the reasoning that the source's own event already scheduled the
	 * recalculation. That is wrong in one direction and unnecessary in the other.
	 *
	 * Wrong: the projection's classification need not match its source's. A virtual device links a
	 * source property into a channel of the *user's* choosing, so a source sitting in, say, a
	 * `generic` channel can be projected into a `motion` one. processPropertyChange() then filters
	 * the source event out on channel category, and the guard discarded the projected event — the
	 * only payload carrying the security-relevant classification — so nothing scheduled a
	 * recalculation and the alarm stayed stale until some unrelated event happened to trigger one.
	 * The projected value is genuinely visible to the aggregator, so this is a real miss and not a
	 * theoretical one: ChannelPropertyEntitySubscriber.afterLoad populates every loaded property's
	 * `value` through PropertyValueService.readLatest(), which resolves the storage key through the
	 * same value-source registry — so SecuritySensorsProvider reads the source's live value off the
	 * virtual device's channel.
	 *
	 * Unnecessary: unlike the energy ingestion listener — which writes one sample per event, where a
	 * second event genuinely double-counts the same watts — nothing here is per-event.
	 * scheduleStateRecalculation() resets a single global debounce timer, and the run behind it
	 * (SecurityAggregatorService.aggregateWithErrors) recomputes from scratch off devicesService
	 * .findAll(). Scheduling it twice within the debounce window produces exactly one run with
	 * exactly the same result.
	 *
	 * The aggregator *does* double-count a projected sensor — SecuritySensorsProvider emits one alert
	 * per matching channel, keyed `sensor:<deviceId>:<alertType>`, so the physical device and the
	 * virtual device projecting it yield two distinct alert ids for one physical sensor. That is real,
	 * but it happens inside the aggregation regardless of how many events scheduled it; no guard in
	 * this listener has ever affected it. Recorded as a follow-up rather than papered over here.
	 */
	@OnEvent(DevicesEventType.CHANNEL_PROPERTY_VALUE_SET)
	async handlePropertyValueSet(property: ChannelPropertyEntity | null): Promise<void> {
		await this.handlePropertyChanged(property);
	}

	@OnEvent(DevicesEventType.CHANNEL_PROPERTY_CREATED)
	@OnEvent(DevicesEventType.CHANNEL_PROPERTY_UPDATED)
	@OnEvent(DevicesEventType.CHANNEL_PROPERTY_DELETED)
	@OnEvent(DevicesEventType.CHANNEL_PROPERTY_RESET)
	async handlePropertyChanged(property: ChannelPropertyEntity | null): Promise<void> {
		if (!property) {
			this.scheduleStateRecalculation();

			return;
		}

		try {
			await this.processPropertyChange(property);
		} catch (error) {
			this.logger.warn(`Failed to process security property change: ${error}`);
		}
	}

	@OnEvent(DevicesEventType.CHANNEL_CREATED)
	@OnEvent(DevicesEventType.CHANNEL_DELETED)
	@OnEvent(DevicesEventType.CHANNEL_RESET)
	handleChannelChanged(channel: ChannelEntity | null): void {
		if (channel != null && !this.isSecurityChannel(channel.category)) {
			return;
		}

		this.scheduleStateRecalculation();
	}

	@OnEvent(DevicesEventType.DEVICE_DELETED)
	@OnEvent(DevicesEventType.DEVICE_RESET)
	handleDeviceChanged(_device: DeviceEntity | null): void {
		this.scheduleStateRecalculation();
	}

	@OnEvent(DevicesEventType.MODULE_RESET)
	handleModuleReset(): void {
		this.scheduleStateRecalculation();
	}

	private async processPropertyChange(property: ChannelPropertyEntity): Promise<void> {
		// Quick-filter by property category
		if (!this.isSecurityProperty(property.category)) {
			return;
		}

		// Resolve channel to check if it's security-relevant.
		// If channelId is missing (e.g. deleted property without loaded relation)
		// or channel is not found (already deleted), fall through and recalculate
		// conservatively — the aggregator will re-evaluate from scratch.
		const channelId = typeof property.channel === 'string' ? property.channel : property.channel?.id;

		if (channelId) {
			const channel = await this.channelRepository
				.createQueryBuilder('channel')
				.where('channel.id = :channelId', { channelId })
				.getOne();

			if (channel && !this.isSecurityChannel(channel.category)) {
				return;
			}
		}

		// Schedule debounced state recalculation
		this.scheduleStateRecalculation();
	}

	/**
	 * Global debounce — single timer for all security state changes.
	 * Prevents flooding when multiple properties update quickly.
	 *
	 * Bounded by SECURITY_STATE_MAX_WAIT_MS: a loaded rule may read a property that changes all the time (a guard on
	 * `distance`, say), and an unbounded debounce would hold back every alert, smoke included, until it went quiet.
	 */
	private scheduleStateRecalculation(): void {
		if (this.destroyed) {
			return;
		}

		if (this.debounceTimer != null) {
			clearTimeout(this.debounceTimer);
		}

		const now = performance.now();

		this.pendingSince ??= now;

		const delay = Math.max(
			0,
			Math.min(SECURITY_STATE_DEBOUNCE_MS, this.pendingSince + SECURITY_STATE_MAX_WAIT_MS - now),
		);

		this.debounceTimer = setTimeout(() => {
			this.debounceTimer = null;
			this.pendingSince = null;
			void this.enqueueStateChange();
		}, delay);
	}

	/** Checks again after a failure, as no further change may come while the alert stays active. */
	private scheduleRetry(): void {
		if (this.destroyed) {
			return;
		}

		this.retryTimer ??= setTimeout(() => {
			this.retryTimer = null;
			this.scheduleStateRecalculation();
		}, SECURITY_STATE_RETRY_MS);
		this.retryTimer.unref();
	}

	/**
	 * Serialize state changes so only one processSecurityStateChange()
	 * runs at a time. Prevents out-of-order status emissions when a
	 * slower run finishes after a faster one.
	 *
	 * At most one run waits: it reads the state when it starts, so it covers every change made until then, and slow
	 * runs cannot build up a queue.
	 */
	private async enqueueStateChange(): Promise<void> {
		if (this.runQueued) {
			return;
		}

		this.runQueued = true;

		const previous = this.processingLock;
		let resolve: () => void = () => {};
		this.processingLock = new Promise<void>((r) => (resolve = r));

		try {
			await previous;
			this.runQueued = false;

			if (!this.destroyed) {
				await this.processSecurityStateChange();
			}
		} finally {
			resolve();
		}
	}

	private async processSecurityStateChange(): Promise<void> {
		try {
			// Before the values are read: a storage that connects meanwhile may not have been asked
			this.valuesLoaded ||= this.storageService.isPrimaryAvailable();

			const { status, providerErrors, undecidedAlertIds } = await this.aggregator.aggregateWithErrors();
			const incomplete = providerErrors > 0;

			if (incomplete) {
				this.scheduleRetry();
			}

			// First: it reads only the states, so nothing that fails further down can make a transition be missed
			const states = this.knownStatesOf(status, undecidedAlertIds, incomplete);

			this.emitStateTransitions(states);

			// Before the transitions are recorded: an alert acknowledged before a restart is not raised again after it.
			// Without the acknowledgements that can not be told, so the rest waits for the next check.
			const activeIds = new Set(status.activeAlerts.map((alert) => alert.id));
			const endedAlerts = [...this.unconfirmedAlerts.values()].filter((alert) => !activeIds.has(alert.id));
			let reoccurredAlertIds: string[];

			try {
				reoccurredAlertIds = await this.annotateAcknowledgements([...status.activeAlerts, ...endedAlerts]);
			} catch (error) {
				this.logger.warn(`Failed to read alert acknowledgements, checking again later: ${error}`);
				this.keepUnconfirmed(status.activeAlerts);

				return;
			}

			// Record transitions
			let recorded = false;

			try {
				// An alert that ended while the acknowledgements could not be read is recorded first, then as ended
				if (endedAlerts.length > 0) {
					await this.eventsService.recordAlertTransitions(
						[...status.activeAlerts, ...endedAlerts],
						states.armed,
						states.alarm,
						undecidedAlertIds,
						reoccurredAlertIds,
						incomplete,
					);
				}

				const unsent = await this.eventsService.recordAlertTransitions(
					status.activeAlerts,
					states.armed,
					states.alarm,
					undecidedAlertIds,
					endedAlerts.length > 0 ? [] : reoccurredAlertIds,
					incomplete,
				);

				recorded = true;
				this.unconfirmedAlerts.clear();

				if (unsent) {
					this.scheduleRetry();
				}
			} catch (error) {
				this.logger.warn(`Failed to record alert transitions, checking again later: ${error}`);
				this.keepUnconfirmed(status.activeAlerts);
			}

			// Sync ack records: reset acks for alerts with newer timestamps (safe
			// with partial data since it only touches present alerts), and clean
			// up stale acks only when aggregation had zero provider errors.
			// Not before the transitions are recorded: the reset takes away what
			// tells that an acknowledged alert has started again.
			if (recorded) {
				try {
					await this.syncAckRecords(status, providerErrors, undecidedAlertIds);
				} catch (error) {
					this.logger.warn(`Failed to sync ack records, checking again later: ${error}`);
					this.scheduleRetry();
				}
			}

			// Emit status update
			this.eventEmitter.emit(EventType.SECURITY_STATUS, status);
		} catch (error) {
			this.logger.warn(`Failed to process security state change: ${error}`);
		}
	}

	/** Keeps alerts that could not be recorded for the next check, as they may end before it. */
	private keepUnconfirmed(alerts: SecurityAlertModel[]): void {
		for (const alert of alerts) {
			this.unconfirmedAlerts.set(alert.id, alert);
		}

		this.scheduleRetry();
	}

	/**
	 * Before the stored values are loaded, no armed state, or an idle alarm while an alarm device has no value for it,
	 * only says that nothing was reported yet. Taken for a state, the real one would look like a change later. This
	 * also holds after the longest wait, until the storage connects. Once a state was reported, it is followed as usual.
	 *
	 * A state that is missing after a failed read says nothing about the home: it neither sets the baseline - a failed
	 * start-up read would make an alarm armed all along look like it was just armed - nor counts as a change to "none".
	 */
	private knownStatesOf(
		status: SecurityStatusModel,
		undecidedAlertIds: string[],
		incomplete: boolean,
	): KnownSecurityStates {
		const armed = status.armedState ?? (incomplete ? undefined : null);
		const alarm = status.alarmState ?? (incomplete ? undefined : null);

		if (this.valuesLoaded) {
			return { armed, alarm };
		}

		const alarmUndecided = undecidedAlertIds.some(
			(id) => id.startsWith('alarm:') && id.endsWith(`:${SecurityAlertType.INTRUSION}`),
		);

		return {
			armed: armed === null && !this.knownStates.has('armed') ? undefined : armed,
			alarm:
				!this.knownStates.has('alarm') && (alarm === null || (alarm === AlarmState.IDLE && alarmUndecided))
					? undefined
					: alarm,
		};
	}

	/**
	 * Emits `SecurityModule.State.Changed` once for each of the armed and the alarm state that differs from
	 * the one known before. The first read that knows a state only records it: what holds when the backend
	 * starts is not a transition.
	 */
	private emitStateTransitions(states: KnownSecurityStates): void {
		const transitions: SecurityStateChangedPayload[] = [];

		const follow = <K extends 'armed' | 'alarm'>(kind: K, next: SecurityStateTransitionValue<K> | undefined): void => {
			if (next === undefined) return;

			if (!this.knownStates.has(kind)) {
				this.knownStates.set(kind, next);

				return;
			}

			const previous = this.knownStates.get(kind) as SecurityStateTransitionValue<K>;

			if (previous === next) return;

			this.knownStates.set(kind, next);
			transitions.push({ kind, from: previous, to: next } as SecurityStateChangedPayload);
		};

		follow('armed', states.armed);
		follow('alarm', states.alarm);

		for (const transition of transitions) {
			try {
				this.eventEmitter.emit(EventType.SECURITY_STATE_CHANGED, transition);
			} catch (error) {
				this.logger.warn(`Failed to emit a security state transition: ${error}`);
			}
		}
	}

	/**
	 * Read-only acknowledgement annotation: looks up ack records and sets
	 * alert.acknowledged flag without writing to DB.
	 *
	 * @returns The alerts that were acknowledged, but have started again since
	 */
	private async annotateAcknowledgements(alerts: SecurityAlertModel[]): Promise<string[]> {
		if (alerts.length === 0) {
			return [];
		}

		const reoccurred: string[] = [];

		const alertIds = alerts.map((a) => a.id);
		const ackRecords = await this.ackService.findByIds(alertIds);
		const ackMap = new Map(ackRecords.map((r) => [r.id, r]));

		for (const alert of alerts) {
			const record = ackMap.get(alert.id);

			if (record == null) {
				alert.acknowledged = false;

				continue;
			}

			const alertTime = new Date(alert.timestamp);
			alertTime.setMilliseconds(0);
			const alertTimeValid = !Number.isNaN(alertTime.getTime());

			if (alertTimeValid && (record.lastEventAt == null || alertTime > record.lastEventAt)) {
				// New event occurrence — acknowledged is false
				alert.acknowledged = false;

				if (record.acknowledged) {
					reoccurred.push(alert.id);
				}
			} else {
				alert.acknowledged = record.acknowledged;
			}
		}

		return reoccurred;
	}

	/**
	 * Sync ack records: reset acks for alerts with newer timestamps,
	 * and clean up stale ack records for alerts that no longer exist.
	 */
	private async syncAckRecords(
		status: SecurityStatusModel,
		providerErrors: number,
		undecidedAlertIds: string[],
	): Promise<void> {
		// Reset acks for alerts with newer timestamps — safe with partial
		// data since it only touches alerts that ARE present.
		if (status.activeAlerts.length > 0) {
			const alertIds = status.activeAlerts.map((a) => a.id);
			const ackRecords = await this.ackService.findByIds(alertIds);
			const ackMap = new Map(ackRecords.map((r) => [r.id, r]));

			for (const alert of status.activeAlerts) {
				const record = ackMap.get(alert.id);

				if (record == null) {
					continue;
				}

				const alertTime = new Date(alert.timestamp);
				alertTime.setMilliseconds(0);
				const alertTimeValid = !Number.isNaN(alertTime.getTime());

				if (alertTimeValid && (record.lastEventAt == null || alertTime > record.lastEventAt)) {
					await this.ackService.resetAcknowledgement(alert.id, alertTime);
				}
			}
		}

		// Clean up stale ack records only when all providers succeeded.
		// With partial failures, some providers' alerts may be missing,
		// and cleanupStale would incorrectly delete their ack records.
		// The same holds for an alert whose properties have no known value yet, as after a restart.
		if (providerErrors === 0) {
			const activeIds = status.activeAlerts.map((a) => a.id);
			await this.ackService.cleanupStale([...activeIds, ...undecidedAlertIds]);
		}
	}
}
