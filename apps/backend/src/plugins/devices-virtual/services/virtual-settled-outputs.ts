import { ConnectionState } from '../../../modules/devices/devices.constants';
import { ChannelPropertyEntity } from '../../../modules/devices/entities/devices.entity';
import { PropertyProducerQuality } from '../../../modules/devices/models/property-value-state.model';
import { DeviceConnectionStateService } from '../../../modules/devices/services/device-connection-state.service';
import {
	PropertyProducerLease,
	PropertyProducerRegistryService,
} from '../../../modules/devices/services/property-producer.registry.service';
import { PropertyValueService } from '../../../modules/devices/services/property-value.service';

export interface SettledEvaluation {
	readonly quality: PropertyProducerQuality;
	/** The clock the evaluation used. */
	readonly now: Date;
	/** Times at which an input or the result expires. */
	readonly deadlines?: readonly number[];
	readonly statuses?: ReadonlyMap<string, ConnectionState>;
	/** Everything in memory that decided the result; compared again on each idle tick. */
	readonly evidence?: (now: Date) => string;
}

export type SettledRecord = (accepted: boolean) => void;

/** One source sample with its exact acceptance or publication identity, as comparable text. */
export const describeSampleEvidence = (
	values: PropertyValueService,
	source: ChannelPropertyEntity | null,
	maximumAgeMs: number,
	now: Date,
): string => {
	if (!source) return 'null';
	const sample = values.readQualifiedSampleSnapshot(source, Number.MAX_SAFE_INTEGER, now);
	const incorporated = sample && values.captureIncorporatedSample(source);
	return JSON.stringify([
		values.readSampleFreshness(source, maximumAgeMs, now).status,
		sample && [
			sample.value,
			sample.sampledAt.getTime(),
			sample.receivedAt.getTime(),
			sample.quality,
			sample.revision ?? null,
		],
		incorporated,
		!!incorporated && values.incorporatedEvidenceCurrent([incorporated]),
	]);
};

/**
 * Whether the output already reports exactly this. Announcing it again would tell its dependents nothing new, and in
 * a quarantined cycle each output would wake the other one forever.
 */
export const isAlreadyUnavailable = (
	producers: PropertyProducerRegistryService,
	lease: PropertyProducerLease,
	reasons: readonly string[],
): boolean => {
	const producer = producers.isAvailable(lease) ? producers.readDiagnosticState(lease.propertyId)?.producer : undefined;
	return producer?.quality === 'unavailable' && JSON.stringify(producer.reasons) === JSON.stringify(reasons);
};

/**
 * Remembers what each published result was made from, so that a runtime's periodic tick evaluates an output again
 * only when its result can differ: an input expired, its evidence or connectivity changed without an event, or
 * something else withdrew the publication.
 */
export class VirtualSettledOutputs {
	private readonly entries = new Map<
		string,
		{
			lease: PropertyProducerLease;
			version: number | null;
			settledAt: number;
			dueAt: number;
			statuses: ReadonlyMap<string, ConnectionState>;
			read: (now: Date) => string;
			evidence: string;
			isSameStructure: () => boolean;
		}
	>();

	constructor(
		private readonly producers: PropertyProducerRegistryService,
		private readonly connectivity: DeviceConnectionStateService,
	) {}

	delete(outputId: string): void {
		this.entries.delete(outputId);
	}

	clear(): void {
		this.entries.clear();
	}

	/**
	 * Captured before the result is published. The returned call records it when told that exactly this publication
	 * was accepted: an earlier one of the same quality says nothing about a refused successor. A structure that changed
	 * before or during the publication leaves the output unsettled.
	 */
	capture(lease: PropertyProducerLease, evaluation: SettledEvaluation, isSameStructure: () => boolean): SettledRecord {
		if (!isSameStructure()) return () => undefined;
		const read = evaluation.evidence ?? (() => '');
		const evidence = read(evaluation.now);
		const settledAt = evaluation.now.getTime();
		return (accepted) => {
			if (!accepted || !isSameStructure()) return;
			if (this.producers.readDiagnosticState(lease.propertyId)?.producer.quality !== evaluation.quality) return;
			this.entries.set(lease.propertyId, {
				lease,
				version: this.producers.version(lease),
				settledAt,
				dueAt: Math.min(Infinity, ...(evaluation.deadlines ?? []).filter((time) => time > settledAt)),
				statuses: evaluation.statuses ?? new Map(),
				read,
				evidence,
				isSameStructure,
			});
		};
	}

	async isSettled(outputId: string): Promise<boolean> {
		const entry = this.entries.get(outputId);
		if (!entry) return false;
		for (const [id, status] of entry.statuses)
			if ((await this.connectivity.readLatest({ id })).status !== status) return false;
		const now = new Date();
		return (
			// Others can read a structure again meanwhile, and the result was made from the previous one.
			entry.isSameStructure() &&
			this.producers.isAvailable(entry.lease) &&
			this.producers.version(entry.lease) === entry.version &&
			// A clock that moved backwards changes the age of everything.
			now.getTime() >= entry.settledAt &&
			now.getTime() < entry.dueAt &&
			entry.read(now) === entry.evidence
		);
	}
}
