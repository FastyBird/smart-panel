import { DataSource } from 'typeorm';

import { Injectable, OnApplicationBootstrap, OnModuleDestroy, Optional } from '@nestjs/common';
import { ConfigService as NestConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';

import { createExtensionLogger } from '../../../common/logger/extension-logger.service';
import { getEnvValue } from '../../../common/utils/config.utils';
import { ConnectionState, EventType, OnlineDeviceState } from '../../../modules/devices/devices.constants';
import { ChannelEntity, ChannelPropertyEntity, DeviceEntity } from '../../../modules/devices/entities/devices.entity';
import { captureCreation } from '../../../modules/devices/services/creation-capture';
import { DeviceConnectionStateService } from '../../../modules/devices/services/device-connection-state.service';
import { PropertyMetadataService } from '../../../modules/devices/services/property-metadata.service';
import {
	PropertyProducerEvaluation,
	PropertyProducerLease,
	PropertyProducerRegistryService,
} from '../../../modules/devices/services/property-producer.registry.service';
import { PropertyValueService } from '../../../modules/devices/services/property-value.service';
import { validatePropertyCommandValue } from '../../../modules/devices/utils/property-command-value.utils';
import { resolvePropertyUnit } from '../../../modules/devices/utils/property-metadata.utils';
import { DEVICES_VIRTUAL_PLUGIN_NAME } from '../devices-virtual.constants';
import { VirtualChannelPropertyEntity } from '../entities/devices-virtual.entity';
import { VirtualAggregateConfigEntity, VirtualAggregateInputEntity } from '../entities/virtual-producer.entity';

import { AggregateEvaluation, AggregateInputEvidence, evaluateAggregate } from './virtual-aggregate-evaluator';
import { VirtualDependencyGraphService } from './virtual-dependency-graph.service';
import { hydrateMeasurementContract } from './virtual-measurement-metadata.utils';
import {
	aggregateOperatorAllowed,
	aggregateProfile,
	aggregateValueAllowed,
	isEligibleAggregateOutput,
	isEligibleAggregateSource,
} from './virtual-numeric-profile.utils';
import {
	SettledEvaluation,
	SettledRecord,
	VirtualSettledOutputs,
	describeSampleEvidence,
	isAlreadyUnavailable,
} from './virtual-settled-outputs';
import { VirtualStructureCache } from './virtual-structure-cache';

interface RuntimeOutput {
	property: VirtualChannelPropertyEntity;
	revision: number;
	lease: PropertyProducerLease;
}

interface AggregateSource {
	input: VirtualAggregateInputEntity;
	property: ChannelPropertyEntity | null;
	status: ConnectionState;
}

/** Process-local fresh evidence only. Configuration and historical output UUIDs remain durable. */
@Injectable()
export class VirtualAggregateRuntimeService implements OnApplicationBootstrap, OnModuleDestroy {
	private readonly logger = createExtensionLogger(DEVICES_VIRTUAL_PLUGIN_NAME, 'VirtualAggregateRuntimeService');
	private readonly outputs = new Map<string, RuntimeOutput>();
	private readonly diagnostics = new Map<string, AggregateEvaluation>();
	private readonly stopListeners: (() => void)[] = [];
	private timer?: NodeJS.Timeout;
	private active = false;
	private requested = 0;
	private completed = 0;
	private readonly dirty = new Set<string>();
	private readonly sourceOutputs = new Map<string, Set<string>>();
	private readonly newInputBarriers = new Map<string, Map<string, { leafId: string; admissionGeneration: number }>>();
	private running?: Promise<void>;
	private readonly structures: VirtualStructureCache;
	private readonly settled: VirtualSettledOutputs;
	private configured: readonly string[] = [];

	constructor(
		private readonly dataSource: DataSource,
		private readonly producers: PropertyProducerRegistryService,
		private readonly values: PropertyValueService,
		private readonly connectivity: DeviceConnectionStateService,
		private readonly graph: VirtualDependencyGraphService,
		private readonly events: EventEmitter2,
		@Optional() private readonly configService: NestConfigService = new NestConfigService(),
		@Optional() metadata?: PropertyMetadataService,
	) {
		this.structures = new VirtualStructureCache(dataSource, graph, configService, metadata);
		this.settled = new VirtualSettledOutputs(producers, connectivity);
	}

	async onApplicationBootstrap(): Promise<void> {
		if (getEnvValue<string>(this.configService, 'FB_CLI', null) === 'on' || this.active) return;
		this.active = true;
		for (const event of [
			EventType.CHANNEL_PROPERTY_SAMPLE_ACCEPTED,
			EventType.CHANNEL_PROPERTY_SAMPLE_INVALIDATED,
			EventType.CHANNEL_PROPERTY_VALUE_STATE_CHANGED,
			EventType.CHANNEL_PROPERTY_CREATED,
			EventType.CHANNEL_PROPERTY_UPDATED,
			EventType.CHANNEL_PROPERTY_DELETED,
			EventType.CHANNEL_CREATED,
			EventType.CHANNEL_UPDATED,
			EventType.CHANNEL_DELETED,
			EventType.DEVICE_UPDATED,
			EventType.DEVICE_DELETED,
			EventType.DEVICE_CONNECTION_CHANGED,
			EventType.MODULE_RESET,
		]) {
			const listener = (payload: { id?: string; propertyId?: string; sample?: { provenance?: string } }) => {
				const observedSourceId = payload?.propertyId ?? payload?.id;
				if (event === EventType.CHANNEL_PROPERTY_SAMPLE_ACCEPTED && payload?.sample?.provenance === 'live') {
					for (const pending of this.newInputBarriers.values()) {
						for (const [sourceId, barrier] of pending) {
							if (barrier.leafId !== observedSourceId) continue;
							if (sourceId === observedSourceId) pending.delete(sourceId);
						}
					}
				}
				if (
					(event === EventType.CHANNEL_PROPERTY_SAMPLE_ACCEPTED && payload?.sample?.provenance === 'live') ||
					event === EventType.CHANNEL_PROPERTY_SAMPLE_INVALIDATED
				)
					for (const sourceId of this.sourceOutputs.keys())
						if (this.producers.readIncorporatedSample(sourceId)?.propertyId === observedSourceId)
							this.requestRecompute(sourceId);

				// A revoked upstream producer loses dependent current authority synchronously, before DB awaits.
				if (
					event === EventType.CHANNEL_PROPERTY_VALUE_STATE_CHANGED &&
					observedSourceId &&
					this.producers.read(observedSourceId)?.producer.quality === 'unavailable'
				) {
					for (const id of this.sourceOutputs.get(observedSourceId) ?? []) {
						const output = this.outputs.get(id);
						if (output && this.producers.read(id)?.producer.quality !== 'unavailable')
							this.producers.invalidate(output.lease, ['source_unavailable']);
					}
				}
				// Outputs emit their own producer state; never feed those publications back into themselves.
				if (event === EventType.CHANNEL_PROPERTY_VALUE_STATE_CHANGED && this.outputs.has(payload?.id)) return;
				if (
					[
						EventType.CHANNEL_PROPERTY_SAMPLE_ACCEPTED,
						EventType.CHANNEL_PROPERTY_SAMPLE_INVALIDATED,
						EventType.CHANNEL_PROPERTY_VALUE_STATE_CHANGED,
					].includes(event)
				) {
					this.requestRecompute(payload?.propertyId ?? payload?.id);
				} else this.requestRecompute();
			};
			this.events.on(event, listener);
			this.stopListeners.push(() => this.events.off(event, listener));
		}
		this.stopListeners.push(
			this.graph.observeValidation(
				async () => {
					this.requestRecompute();
					await this.flush();
				},
				{ requiresActivation: true },
			),
		);
		// Precise input deadlines are evaluated with the fixed sample clock; bounded backstop handles
		// expiry and connectivity even if an integration fails to emit an expected event.
		this.timer = setInterval(() => void this.tick().catch(() => undefined), 1_000);
		this.timer.unref();
		this.requestRecompute();
		await this.flush();
	}

	onModuleDestroy(): void {
		this.active = false;
		this.requested++;
		if (this.timer) clearInterval(this.timer);
		this.timer = undefined;
		for (const stop of this.stopListeners.splice(0)) stop();
		for (const output of this.outputs.values()) this.producers.unregister(output.lease);
		this.outputs.clear();
		this.diagnostics.clear();
		this.dirty.clear();
		this.sourceOutputs.clear();
		this.newInputBarriers.clear();
		this.settled.clear();
		this.structures.clear();
	}

	isActive(): boolean {
		return this.active;
	}

	readDiagnostics(outputPropertyId: string): AggregateEvaluation | null {
		const value = this.diagnostics.get(outputPropertyId);
		return value
			? {
					...value,
					sampledAt: value.sampledAt ? new Date(value.sampledAt) : null,
					expiresAt: value.expiresAt ? new Date(value.expiresAt) : null,
					reasons: [...value.reasons],
					inputs: value.inputs.map((input) => ({
						...input,
						ageSeconds: input.sampledAt === null ? null : (Date.now() - Date.parse(input.sampledAt)) / 1000,
					})),
				}
			: null;
	}

	/** Requires accepted live reports after admission, including the source report used by a transform. */
	requireFreshInputs(outputId: string, sources: { sourceId: string; leafId: string }[]): void {
		const admissionGeneration = this.values.currentSampleGeneration();
		this.newInputBarriers.set(
			outputId,
			new Map(sources.map(({ sourceId, leafId }) => [sourceId, { leafId, admissionGeneration }])),
		);
	}

	requestRecompute(sourcePropertyId?: string): void {
		if (!this.active) return;
		const affected = sourcePropertyId ? this.sourceOutputs.get(sourcePropertyId) : undefined;
		if (sourcePropertyId && !affected?.size) return;
		if (!sourcePropertyId) this.requested++;
		this.evaluateOutputs(affected ?? this.outputs.keys());
	}

	/** While the structure is current, only outputs whose result can have changed are evaluated again. */
	private async tick(): Promise<void> {
		if (!this.active || this.running !== undefined) return;
		if (!this.structures.isCurrent()) return this.requestRecompute();
		const due: string[] = [];
		for (const id of this.configured) if (!(await this.settled.isSettled(id))) due.push(id);
		if (this.active && this.running === undefined && due.length) this.evaluateOutputs(due);
	}

	private evaluateOutputs(ids: Iterable<string>): void {
		for (const id of ids) {
			this.dirty.add(id);
			const output = this.outputs.get(id);
			if (output) this.producers.beginEvaluation(output.lease);
		}
		if (this.running === undefined) {
			this.running = this.drain().finally(() => {
				this.running = undefined;
			});
			// Event listeners cannot await. Evaluation failures are contained by drain; the next event/tick retries.
			void this.running.catch(() => undefined);
		}
	}

	async flush(): Promise<void> {
		await this.running;
	}

	private async drain(): Promise<void> {
		while (this.active && (this.completed !== this.requested || this.dirty.size > 0)) {
			const generation = this.requested;
			try {
				await this.evaluateAll(generation);
			} catch (error) {
				this.logger.error(
					'Aggregate evaluation failed; retrying on the next event or tick.',
					error instanceof Error ? error : String(error),
				);
				for (const output of this.outputs.values()) this.producers.invalidate(output.lease, ['runtime_error']);
				this.dirty.clear();
				this.settled.clear();
			} finally {
				this.completed = generation;
			}
		}
	}

	private async evaluateAll(generation: number): Promise<void> {
		const configs = await this.structures.read('configs', () =>
			this.dataSource.manager.find(VirtualAggregateConfigEntity),
		);
		const isSameStructure = this.structures.pin();
		if (this.completed !== generation) {
			for (const config of configs) this.dirty.add(config.outputPropertyId);
		}
		if (!this.current(generation)) return;
		const ids = new Set(configs.map((config) => config.outputPropertyId));
		this.configured = [...ids];
		for (const id of this.dirty) if (!ids.has(id)) this.dirty.delete(id);
		for (const [sourceId, outputIds] of this.sourceOutputs) {
			for (const id of outputIds) if (!ids.has(id)) outputIds.delete(id);
			if (!outputIds.size) this.sourceOutputs.delete(sourceId);
		}
		for (const [id, output] of this.outputs)
			if (!ids.has(id)) {
				this.producers.unregister(output.lease);
				this.outputs.delete(id);
				this.newInputBarriers.delete(id);
				this.diagnostics.delete(id);
				this.settled.delete(id);
				this.dirty.delete(id);
			}
		for (const config of configs) {
			if (!this.current(generation)) return;
			if (!this.dirty.delete(config.outputPropertyId)) continue;
			this.settled.delete(config.outputPropertyId);
			const registry = captureCreation(this.producers, ['captureRuntimeSlot', 'registerRuntime', 'isAvailable']);
			const originalSlot = registry.values.captureRuntimeSlot.call(
				registry.receiver,
				config.outputPropertyId,
				this.outputs.get(config.outputPropertyId)?.lease,
			);
			const property = await this.structures.read(`output:${config.outputPropertyId}`, () =>
				this.dataSource.manager.findOne(VirtualChannelPropertyEntity, {
					where: { id: config.outputPropertyId },
					relations: ['channel', 'channel.device'],
				}),
			);
			const isPublishable = this.structures.pinPublication();
			if (!this.current(generation)) return;
			if (!property) continue;
			let output = this.outputs.get(property.id);
			if (
				!output ||
				output.revision !== config.revision ||
				!registry.values.isAvailable.call(registry.receiver, output.lease)
			) {
				if (!registry.current()) continue;
				const lease = registry.values.registerRuntime.call(registry.receiver, property, config.revision, originalSlot, {
					isCurrent: this.graph.capturePublishGuard(),
					reason: 'graph_validation_pending',
				});
				if (!lease) continue;
				output = {
					property,
					revision: config.revision,
					lease,
				};
				this.outputs.set(property.id, output);
			}
			output.property = property;
			const evaluation = this.producers.beginEvaluation(output.lease);
			const channel = property.channel as ChannelEntity;
			if ((channel.device as DeviceEntity)?.enabled === false) {
				const withheld = this.withhold(output.lease, 'output_disabled');
				this.settle(isSameStructure, output.lease, { quality: 'unavailable', now: new Date() })(withheld);
				continue;
			}

			if (
				config.schemaVersion !== 1 ||
				!this.graph.isValidated() ||
				this.graph.isQuarantined(property.id) ||
				!isEligibleAggregateOutput(property, channel, channel.device as DeviceEntity) ||
				aggregateProfile(property, channel)?.id !== config.profile ||
				!aggregateOperatorAllowed(aggregateProfile(property, channel), config.operator)
			) {
				const withheld = this.withhold(
					output.lease,
					this.graph.isQuarantined(property.id) ? 'graph_quarantined' : 'incompatible_output',
				);
				this.settle(isSameStructure, output.lease, { quality: 'unavailable', now: new Date() })(withheld);
				continue;
			}
			const inputs = await this.structures.read(`inputs:${property.id}`, () =>
				this.dataSource.manager.find(VirtualAggregateInputEntity, {
					where: { outputPropertyId: property.id },
					order: { id: 'ASC' },
				}),
			);
			for (const [sourceId, outputIds] of this.sourceOutputs) {
				outputIds.delete(property.id);
				if (!outputIds.size) this.sourceOutputs.delete(sourceId);
			}
			for (const input of inputs)
				if (input.sourcePropertyId) {
					const outputIds = this.sourceOutputs.get(input.sourcePropertyId) ?? new Set<string>();
					outputIds.add(property.id);
					this.sourceOutputs.set(input.sourcePropertyId, outputIds);
				}
			const sources: AggregateSource[] = [];
			const readEvidence = await this.snapshotEvidence(config, inputs, property, sources);
			if (!this.current(generation) || !this.producers.isAvailable(output.lease)) return;
			const now = new Date();
			const evidence = readEvidence(now);
			// Only the saved runtime consumes admission barriers, after the shared read has admitted evidence.
			for (const input of evidence) {
				if (input.sample)
					this.newInputBarriers.get(property.id)?.delete(inputs.find((row) => row.id === input.id)?.sourcePropertyId);
			}
			const result = evaluateAggregate(
				config.operator,
				config.minimumValidInputs,
				config.maximumAgeSeconds,
				evidence,
				now,
				property.step ?? aggregateProfile(property, channel).outputStep,
				config.outlierFilter,
			);
			if (!this.current(generation)) return;
			if (!this.producers.isEvaluationCurrent(output.lease, evaluation)) continue;
			this.diagnostics.set(property.id, result);
			// Capture the entire admitted comparison cohort, including samples later filtered as outliers.
			const admitted = new Set(
				result.inputs
					.filter((input) => input.exclusion === null || input.exclusion === 'outlier')
					.map((input) => input.id),
			);
			const settle = (quality: AggregateEvaluation['quality']) =>
				this.settle(isSameStructure, output.lease, {
					quality,
					now,
					deadlines: [
						result.expiresAt?.getTime(),
						...evidence.flatMap((input) => [
							input.sample && input.sample.sampledAt.getTime() + config.maximumAgeSeconds * 1000,
							input.expiresAt?.getTime(),
						]),
					],
					statuses: new Map(
						sources
							.filter(({ property: source }) => !!source)
							.map(({ property: source, status }) => [
								((source.channel as ChannelEntity).device as DeviceEntity).id,
								status,
							]),
					),
					evidence: (at) =>
						JSON.stringify([
							[...(this.newInputBarriers.get(property.id) ?? [])],
							...sources.map(({ property: source }) =>
								describeSampleEvidence(this.values, source, config.maximumAgeSeconds * 1000, at),
							),
						]),
				});
			const cohort = evidence.filter((input) => input.sample && admitted.has(input.id));
			const lineage = cohort.map((input) => input.incorporated);
			if (result.quality === 'good' && lineage.some((input) => !input)) {
				settle('unavailable')(this.withhold(output.lease, 'protective_lineage_unavailable'));
				continue;
			}
			const settled = settle(result.quality);
			settled(
				await this.publish(
					output,
					evaluation,
					result,
					now,
					lineage.filter((input) => !!input),
					isPublishable,
				),
			);
		}
	}

	/** Whether the output now reports this reason. */
	private withhold(lease: PropertyProducerLease, reason: string): boolean {
		return isAlreadyUnavailable(this.producers, lease, [reason]) || this.producers.invalidate(lease, [reason]);
	}

	private settle(
		isSameStructure: () => boolean,
		lease: PropertyProducerLease,
		evaluation: SettledEvaluation,
	): SettledRecord {
		return this.settled.capture(lease, evaluation, isSameStructure);
	}

	/**
	 * Detached metadata/evidence snapshot: never installs output state, renews samples or consumes barriers.
	 * The bound properties come from the kept structure, their connectivity is always the live one; both are added to
	 * `sources`.
	 */
	async snapshotEvidence(
		config: VirtualAggregateConfigEntity,
		inputs: VirtualAggregateInputEntity[],
		property: VirtualChannelPropertyEntity,
		sources: AggregateSource[] = [],
	): Promise<(now: Date) => AggregateInputEvidence[]> {
		for (const input of inputs) {
			const source = input.sourcePropertyId
				? await this.structures.read(`source:${input.sourcePropertyId}`, async () => {
						const property = await this.dataSource.manager
							.createQueryBuilder(ChannelPropertyEntity, 'property')
							.leftJoinAndSelect('property.channel', 'channel')
							.leftJoinAndSelect('channel.device', 'device')
							.where('property.id = :id', { id: input.sourcePropertyId })
							.callListeners(false)
							.getOne();
						if (property) await hydrateMeasurementContract(this.dataSource.manager, property);
						return property;
					})
				: null;
			const device = (source?.channel as ChannelEntity)?.device as DeviceEntity;
			const status = device ? (await this.connectivity.readLatest(device)).status : ConnectionState.UNKNOWN;
			sources.push({ input, property: source, status });
		}
		return (now: Date) =>
			sources.map(({ input, property: source, status }) => {
				const sourceChannel = source?.channel as ChannelEntity;
				const device = sourceChannel?.device as DeviceEntity;
				const unit = source ? resolvePropertyUnit(source) : null;
				const incompatible =
					source &&
					(!isEligibleAggregateSource(source, sourceChannel, device) ||
						aggregateProfile(source, sourceChannel)?.id !== config.profile ||
						input.quantity !== String(source.category) ||
						input.unit !== unit ||
						unit !== resolvePropertyUnit(property) ||
						this.graph.isQuarantined(source.id));
				let sample =
					source && !incompatible
						? this.values.readQualifiedSampleSnapshot(source, Number.MAX_SAFE_INTEGER, now)
						: null;
				const barrier = this.newInputBarriers.get(property.id)?.get(source?.id);
				if (barrier) {
					const incorporated = source && this.producers.readIncorporatedSample(source.id);
					if (!(sample && incorporated && incorporated.acceptanceGeneration > barrier.admissionGeneration))
						sample = null;
				}
				return {
					id: input.id,
					sourceIdentity: input.sourcePropertyIdentity,
					weight: input.weight,
					sample,
					incorporated: sample ? this.values.captureIncorporatedSample(source) : undefined,
					expiresAt:
						source && this.producers.owns(source.id)
							? new Date(this.producers.readDiagnosticState(source.id)?.producer.expiresAt ?? NaN)
							: undefined,
					exclusion:
						device?.enabled === false
							? 'disabled'
							: !source
								? 'missing'
								: incompatible
									? 'incompatible'
									: status !== ConnectionState.UNKNOWN && !OnlineDeviceState.includes(status)
										? 'offline'
										: source &&
											  this.values.readSampleFreshness(source, config.maximumAgeSeconds * 1000, now).status === 'stale'
											? 'stale'
											: sample &&
												  (!aggregateValueAllowed(aggregateProfile(source, sourceChannel), sample.value) ||
														!validatePropertyCommandValue(
															{ ...source, invalid: source.invalid ?? null, step: null } as ChannelPropertyEntity,
															sample.value,
														).valid)
												? 'invalid'
												: undefined,
				};
			});
	}

	private current(generation: number): boolean {
		return this.active && generation === this.requested;
	}

	private async publish(
		output: RuntimeOutput,
		evaluation: PropertyProducerEvaluation,
		result: AggregateEvaluation,
		now: Date,
		sourceSamples: import('../../../modules/devices/models/property-sample.model').IncorporatedPropertySample[],
		isCurrent: () => boolean,
	): Promise<boolean> {
		if (!this.producers.isEvaluationCurrent(output.lease, evaluation)) return false;
		if (result.quality === 'unavailable') {
			return (
				this.producers.version(output.lease) === evaluation?.epoch &&
				(isAlreadyUnavailable(this.producers, output.lease, result.reasons) ||
					this.values.invalidateDerived(output.property, output.lease, result.reasons, now))
			);
		}
		const { accepted } = await this.values.publishDerived(
			output.property,
			output.lease,
			result.value,
			{
				quality: result.quality,
				reasons: result.reasons,
				sampledAt: result.sampledAt,
				evaluatedAt: now,
				// Evaluation already bounds every admitted comparison by its original configured/inherited expiry.
				expiresAt: result.expiresAt,
				...(sourceSamples.length ? { sourceSamples } : {}),
				isCurrent,
			},
			evaluation,
		);
		return accepted === true;
	}
}
