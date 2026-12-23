import { DataSource } from 'typeorm';

import { Injectable, OnApplicationBootstrap, OnModuleDestroy, Optional } from '@nestjs/common';
import { ConfigService as NestConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';

import { getEnvValue } from '../../../common/utils/config.utils';
import { ConnectionState, EventType, OnlineDeviceState } from '../../../modules/devices/devices.constants';
import { ChannelEntity, ChannelPropertyEntity, DeviceEntity } from '../../../modules/devices/entities/devices.entity';
import { IncorporatedPropertySample } from '../../../modules/devices/models/property-sample.model';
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
import { VirtualChannelPropertyEntity } from '../entities/devices-virtual.entity';
import { VirtualTransformConfigEntity, VirtualTransformSourceEntity } from '../entities/virtual-transform.entity';

import { VirtualDependencyGraphService } from './virtual-dependency-graph.service';
import { VirtualNumericTransformOperator } from './virtual-numeric-transform.utils';
import { VirtualSettledOutputs, describeSampleEvidence, isAlreadyUnavailable } from './virtual-settled-outputs';
import { VirtualStructureCache } from './virtual-structure-cache';
import { transformContractErrors } from './virtual-transform-contract.utils';
import { VirtualTransformResolver } from './virtual-transform-resolver';

export interface TransformEvaluation {
	value: number | null;
	inputValue: number | null;
	quality: 'good' | 'unavailable';
	reasons: string[];
	sampledAt: Date | null;
	expiresAt: Date | null;
	ageSeconds: number | null;
}

interface RuntimeOutput {
	property: VirtualChannelPropertyEntity;
	revision: number;
	lease: PropertyProducerLease;
	operatorId?: string;
}

/** Process-local fresh evidence only. Configuration and historical output UUIDs remain durable. */
@Injectable()
export class VirtualTransformRuntimeService implements OnApplicationBootstrap, OnModuleDestroy {
	private readonly outputs = new Map<string, RuntimeOutput>();
	private readonly diagnostics = new Map<string, TransformEvaluation>();
	private readonly stopListeners: (() => void)[] = [];
	private timer?: NodeJS.Timeout;
	private active = false;
	private readonly operatorBarriers = new Map<string, number>();
	private requested = 0;
	private completed = 0;
	private readonly dirty = new Set<string>();
	private readonly sourceOutputs = new Map<string, Set<string>>();
	private readonly sourceSequences = new Map<string, number>();
	private readonly freshBarriers = new Map<string, { sourceId: string; sequence: number }>();
	private readonly sourceOwners = new Map<string, { deviceId: string; channelId: string }>();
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
		@Optional() private readonly resolver: VirtualTransformResolver = new VirtualTransformResolver(),
		@Optional() metadata?: PropertyMetadataService,
	) {
		this.structures = new VirtualStructureCache(dataSource, graph, configService, metadata);
		this.settled = new VirtualSettledOutputs(producers, connectivity);
	}

	async onApplicationBootstrap(): Promise<void> {
		if (getEnvValue<string>(this.configService, 'FB_CLI', null) === 'on' || this.active) return;
		this.active = true;
		const operatorsChanged = (ids: readonly string[]) => {
			for (const id of ids) this.operatorBarriers.set(id, this.values.currentSampleGeneration());
			for (const [id, output] of this.outputs)
				if (ids.includes(output.operatorId)) {
					for (const [sourceId, outputs] of this.sourceOutputs)
						if (outputs.has(id)) this.requireFreshSample(id, sourceId);
					this.producers.invalidate(output.lease, ['operator_unavailable']);
				}
			this.requestRecompute();
		};
		operatorsChanged(this.resolver.registry?.catalogue().map((d) => d.operatorId) ?? []);
		if (this.resolver.registry) this.stopListeners.push(this.resolver.registry.observe(operatorsChanged));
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
			const listener = (payload: {
				id?: string;
				propertyId?: string;
				device?: { id?: string };
				sample?: { provenance?: string };
			}) => {
				const sourceId = payload?.propertyId ?? payload?.id;
				if (
					event === EventType.CHANNEL_PROPERTY_SAMPLE_ACCEPTED &&
					payload?.sample?.provenance === 'live' &&
					sourceId &&
					(this.sourceOutputs.has(sourceId) ||
						Array.from(this.freshBarriers.values()).some((barrier) => barrier.sourceId === sourceId))
				)
					this.sourceSequences.set(sourceId, (this.sourceSequences.get(sourceId) ?? 0) + 1);
				if (
					[
						EventType.CHANNEL_PROPERTY_UPDATED,
						EventType.CHANNEL_PROPERTY_DELETED,
						EventType.CHANNEL_UPDATED,
						EventType.CHANNEL_DELETED,
						EventType.DEVICE_UPDATED,
						EventType.DEVICE_DELETED,
						EventType.DEVICE_CONNECTION_CHANGED,
					].includes(event)
				) {
					const changedId = payload?.device?.id ?? payload?.id;
					for (const [id, output] of this.outputs) {
						const channel = output.property.channel as ChannelEntity;
						if (id === changedId || channel?.id === changedId || (channel?.device as DeviceEntity)?.id === changedId) {
							// Configuration installs the new source barrier before this event; the async index may still be old.
							const freshnessSource = this.freshBarriers.get(id)?.sourceId;
							if (freshnessSource) this.requireFreshSample(id, freshnessSource);
							else
								for (const [sourceId, outputIds] of this.sourceOutputs)
									if (outputIds.has(id)) this.requireFreshSample(id, sourceId);
						}
					}
					for (const [sourceId, outputIds] of this.sourceOutputs) {
						const owner = this.sourceOwners.get(sourceId);
						if (sourceId === changedId || owner?.deviceId === changedId || owner?.channelId === changedId)
							for (const id of outputIds) this.requireFreshSample(id, sourceId);
					}
				}
				if (event === EventType.CHANNEL_PROPERTY_SAMPLE_INVALIDATED && sourceId)
					for (const id of this.sourceOutputs.get(sourceId) ?? []) {
						const output = this.outputs.get(id);
						if (output) this.producers.invalidate(output.lease, ['invalid']);
					}
				if (event === EventType.CHANNEL_PROPERTY_DELETED && sourceId) this.sourceSequences.delete(sourceId);
				if (event === EventType.DEVICE_CONNECTION_CHANGED) {
					const changedId = payload?.device?.id ?? payload?.id;
					for (const [sourceId, owner] of this.sourceOwners)
						if (owner.deviceId === changedId) this.requestRecompute(sourceId);
					// Connection chatter from unrelated devices cannot fence or restart these evaluations.
					if (
						Array.from(this.outputs.values()).some(
							(output) => ((output.property.channel as ChannelEntity)?.device as DeviceEntity)?.id === changedId,
						)
					)
						this.requestRecompute();
					return;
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
		this.sourceSequences.clear();
		this.freshBarriers.clear();
		this.sourceOwners.clear();
		this.operatorBarriers.clear();
		this.settled.clear();
		this.structures.clear();
	}

	isActive(): boolean {
		return this.active;
	}

	/** A new configuration or source identity needs an accepted live report after admission. */
	requireFreshSample(outputId: string, sourceId: string | null): void {
		if (sourceId) this.freshBarriers.set(outputId, { sourceId, sequence: this.sourceSequences.get(sourceId) ?? 0 });
		else this.freshBarriers.delete(outputId);
		const output = this.outputs.get(outputId);
		if (output) this.producers.invalidate(output.lease, ['awaiting_fresh_sample']);
	}

	readDiagnostics(outputPropertyId: string): TransformEvaluation | null {
		const value = this.diagnostics.get(outputPropertyId);
		if (!value) return null;
		const live = this.producers.read(outputPropertyId);
		return {
			...value,
			ageSeconds: value.sampledAt ? (Date.now() - value.sampledAt.getTime()) / 1000 : null,
			value: (live?.value as number) ?? null,
			quality: live?.producer.quality === 'good' ? 'good' : 'unavailable',
			reasons: [...(live?.producer.reasons ?? value.reasons)],
			sampledAt: value.sampledAt ? new Date(value.sampledAt) : null,
			expiresAt: value.expiresAt ? new Date(value.expiresAt) : null,
		};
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
			// Event listeners cannot await. Failure clears live authority; the next event/tick retries.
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
				for (const output of this.outputs.values()) this.producers.invalidate(output.lease, ['runtime_error']);
				this.settled.clear();
				throw error;
			} finally {
				this.completed = generation;
			}
		}
	}

	private async evaluateAll(generation: number): Promise<void> {
		const configs = await this.structures.read('configs', () =>
			this.dataSource.manager.find(VirtualTransformConfigEntity),
		);
		const isSameStructure = this.structures.pin();
		if (this.completed !== generation) {
			for (const config of configs) this.dirty.add(config.outputPropertyId);
		}
		if (!this.current(generation)) return;
		const ids = new Set(configs.map((config) => config.outputPropertyId));
		this.configured = [...ids];
		for (const id of this.dirty)
			if (!ids.has(id)) {
				this.dirty.delete(id);
				this.freshBarriers.delete(id);
			}
		for (const [sourceId, outputIds] of this.sourceOutputs) {
			for (const id of outputIds) if (!ids.has(id)) outputIds.delete(id);
			if (!outputIds.size) {
				this.sourceOutputs.delete(sourceId);
				this.sourceOwners.delete(sourceId);
			}
		}
		for (const [id, output] of this.outputs)
			if (!ids.has(id)) {
				this.producers.unregister(output.lease);
				this.outputs.delete(id);
				this.diagnostics.delete(id);
				this.settled.delete(id);
				this.dirty.delete(id);
			}
		for (const config of configs) {
			if (!this.current(generation)) return;
			if (!this.dirty.delete(config.outputPropertyId)) continue;
			this.settled.delete(config.outputPropertyId);
			const operatorScope = this.resolver.capture(config.policy);
			// simple-json can contain null/scalars. Let shared contract validation isolate invalid stored policies.
			const operatorId =
				config.policy?.operator === VirtualNumericTransformOperator.EXTENSION ? config.policy.operatorId : undefined;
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
					isCurrent: (() => {
						const graphCurrent = this.graph.capturePublishGuard();
						return () => graphCurrent() && (!operatorId || !!operatorScope?.isCurrent());
					})(),
					reason: operatorId ? 'operator_unavailable' : 'graph_validation_pending',
				});
				if (!lease) continue;
				output = {
					property,
					operatorId,
					revision: config.revision,
					lease,
				};
				this.outputs.set(property.id, output);
			}
			output.property = property;
			const evaluation = this.producers.beginEvaluation(output.lease);
			const channel = property.channel as ChannelEntity;
			const outputDisabled = (channel.device as DeviceEntity)?.enabled === false;

			const binding = await this.structures.read(`binding:${property.id}`, () =>
				this.dataSource.manager.findOneBy(VirtualTransformSourceEntity, { outputPropertyId: property.id }),
			);
			for (const [sourceId, outputIds] of this.sourceOutputs) {
				outputIds.delete(property.id);
				if (!outputIds.size) {
					this.sourceOutputs.delete(sourceId);
					this.sourceOwners.delete(sourceId);
				}
			}
			if (binding?.sourcePropertyId) {
				const ids = this.sourceOutputs.get(binding.sourcePropertyId) ?? new Set<string>();
				ids.add(property.id);
				this.sourceOutputs.set(binding.sourcePropertyId, ids);
			}
			const source = binding?.sourcePropertyId
				? await this.structures.read(`source:${binding.sourcePropertyId}`, () =>
						this.dataSource.manager.findOne(ChannelPropertyEntity, {
							where: { id: binding.sourcePropertyId },
							relations: ['channel', 'channel.device'],
						}),
					)
				: null;
			const device = (source?.channel as ChannelEntity)?.device as DeviceEntity;
			if (binding?.sourcePropertyId && device)
				this.sourceOwners.set(binding.sourcePropertyId, {
					deviceId: device.id,
					channelId: (source.channel as ChannelEntity).id,
				});
			const barrier = this.freshBarriers.get(property.id);
			const hasFreshEvidence =
				!barrier || (barrier.sourceId === source?.id && (this.sourceSequences.get(source.id) ?? 0) > barrier.sequence);
			const status = device ? (await this.connectivity.readLatest(device)).status : ConnectionState.UNKNOWN;
			if (!this.current(generation) || !this.producers.isEvaluationCurrent(output.lease, evaluation)) continue;
			const now = new Date();
			const sample = source ? this.values.readQualifiedSample(source, Number.MAX_SAFE_INTEGER, now) : null;
			const result: TransformEvaluation = {
				value: null,
				inputValue: typeof sample?.value === 'number' ? sample.value : null,
				quality: 'unavailable',
				reasons: [],
				sampledAt: sample?.sampledAt ?? null,
				expiresAt: null,
				ageSeconds: sample ? (now.getTime() - sample.sampledAt.getTime()) / 1000 : null,
			};
			const contractErrors = transformContractErrors(config, property, source, binding, this.resolver);
			if (!contractErrors.length) {
				property.unit = config.unit;
				property.measurementQuantity = config.quantity;
			}
			if (outputDisabled) result.reasons = ['output_disabled'];
			else if (!this.graph.isValidated()) result.reasons = ['graph_validation_pending'];
			else if (this.graph.isQuarantined(property.id)) result.reasons = ['graph_quarantined'];
			else if (contractErrors.length) result.reasons = contractErrors;
			else if (!binding || !source) result.reasons = ['missing'];
			else if (device?.enabled === false) result.reasons = ['disabled'];
			else if (status !== ConnectionState.UNKNOWN && !OnlineDeviceState.includes(status)) result.reasons = ['offline'];
			else if (!sample) result.reasons = ['invalid'];
			else if (
				!hasFreshEvidence ||
				(operatorId && sample.acceptanceGeneration <= (this.operatorBarriers.get(operatorId) ?? 0)) ||
				sample.receivedAt.getTime() < config.configuredAt.getTime()
			)
				result.reasons = ['awaiting_fresh_sample'];
			else if (result.ageSeconds < 0 || result.ageSeconds >= config.maximumAgeSeconds) result.reasons = ['stale'];
			else if (
				!validatePropertyCommandValue(
					{ ...source, invalid: source.invalid ?? null, step: null } as ChannelPropertyEntity,
					sample.value,
				).valid
			)
				result.reasons = ['invalid'];
			else {
				const computed = this.resolver.evaluate(config.policy, sample.value, operatorScope);
				if (computed.reason) result.reasons = [computed.reason];
				else if (
					!validatePropertyCommandValue(
						{
							...property,
							type: property.type,
							requiresLiveValue: property.requiresLiveValue,
							invalid: property.invalid ?? null,
							step: null,
						} as ChannelPropertyEntity,
						computed.value,
					).valid
				)
					result.reasons = ['output_out_of_range'];
				else {
					result.value = computed.value;
					result.quality = 'good';
					result.expiresAt = new Date(
						Math.min(
							sample.sampledAt.getTime() + config.maximumAgeSeconds * 1000,
							this.producers.readDiagnosticState(sample.propertyId)?.producer.expiresAt
								? Date.parse(this.producers.readDiagnosticState(sample.propertyId).producer.expiresAt)
								: Infinity,
						),
					);
				}
			}

			if (!this.current(generation)) return;
			if (!this.producers.isEvaluationCurrent(output.lease, evaluation)) continue;
			this.diagnostics.set(property.id, result);
			const settled =
				// An extension operator decides by itself whether the same input fails again.
				!(operatorId && result.quality !== 'good')
					? this.settled.capture(
							output.lease,
							{
								quality: result.quality,
								now,
								deadlines: [
									result.expiresAt?.getTime(),
									sample && sample.sampledAt.getTime() + config.maximumAgeSeconds * 1000,
								],
								statuses: device ? new Map([[device.id, status]]) : undefined,
								evidence: (at) =>
									JSON.stringify([
										this.freshBarriers.get(property.id) ?? null,
										source ? (this.sourceSequences.get(source.id) ?? 0) > (barrier?.sequence ?? 0) : null,
										describeSampleEvidence(this.values, source, config.maximumAgeSeconds * 1000, at),
									]),
							},
							isSameStructure,
						)
					: undefined;
			const accepted = await this.publish(
				output,
				evaluation,
				result,
				now,
				isPublishable,
				source && sample ? (this.values.captureIncorporatedSample(source) ?? undefined) : undefined,
			);
			settled?.(accepted);
		}
		const retainedSources = new Set(Array.from(this.freshBarriers.values(), (barrier) => barrier.sourceId));
		for (const sourceId of this.sourceSequences.keys())
			if (!this.sourceOutputs.has(sourceId) && !retainedSources.has(sourceId)) this.sourceSequences.delete(sourceId);
	}

	private current(generation: number): boolean {
		return this.active && generation === this.requested;
	}

	/** Publishes the captured source acceptance only while its evaluation retains live authority. */
	private async publish(
		output: RuntimeOutput,
		evaluation: PropertyProducerEvaluation,
		result: TransformEvaluation,
		now: Date,
		isCurrent: () => boolean,
		sourceSample?: IncorporatedPropertySample,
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
				expiresAt: result.expiresAt,
				sourceSample,
				isCurrent,
			},
			evaluation,
		);
		return accepted === true;
	}
}
