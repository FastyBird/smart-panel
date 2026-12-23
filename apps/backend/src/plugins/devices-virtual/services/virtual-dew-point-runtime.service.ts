import { DataSource } from 'typeorm';

import { Injectable, OnApplicationBootstrap, OnModuleDestroy, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';

import { getEnvValue } from '../../../common/utils/config.utils';
import { ConnectionState, EventType, OnlineDeviceState } from '../../../modules/devices/devices.constants';
import { ChannelEntity, ChannelPropertyEntity, DeviceEntity } from '../../../modules/devices/entities/devices.entity';
import {
	IncorporatedPropertySample,
	QualifiedPropertySample,
} from '../../../modules/devices/models/property-sample.model';
import { DeviceConnectionStateService } from '../../../modules/devices/services/device-connection-state.service';
import { PropertyMetadataService } from '../../../modules/devices/services/property-metadata.service';
import {
	PropertyProducerLease,
	PropertyProducerRegistryService,
} from '../../../modules/devices/services/property-producer.registry.service';
import { PropertyValueService } from '../../../modules/devices/services/property-value.service';
import { VirtualChannelPropertyEntity } from '../entities/devices-virtual.entity';
import { VirtualDewPointConfigEntity, VirtualDewPointSourceEntity } from '../entities/virtual-dew-point.entity';

import { VirtualDependencyGraphService } from './virtual-dependency-graph.service';
import {
	dewPointOutputContract,
	dewPointSourceContract,
	dewPointSourceFingerprint,
} from './virtual-dew-point-contract.utils';
import {
	DEW_POINT_FORMULA,
	DEW_POINT_ROLES,
	DewPointRole,
	calculateDewPoint,
	dewPointInputDomain,
} from './virtual-dew-point.utils';
import { hydrateMeasurementContract } from './virtual-measurement-metadata.utils';
import { VirtualSettledOutputs, describeSampleEvidence, isAlreadyUnavailable } from './virtual-settled-outputs';
import { VirtualStructureCache } from './virtual-structure-cache';

export interface DewPointDiagnostic {
	value: number | null;
	quality: 'good' | 'unavailable';
	errors: string[];
	expiresAt: Date | null;
	sources: Partial<
		Record<
			DewPointRole,
			{ value: number | null; sampledAt: string | null; ageSeconds: number | null; errors: string[] }
		>
	>;
}

@Injectable()
export class VirtualDewPointRuntimeService implements OnApplicationBootstrap, OnModuleDestroy {
	private active = false;
	private generation = 0;
	private completed = -1;
	private running?: Promise<void>;
	private timer?: NodeJS.Timeout;
	private readonly stops: (() => void)[] = [];
	private readonly outputs = new Map<
		string,
		{ property: VirtualChannelPropertyEntity; lease: PropertyProducerLease; revision: number; barrier: number }
	>();
	private readonly barriers = new Map<string, number>();
	private readonly dirty = new Set<string>();
	private readonly sourceOutputs = new Map<string, Set<string>>();
	private readonly outputSources = new Map<string, Set<string>>();
	private readonly sourceLineages = new Map<string, Map<string, ReadonlySet<string>>>();
	private readonly sourceOwners = new Map<string, Map<string, { deviceId: string; channelId: string }>>();
	// Only structural/owner events change this token; it is not a publication identity.
	private structuralChange: object = {};
	private readonly diagnostics = new Map<string, DewPointDiagnostic>();
	private readonly structures: VirtualStructureCache;
	private readonly settled: VirtualSettledOutputs;
	private configured: readonly string[] = [];

	constructor(
		private readonly dataSource: DataSource,
		private readonly producers: PropertyProducerRegistryService,
		private readonly values: PropertyValueService,
		private readonly graph: VirtualDependencyGraphService,
		private readonly connectivity: DeviceConnectionStateService,
		private readonly events: EventEmitter2,
		@Optional() private readonly config: ConfigService = new ConfigService(),
		@Optional() metadata?: PropertyMetadataService,
	) {
		this.structures = new VirtualStructureCache(dataSource, graph, config, metadata);
		this.settled = new VirtualSettledOutputs(producers, connectivity);
	}

	async onApplicationBootstrap(): Promise<void> {
		if (getEnvValue<string>(this.config, 'FB_CLI', null) === 'on' || this.active) return;
		this.active = true;
		for (const event of [
			EventType.CHANNEL_PROPERTY_SAMPLE_ACCEPTED,
			EventType.CHANNEL_PROPERTY_SAMPLE_INVALIDATED,
			EventType.CHANNEL_PROPERTY_VALUE_STATE_CHANGED,
			EventType.CHANNEL_PROPERTY_CREATED,
			EventType.CHANNEL_PROPERTY_UPDATED,
			EventType.CHANNEL_PROPERTY_DELETED,
			EventType.CHANNEL_UPDATED,
			EventType.CHANNEL_DELETED,
			EventType.DEVICE_UPDATED,
			EventType.DEVICE_DELETED,
			EventType.DEVICE_CONNECTION_CHANGED,
			EventType.MODULE_RESET,
		]) {
			const listener = (payload: { id?: string; propertyId?: string; device?: { id?: string } }) => {
				const sampleEvent = [
					EventType.CHANNEL_PROPERTY_SAMPLE_ACCEPTED,
					EventType.CHANNEL_PROPERTY_SAMPLE_INVALIDATED,
					EventType.CHANNEL_PROPERTY_VALUE_STATE_CHANGED,
				].includes(event);
				const deviceEvent = [
					EventType.DEVICE_UPDATED,
					EventType.DEVICE_DELETED,
					EventType.DEVICE_CONNECTION_CHANGED,
				].includes(event);
				const id = payload?.propertyId ?? (deviceEvent ? (payload?.device?.id ?? payload?.id) : payload?.id);
				if (sampleEvent) {
					// A producer's own publication is not feedback to itself, but may feed another output.
					for (const outputId of this.sourceOutputs.get(id) ?? []) if (outputId !== id) this.requestOutput(outputId);
					return;
				}
				this.structuralChange = {};
				if (event === EventType.MODULE_RESET) {
					for (const outputId of this.outputs.keys()) this.requireFreshInputs(outputId);
					this.requestRecompute();
					return;
				}
				const affected = new Set(this.sourceOutputs.get(id) ?? []);
				for (const [outputId, owners] of this.sourceOwners)
					if (Array.from(owners.values()).some((owner) => owner.deviceId === id || owner.channelId === id))
						affected.add(outputId);
				for (const [outputId, output] of this.outputs) {
					const channel = output.property.channel as ChannelEntity;
					if (outputId === id || channel?.id === id || (channel?.device as DeviceEntity)?.id === id)
						affected.add(outputId);
				}
				for (const outputId of affected) {
					this.requireFreshInputs(outputId);
					this.requestOutput(outputId);
				}
			};
			this.events.on(event, listener);
			this.stops.push(() => this.events.off(event, listener));
		}
		this.stops.push(
			this.graph.observeValidation(
				async () => {
					this.requestRecompute();
					await this.flush();
				},
				{ requiresActivation: true },
			),
		);
		this.timer = setInterval(() => void this.tick().catch(() => undefined), 1000);
		this.timer.unref();
		this.requestRecompute();
		await this.flush();
	}

	onModuleDestroy(): void {
		this.active = false;
		this.generation++;
		if (this.timer) clearInterval(this.timer);
		for (const stop of this.stops.splice(0)) stop();
		for (const output of this.outputs.values()) this.producers.unregister(output.lease);
		this.outputs.clear();
		this.barriers.clear();
		this.diagnostics.clear();
		this.dirty.clear();
		this.sourceOutputs.clear();
		this.outputSources.clear();
		this.sourceLineages.clear();
		this.sourceOwners.clear();
		this.settled.clear();
		this.structures.clear();
	}

	activate(property: VirtualChannelPropertyEntity, revision: number): void {
		const previous = this.outputs.get(property.id);
		this.requireFreshInputs(property.id);
		if (previous && previous.revision !== revision) {
			// A committed binding replacement already fenced its old lease before discarding old edges.
			this.pruneSources(property.id, new Set());
			this.sourceLineages.delete(property.id);
			this.sourceOwners.delete(property.id);
		}
		this.outputs.set(property.id, {
			property,
			revision,
			barrier: this.barriers.get(property.id),
			lease: this.producers.register(property, revision, {
				isCurrent: this.graph.capturePublishGuard(),
				reason: 'graph_validation_pending',
			}),
		});
	}

	requireFreshInputs(id: string): void {
		const barrier = this.values.currentSampleGeneration();
		this.barriers.set(id, barrier);
		const output = this.outputs.get(id);
		if (output) {
			output.barrier = barrier;
			this.producers.invalidate(output.lease, ['awaiting_fresh_inputs']);
		}
	}

	readDiagnostics(id: string): DewPointDiagnostic | null {
		const result = this.diagnostics.get(id);
		if (!result) return null;
		const state = this.producers.read(id);
		const sources = structuredClone(result.sources);
		for (const source of Object.values(sources))
			source.ageSeconds = source.sampledAt === null ? null : (Date.now() - Date.parse(source.sampledAt)) / 1000;
		return {
			...result,
			sources,
			value: state?.producer.quality === 'good' ? (state.value as number) : null,
			quality: state?.producer.quality === 'good' ? 'good' : 'unavailable',
			errors: [...(state?.producer.reasons ?? result.errors)],
		};
	}

	requestRecompute(): void {
		if (!this.active) return;
		this.generation++;
		for (const id of this.outputs.keys()) this.markDirty(id);
		this.startDrain();
	}

	/** While the structure is current, only outputs whose result can have changed are evaluated again. */
	private async tick(): Promise<void> {
		if (!this.active || this.running !== undefined) return;
		if (!this.structures.isCurrent()) return this.requestRecompute();
		const due: string[] = [];
		for (const id of this.configured) if (!(await this.settled.isSettled(id))) due.push(id);
		if (this.running === undefined) for (const id of due) this.requestOutput(id);
	}

	private markDirty(id: string): void {
		this.dirty.add(id);
		const output = this.outputs.get(id);
		if (output) this.producers.beginEvaluation(output.lease);
	}

	private requestOutput(id: string): void {
		if (!this.active) return;
		this.markDirty(id);
		this.startDrain();
	}

	private startDrain(): void {
		if (this.running === undefined) {
			this.running = this.drain().finally(() => {
				this.running = undefined;
			});
			void this.running.catch(() => undefined);
		}
	}

	private indexSource(outputId: string, sourceId: string): void {
		const sources = this.outputSources.get(outputId) ?? new Set<string>();
		sources.add(sourceId);
		this.outputSources.set(outputId, sources);
		const outputs = this.sourceOutputs.get(sourceId) ?? new Set<string>();
		outputs.add(outputId);
		this.sourceOutputs.set(sourceId, outputs);
	}

	private pruneSources(outputId: string, retained: ReadonlySet<string>): void {
		for (const sourceId of this.outputSources.get(outputId) ?? []) {
			if (retained.has(sourceId)) continue;
			const outputs = this.sourceOutputs.get(sourceId);
			outputs?.delete(outputId);
			if (!outputs?.size) this.sourceOutputs.delete(sourceId);
			this.sourceOwners.get(outputId)?.delete(sourceId);
		}
		this.outputSources.set(outputId, new Set(retained));
	}

	async flush(): Promise<void> {
		await this.running;
	}

	private freshAfter(evidence: IncorporatedPropertySample, barrier: number): boolean {
		return evidence.producer
			? !!evidence.sources?.length && evidence.sources.every((s) => this.freshAfter(s, barrier))
			: evidence.acceptanceGeneration > barrier;
	}

	private async drain(): Promise<void> {
		while (this.active && (this.completed !== this.generation || this.dirty.size > 0)) {
			const generation = this.generation;
			try {
				await this.evaluate(generation);
			} catch {
				for (const output of this.outputs.values()) this.producers.invalidate(output.lease, ['runtime_error']);
				this.settled.clear();
			} finally {
				this.completed = generation;
			}
		}
	}

	private async evaluate(generation: number): Promise<void> {
		const configs = await this.structures.read('configs', () =>
			this.dataSource.manager.find(VirtualDewPointConfigEntity),
		);
		const isSameStructure = this.structures.pin();
		if (generation !== this.generation || !this.active) return;
		this.configured = configs.map((config) => config.outputPropertyId);
		if (this.completed !== generation) for (const config of configs) this.dirty.add(config.outputPropertyId);
		for (const [id, output] of this.outputs)
			if (!configs.some((c) => c.outputPropertyId === id)) {
				this.producers.unregister(output.lease);
				this.outputs.delete(id);
				this.barriers.delete(id);
				this.diagnostics.delete(id);
				this.settled.delete(id);
				this.pruneSources(id, new Set());
				this.outputSources.delete(id);
				this.sourceLineages.delete(id);
				this.sourceOwners.delete(id);
				this.dirty.delete(id);
			}
		for (const config of configs) {
			if (!this.dirty.delete(config.outputPropertyId)) continue;
			this.settled.delete(config.outputPropertyId);
			const discovery = this.structuralChange;
			const property = await this.structures.read(`output:${config.outputPropertyId}`, () =>
				this.dataSource.manager.findOne(VirtualChannelPropertyEntity, {
					where: { id: config.outputPropertyId },
					relations: ['channel', 'channel.device'],
				}),
			);
			const isPublishable = this.structures.pinPublication();
			if (generation !== this.generation || !this.active) return;
			if (!property) continue;
			let output = this.outputs.get(property.id);
			if (!output || output.revision !== config.revision || !this.producers.isAvailable(output.lease)) {
				// Revalidation may replace a lease; startup/config barriers are retained across ticks.
				const barrier =
					output && output.revision !== config.revision
						? this.values.currentSampleGeneration()
						: (this.barriers.get(property.id) ?? this.values.currentSampleGeneration());
				this.barriers.set(property.id, barrier);
				// Never take the slot while the graph is validating. Startup validation installs a
				// placeholder for every derived output, publishes it and then re-checks that each slot is
				// still exactly what it installed; registering in that window replaced the placeholder, the
				// re-check failed ("producer state publication expired") and the backend refused to boot
				// once a single dew point device existed. The validation observer registered in
				// `onApplicationBootstrap` recomputes as soon as validation settles (and the one-second
				// backstop after it), so the output is only deferred, not lost. It is deliberately not put
				// back on `dirty`: `drain` loops while anything is dirty and would spin.
				if (!this.graph.isValidated()) continue;
				// Guarded like the transform and aggregate runtimes: taken only if the slot is still the
				// one observed here.
				const originalSlot = this.producers.captureRuntimeSlot(property.id, output?.lease);
				const lease = this.producers.registerRuntime(property, config.revision, originalSlot, {
					isCurrent: this.graph.capturePublishGuard(),
					reason: 'graph_validation_pending',
				});
				if (!lease) continue;
				output = { property, revision: config.revision, barrier, lease };
				this.outputs.set(property.id, output);
			}
			output.property = property;
			const evaluation = this.producers.beginEvaluation(output.lease);
			const rows = await this.structures.read(`rows:${property.id}`, () =>
				this.dataSource.manager.findBy(VirtualDewPointSourceEntity, { outputPropertyId: property.id }),
			);
			const retained = new Set<string>();
			let uncertainOwner = false;
			const observe = (id: string, source?: ChannelPropertyEntity): void => {
				if (!this.active || this.outputs.get(property.id) !== output) return;
				retained.add(id);
				this.indexSource(property.id, id);
				if (!source) return;
				const channel = source.channel as ChannelEntity;
				const device = channel?.device as DeviceEntity;
				if (!channel?.id || !device?.id) return;
				const owners = this.sourceOwners.get(property.id) ?? new Map<string, { deviceId: string; channelId: string }>();
				const previous = owners.get(id);
				if (
					(!previous || previous.channelId !== channel.id || previous.deviceId !== device.id) &&
					discovery !== this.structuralChange
				) {
					uncertainOwner = true;
					// A concurrent global request must not discard the discovery-window barrier.
					// Keep it on this same live output even when this candidate's generation is stale.
					this.requireFreshInputs(property.id);
				}
				owners.set(id, { channelId: channel.id, deviceId: device.id });
				this.sourceOwners.set(property.id, owners);
			};
			observe(property.id, property);
			for (const row of rows) observe(row.sourcePropertyId ?? row.sourcePropertyIdentity);
			const { result, samples, lineage, observedEvidence, inputs, evaluatedAt, deadlines } = await this.snapshot(
				config,
				property,
				rows,
				output.barrier,
				observe,
			);
			// Newly captured ancestry is already bounded/validated by PropertyValueService.
			// Index every validated ancestor before publication can await; invalid branches never gain authority.
			if (generation !== this.generation || !this.active) return;
			const lineages = this.sourceLineages.get(property.id) ?? new Map<string, ReadonlySet<string>>();
			const directIds = new Set(rows.map((row) => row.sourcePropertyId ?? row.sourcePropertyIdentity));
			for (const id of lineages.keys()) if (!directIds.has(id)) lineages.delete(id);
			for (const evidence of observedEvidence) {
				const ids = new Set<string>();
				const collect = (entry: IncorporatedPropertySample): void => {
					ids.add(entry.propertyId);
					for (const child of entry.sources ?? []) collect(child);
				};
				collect(evidence);
				lineages.set(evidence.propertyId, ids);
			}
			this.sourceLineages.set(property.id, lineages);
			// One last validated ancestry per bound input, not an accumulating event history.
			// Unavailable input evidence must not erase the owners needed to observe its recovery.
			const ancestors = new Set(Array.from(lineages.values()).flatMap((ids) => [...ids]));
			for (const id of ancestors) {
				observe(id);
				const ancestor = await this.structures.read(`ancestor:${id}`, () =>
					this.dataSource.manager.findOne(ChannelPropertyEntity, {
						where: { id },
						relations: ['channel', 'channel.device'],
					}),
				);
				observe(id, ancestor ?? undefined);
			}
			if (generation !== this.generation || !this.active) return;
			this.pruneSources(property.id, retained);
			if (uncertainOwner) {
				// Explicit first/new-owner discovery exception: even unrelated structural chatter in
				// that unknown window withdraws this candidate once. Keep the resolved index for recovery.
				this.requireFreshInputs(property.id);
				this.requestOutput(property.id);
				continue;
			}
			if (generation !== this.generation || !this.active) return;
			const now = new Date();
			const dry = samples.get('dry_bulb'),
				rh = samples.get('relative_humidity');
			if (!this.producers.isEvaluationCurrent(output.lease, evaluation)) continue;
			this.diagnostics.set(property.id, result);
			const current = output;
			const settled = this.settled.capture(
				output.lease,
				{
					quality: result.quality,
					now: evaluatedAt,
					deadlines,
					statuses: new Map(
						inputs
							.filter(({ source }) => !!source)
							.map(({ source, status }) => [((source.channel as ChannelEntity).device as DeviceEntity).id, status]),
					),
					evidence: (at) =>
						JSON.stringify([
							current.barrier,
							...inputs.map(({ source }) =>
								describeSampleEvidence(this.values, source, config.maximumAgeSeconds * 1000, at),
							),
						]),
				},
				isSameStructure,
			);
			if (result.quality !== 'good') {
				const accepted =
					isAlreadyUnavailable(this.producers, output.lease, result.errors) ||
					this.producers.invalidate(output.lease, result.errors);
				settled?.(accepted);
				continue;
			}
			property.unit = '°C';
			property.measurementQuantity = 'dew_point';
			const { accepted } = await this.values.publishDerived(
				property,
				output.lease,
				result.value,
				{
					quality: 'good',
					reasons: [],
					sampledAt: new Date(Math.min(dry.sampledAt.getTime(), rh.sampledAt.getTime())),
					evaluatedAt: now,
					expiresAt: result.expiresAt,
					sourceSamples: lineage,
					isCurrent: isPublishable,
				},
				evaluation,
			);
			settled?.(accepted === true);
		}
	}
	/** Detached inspection explains current blockers without installing a lease or consuming a freshness barrier. */
	async inspect(
		config: VirtualDewPointConfigEntity,
		property: VirtualChannelPropertyEntity,
		rows: VirtualDewPointSourceEntity[],
	): Promise<DewPointDiagnostic> {
		const guard = this.graph.capturePublishGuard();
		const { result } = await this.snapshot(config, property, rows, null);
		if (!guard()) {
			result.value = null;
			result.quality = 'unavailable';
			result.errors.push('graph_validation_pending');
		}
		return result;
	}

	private async snapshot(
		config: VirtualDewPointConfigEntity,
		property: VirtualChannelPropertyEntity,
		rows: VirtualDewPointSourceEntity[],
		barrier: number | null,
		observe?: (id: string, source?: ChannelPropertyEntity) => void,
	) {
		const inputs: {
			row: VirtualDewPointSourceEntity;
			source: ChannelPropertyEntity | null;
			status: ConnectionState;
		}[] = [];
		for (const row of rows) {
			observe?.(row.sourcePropertyId ?? row.sourcePropertyIdentity);
			const source = row.sourcePropertyId
				? await this.structures.read(`source:${row.sourcePropertyId}`, async () => {
						const property = await this.dataSource.manager.findOne(ChannelPropertyEntity, {
							where: { id: row.sourcePropertyId },
							relations: ['channel', 'channel.device'],
						});
						if (property) {
							observe?.(property.id, property);
							await hydrateMeasurementContract(this.dataSource.manager, property);
						}
						return property;
					})
				: null;
			if (source) observe?.(source.id, source);
			const device = (source?.channel as ChannelEntity)?.device as DeviceEntity;
			inputs.push({
				row,
				source,
				status: device ? (await this.connectivity.readLatest(device)).status : ConnectionState.UNKNOWN,
			});
		}
		const now = new Date();
		const result: DewPointDiagnostic = {
			value: null,
			quality: 'unavailable',
			errors: [],
			expiresAt: null,
			sources: {},
		};
		if (
			config.schemaVersion !== 1 ||
			config.formulaVersion !== DEW_POINT_FORMULA ||
			!Number.isInteger(config.maximumAgeSeconds) ||
			config.maximumAgeSeconds < 1 ||
			config.maximumAgeSeconds > 86400 ||
			!Number.isInteger(config.maximumSkewSeconds) ||
			config.maximumSkewSeconds < 0 ||
			config.maximumSkewSeconds > 3600
		)
			result.errors.push('invalid_policy');
		if (!dewPointOutputContract(property)) result.errors.push('incompatible_output');
		if (((property.channel as ChannelEntity)?.device as DeviceEntity)?.enabled === false)
			result.errors.push('output_disabled');
		if (!this.graph.isValidated() || this.graph.isQuarantined(property.id)) result.errors.push('graph_ineligible');
		if (rows.length !== 2 || DEW_POINT_ROLES.some((role) => rows.filter((r) => r.role === role).length !== 1))
			result.errors.push('missing_input_role');
		const samples = new Map<DewPointRole, QualifiedPropertySample>();
		const lineage: IncorporatedPropertySample[] = [];
		const observedEvidence: IncorporatedPropertySample[] = [];
		const expiries: number[] = [];
		const deadlines: number[] = [];
		for (const { row, source, status } of inputs) {
			const errors: string[] = [];
			const sample = source ? this.values.readQualifiedSample(source, config.maximumAgeSeconds * 1000, now) : null;
			if (sample) deadlines.push(sample.sampledAt.getTime() + config.maximumAgeSeconds * 1000);
			const evidence = sample ? this.values.captureIncorporatedSample(source) : null;
			if (evidence && this.values.incorporatedEvidenceCurrent([evidence])) observedEvidence.push(evidence);
			if (!source) errors.push('missing');
			else if (
				row.domain?.minimum !== dewPointInputDomain(row.role).minimum ||
				row.domain?.maximum !== dewPointInputDomain(row.role).maximum ||
				row.domain?.minimumExclusive !== true ||
				!dewPointSourceContract(source, row.role) ||
				dewPointSourceFingerprint(source) !== row.contractFingerprint ||
				this.graph.isQuarantined(source.id)
			)
				errors.push('incompatible_source');
			if (((source?.channel as ChannelEntity)?.device as DeviceEntity)?.enabled === false) errors.push('disabled');
			if (status !== ConnectionState.UNKNOWN && !OnlineDeviceState.includes(status)) errors.push('offline');
			if (!sample || now.getTime() - sample.sampledAt.getTime() >= config.maximumAgeSeconds * 1000)
				errors.push('stale_or_unavailable');
			if (sample?.quality !== 'good') errors.push('quality');
			if (!evidence || !this.values.incorporatedEvidenceCurrent([evidence])) errors.push('lineage');
			else if (barrier !== null && !this.freshAfter(evidence, barrier)) errors.push('awaiting_fresh_input');
			result.sources[row.role] = {
				value: typeof sample?.value === 'number' ? sample.value : null,
				sampledAt: sample?.sampledAt.toISOString() ?? null,
				ageSeconds: sample ? (now.getTime() - sample.sampledAt.getTime()) / 1000 : null,
				errors,
			};
			result.errors.push(...errors.map((reason) => `${row.role}:${reason}`));
			if (!errors.length) {
				samples.set(row.role, sample);
				lineage.push(evidence);
				expiries.push(
					Math.min(
						sample.sampledAt.getTime() + config.maximumAgeSeconds * 1000,
						evidence.producer?.expiresAt ?? Infinity,
					),
				);
			}
		}
		const dry = samples.get('dry_bulb');
		const rh = samples.get('relative_humidity');
		if (!result.errors.length && dry && rh) {
			if (Math.abs(dry.sampledAt.getTime() - rh.sampledAt.getTime()) > config.maximumSkewSeconds * 1000)
				result.errors.push('skew');
			else if (!this.values.incorporatedEvidenceCurrent(lineage)) result.errors.push('lineage');
			else {
				result.value = calculateDewPoint(dry.value as number, rh.value as number);
				if (result.value === null) result.errors.push('domain');
				else {
					result.quality = 'good';
					result.expiresAt = new Date(Math.min(...expiries));
				}
			}
		}
		deadlines.push(...expiries);
		return { result, samples, lineage, observedEvidence, inputs, evaluatedAt: now, deadlines };
	}
}
