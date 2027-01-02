import { Injectable, Optional } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';

import { createExtensionLogger } from '../../../common/logger/extension-logger.service';
import {
	type ControllerStorageWriteCapture,
	type StorageBackendBinding,
	StorageService,
} from '../../storage/services/storage.service';
import { StoragePoint } from '../../storage/storage.types';
import { DEVICES_MODULE_NAME, DataTypeType, EventType, PropertyCategory } from '../devices.constants';
import { ChannelPropertyEntity } from '../entities/devices.entity';
import {
	AcceptedPropertySample,
	DerivedPropertyPublication,
	IncorporatedPropertySample,
	PropertySampleEvidence,
	QualifiedPropertySample,
} from '../models/property-sample.model';
import {
	PropertyProducerState,
	PropertyValueState,
	type PropertyValueTrend,
	clonePropertyValueState,
} from '../models/property-value-state.model';
import { validatePropertyCommandValue } from '../utils/property-command-value.utils';
import { resolvePropertyUnit } from '../utils/property-metadata.utils';

import { ControllerPublicationContext, ownControllerEffectValue } from './controller-publication-context';
import {
	PropertyProducerEvaluation,
	PropertyProducerLease,
	PropertyProducerRegistryService,
} from './property-producer.registry.service';
import { nextSampleIngress } from './property-sample-ingress';
import { PropertyValueLease, PropertyValueLockService } from './property-value-lock.service';
import {
	PropertyReadSourceCapture,
	PropertyValueSourceRegistryService,
} from './property-value-source.registry.service';

/**
 * Number of recent data points used for trend computation.
 */
const TREND_POINTS_COUNT = 5;
const BOUNDED_READ_MAX_PROPERTIES = 500;
const BOUNDED_READ_SOURCE_CHUNK_SIZE = 50;
const BOUNDED_READ_DEFAULT_DEADLINE_MS = 750;
// Bound on the stored-state lookup that admits the first provider sample of a property after start.
const SAMPLE_BASELINE_LOOKUP_TIMEOUT_MS = 5_000;
/** Reports kept per property for the reporting profile. */
const REPORTING_PROFILE_REPORTS = 32;
/** Three reports give two intervals: the least that says anything about a reporting cadence. */
const REPORTING_PROFILE_MINIMUM_REPORTS = 3;

export interface PropertyReportingProfile {
	/** Live reports observed (at most {@link REPORTING_PROFILE_REPORTS}) */
	reports: number;
	/** Median time between consecutive reports */
	typicalIntervalMs: number;
	/** Longest time between consecutive reports */
	longestIntervalMs: number;
	firstReportAt: Date;
	lastReportAt: Date;
}

interface PropertyValueRow {
	time?: Date | string;
	stringValue?: string;
	numberValue?: number;
	propertyId: ChannelPropertyEntity['id'];
}

export type BoundedPropertyValueSource = 'cache' | 'storage';
export type BoundedPropertyValueStorageStatus = 'not_needed' | 'available' | 'disconnected' | 'failed' | 'timed_out';

interface BoundedPropertyValueItemBase {
	propertyId: ChannelPropertyEntity['id'];
	sourcePropertyId: ChannelPropertyEntity['id'] | null;
}

export type BoundedPropertyValueItem =
	| (BoundedPropertyValueItemBase & {
			status: 'available';
			source: BoundedPropertyValueSource;
			state: PropertyValueState & { value: string | number | boolean };
	  })
	| (BoundedPropertyValueItemBase & {
			status: 'missing';
			source: BoundedPropertyValueSource;
			state: PropertyValueState | null;
	  })
	| (BoundedPropertyValueItemBase & {
			status: 'unprocessed';
			source: null;
			state: null;
	  });

export interface BoundedPropertyValueReadOptions {
	deadlineAt?: Date;
}

export interface BoundedPropertyValueReadResult {
	items: BoundedPropertyValueItem[];
	requestedCount: number;
	availableCount: number;
	unknownCount: number;
	complete: boolean;
	storageStatus: BoundedPropertyValueStorageStatus;
	cacheCount: number;
	storageCount: number;
	missingCount: number;
	unprocessedCount: number;
	oldestLastUpdated: string | null;
	newestLastUpdated: string | null;
	freshnessUnknownCount: number;
}

interface BoundedPropertyValueReadEntry {
	resultVersion?: number;
	capture: PropertyReadSourceCapture;
	input: Readonly<ChannelPropertyEntity>;
	key: string;
	reason: string | null;
}

interface BoundedPropertyValueSourceGroup {
	indexes: number[];
	version: number;
}

export interface PersistedPropertyValueSnapshot {
	readonly state: PropertyValueState | null;
	readonly storageBinding: StorageBackendBinding;
}

export interface PropertyValueWriteResult {
	readonly changed: boolean;
	readonly state: PropertyValueState | null;
	/** Set by a derived publication that became the current one, also when the value stayed the same. */
	readonly accepted?: boolean;
}

interface InternalPropertyValueReadResult {
	readonly state: PropertyValueState | null;
	readonly storageBinding?: StorageBackendBinding;
}

interface OwnedPropertyHistory {
	readonly timestamp: Date;
	readonly point: StoragePoint | undefined;
	readonly storage: ControllerStorageWriteCapture;
}

@Injectable()
export class PropertyValueService {
	private readonly logger = createExtensionLogger(DEVICES_MODULE_NAME, 'PropertyValueService');

	private valuesMap: Map<ChannelPropertyEntity['id'], PropertyValueState> = new Map();

	/** When the cached value was first seen: unlike `lastUpdated`, a repeat of the same value does not renew it */
	private readonly valueSinceMap: Map<ChannelPropertyEntity['id'], string | null> = new Map();

	/**
	 * Cache of recent values for trend computation.
	 * Stores last N numeric values per property.
	 */
	private recentValuesMap: Map<ChannelPropertyEntity['id'], number[]> = new Map();
	private readonly cacheVersions = new Map<ChannelPropertyEntity['id'], number>();
	private readonly valueTails = new Map<ChannelPropertyEntity['id'], Promise<void>>();

	private sampleGeneration = 0;
	private readonly samples = new Map<string, QualifiedPropertySample & Pick<PropertySampleEvidence, 'isCurrent'>>();
	private readonly liveWatermarks = new Map<
		string,
		{ sampledAt: number; invalid: boolean; gatewayClockGrant?: true }
	>();
	/** Sample times of the latest live device reports per property, oldest first (process-local). */
	private readonly reportTimes = new Map<string, number[]>();
	/** Cached states shown from a replay of unknown age: displayed, never recorded in history. */
	private readonly displayOnlyStates = new WeakSet<PropertyValueState>();

	constructor(
		private readonly storageService: StorageService,
		private readonly valueSourceRegistry: PropertyValueSourceRegistryService,
		private readonly valueLock: PropertyValueLockService,
		@Optional() private readonly producers?: PropertyProducerRegistryService,
		@Optional() private readonly events?: EventEmitter2,
	) {
		this.producers?.setEvidenceValidator((sources) => this.incorporatedEvidenceCurrent(sources));
	}

	/**
	 * Write property value to storage
	 * @returns true if value changed, false if value was the same or invalid
	 */
	async write(
		property: ChannelPropertyEntity,
		value: string | boolean | number | null,
		valueTimestamp?: Date,
	): Promise<boolean> {
		const publication = ControllerPublicationContext.current();
		if (publication) {
			const input = ownControllerEffectValue(property);
			const timestamp = valueTimestamp ? new Date(valueTimestamp) : undefined;
			const capture = this.valueSourceRegistry.captureReadSource(input);
			try {
				const key = this.valueSourceRegistry.readSourceKey(capture);
				const eligible = () => publication.isEligible() && this.valueSourceRegistry.isReadSourceCurrent(capture);
				return (
					await ControllerPublicationContext.effect('property.value', () => {
						const fields = this.storageFields(input.dataType, value);
						const pointTimestamp = timestamp ?? new Date();
						const point = fields
							? {
									measurement: 'property_value',
									tags: { propertyId: key },
									fields,
									timestamp: pointTimestamp,
								}
							: undefined;
						const history: OwnedPropertyHistory = {
							timestamp: pointTimestamp,
							point,
							storage: this.storageService.captureControllerWrite(point ? [point] : []),
						};
						return this.withValueLock(key, () =>
							this.writeInternal(input, key, value, false, undefined, timestamp, false, false, eligible, history),
						);
					})
				).changed;
			} finally {
				this.valueSourceRegistry.closeReadSource(capture);
			}
		}
		const key = this.resolveBestEffort(property, 'write');
		if (key === null) return false;

		return (
			await this.withValueLock(key, () => this.writeInternal(property, key, value, false, undefined, valueTimestamp))
		).changed;
	}

	/**
	 * Normal (best-effort) value write with the exact cache/storage state selected by the write.
	 *
	 * High-level callers use this to publish an immutable event snapshot without a second entity
	 * read. `write()` remains the compatibility API for existing boolean-only callers.
	 */
	async writeWithState(
		property: ChannelPropertyEntity,
		value: string | boolean | number | null,
		valueTimestamp?: Date,
	): Promise<PropertyValueWriteResult> {
		const key = this.resolveBestEffort(property, 'write');
		if (key === null) return { changed: false, state: null };

		return this.withValueLock(key, () => this.writeInternal(property, key, value, false, undefined, valueTimestamp));
	}

	/** Publishable live state after history admission, without waiting for best-effort I/O. */
	async writeLiveWithState(
		property: ChannelPropertyEntity,
		value: string | boolean | number | null,
		valueTimestamp?: Date,
		isCurrent?: () => boolean,
	): Promise<PropertyValueWriteResult> {
		// A shared-writer lease must cover actual persistence, not just local buffer admission.
		const shared = this.valueLock.isEnabled();
		if (shared && !isCurrent) return this.writeWithState(property, value, valueTimestamp);
		const key = this.resolveBestEffort(property, 'write');
		if (key === null) return { changed: false, state: null };
		return this.withValueLock(
			key,
			() =>
				isCurrent?.() === false
					? Promise.resolve({ changed: false, state: null })
					: this.writeInternal(property, key, value, false, undefined, valueTimestamp, !shared),
			shared,
		);
	}

	/** Whether a live report sampled later than this one was already accepted. */
	isSampleOutdated(propertyId: string, evidence: PropertySampleEvidence): boolean {
		return evidence.sampledAt.getTime() < (this.liveWatermarks.get(propertyId)?.sampledAt ?? -Infinity);
	}

	/** Called only by admitted provider report writers; never by optimistic command writes. */
	async writeSampleWithState(
		property: ChannelPropertyEntity,
		value: string | boolean | number | null,
		evidence: PropertySampleEvidence,
		onAccepted?: (result: PropertyValueWriteResult) => void,
	): Promise<PropertyValueWriteResult> {
		// Arrival order is fixed before any asynchronous step (lock, storage lookup).
		const ingress = evidence.ingressSequence ?? nextSampleIngress();
		const key = this.resolveBestEffort(property, 'sample');
		if (key === null || key !== property.id || this.producers?.owns(key)) return { changed: false, state: null };
		return this.withValueLock(
			key,
			async () => {
				if (this.producers?.owns(key) || evidence.isCurrent?.() === false || evidence.sourceIsCurrent?.() === false)
					return { changed: false, state: null };
				const sampledAt = evidence.sampledAt.getTime();
				const receivedAt = evidence.receivedAt.getTime();
				const watermark = this.liveWatermarks.get(key);
				if (evidence.seedOnly && (watermark || this.valuesMap.has(key))) return { changed: false, state: null };
				// A command acknowledgement shows what Smart Panel asked for, not the device's state: it is
				// displayed like a replay, but never qualifies, never moves the live watermark and withdraws a
				// qualified value it contradicts until an ordinary report restores it.
				const live = evidence.provenance === 'live' && evidence.commandEcho !== true;
				const validClock = this.isClockValid(evidence);
				const validSemantic = this.isSemanticValid(property, evidence);
				// A gateway clock correction can leave the previous grant's timestamp in the
				// future. Only a fresh, revalidated report in this clock domain can replace it.
				// Never clear the old boundary before the new report has been accepted.
				const clockCeiling =
					evidence.gatewayClockGrant &&
					evidence.revalidate &&
					live &&
					!evidence.replay &&
					validClock &&
					validSemantic &&
					this.isSampleValueValid(property, value)
						? Date.now()
						: Infinity;
				// A live report at the same time wins over a replay: a replay must be strictly newer.
				if (
					watermark &&
					watermark.sampledAt <= clockCeiling &&
					(sampledAt < watermark.sampledAt || (sampledAt === watermark.sampledAt && (watermark.invalid || !live)))
				) {
					// A command acknowledgement that arrives after the qualified report, with the same sample time
					// (millisecond receipt clocks), still contradicts it: withdraw it, but display nothing.
					const qualified = this.samples.get(key);
					if (
						evidence.commandEcho === true &&
						validClock &&
						validSemantic &&
						sampledAt === watermark.sampledAt &&
						qualified !== undefined &&
						qualified.value !== value &&
						(qualified.ingressSequence ?? -Infinity) < ingress &&
						this.isSampleValueValid(property, value)
					) {
						this.samples.delete(key);
						this.events?.emit(
							EventType.CHANNEL_PROPERTY_SAMPLE_INVALIDATED,
							Object.freeze({ propertyId: key, evidence: this.cloneEvidence(evidence) }),
						);
					}
					return { changed: false, state: null };
				}
				if (!validClock || !validSemantic || !this.isSampleValueValid(property, value)) {
					if (live) {
						// An invalid clock revokes eligibility, but supplies no trusted ordering evidence.
						// Preserve the previous watermark (including any genuine value-fault tombstone)
						// so corrected clocks can recover without waiting for a rejected future timestamp.
						if (validClock) this.liveWatermarks.set(key, { sampledAt, invalid: true });
						this.samples.delete(key);
						this.events?.emit(
							EventType.CHANNEL_PROPERTY_SAMPLE_INVALIDATED,
							Object.freeze({ propertyId: key, evidence: this.cloneEvidence(evidence) }),
						);
					}
					return { changed: false, state: null };
				}
				// A valid replay or command acknowledgement newer than the live report (after a reconnect, for
				// example) never renews live authority. When it contradicts the qualified live value, that value can no longer be trusted
				// for control, so it is withdrawn until the device reports again. This is decided against the
				// qualified sample before any display ordering: an optimistic command write may already show
				// the replayed value, or be newer than the replay, without making the live value right.
				if (!live && this.samples.has(key) && this.samples.get(key)?.value !== value) {
					this.samples.delete(key);
					this.events?.emit(
						EventType.CHANNEL_PROPERTY_SAMPLE_INVALIDATED,
						Object.freeze({ propertyId: key, evidence: this.cloneEvidence(evidence) }),
					);
				}
				// Cold cache (first sample for this property since start): reconcile with the stored state
				// before replacing it. A replay proves the value, not its age, so an unchanged replayed
				// value keeps its stored timestamp. A sample older than the stored observation (a timed
				// replay of an outdated retained message, for example) must not replace it, live or not.
				const replay = evidence.replay === true;
				let baseline = -Infinity;
				let stored: PropertyValueState | null = null;
				if (!this.valuesMap.has(key)) {
					try {
						stored = await this.readLatestForSample(property);
					} catch {
						// Strict: a failed or timed-out lookup is not a confirmed miss. A replay (timed or
						// not) has no baseline to be checked against, so skip it and let a later replay or
						// report retry. A new live report is still admitted.
						if (!live || replay) return { changed: false, state: null };
					}
					// The lookup awaited storage; the sample may have lost its authority meanwhile.
					if (evidence.isCurrent?.() === false || evidence.sourceIsCurrent?.() === false)
						return { changed: false, state: null };
					baseline = this.observedAt(stored);
				}
				if (evidence.seedOnly) {
					if (stored || this.valuesMap.has(key)) return { changed: false, state: null };
					await evidence.seedOnly.assertCurrent();
					if (this.valuesMap.has(key) || evidence.isCurrent?.() === false || evidence.sourceIsCurrent?.() === false)
						return { changed: false, state: null };
				}
				// A replay is also checked against the cached observation (read after the lookup, since
				// another reader may have warmed the cache meanwhile). Ordinary reports are not: with a
				// warm cache an optimistic command write could make a delayed report look older.
				if (replay) baseline = Math.max(baseline, this.observedAt(this.valuesMap.get(key)));
				// A replay of unknown age carries no measurement time to order or record.
				const ageUnknown = !live && replay && evidence.ageUnknown === true;
				if (!ageUnknown && sampledAt < baseline && baseline <= clockCeiling) return { changed: false, state: null };
				if (
					evidence.revalidate &&
					(!(await evidence.revalidate()) || evidence.isCurrent?.() === false || evidence.sourceIsCurrent?.() === false)
				)
					return { changed: false, state: null };
				// A revocable report has one commit point. Prepare the value and history locally so
				// neither a buffered writer nor a shared backend can expose a rejected observation.
				const pending: { point?: StoragePoint } | undefined = evidence.revalidate ? {} : undefined;
				const buffered = !this.valueLock.isEnabled();
				const result = ageUnknown
					? this.writeDisplayOnly(property, key, value, this.valuesMap.get(key) ?? stored, baseline)
					: await this.writeInternal(
							property,
							key,
							value,
							false,
							undefined,
							evidence.sampledAt,
							buffered,
							false,
							undefined,
							undefined,
							live,
							pending,
						);
				// No await between this final authority check and synchronous sample publication.
				if (
					(evidence.revalidate && !(await evidence.revalidate())) ||
					evidence.isCurrent?.() === false ||
					evidence.sourceIsCurrent?.() === false
				)
					return { changed: false, state: null };
				if (result.state !== null) {
					if (pending && !ageUnknown) {
						if (result.changed) result.state.trend = this.recordTrend(property, key, value);
						// An equal-value write normally keeps the later timestamp. Repair the
						// staged copy only after the new grant has passed its final check.
						if (this.observedAt(result.state) > clockCeiling) {
							result.state.lastUpdated = new Date(sampledAt).toISOString();
							this.valueSinceMap.set(key, result.state.lastUpdated);
						}
						this.setCachedState(key, result.state);
					}
					const sample: AcceptedPropertySample = Object.freeze({
						propertyId: key,
						value: result.state.value,
						sampledAt: new Date(sampledAt),
						receivedAt: new Date(receivedAt),
						// An acknowledgement is never presented as live to sample consumers.
						provenance: evidence.provenance === 'live' && !live ? 'cached' : evidence.provenance,
						...(evidence.reportScope ? { reportScope: evidence.reportScope } : {}),
						...(evidence.semanticOrigin ? { semanticOrigin: evidence.semanticOrigin } : {}),
						...(evidence.nativeCoverTagPresent !== undefined
							? { nativeCoverTagPresent: evidence.nativeCoverTagPresent }
							: {}),
						...(evidence.commandObservation ? { commandObservation: evidence.commandObservation } : {}),
						ingressSequence: ingress,
						...(replay ? { replay: true as const } : {}),
						...(evidence.commandEcho === true ? { commandEcho: true as const } : {}),
						...(live ? { acceptanceGeneration: ++this.sampleGeneration } : {}),
						quality: 'good',
						reasons: Object.freeze([]),
					});
					if (live) {
						this.liveWatermarks.set(key, { sampledAt, invalid: false, gatewayClockGrant: evidence.gatewayClockGrant });
						if (watermark && watermark.sampledAt > clockCeiling) this.reportTimes.delete(key);
						// A replay re-sends an earlier report; it says nothing about how often the device reports.
						if (evidence.replay !== true) this.recordReport(key, sampledAt);
						this.samples.set(key, {
							...sample,
							provenance: 'live',
							isCurrent: evidence.sourceIsCurrent ?? evidence.isCurrent,
						});
					}
					const snapshot = Object.assign(
						Object.create(Object.getPrototypeOf(property) as object) as ChannelPropertyEntity,
						property,
					);
					snapshot.value = clonePropertyValueState(result.state);
					this.events?.emit(
						EventType.CHANNEL_PROPERTY_SAMPLE_ACCEPTED,
						Object.freeze({ propertyId: key, property: snapshot, sample: this.cloneSample(sample, false) }),
					);
					// Sample listeners establish continuity. Publish the corresponding transition
					// in this same turn, before a slow history write can outlive the source lease.
					try {
						onAccepted?.(result);
					} finally {
						// Keep the value lock through queue admission or the shared write for ordering.
						if (pending?.point) await this.persistHistory(property, pending.point, buffered);
					}
				}
				return result;
			},
			this.valueLock.isEnabled(),
		);
	}

	/**
	 * Show a replayed value whose measurement time is unknown. Its receipt time is not a measurement
	 * time, so no history point is written and `lastUpdated` stays at the last known observation
	 * (null when there is none): the value is displayed without being made to look newer than it is.
	 */
	private writeDisplayOnly(
		property: ChannelPropertyEntity,
		key: ChannelPropertyEntity['id'],
		value: string | boolean | number | null,
		previous: PropertyValueState | null | undefined,
		observedAt: number,
	): PropertyValueWriteResult {
		if (value === null || value === undefined) return { changed: false, state: null };
		if (property.invalid !== null && this.isInvalidValue(property.invalid, value))
			return { changed: false, state: null };
		if (previous && previous.value === value) {
			if (!this.valuesMap.has(key)) this.setCachedState(key, previous);
			return { changed: false, state: previous };
		}
		if (this.validateValue(property, value)) return { changed: false, state: null };
		const lastUpdated = Number.isFinite(observedAt) ? new Date(observedAt).toISOString() : null;
		const state = new PropertyValueState(value, lastUpdated, this.computeTrend(property, key));
		this.displayOnlyStates.add(state);
		this.setCachedState(key, state);
		return { changed: true, state };
	}

	private observedAt(state: PropertyValueState | null | undefined): number {
		const time = state?.lastUpdated == null ? NaN : Date.parse(state.lastUpdated);
		return Number.isFinite(time) ? time : -Infinity;
	}

	/**
	 * Strict latest-value lookup for sample admission, bounded in time. It runs while the property's
	 * write slot is held, so a stalled storage backend must not block every later sample.
	 */
	private async readLatestForSample(property: ChannelPropertyEntity): Promise<PropertyValueState | null> {
		const controller = new AbortController();
		let timer: NodeJS.Timeout | undefined;
		const timeout = new Promise<never>((_, reject) => {
			timer = setTimeout(() => {
				controller.abort();
				reject(new Error('Property value lookup timed out'));
			}, SAMPLE_BASELINE_LOOKUP_TIMEOUT_MS);
			timer.unref?.();
		});
		try {
			return (
				await Promise.race([
					this.readLatestInternal(property, true, false, false, undefined, controller.signal),
					timeout,
				])
			).state;
		} finally {
			clearTimeout(timer);
		}
	}

	private recordReport(key: string, sampledAt: number): void {
		const times = this.reportTimes.get(key) ?? [];
		if (times.length > 0 && sampledAt <= times[times.length - 1]) return;
		times.push(sampledAt);
		if (times.length > REPORTING_PROFILE_REPORTS) times.shift();
		this.reportTimes.set(key, times);
	}

	/**
	 * How often a physical property's device has been reporting, from the live reports accepted since
	 * this process started (equal-value heartbeats included). Null for a derived property or when
	 * fewer than {@link REPORTING_PROFILE_MINIMUM_REPORTS} reports were seen. Display guidance only:
	 * never evidence for freshness or qualification.
	 */
	readReportingProfile(property: ChannelPropertyEntity): PropertyReportingProfile | null {
		const key = this.resolveBestEffort(property, 'reporting profile');
		if (key === null || this.producers?.owns(key)) return null;
		const times = this.reportTimes.get(key);
		if (!times || times.length < REPORTING_PROFILE_MINIMUM_REPORTS) return null;
		const intervals = times
			.slice(1)
			.map((time, index) => time - times[index])
			.sort((a, b) => a - b);
		const middle = Math.floor(intervals.length / 2);
		return {
			reports: times.length,
			typicalIntervalMs:
				intervals.length % 2 === 1 ? intervals[middle] : (intervals[middle - 1] + intervals[middle]) / 2,
			longestIntervalMs: intervals[intervals.length - 1],
			firstReportAt: new Date(times[0]),
			lastReportAt: new Date(times[times.length - 1]),
		};
	}

	/** Captures the live acceptance boundary for new process-local producer admission. */
	currentSampleGeneration(): number {
		return this.sampleGeneration;
	}

	/** Diagnostics use only process-local accepted evidence, never stored history or property.value. */
	readSampleFreshness(property: ChannelPropertyEntity, maxAgeMs: number, now = new Date()) {
		const key = this.resolveBestEffort(property, 'sample freshness');
		const unavailable = this.valueSourceRegistry.unavailableReason(property);
		const produced = key === null ? null : this.producers?.readDiagnosticState(key)?.producer;
		const physical = key === null ? null : this.samples.get(key);
		const incorporated = key === null ? null : this.producers?.readIncorporatedSamples(key);
		const current =
			!unavailable &&
			(produced ? !incorporated || this.incorporatedEvidenceCurrent(incorporated) : physical?.isCurrent?.() !== false);
		const timestamp = produced?.sampledAt ?? physical?.sampledAt.toISOString() ?? null;
		const sampled = timestamp === null ? NaN : Date.parse(timestamp);
		const clockValid =
			Number.isFinite(now.getTime()) &&
			sampled <= now.getTime() &&
			(produced
				? Date.parse(produced.evaluatedAt) <= now.getTime()
				: (physical?.receivedAt.getTime() ?? Infinity) <= now.getTime());
		const evidence =
			Number.isFinite(maxAgeMs) &&
			maxAgeMs >= 0 &&
			current &&
			clockValid &&
			(!produced || produced.quality !== 'unavailable');
		const age = evidence ? now.getTime() - sampled : null;
		const expiry = evidence
			? Math.min(sampled + maxAgeMs, produced?.expiresAt ? Date.parse(produced.expiresAt) : Infinity)
			: null;
		const reasons = unavailable ? [unavailable] : [...(produced?.reasons ?? [])];
		const stale =
			(age !== null &&
				(age > maxAgeMs ||
					(produced?.expiresAt !== null &&
						produced?.expiresAt !== undefined &&
						Date.parse(produced.expiresAt) <= now.getTime()))) ||
			reasons.some((reason) => ['expired', 'stale'].includes(reason));
		return {
			status: stale ? ('stale' as const) : evidence ? ('fresh' as const) : ('unavailable' as const),
			quality: evidence ? (produced?.quality ?? physical?.quality ?? 'unavailable') : ('unavailable' as const),
			sampled_at: evidence ? timestamp : null,
			age_seconds: age === null ? null : age / 1000,
			expires_at:
				expiry !== null && Number.isFinite(new Date(expiry).getTime()) ? new Date(expiry).toISOString() : null,
			reasons,
		};
	}

	/** Recheck the latest grant, including equal-value renewals that emit no scalar change. */
	isSampleLeaseCurrent(propertyId: string): boolean {
		return (
			!this.liveWatermarks.get(propertyId)?.gatewayClockGrant || this.samples.get(propertyId)?.isCurrent?.() === true
		);
	}

	/** Captures physical source-lease continuity without treating later packets as new authority. */
	captureSampleSourceGuard(property: ChannelPropertyEntity): () => boolean {
		const key = this.resolveBestEffort(property, 'sample source lease');
		const sample = key === null ? null : this.samples.get(key);
		const guard = sample?.isCurrent;
		return () => !!sample && guard?.() !== false;
	}

	/** Qualifies current live evidence; derived samples must still incorporate the current source acceptance. */
	readQualifiedSample(
		property: ChannelPropertyEntity,
		maxAgeMs: number,
		now = new Date(),
	): QualifiedPropertySample | null {
		return this.qualifySample(property, maxAgeMs, now, false);
	}

	/** Same admission checks as live reads, without expiring producer leases or publishing corrections. */
	readQualifiedSampleSnapshot(
		property: ChannelPropertyEntity,
		maxAgeMs: number,
		now: Date,
	): QualifiedPropertySample | null {
		return this.qualifySample(property, maxAgeMs, now, true);
	}

	private qualifySample(
		property: ChannelPropertyEntity,
		maxAgeMs: number,
		now: Date,
		detached: boolean,
	): QualifiedPropertySample | null {
		if (
			!Number.isFinite(maxAgeMs) ||
			maxAgeMs < 0 ||
			!Number.isFinite(now.getTime()) ||
			this.valueSourceRegistry.unavailableReason(property) !== null
		)
			return null;
		const key = this.resolveBestEffort(property, 'qualified sample');
		if (key === null) return null;
		const produced = detached ? this.producers?.readDiagnosticState(key) : this.producers?.read(key);
		if (produced) {
			if (
				produced.value === null ||
				produced.producer.quality === 'unavailable' ||
				produced.producer.sampledAt === null
			)
				return null;
			const incorporated = this.producers.readIncorporatedSamples(key);
			if (incorporated && !this.incorporatedEvidenceCurrent(incorporated)) return null;

			const sampledAt = new Date(produced.producer.sampledAt);
			if (
				!Number.isFinite(sampledAt.getTime()) ||
				!Number.isFinite(Date.parse(produced.producer.evaluatedAt)) ||
				Date.parse(produced.producer.evaluatedAt) < sampledAt.getTime() ||
				sampledAt.getTime() > now.getTime() ||
				Date.parse(produced.producer.evaluatedAt) > now.getTime() ||
				now.getTime() - sampledAt.getTime() > maxAgeMs ||
				(produced.producer.expiresAt !== null && Date.parse(produced.producer.expiresAt) <= now.getTime())
			)
				return null;
			return Object.freeze({
				propertyId: key,
				value: produced.value,
				sampledAt,
				receivedAt: new Date(produced.producer.evaluatedAt),
				provenance: 'live',
				quality: produced.producer.quality,
				reasons: Object.freeze([...produced.producer.reasons]),
				revision: produced.producer.revision,
			});
		}
		const sample = this.samples.get(key);
		if (
			!sample ||
			sample.isCurrent?.() === false ||
			sample.sampledAt.getTime() > now.getTime() ||
			sample.receivedAt.getTime() > now.getTime() ||
			now.getTime() - sample.sampledAt.getTime() > maxAgeMs
		)
			return null;
		return this.cloneSample(sample);
	}

	/** Captures the resolved physical acceptance or exact recursive producer publication. */
	captureIncorporatedSample(property: ChannelPropertyEntity): IncorporatedPropertySample | null {
		const key = this.resolveBestEffort(property, 'incorporated evidence');
		if (!key || this.valueSourceRegistry.unavailableReason(property) !== null) return null;
		if (this.producers?.owns(key)) return this.producers.captureEvidence(key);
		const sample = this.samples.get(key);
		if (!sample || sample.quality !== 'good' || sample.isCurrent?.() === false) return null;
		return Object.freeze({ propertyId: key, acceptanceGeneration: sample.acceptanceGeneration });
	}

	/** Bounded, fail-closed walk. Duplicates include shared leaves: protective evidence must be unambiguous. */
	incorporatedEvidenceCurrent(sources: readonly IncorporatedPropertySample[]): boolean {
		const visited = new Set<string>();
		const visit = (items: readonly IncorporatedPropertySample[], depth: number): boolean => {
			const evidence: readonly IncorporatedPropertySample[] = items;
			if (!Array.isArray(items) || !items.length || items.length > 32 || depth > 16) return false;
			for (const item of evidence) {
				if (!item || visited.has(item.propertyId) || visited.size >= 256) return false;
				visited.add(item.propertyId);
				if (item.producer) {
					if (!this.producers?.isPublicationCurrent(item) || !visit(item.sources, depth + 1)) return false;
				} else {
					const sample = this.samples.get(item.propertyId);
					if (
						item.sources ||
						!Number.isSafeInteger(item.acceptanceGeneration) ||
						!sample ||
						sample.acceptanceGeneration !== item.acceptanceGeneration ||
						sample.isCurrent?.() === false ||
						sample.quality !== 'good' ||
						sample.receivedAt.getTime() > Date.now() ||
						sample.sampledAt.getTime() > Date.now()
					)
						return false;
				}
			}
			return true;
		};
		return visit(sources, 0);
	}

	async publishDerived(
		property: ChannelPropertyEntity,
		lease: PropertyProducerLease,
		value: string | boolean | number | null,
		publication: DerivedPropertyPublication,
		evaluation?: PropertyProducerEvaluation,
	): Promise<PropertyValueWriteResult> {
		// Reject ambiguous/unbounded lineage before recursively copying internal evidence.
		if (
			(publication.sourceSample && publication.sourceSamples) ||
			(publication.sourceSamples && !this.incorporatedEvidenceCurrent(publication.sourceSamples)) ||
			(publication.sourceSample && !this.incorporatedEvidenceCurrent([publication.sourceSample]))
		)
			return { changed: false, state: null };
		// Capture evaluation evidence before queuing: callers cannot revise pending work in place.
		publication = Object.freeze({
			...publication,
			reasons: Object.freeze([...publication.reasons]),
			sampledAt: new Date(publication.sampledAt),
			evaluatedAt: new Date(publication.evaluatedAt),
			expiresAt: new Date(publication.expiresAt),
			sourceSample: publication.sourceSample
				? this.freezeIncorporatedEvidence([publication.sourceSample])[0]
				: undefined,
			sourceSamples: publication.sourceSamples ? this.freezeIncorporatedEvidence(publication.sourceSamples) : undefined,
		});

		const key = this.valueSourceRegistry.resolve(property);
		const epoch = evaluation?.epoch ?? this.producers?.version(lease) ?? null;
		if (
			key !== property.id ||
			this.valueSourceRegistry.unavailableReason(property) !== null ||
			lease.propertyId !== key ||
			!this.producers?.canCommit(lease, publication, epoch, evaluation?.generation)
		)
			return { changed: false, state: null };
		return this.withValueLock(key, async () => {
			if (
				this.valueSourceRegistry.unavailableReason(property) !== null ||
				!this.producers.canCommit(lease, publication, epoch, evaluation?.generation)
			)
				return { changed: false, state: null };
			if (!this.isSampleValueValid(property, value)) {
				this.producers.invalidate(lease, ['invalid_value'], publication.evaluatedAt);
				return { changed: false, state: this.producers.read(key) };
			}
			const result = await this.writeInternal(
				property,
				key,
				value,
				false,
				undefined,
				publication.sampledAt,
				false,
				true,
			);
			if (!result.state || !this.producers.commit(lease, result.state, publication, epoch, evaluation?.generation))
				return { changed: false, state: this.producers.read(key) };
			return { changed: result.changed, state: this.producers.read(key), accepted: true };
		});
	}

	private freezeIncorporatedEvidence(
		sources: readonly IncorporatedPropertySample[],
		depth = 0,
	): readonly IncorporatedPropertySample[] {
		const evidence: readonly IncorporatedPropertySample[] = sources;
		if (!Array.isArray(sources) || !sources.length || sources.length > 32 || depth > 16)
			return Object.freeze<IncorporatedPropertySample[]>([]);
		return Object.freeze(
			evidence.map((source) =>
				Object.freeze({
					...source,
					producer: source.producer ? Object.freeze({ ...source.producer }) : undefined,
					sources: source.sources ? this.freezeIncorporatedEvidence(source.sources, depth + 1) : undefined,
				}),
			),
		);
	}

	invalidateDerived(
		property: ChannelPropertyEntity,
		lease: PropertyProducerLease,
		reasons: readonly string[],
		evaluatedAt = new Date(),
	): boolean {
		return (
			lease.propertyId === property.id &&
			this.valueSourceRegistry.resolve(property) === property.id &&
			(this.producers?.invalidate(lease, reasons, evaluatedAt) ?? false)
		);
	}

	private cloneEvidence(evidence: PropertySampleEvidence): PropertySampleEvidence {
		return Object.freeze({
			sampledAt: new Date(evidence.sampledAt),
			receivedAt: new Date(evidence.receivedAt),
			provenance: evidence.provenance,
			...(evidence.reportScope ? { reportScope: evidence.reportScope } : {}),
			...(evidence.semanticOrigin ? { semanticOrigin: evidence.semanticOrigin } : {}),
			...(evidence.observedAt ? { observedAt: new Date(evidence.observedAt) } : {}),
			...(evidence.replay === true ? { replay: true } : {}),
			...(evidence.ageUnknown === true ? { ageUnknown: true } : {}),
			...(evidence.commandEcho === true ? { commandEcho: true } : {}),
			...(evidence.ingressSequence !== undefined ? { ingressSequence: evidence.ingressSequence } : {}),
		});
	}

	private cloneSample<T extends AcceptedPropertySample>(sample: T, includeCommandProof = true): T {
		const { commandObservation, ...ordinary } = sample;
		return Object.freeze({
			...ordinary,
			...(includeCommandProof && commandObservation ? { commandObservation } : {}),
			sampledAt: new Date(sample.sampledAt),
			receivedAt: new Date(sample.receivedAt),
			reasons: Object.freeze([...sample.reasons]),
		}) as T;
	}

	/** Whether a report can become the current value at all: its clock, its meaning and its value make sense. */
	isSampleAdmissible(
		property: ChannelPropertyEntity,
		value: string | boolean | number | null,
		evidence: PropertySampleEvidence,
	): boolean {
		return (
			this.isClockValid(evidence) &&
			this.isSemanticValid(property, evidence) &&
			this.isSampleValueValid(property, value)
		);
	}

	private isClockValid({ sampledAt, receivedAt }: PropertySampleEvidence): boolean {
		return (
			Number.isFinite(sampledAt.getTime()) &&
			Number.isFinite(receivedAt.getTime()) &&
			sampledAt.getTime() <= receivedAt.getTime() &&
			receivedAt.getTime() <= Date.now()
		);
	}

	/** A delayed native slat sample cannot acquire angular meaning after a metadata change. */
	private isSemanticValid(property: ChannelPropertyEntity, evidence: PropertySampleEvidence): boolean {
		return (
			evidence.semanticOrigin !== 'native_cover_tilt_percentage' ||
			(property.category === PropertyCategory.TILT &&
				property.identifier === 'slat_pos' &&
				property.dataType === DataTypeType.UCHAR &&
				resolvePropertyUnit(property) === '%')
		);
	}

	private isSampleValueValid(property: ChannelPropertyEntity, value: string | boolean | number | null): boolean {
		// A reporting sensor's display/control step is not its measurement precision.
		return validatePropertyCommandValue(
			{ ...property, invalid: property.invalid ?? null, step: null } as ChannelPropertyEntity,
			value,
		).valid;
	}

	private overlay(property: ChannelPropertyEntity, state: PropertyValueState | null): PropertyValueState | null {
		const key = this.resolveBestEffort(property, 'producer overlay');
		const produced = key === null ? null : this.producers?.read(key);
		const reason = this.valueSourceRegistry.unavailableReason(property);
		return this.overlaySource(produced, reason, state);
	}

	private overlaySource(
		produced: PropertyValueState | null | undefined,
		reason: string | null,
		state: PropertyValueState | null,
	): PropertyValueState | null {
		if (reason) {
			const blocked = new PropertyValueState();
			blocked.producer = Object.assign(new PropertyProducerState(), {
				quality: 'unavailable',
				reasons: [reason],
				sampledAt: null,
				evaluatedAt: new Date().toISOString(),
				expiresAt: null,
				revision: produced?.producer?.revision ?? 0,
			});
			return blocked;
		}
		return produced ?? state;
	}

	flushHistory(): Promise<void> {
		return this.storageService.flushQueuedWrites();
	}

	/**
	 * Persist a value to at least one storage backend before publishing it to the
	 * process-local cache. Reconciliation callers can then retry a failed write
	 * without the cache falsely claiming that the measurement already exists.
	 */
	async writeStrict(
		property: ChannelPropertyEntity,
		value: string | boolean | number | null,
		storageBinding?: StorageBackendBinding,
	): Promise<boolean> {
		return (await this.writeStrictWithState(property, value, storageBinding)).changed;
	}

	async writeStrictWithState(
		property: ChannelPropertyEntity,
		value: string | boolean | number | null,
		storageBinding?: StorageBackendBinding,
		valueTimestamp?: Date,
	): Promise<PropertyValueWriteResult> {
		const key = this.valueSourceRegistry.resolve(property);

		return this.withValueLock(key, () =>
			this.writeInternal(property, key, value, true, storageBinding, valueTimestamp),
		);
	}

	async writeStrictIfPersistedDifferent(
		property: ChannelPropertyEntity,
		value: string | boolean | number | null,
		expectedPersistedState: PropertyValueState | null,
		beforeWrite?: () => Promise<void>,
		valueTimestamp?: Date,
	): Promise<PropertyValueWriteResult> {
		const key = this.valueSourceRegistry.resolve(property);

		return this.withValueLock(key, async (valueLease) => {
			const latest = await this.readLatestInternal(property, true, true, true);
			await beforeWrite?.();

			if (latest.state?.value === value) {
				return { changed: false, state: latest.state };
			}
			if (!this.samePersistedState(latest.state, expectedPersistedState)) {
				return { changed: false, state: latest.state };
			}
			if (!latest.storageBinding) {
				throw new Error('Persisted property value read did not bind a storage backend');
			}
			await valueLease.assertOwned();

			return this.writeInternal(property, key, value, true, latest.storageBinding, valueTimestamp);
		});
	}

	private storageFields(
		dataType: DataTypeType,
		value: string | boolean | number | null,
	): { stringValue?: string; numberValue?: number } | undefined {
		switch (dataType) {
			case DataTypeType.ENUM:
			case DataTypeType.STRING:
				return { stringValue: String(value) };
			case DataTypeType.BOOL:
				return { stringValue: String(value ? 'true' : 'false') };
			case DataTypeType.CHAR:
			case DataTypeType.UCHAR:
			case DataTypeType.SHORT:
			case DataTypeType.USHORT:
			case DataTypeType.INT:
			case DataTypeType.UINT:
			case DataTypeType.FLOAT:
				return { numberValue: Number(value) };
			default:
				return undefined;
		}
	}
	private async writeInternal(
		property: ChannelPropertyEntity,
		key: ChannelPropertyEntity['id'],
		value: string | boolean | number | null,
		strict: boolean,
		storageBinding?: StorageBackendBinding,
		valueTimestamp?: Date,
		deferHistory = false,
		producerWrite = false,
		ownedCurrent?: () => boolean,
		ownedHistory?: OwnedPropertyHistory,
		refreshUnchangedTimestamp = true,
		pending?: { point?: StoragePoint },
	): Promise<PropertyValueWriteResult> {
		// A projected property owns no series — the value belongs to its source, and only the source's
		// own reports may write it. This is the exact mirror of delete()'s guard below, and exists for
		// the same reason: dereferencing here would persist the supplied value as a real measurement of
		// a device that was never commanded and never reported it, corrupting the source's latest value,
		// its trend cache and its stored history with a number no hardware produced.
		//
		// Nothing legitimate is lost, because no write ever legitimately arrives *through* a projection:
		//
		// - A source device reports on its own property, where the key already is that property's id.
		// - A command issued against a projection is forwarded to the source device's own platform
		//   (VirtualDevicePlatform), which makes the source report it back as above. The value the
		//   caller asked for still reaches the hardware; what is dropped is only the optimistic local
		//   echo, which for a projection would land in somebody else's series ahead of — or instead of —
		//   the hardware ever confirming it.
		// - A value supplied while *creating* a projection (POST with `value`) has no reporter behind it
		//   at all, and no command either. ChannelsPropertiesService.create() refuses that outright
		//   rather than letting it fall through to here, so the caller is told it was not stored.
		//
		// Past this point `key` is provably `property.id`; it stays named for the storage tag, so this
		// method and readLatest() keep resolving the series the same way.
		if (!producerWrite && this.producers?.owns(key)) return { changed: false, state: null };
		if (key !== property.id) {
			this.logger.debug(
				`Skipping write for projected property id=${property.id}: its value belongs to source property id=${key}`,
			);

			return { changed: false, state: null };
		}

		// Skip null values - device hasn't reported this property yet
		if (value === null || value === undefined) {
			return { changed: false, state: null };
		}

		// Skip invalid/sentinel values (e.g., -1 when sensor is off)
		// These are defined in the property's invalid field
		if (property.invalid !== null && this.isInvalidValue(property.invalid, value)) {
			this.logger.debug(`Skipping invalid/sentinel value for property id=${property.id}: value=${value}`);
			return { changed: false, state: null };
		}

		const cached = this.valuesMap.get(key);
		// A displayed-only value was never recorded, so the first real report of it must be.
		if (!strict && cached && cached.value === value && !this.displayOnlyStates.has(cached)) {
			if (ownedCurrent && !ownedCurrent()) return { changed: false, state: clonePropertyValueState(cached) };
			// no change → skip storage write, but refresh lastUpdated so freshness stays accurate.
			// Freshness only moves forward; replays (refreshUnchangedTimestamp=false) never renew it.
			// toISOString() also rejects an invalid timestamp (RangeError), as before.
			const next = (valueTimestamp ?? new Date()).toISOString();
			const previous = cached.lastUpdated === null ? NaN : Date.parse(cached.lastUpdated);
			const state = pending ? clonePropertyValueState(cached) : cached;
			if (refreshUnchangedTimestamp && (!Number.isFinite(previous) || previous < Date.parse(next))) {
				state.lastUpdated = next;
			}
			if (!pending) this.bumpCacheVersion(key);
			return { changed: false, state };
		}

		// Validate value against format constraints
		const validationError = this.validateValue(property, value);
		if (validationError) {
			this.logger.warn(
				`Invalid value for property id=${property.id}: ${validationError}. Value=${JSON.stringify(value)}`,
			);
			return { changed: false, state: null };
		}

		const formattedValue = ownedHistory ? ownedHistory.point?.fields : this.storageFields(property.dataType, value);
		if (!formattedValue) {
			this.logger.error(`Unsupported data type dataType=${property.dataType} id=${property.id}`);
			return { changed: false, state: null };
		}

		const timestamp = ownedHistory?.timestamp ?? valueTimestamp ?? new Date();
		const now = timestamp.toISOString();
		const point = ownedHistory?.point ?? {
			measurement: 'property_value',
			tags: { propertyId: key },
			fields: formattedValue,
			timestamp,
		};

		const cacheVersionAtWriteStart = this.cacheVersion(key);

		if (strict) {
			await this.storageService.writePointsStrict([point], storageBinding);

			if (this.cacheVersion(key) !== cacheVersionAtWriteStart || (ownedCurrent && !ownedCurrent())) {
				return { changed: true, state: new PropertyValueState(value, now) };
			}
		}

		const trend = pending ? null : this.recordTrend(property, key, value, ownedCurrent);
		const state = new PropertyValueState(value, now, trend);

		// Update local cache regardless of storage availability
		if (!pending && (!ownedCurrent || ownedCurrent())) this.setCachedState(key, state);

		if (strict) {
			return { changed: true, state };
		}

		if (!(ownedHistory ? ownedHistory.storage.connection() : this.storageService.isConnected())) {
			return { changed: true, state }; // Value changed in cache
		}

		if (pending) pending.point = point;
		else await this.persistHistory(property, point, deferHistory, ownedHistory);
		return { changed: true, state };
	}

	private async persistHistory(
		property: ChannelPropertyEntity,
		point: StoragePoint,
		deferHistory: boolean,
		ownedHistory?: OwnedPropertyHistory,
	): Promise<void> {
		try {
			if (deferHistory) {
				await this.storageService.enqueueWritePoint(point);
			} else if (ownedHistory) {
				await ownedHistory.storage.write();
			} else {
				await this.storageService.writePoints([point]);
			}

			this.logger.debug(`Value ${deferHistory ? 'queued' : 'saved'} id=${property.id} dataType=${property.dataType}`);
		} catch (error) {
			if (ownedHistory) {
				try {
					const message = error instanceof Error ? error.message : String(error);
					this.logger.error(`Failed to write original property history id=${property.id} error=${message}`);
				} catch {
					// Optional diagnostics cannot turn best-effort history into a new failure.
				}
				return;
			}
			const err = error as Error;

			this.logger.error(
				`Failed to write value to storage id=${property.id} dataType=${property.dataType} error=${err.message}`,
				err.stack,
			);
		}
	}

	private recordTrend(
		property: ChannelPropertyEntity,
		key: string,
		value: string | number | boolean,
		ownedCurrent?: () => boolean,
	): PropertyValueTrend | null {
		// Update recent values cache for trend computation
		if (
			(!ownedCurrent || ownedCurrent()) &&
			(typeof value === 'number' ||
				(typeof value === 'string' && !isNaN(Number(value)) && this.isNumericDataType(property.dataType)))
		) {
			const numValue = Number(value);
			const recent = this.recentValuesMap.get(key) ?? [];
			recent.push(numValue);
			if (recent.length > TREND_POINTS_COUNT) {
				recent.shift();
			}
			this.recentValuesMap.set(key, recent);
		}

		return this.computeTrend(property, key);
	}

	async readLatest(property: ChannelPropertyEntity): Promise<PropertyValueState | null> {
		return (await this.readSingleProperty(property, false)).state;
	}

	/**
	 * When the property took the value it was loaded with. `lastUpdated` does not answer that: a device that repeats an
	 * unchanged value renews it. After a restart this is the time of the stored sample, as repeats are not stored.
	 *
	 * When the value changed and came back since the property was loaded, this is the later start: since then it holds.
	 * Null when it is not known: the value is derived, was never read, or is another one by now.
	 */
	readValueSince(property: ChannelPropertyEntity): string | null {
		const key = this.resolveBestEffort(property, 'read value start');

		if (key === null || this.producers?.owns(key)) {
			return null;
		}

		const cached = this.valuesMap.get(key);

		if (cached === undefined || cached.value !== (property.value?.value ?? null)) {
			return null;
		}

		return this.valueSinceMap.get(key) ?? null;
	}

	async readLatestStrict(property: ChannelPropertyEntity): Promise<PropertyValueState | null> {
		return (await this.readSingleProperty(property, true)).state;
	}

	/**
	 * Read the latest durable measurement without trusting this process's cache.
	 * Cross-process reconciliation uses this to compare against the shared source
	 * of truth, then refreshes the local cache from the authoritative result.
	 */
	async readLatestPersisted(property: ChannelPropertyEntity): Promise<PropertyValueState | null> {
		return (await this.readLatestPersistedSnapshot(property)).state;
	}

	async readLatestPersistedSnapshot(property: ChannelPropertyEntity): Promise<PersistedPropertyValueSnapshot> {
		const result = await this.readSingleProperty(property, true, true);
		if (!result.storageBinding) {
			throw new Error('Persisted property value read did not bind a storage backend');
		}
		return { state: result.state, storageBinding: result.storageBinding };
	}

	/** One issued single-property read, including history drain and error fallback. */
	private async readSingleProperty(
		property: ChannelPropertyEntity,
		strict: boolean,
		persisted = false,
	): Promise<InternalPropertyValueReadResult> {
		let capture: PropertyReadSourceCapture;
		try {
			capture = this.valueSourceRegistry.captureReadSource(property);
		} catch (error) {
			if (strict) throw error;
			const err = error instanceof Error ? error : new Error(String(error));
			this.logger.error(`Failed to capture property value source error=${err.message}`, err.stack);
			return { state: null };
		}
		try {
			const input = this.valueSourceRegistry.readSourceInput(capture);
			const key = this.valueSourceRegistry.readSourceKey(capture);
			const reason = this.valueSourceRegistry.readSourceUnavailableReason(capture);
			const overlay = (state: PropertyValueState | null) => {
				this.assertReadSourceCurrent(capture);
				return this.overlaySource(this.producers?.read(key), reason, state);
			};
			if (!persisted) {
				const produced = overlay(null);
				if (produced) return { state: produced };
			}
			try {
				// Only history already admitted at this boundary must be visible. Later
				// writes stay concurrent and retain the existing cache-version fence.
				if (persisted) {
					await this.flushHistory();
					this.assertReadSourceCurrent(capture);
				}
				const result = await this.readLatestInternal(input, strict, persisted, persisted, capture);
				return { ...result, state: overlay(result.state) };
			} catch (error) {
				// A replacement route cannot supply fallback for the original request.
				// Never replace the primary rejection (including falsy thrown values).
				try {
					if (!persisted && this.valueSourceRegistry.isReadSourceCurrent(capture)) {
						const produced = overlay(null);
						if (produced) return { state: produced };
					}
				} catch {
					// Failed fallback must preserve the original storage rejection.
				}
				throw error;
			}
		} catch (error) {
			if (strict) throw error;
			return { state: null };
		} finally {
			this.valueSourceRegistry.closeReadSource(capture);
		}
	}

	private assertReadSourceCurrent(capture: PropertyReadSourceCapture): void {
		if (!this.valueSourceRegistry.isReadSourceCurrent(capture)) {
			throw new Error('Property value source changed during read');
		}
	}

	async readLatestManyStrict(
		properties: ChannelPropertyEntity[],
	): Promise<Map<ChannelPropertyEntity['id'], PropertyValueState | null>> {
		const captures: PropertyReadSourceCapture[] = [];
		try {
			// Keep every requested route, even when several projections share a series.
			// Capture all inputs before consulting cache/producer state or awaiting storage.
			const entries = properties.map((property) => {
				const capture = this.valueSourceRegistry.captureReadSource(property);
				captures.push(capture);
				return {
					capture,
					input: this.valueSourceRegistry.readSourceInput(capture),
					key: this.valueSourceRegistry.readSourceKey(capture),
					reason: this.valueSourceRegistry.readSourceUnavailableReason(capture),
				};
			});
			const overlay = (entry: (typeof entries)[number], state: PropertyValueState | null) => {
				this.assertReadSourceCurrent(entry.capture);
				return this.overlaySource(this.producers?.read(entry.key), entry.reason, state);
			};
			const cachedStates = new Map<PropertyReadSourceCapture, PropertyValueState>();
			const missingByKey = new Map<ChannelPropertyEntity['id'], (typeof entries)[number]>();
			const versions = new Map<ChannelPropertyEntity['id'], number>();
			for (const entry of entries) {
				const state = overlay(entry, null) ?? this.valuesMap.get(entry.key);
				if (state) {
					cachedStates.set(entry.capture, state);
				} else if (!missingByKey.has(entry.key)) {
					missingByKey.set(entry.key, entry);
					versions.set(entry.key, this.cacheVersion(entry.key));
				}
			}

			const rowsByKey = new Map<ChannelPropertyEntity['id'], PropertyValueRow[]>();
			if (missingByKey.size > 0) {
				if (!this.storageService.isConnected()) {
					throw new Error('Property value storage is unavailable');
				}
				const query = this.buildBoundedPropertyValueQuery([...missingByKey.keys()]);
				const rows = await this.storageService.queryStrict<PropertyValueRow>(query);
				for (const row of rows) {
					rowsByKey.set(row.propertyId, [...(rowsByKey.get(row.propertyId) ?? []), row]);
				}
			}

			// Strict batches fail as a whole. Check cached/produced routes too, before
			// admitting any queried series or trend into shared cache.
			for (const entry of entries) this.assertReadSourceCurrent(entry.capture);
			const admitted = new Set<ChannelPropertyEntity['id']>();
			for (const [key, entry] of missingByKey) {
				if (this.cacheVersion(key) !== versions.get(key)) continue;
				const propertyRows = rowsByKey.get(key) ?? [];
				admitted.add(key);
				this.updateRecentValuesFromRows(entry.input, key, propertyRows);
				if (propertyRows[0]) {
					this.setCachedState(key, this.toState(entry.input, key, propertyRows[0]));
				}
			}

			const states = new Map<ChannelPropertyEntity['id'], PropertyValueState | null>();
			for (const entry of entries) {
				const row = rowsByKey.get(entry.key)?.[0];
				// Conversion belongs to the requested projection's captured input.
				// A later write still wins over queried rows for both cache and result.
				const state =
					cachedStates.get(entry.capture) ??
					(row && admitted.has(entry.key)
						? this.toState(entry.input, entry.key, row)
						: (this.valuesMap.get(entry.key) ?? null));
				states.set(entry.input.id, overlay(entry, state));
			}
			return states;
		} catch (error) {
			const err = error instanceof Error ? error : new Error(String(error));
			this.logger.error(`Failed to batch read latest property values from storage error=${err.message}`, err.stack);
			throw error;
		} finally {
			for (const capture of captures) this.valueSourceRegistry.closeReadSource(capture);
		}
	}

	/**
	 * Reconciles a bounded property set against the live cache and cold storage without discarding cache hits when
	 * storage is unavailable. Counts are per logical property; projected properties share one source lookup but retain
	 * separate ordered result items. The optional deadline may tighten, but never extend, the 750 ms response ceiling.
	 */
	async readLatestManyBounded(
		properties: ChannelPropertyEntity[],
		options: BoundedPropertyValueReadOptions = {},
	): Promise<BoundedPropertyValueReadResult> {
		if (properties.length > BOUNDED_READ_MAX_PROPERTIES) {
			throw new RangeError(`At most ${BOUNDED_READ_MAX_PROPERTIES} property values may be read at once`);
		}

		const startedAt = Date.now();
		const requestedDeadlineAt = options.deadlineAt?.getTime() ?? startedAt + BOUNDED_READ_DEFAULT_DEADLINE_MS;

		if (!Number.isFinite(requestedDeadlineAt)) {
			throw new RangeError('Property value read deadline must be a valid date');
		}

		const deadlineAt = Math.min(requestedDeadlineAt, startedAt + BOUNDED_READ_DEFAULT_DEADLINE_MS);

		const items = new Array<BoundedPropertyValueItem | undefined>(properties.length);
		const captures: PropertyReadSourceCapture[] = [];
		const entries: Array<BoundedPropertyValueReadEntry | undefined> = [];
		const unresolvedBySource = new Map<string, BoundedPropertyValueSourceGroup>();
		let sourceResolutionFailed = false;
		try {
			// Capture every logical route before any cache/producer work, including duplicates.
			for (const [index, property] of properties.entries()) {
				// Preserve a safe logical ID even if the provider changes it during capture.
				let id: unknown = '';
				try {
					id = Object.getOwnPropertyDescriptor(property, 'id')?.value;
					const capture = this.valueSourceRegistry.captureReadSource(property);
					captures.push(capture);
					entries[index] = {
						capture,
						input: this.valueSourceRegistry.readSourceInput(capture),
						key: this.valueSourceRegistry.readSourceKey(capture),
						reason: this.valueSourceRegistry.readSourceUnavailableReason(capture),
					};
				} catch (error) {
					const err = error instanceof Error ? error : new Error(String(error));
					this.logger.error(`Failed to capture bounded property value source error=${err.message}`, err.stack);
					sourceResolutionFailed = true;
					// A refused accessor must not execute even to construct diagnostics/results.
					items[index] = {
						propertyId: typeof id === 'string' ? id : '',
						sourcePropertyId: null,
						status: 'unprocessed',
						source: null,
						state: null,
					};
				}
			}
			for (const [index, entry] of entries.entries()) {
				if (!entry || !this.valueSourceRegistry.isReadSourceCurrent(entry.capture)) continue;
				const produced = this.overlaySource(this.producers?.read(entry.key), entry.reason, null);
				if (!this.valueSourceRegistry.isReadSourceCurrent(entry.capture)) continue;
				const state = produced ?? this.valuesMap.get(entry.key);
				if (state) {
					items[index] = this.toBoundedItem(entry.input.id, entry.key, state, 'cache');
					entry.resultVersion = this.cacheVersion(entry.key);
					continue;
				}
				const group = unresolvedBySource.get(entry.key);
				if (group) group.indexes.push(index);
				else unresolvedBySource.set(entry.key, { indexes: [index], version: this.cacheVersion(entry.key) });
			}
			const finish = (status: BoundedPropertyValueStorageStatus) => {
				this.refreshBoundedItemsFromCache(items, entries);
				this.overlayBoundedItems(items, entries);
				return this.buildBoundedResult(items, status);
			};
			if (unresolvedBySource.size === 0) return finish(sourceResolutionFailed ? 'failed' : 'not_needed');
			if (Date.now() >= deadlineAt) return finish('timed_out');
			if (!this.storageService.isConnected()) return finish('disconnected');

			const sourceEntries = [...unresolvedBySource.entries()];
			let storageStatus: BoundedPropertyValueStorageStatus = sourceResolutionFailed ? 'failed' : 'available';
			for (let offset = 0; offset < sourceEntries.length; offset += BOUNDED_READ_SOURCE_CHUNK_SIZE) {
				if (Date.now() >= deadlineAt) {
					storageStatus = 'timed_out';
					break;
				}
				const chunk = sourceEntries.slice(offset, offset + BOUNDED_READ_SOURCE_CHUNK_SIZE);
				const query = this.buildBoundedPropertyValueQuery(chunk.map(([key]) => key));
				try {
					const rows = await this.queryPropertyValuesBeforeDeadline(query, deadlineAt);
					if (rows === null) {
						storageStatus = 'timed_out';
						break;
					}
					this.applyBoundedStorageRows(items, entries, chunk, rows);
				} catch (error) {
					const err = error instanceof Error ? error : new Error(String(error));
					this.logger.error(`Failed to bounded-batch read latest property values error=${err.message}`, err.stack);
					storageStatus = 'failed';
					break;
				}
			}
			return finish(storageStatus);
		} finally {
			for (const capture of captures) this.valueSourceRegistry.closeReadSource(capture);
		}
	}

	private overlayBoundedItems(
		items: Array<BoundedPropertyValueItem | undefined>,
		entries: Array<BoundedPropertyValueReadEntry | undefined>,
	): void {
		for (const [index, entry] of entries.entries()) {
			if (!entry) continue;
			// Stale routes are unprocessed, never a completed storage miss or successor value.
			// Storage status still describes the attempt; valid siblings retain partial success.
			if (!this.valueSourceRegistry.isReadSourceCurrent(entry.capture)) {
				items[index] = undefined;
			} else {
				const produced = this.overlaySource(this.producers?.read(entry.key), entry.reason, null);
				if (!this.valueSourceRegistry.isReadSourceCurrent(entry.capture)) items[index] = undefined;
				else if (produced)
					items[index] = this.toBoundedItem(entry.input.id, entry.key, produced, items[index]?.source ?? 'cache');
			}
		}
		// Producer callbacks above may invalidate an earlier route. Finish all provider
		// checks before the final structural pass, which dispatches no provider methods.
		for (const [index, entry] of entries.entries()) {
			if (entry && !this.valueSourceRegistry.isReadSourceCurrent(entry.capture)) items[index] = undefined;
		}
		for (const [index, entry] of entries.entries()) {
			if (!entry) continue;
			if (!this.valueSourceRegistry.isReadSourceStructurallyCurrent(entry.capture)) items[index] = undefined;
			items[index] ??= {
				propertyId: entry.input.id,
				sourcePropertyId: entry.key,
				status: 'unprocessed',
				source: null,
				state: null,
			};
		}
	}

	private buildBoundedPropertyValueQuery(sourcePropertyIds: ChannelPropertyEntity['id'][]): string {
		const predicate = sourcePropertyIds
			.map((sourcePropertyId) => `propertyId = '${this.escapeTagValue(sourcePropertyId)}'`)
			.join(' OR ');

		return `
	        SELECT *
	        FROM property_value
	        WHERE (${predicate})
			GROUP BY "propertyId"
			ORDER BY time DESC
			LIMIT ${TREND_POINTS_COUNT}
	      `;
	}

	private async queryPropertyValuesBeforeDeadline(
		query: string,
		deadlineAt: number,
	): Promise<PropertyValueRow[] | null> {
		const remainingMs = deadlineAt - Date.now();

		if (remainingMs <= 0) {
			return null;
		}

		const controller = new AbortController();
		let timeout: ReturnType<typeof setTimeout> | undefined;
		const expired = (): null => {
			controller.abort(new Error('Property value storage query timed out'));
			return null;
		};
		try {
			// Abort is advisory to plugins. Bound the response even if the issued backend
			// ignores it; Promise.race also observes late rejections without admitting rows.
			const deadline = new Promise<null>((resolve) => {
				timeout = setTimeout(() => resolve(expired()), remainingMs);
			});
			const result = await Promise.race([
				this.storageService.queryStrict<PropertyValueRow>(query, { signal: controller.signal }),
				deadline,
			]);
			return Date.now() >= deadlineAt ? expired() : result;
		} catch (error) {
			if (Date.now() >= deadlineAt || controller.signal.aborted) return expired();
			throw error;
		} finally {
			clearTimeout(timeout);
		}
	}

	private applyBoundedStorageRows(
		items: Array<BoundedPropertyValueItem | undefined>,
		entries: Array<BoundedPropertyValueReadEntry | undefined>,
		chunk: Array<[string, BoundedPropertyValueSourceGroup]>,
		rows: PropertyValueRow[],
	): void {
		const rowsBySource = new Map<string, PropertyValueRow[]>();
		for (const row of rows) rowsBySource.set(row.propertyId, [...(rowsBySource.get(row.propertyId) ?? []), row]);
		for (const [key, group] of chunk) {
			const currentEntries = group.indexes.flatMap((index) => {
				const entry = entries[index];
				return entry && this.valueSourceRegistry.isReadSourceCurrent(entry.capture) ? [{ index, entry }] : [];
			});
			// Group checks can invalidate an earlier member. The selected representative's
			// full check is the last provider dispatch before shared cache/trend writes.
			const representative = currentEntries.find(({ entry }) =>
				this.valueSourceRegistry.isReadSourceCurrent(entry.capture),
			)?.entry;
			if (!representative) continue;
			const sourceRows = rowsBySource.get(key) ?? [];
			const firstRow = sourceRows[0];
			const storedState = firstRow ? this.toState(representative.input, key, firstRow) : null;
			const cached = this.valuesMap.get(key);
			const changed = this.cacheVersion(key) !== group.version;
			const useCache = changed || (cached !== undefined && this.isStateNewerOrEqual(cached, storedState));
			if (!useCache) {
				this.updateRecentValuesFromRows(representative.input, key, sourceRows);
				if (firstRow) this.setCachedState(key, this.toState(representative.input, key, firstRow));
			}
			for (const { index, entry } of currentEntries) {
				// A deletion during the query cannot be resurrected by its old result.
				if (changed && !cached) continue;
				const state = useCache ? (cached ?? null) : firstRow ? this.toState(entry.input, key, firstRow) : null;
				items[index] = this.toBoundedItem(entry.input.id, key, state, useCache ? 'cache' : 'storage');
				entry.resultVersion = this.cacheVersion(key);
			}
		}
	}

	private isStateNewerOrEqual(cached: PropertyValueState, stored: PropertyValueState | null): boolean {
		if (!stored) {
			return true;
		}

		const cachedTime = cached.lastUpdated === null ? null : Date.parse(cached.lastUpdated);
		const storedTime = stored.lastUpdated === null ? null : Date.parse(stored.lastUpdated);

		if (cachedTime === null || Number.isNaN(cachedTime)) {
			return storedTime === null || Number.isNaN(storedTime);
		}
		if (storedTime === null || Number.isNaN(storedTime)) {
			return true;
		}

		return cachedTime >= storedTime;
	}

	private cacheVersion(key: ChannelPropertyEntity['id']): number {
		return this.cacheVersions.get(key) ?? 0;
	}

	private bumpCacheVersion(key: ChannelPropertyEntity['id']): void {
		this.cacheVersions.set(key, this.cacheVersion(key) + 1);
	}

	private setCachedState(key: ChannelPropertyEntity['id'], state: PropertyValueState): void {
		const previous = this.valuesMap.get(key);

		// A replayed value is only displayed, with the time of an older observation: the first real report starts it
		const confirmed =
			previous !== undefined && this.displayOnlyStates.has(previous) && !this.displayOnlyStates.has(state);

		if (previous === undefined || previous.value !== state.value || confirmed) {
			this.valueSinceMap.set(key, state.lastUpdated);
		}

		this.valuesMap.set(key, state);
		this.bumpCacheVersion(key);
	}

	private resolveBestEffort(property: ChannelPropertyEntity, operation: string): string | null {
		try {
			return this.valueSourceRegistry.resolve(property);
		} catch (error) {
			const err = error instanceof Error ? error : new Error(String(error));
			this.logger.error(
				`Failed to resolve property value source during ${operation} id=${property.id} error=${err.message}`,
				err.stack,
			);

			return null;
		}
	}

	private samePersistedState(left: PropertyValueState | null, right: PropertyValueState | null): boolean {
		return left?.value === right?.value && left?.lastUpdated === right?.lastUpdated;
	}

	private withValueLock<T>(
		key: ChannelPropertyEntity['id'],
		operation: (lease: PropertyValueLease) => Promise<T>,
		drainHistory = true,
	): Promise<T> {
		const previous = this.valueTails.get(key) ?? Promise.resolve();
		let release: () => void = () => {};
		const ticket = new Promise<void>((resolve) => {
			release = resolve;
		});
		const tail = previous.then(
			() => ticket,
			() => ticket,
		);
		this.valueTails.set(key, tail);

		const runOperation = (): Promise<T> =>
			this.valueLock.runExclusive(key, async (lease) => {
				if (drainHistory) await this.flushHistory();
				return operation(lease);
			});

		return previous.then(runOperation, runOperation).finally(() => {
			release();
			if (this.valueTails.get(key) === tail) {
				this.valueTails.delete(key);
			}
		});
	}

	private updateRecentValuesFromRows(
		property: ChannelPropertyEntity,
		sourcePropertyId: ChannelPropertyEntity['id'],
		rows: PropertyValueRow[],
	): void {
		if (!this.isNumericDataType(property.dataType)) {
			return;
		}

		this.recentValuesMap.set(
			sourcePropertyId,
			rows
				.map((row) => row.numberValue)
				.filter((value): value is number => value !== undefined)
				.reverse(),
		);
	}

	private toBoundedItem(
		propertyId: ChannelPropertyEntity['id'],
		sourcePropertyId: ChannelPropertyEntity['id'],
		state: PropertyValueState | null,
		source: BoundedPropertyValueSource,
	): BoundedPropertyValueItem {
		if (state === null || state.value === null) {
			return { propertyId, sourcePropertyId, status: 'missing', source, state };
		}

		return {
			propertyId,
			sourcePropertyId,
			status: 'available',
			source,
			state: state as PropertyValueState & { value: string | number | boolean },
		};
	}

	private refreshBoundedItemsFromCache(
		items: Array<BoundedPropertyValueItem | undefined>,
		entries: Array<BoundedPropertyValueReadEntry | undefined>,
	): void {
		for (const [index, entry] of entries.entries()) {
			if (!entry || !this.valueSourceRegistry.isReadSourceCurrent(entry.capture)) continue;
			const cached = this.valuesMap.get(entry.key);
			const current = items[index];
			if (entry.resultVersion !== undefined && this.cacheVersion(entry.key) !== entry.resultVersion) {
				items[index] = cached ? this.toBoundedItem(entry.input.id, entry.key, cached, 'cache') : undefined;
				continue;
			}
			if (!cached || current?.state === cached) continue;
			// Preserve each cold projection's own conversion at the same observation.
			if (current?.state && this.isStateNewerOrEqual(current.state, cached)) continue;
			items[index] = this.toBoundedItem(entry.input.id, entry.key, cached, 'cache');
		}
	}

	private buildBoundedResult(
		items: Array<BoundedPropertyValueItem | undefined>,
		storageStatus: BoundedPropertyValueStorageStatus,
	): BoundedPropertyValueReadResult {
		const resolvedItems = items.filter((item): item is BoundedPropertyValueItem => item !== undefined);
		const cacheCount = resolvedItems.filter((item) => item.source === 'cache').length;
		const storageCount = resolvedItems.filter((item) => item.source === 'storage').length;
		const missingCount = resolvedItems.filter((item) => item.status === 'missing').length;
		const unprocessedCount = resolvedItems.filter((item) => item.status === 'unprocessed').length;
		const availableCount = resolvedItems.filter((item) => item.status === 'available').length;
		const unknownCount = missingCount + unprocessedCount;
		const freshnessUnknownCount = resolvedItems.filter(
			(item) =>
				item.status === 'available' &&
				(item.state.lastUpdated === null || Number.isNaN(Date.parse(item.state.lastUpdated))),
		).length;
		const timestamps = resolvedItems
			.filter((item) => item.status === 'available' && item.state?.lastUpdated !== null)
			.map((item) => item.state?.lastUpdated)
			.filter((timestamp): timestamp is string => timestamp !== undefined && !Number.isNaN(Date.parse(timestamp)))
			.sort((left, right) => Date.parse(left) - Date.parse(right));

		return {
			items: resolvedItems,
			requestedCount: items.length,
			availableCount,
			unknownCount,
			complete: unknownCount === 0,
			storageStatus,
			cacheCount,
			storageCount,
			missingCount,
			unprocessedCount,
			oldestLastUpdated: timestamps[0] ?? null,
			newestLastUpdated: timestamps[timestamps.length - 1] ?? null,
			freshnessUnknownCount,
		};
	}

	private async readLatestInternal(
		property: ChannelPropertyEntity,
		strict: boolean,
		bypassCache = false,
		activeBackendOnly = false,
		capture?: PropertyReadSourceCapture,
		signal?: AbortSignal,
	): Promise<InternalPropertyValueReadResult> {
		const publication = ControllerPublicationContext.current();
		const health = publication ? this.storageService.captureControllerReadHealth() : null;
		let key: string;
		try {
			if (capture) this.assertReadSourceCurrent(capture);
			key = capture ? this.valueSourceRegistry.readSourceKey(capture) : this.valueSourceRegistry.resolve(property);
		} catch (error) {
			const err = error instanceof Error ? error : new Error(String(error));
			this.logger.error(`Failed to resolve property value source id=${property.id} error=${err.message}`, err.stack);
			if (strict) throw error;
			return { state: null };
		}
		const cacheVersionAtQueryStart = this.cacheVersion(key);

		// Check local cache first
		const cached = this.valuesMap.get(key);
		if (!bypassCache && cached) {
			this.logger.debug(`Loaded cached value for property id=${property.id}, value=${cached.value}`);

			return { state: cached };
		}

		// Return null if storage not connected
		if (!this.storageService.isConnected()) {
			if (strict) {
				throw new Error('Property value storage is unavailable');
			}

			return { state: null };
		}

		try {
			const query = `
        SELECT * FROM property_value
        WHERE propertyId = '${key}'
        ORDER BY time DESC
        LIMIT ${TREND_POINTS_COUNT}
      `;

			this.logger.debug(`Fetching latest value id=${property.id}`);

			const boundResult = activeBackendOnly
				? await this.storageService.queryActiveStrictBound<PropertyValueRow>(query)
				: null;
			const result = boundResult
				? boundResult.rows
				: signal
					? strict
						? await this.storageService.queryStrict<PropertyValueRow>(query, { signal })
						: await this.storageService.query<PropertyValueRow>(query, { signal })
					: strict
						? await this.storageService.queryStrict<PropertyValueRow>(query)
						: await this.storageService.query<PropertyValueRow>(query);

			// Admit neither rows nor empty-result invalidations after routing changed.
			if (capture) this.assertReadSourceCurrent(capture);
			if (publication && (!publication.isEligible() || !health())) {
				const current = this.valuesMap.get(key);
				return { state: current ? clonePropertyValueState(current) : null, storageBinding: boundResult?.binding };
			}

			if (!result.length) {
				this.logger.debug(`No stored value found for id=${property.id}`);
				if (bypassCache && this.cacheVersion(key) === cacheVersionAtQueryStart) {
					this.valuesMap.delete(key);
					this.valueSinceMap.delete(key);
					this.recentValuesMap.delete(key);
					this.bumpCacheVersion(key);
				}

				return { state: null, storageBinding: boundResult?.binding };
			}

			// Results are ordered DESC, so first = latest
			const latest = result[0];

			const cacheUnchanged = this.cacheVersion(key) === cacheVersionAtQueryStart;

			if (cacheUnchanged) {
				// Build recent values cache from query results (for trend computation)
				if (this.isNumericDataType(property.dataType) && result.length >= 1) {
					// Results are DESC, reverse to get ASC order for trend
					const recentValues: number[] = [];
					for (let i = result.length - 1; i >= 0; i--) {
						const val = result[i].numberValue;
						if (val != null) {
							recentValues.push(val);
						}
					}
					this.recentValuesMap.set(key, recentValues);
				}
			}

			const state = this.toState(property, key, latest);

			this.logger.debug(`Read latest value id=${property.id} dataType=${property.dataType} value=${state.value}`);

			if (cacheUnchanged) {
				this.setCachedState(key, state);
			}

			return { state, storageBinding: boundResult?.binding };
		} catch (error) {
			const err = error instanceof Error ? error : new Error(String(error));

			this.logger.error(`Failed to read latest value from storage id=${property.id} error=${err.message}`, err.stack);
			if (strict) {
				throw error;
			}

			return { state: null };
		}
	}

	private toState(property: ChannelPropertyEntity, key: string, latest: PropertyValueRow): PropertyValueState {
		let parsedValue: string | number | boolean | null;

		switch (property.dataType) {
			case DataTypeType.ENUM:
			case DataTypeType.STRING:
				parsedValue = latest.stringValue ?? null;
				break;
			case DataTypeType.BOOL:
				parsedValue = latest.stringValue != null ? latest.stringValue === 'true' : null;
				break;
			case DataTypeType.CHAR:
			case DataTypeType.UCHAR:
			case DataTypeType.SHORT:
			case DataTypeType.USHORT:
			case DataTypeType.INT:
			case DataTypeType.UINT:
				parsedValue = latest.numberValue != null ? Math.round(latest.numberValue) : null;
				break;
			case DataTypeType.FLOAT:
				parsedValue = latest.numberValue ?? null;
				break;
			default:
				parsedValue = null;
		}

		const lastUpdated = latest.time
			? latest.time instanceof Date
				? latest.time.toISOString()
				: String(latest.time)
			: null;

		return new PropertyValueState(parsedValue, lastUpdated, this.computeTrend(property, key));
	}

	private escapeTagValue(value: string): string {
		return value.replaceAll('\\', '\\\\').replaceAll("'", "\\'");
	}

	async delete(property: ChannelPropertyEntity): Promise<void> {
		const key = this.resolveBestEffort(property, 'delete');
		if (key === null) return;

		return this.withValueLock(key, () => this.deleteInternal(property, key));
	}

	private async deleteInternal(property: ChannelPropertyEntity, key: ChannelPropertyEntity['id']): Promise<void> {
		// A projected property owns no series — the value belongs to its source. Deleting here would
		// destroy the source device's entire history, so bail out before clearing caches or storage.
		if (key !== property.id) {
			return;
		}

		// Always clear local cache
		this.samples.delete(property.id);
		this.liveWatermarks.delete(property.id);
		this.reportTimes.delete(property.id);
		this.producers?.remove(property.id);
		this.valuesMap.delete(property.id);
		this.valueSinceMap.delete(property.id);
		this.recentValuesMap.delete(property.id);
		this.bumpCacheVersion(property.id);

		if (!this.storageService.isConnected()) {
			return;
		}

		try {
			const query = `DELETE FROM property_value WHERE propertyId = '${property.id}'`;

			await this.storageService.query(query);

			this.logger.log(`Deleted all stored values for id=${property.id}`);
		} catch (error) {
			const err = error as Error;

			this.logger.error(
				`Failed to delete property data from storage propertyId=${property.id} error=${err.message}`,
				err.stack,
			);
		}
	}

	async deleteSinceStrict(property: ChannelPropertyEntity, since: Date): Promise<void> {
		const key = this.valueSourceRegistry.resolve(property);

		return this.withValueLock(key, () => this.deleteSinceStrictInternal(property, since, key));
	}

	private async deleteSinceStrictInternal(
		property: ChannelPropertyEntity,
		since: Date,
		key: ChannelPropertyEntity['id'],
	): Promise<void> {
		if (key !== property.id) {
			return;
		}
		if (!this.storageService.isConnected()) {
			throw new Error('Property value storage is unavailable');
		}

		this.valuesMap.delete(key);
		this.valueSinceMap.delete(key);
		this.recentValuesMap.delete(key);
		this.bumpCacheVersion(key);
		const firstTransientMillisecond = new Date(since.getTime() + 1);
		await this.storageService.queryStrict(
			`DELETE FROM property_value WHERE propertyId = '${this.escapeTagValue(key)}' AND time >= '${firstTransientMillisecond.toISOString()}'`,
		);
	}

	/**
	 * Compute trend direction from recent cached values.
	 * Returns null for non-numeric types or insufficient data.
	 */
	private computeTrend(property: ChannelPropertyEntity, key: string): PropertyValueTrend | null {
		if (!this.isNumericDataType(property.dataType)) {
			return null;
		}

		const recent = this.recentValuesMap.get(key);
		if (!recent || recent.length < 2) {
			return null;
		}

		const first = recent[0];
		const last = recent[recent.length - 1];
		const delta = last - first;

		// Compute threshold: 0.5% of range if format provides min/max, else absolute 0.01
		let threshold = 0.01;
		if (property.format && property.format.length >= 2) {
			const min = typeof property.format[0] === 'number' ? property.format[0] : null;
			const max = typeof property.format[1] === 'number' ? property.format[1] : null;
			if (min !== null && max !== null && max > min) {
				threshold = (max - min) * 0.005;
			}
		}

		if (delta > threshold) {
			return 'rising';
		}
		if (delta < -threshold) {
			return 'falling';
		}
		return 'stable';
	}

	/**
	 * Check if a data type is numeric
	 */
	private isNumericDataType(dataType: DataTypeType): boolean {
		return [
			DataTypeType.CHAR,
			DataTypeType.UCHAR,
			DataTypeType.SHORT,
			DataTypeType.USHORT,
			DataTypeType.INT,
			DataTypeType.UINT,
			DataTypeType.FLOAT,
		].includes(dataType);
	}

	/**
	 * Validate value against property format constraints
	 * @returns error message if invalid, null if valid
	 */
	private validateValue(property: ChannelPropertyEntity, value: string | boolean | number): string | null {
		const { dataType, format } = property;

		// No format constraints defined - allow any value
		if (!format || format.length === 0) {
			return null;
		}

		switch (dataType) {
			case DataTypeType.ENUM:
				// For ENUM, format should be string[] of allowed values
				if (format.every((item): item is string => typeof item === 'string')) {
					const stringValue = String(value);
					if (!format.includes(stringValue)) {
						return `Value "${stringValue}" not in allowed values: [${format.join(', ')}]`;
					}
				}
				break;

			case DataTypeType.CHAR:
			case DataTypeType.UCHAR:
			case DataTypeType.SHORT:
			case DataTypeType.USHORT:
			case DataTypeType.INT:
			case DataTypeType.UINT:
			case DataTypeType.FLOAT: {
				// For numeric types, format can be [min, max], [min, null], [null, max], or [min]
				const numValue = Number(value);

				if (isNaN(numValue)) {
					return `Value "${value}" is not a valid number`;
				}

				const min = format.length >= 1 && typeof format[0] === 'number' ? format[0] : null;
				const max = format.length >= 2 && typeof format[1] === 'number' ? format[1] : null;

				if (min !== null && numValue < min) {
					return `Value ${numValue} below minimum ${min}`;
				}

				if (max !== null && numValue > max) {
					return `Value ${numValue} above maximum ${max}`;
				}
				break;
			}

			case DataTypeType.STRING:
			case DataTypeType.BOOL:
				// STRING and BOOL don't have format-based validation
				break;

			default:
				// Unknown data type - skip validation
				break;
		}

		return null;
	}

	/**
	 * Check if value matches the property's invalid/sentinel value
	 * Handles string↔number conversion (e.g., -1 as number vs "-1" as string)
	 */
	private isInvalidValue(invalidValue: string | boolean | number, value: string | boolean | number): boolean {
		// Direct equality check
		if (invalidValue === value) {
			return true;
		}

		// Handle string↔number conversion explicitly
		// Avoid loose equality (==) which has unintended side effects:
		// 0 == false, 1 == true, "" == 0, "1" == true all evaluate to true
		if (typeof invalidValue === 'number' && typeof value === 'string') {
			const numValue = Number(value);
			if (!Number.isNaN(numValue) && invalidValue === numValue) {
				return true;
			}
		}

		if (typeof invalidValue === 'string' && typeof value === 'number') {
			const numInvalid = Number(invalidValue);
			if (!Number.isNaN(numInvalid) && numInvalid === value) {
				return true;
			}
		}

		return false;
	}
}
