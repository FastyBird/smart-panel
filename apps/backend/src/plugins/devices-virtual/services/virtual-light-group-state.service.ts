import { AsyncResource } from 'node:async_hooks';
import { DataSource, In } from 'typeorm';

import { Injectable, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { ConfigService as NestConfigService } from '@nestjs/config';
import { EventEmitter2, OnEvent } from '@nestjs/event-emitter';

import { getEnvValue } from '../../../common/utils/config.utils';
import { DataTypeType, EventType, PropertyCategory } from '../../../modules/devices/devices.constants';
import { ChannelEntity, DeviceEntity } from '../../../modules/devices/entities/devices.entity';
import { QualifiedPropertySample } from '../../../modules/devices/models/property-sample.model';
import { DeviceCommandGraphService } from '../../../modules/devices/services/device-command-graph.service';
import { DeviceConnectionStateService } from '../../../modules/devices/services/device-connection-state.service';
import { DeviceStructureLockService } from '../../../modules/devices/services/device-structure-lock.service';
import { PropertyMetadataService } from '../../../modules/devices/services/property-metadata.service';
import {
	PropertyProducerLease,
	PropertyProducerRegistryService,
} from '../../../modules/devices/services/property-producer.registry.service';
import { PropertyValueService } from '../../../modules/devices/services/property-value.service';
import { validatePropertyCommandValue } from '../../../modules/devices/utils/property-command-value.utils';
import { resolvePropertyUnit } from '../../../modules/devices/utils/property-metadata.utils';
import { VirtualChannelPropertyEntity } from '../entities/devices-virtual.entity';
import {
	VirtualLightGroupBindingEntity,
	VirtualLightGroupConfigEntity,
	VirtualLightGroupMemberEntity,
	VirtualLightGroupProfile,
} from '../entities/virtual-producer.entity';
import { VirtualLightGroupReportedStateModel } from '../models/producer-response.model';

import { loadCoverMemberContract } from './virtual-cover-contract.utils';
import { VirtualDependencyGraphService } from './virtual-dependency-graph.service';
import {
	GROUP_PROFILES,
	groupBooleanContractIsSupported,
	groupField,
	groupSourceSupports,
	reportGroup,
} from './virtual-group-profile';
import {
	LIGHT_GROUP_MAXIMUM_AGE_MS,
	LightGroupReportedMember,
	LightGroupReportedState,
} from './virtual-light-group.utils';
import { VirtualStructureCache } from './virtual-structure-cache';
import { typedGroupSourceMatchesOutput } from './virtual-typed-group.utils';

export const LIGHT_GROUP_REPORTED_STATE_CHANGED = 'DevicesVirtual.LightGroup.ReportedStateChanged';

/** Reports of one physical action arrive together: the first one opens this window, the rest join it. */
export const LIGHT_GROUP_COALESCE_MS = 75;

interface GroupStructure {
	config: VirtualLightGroupConfigEntity;
	members: VirtualLightGroupMemberEntity[];
	bindings: VirtualLightGroupBindingEntity[];
	outputs: VirtualChannelPropertyEntity[];
	/** Why a cover member's declared contract does not fit, by member id. */
	coverReasons: Map<string, string[]>;
}

interface GroupCatalog {
	groups: Map<string, GroupStructure>;
	/** Groups by the id of each property and device they read or publish. */
	dependents: Map<string, Set<string>>;
}

interface GroupChange {
	id?: string;
	propertyId?: string;
	device?: { id?: string };
}

@Injectable()
export class VirtualLightGroupStateService implements OnModuleInit, OnModuleDestroy {
	private timer?: NodeJS.Timeout;
	private coalescing?: NodeJS.Timeout;
	private running: Promise<void> | null = null;
	private queued: Promise<void> | null = null;
	private disposed = false;
	private allDirty = false;
	private reload = false;
	private readonly dirty = new Set<string>();
	private readonly structures: VirtualStructureCache;
	private catalog?: GroupCatalog;
	/** What the last complete publication of a group was made from; an equal evaluation publishes nothing. */
	private readonly published = new Map<
		string,
		{ group: GroupStructure; evidence: string; versions: Map<string, number | null> }
	>();
	private readonly leases = new Map<string, PropertyProducerLease>();
	private readonly states = new Map<string, LightGroupReportedState>();
	private readonly stateRevisions = new Map<string, number>();
	// A change is emitted inside the value write's structure-lock lease. Work started there would join and prolong it.
	private readonly detached = new AsyncResource('virtual-light-group-state');
	constructor(
		private readonly dataSource: DataSource,
		private readonly values: PropertyValueService,
		private readonly producers: PropertyProducerRegistryService,
		private readonly devices: DeviceCommandGraphService,
		private readonly graph: VirtualDependencyGraphService,
		private readonly events: EventEmitter2,
		private readonly structure: DeviceStructureLockService,
		@Optional() private readonly configService: NestConfigService = new NestConfigService(),
		@Optional() metadata?: PropertyMetadataService,
		@Optional() private readonly connectivity?: DeviceConnectionStateService,
	) {
		this.structures = new VirtualStructureCache(dataSource, graph, configService, metadata);
	}

	async onModuleInit(): Promise<void> {
		if (getEnvValue<string>(this.configService, 'FB_CLI', null) === 'on') {
			this.disposed = true;
			return;
		}
		this.disposed = false;
		await this.refresh();
		// A sample expires, or its provider withdraws it, without an event. While the structure is current this
		// only compares evidence that is already in memory.
		this.timer = setInterval(() => {
			if (this.running !== null) return;
			this.allDirty = true;
			void this.run().catch(() => this.invalidateAll());
		}, 1_000);
		this.timer.unref();
	}
	onModuleDestroy(): void {
		this.disposed = true;
		if (this.timer) clearInterval(this.timer);
		if (this.coalescing) clearTimeout(this.coalescing);
		this.coalescing = undefined;
		this.invalidateAll();
	}
	getReportedState(channelId: string, expectedRevision?: number): LightGroupReportedState | null {
		if (!this.graph.isValidated()) return null;
		if (expectedRevision !== undefined && this.stateRevisions.get(channelId) !== expectedRevision) return null;
		return this.states.get(channelId) ?? null;
	}

	getReportedModel(channelId: string, expectedRevision?: number): VirtualLightGroupReportedStateModel | null {
		const state = this.getReportedState(channelId, expectedRevision);
		if (!state) return null;
		return Object.assign(new VirtualLightGroupReportedStateModel(), {
			on: state.on,
			all_on: state.allOn,
			mixed: state.mixed,
			total: state.total,
			on_count: state.onCount,
			off_count: state.offCount,
			unknown_count: state.unknownCount,
			members: state.members.map((member) => ({
				source_identity: member.identity,
				on: member.on,
				reasons: [...member.reasons],
			})),
			properties: [...state.properties].map(([category, reported]) => ({
				category,
				...(reported.samples.length
					? {
							sampled_at: new Date(
								Math.min(...reported.samples.map((sample) => sample.sampledAt.getTime())),
							).toISOString(),
							expires_at: new Date(
								Math.min(...reported.samples.map((sample) => sample.sampledAt.getTime())) + LIGHT_GROUP_MAXIMUM_AGE_MS,
							).toISOString(),
						}
					: {}),
				value: reported.value,
				representative_value: reported.representativeValue,
				rounded: reported.rounded,
				provenance: reported.provenance,
				mixed: reported.mixed,
				contributors: [...reported.contributors],
			})),
		});
	}

	/** Only marks the groups that use the changed property or device; they are evaluated after the caller's work. */
	@OnEvent(EventType.CHANNEL_PROPERTY_SAMPLE_ACCEPTED)
	@OnEvent(EventType.CHANNEL_PROPERTY_SAMPLE_INVALIDATED)
	@OnEvent(EventType.CHANNEL_PROPERTY_UPDATED)
	@OnEvent(EventType.CHANNEL_PROPERTY_DELETED)
	@OnEvent(EventType.DEVICE_UPDATED)
	@OnEvent(EventType.DEVICE_CONNECTION_CHANGED)
	changed(payload?: GroupChange): void {
		if (this.disposed) return;
		// Only a sample names its property, and only a connection change its device; the rest is structural.
		const structural = !payload?.propertyId && !payload?.device;
		const id = payload?.propertyId ?? payload?.device?.id ?? payload?.id;
		const affected = id ? this.catalog?.dependents.get(id) : undefined;
		if (affected) for (const group of affected) this.dirty.add(group);
		else if (id && this.catalog && (!structural || this.structures.isCurrent())) return;
		else this.allDirty = true;
		this.schedule();
	}

	/** Reads the structure again and evaluates every group, always from a state not older than this call. */
	refresh(): Promise<void> {
		if (this.disposed) return Promise.resolve();
		this.reload = true;
		this.allDirty = true;
		if (this.running === null) return this.run();
		return (this.queued ??= this.running
			.catch(() => undefined)
			.then(() => {
				this.queued = null;
				return this.run();
			}));
	}

	private schedule(): void {
		if (this.disposed || this.coalescing) return;
		this.coalescing = this.detached.runInAsyncScope(() =>
			setTimeout(() => {
				this.coalescing = undefined;
				void this.run().catch(() => this.invalidateAll());
			}, LIGHT_GROUP_COALESCE_MS),
		);
		this.coalescing.unref?.();
	}

	private run(): Promise<void> {
		if (this.running !== null) return this.running;
		if (this.disposed || (!this.allDirty && this.dirty.size === 0)) return Promise.resolve();
		this.running = this.drain().finally(() => {
			this.running = null;
			// A change that arrived during the run was not part of it.
			if (this.allDirty || this.dirty.size > 0) this.schedule();
		});
		return this.running;
	}

	private async drain(): Promise<void> {
		const selected = this.allDirty ? null : new Set(this.dirty);
		this.allDirty = false;
		this.dirty.clear();
		if (this.reload) this.structures.clear();
		this.reload = false;
		// The lock only keeps structural writers out while the rows are read. Kept rows need no lock.
		if (this.structures.isCurrent()) await this.evaluate(selected, () => this.structures.isCurrent());
		else await this.structure.runShared(() => this.evaluate(selected, () => true));
	}

	/** `isCurrent` tells whether the structure the run started with is still the stored one. */
	private async evaluate(selected: ReadonlySet<string> | null, isCurrent: () => boolean): Promise<void> {
		const catalog = await this.structures.read('groups', () => this.loadCatalog());
		if (this.disposed) return;
		if (catalog !== this.catalog) {
			this.catalog = catalog;
			selected = null;
			this.retireMissing(catalog);
		}
		const online = new Map<string, Promise<boolean>>();
		for (const group of catalog.groups.values()) {
			if (this.disposed) return;
			if (selected === null || selected.has(group.config.groupChannelId))
				await this.evaluateGroup(group, online, isCurrent);
		}
	}

	private async loadCatalog(): Promise<GroupCatalog> {
		const manager = this.dataSource.manager;
		const configs = await manager.find(VirtualLightGroupConfigEntity);
		const channels = configs.map((config) => config.groupChannelId);
		const members = channels.length
			? await manager.find(VirtualLightGroupMemberEntity, { where: { groupChannelId: In(channels) } })
			: [];
		const outputs = channels.length
			? await manager.find(VirtualChannelPropertyEntity, {
					where: { channel: { id: In(channels) } },
					relations: ['channel', 'channel.device'],
				})
			: [];
		const bindings = members.length
			? await manager.find(VirtualLightGroupBindingEntity, {
					where: { memberId: In(members.map((member) => member.id)) },
					relations: ['sourceProperty', 'sourceProperty.channel', 'sourceProperty.channel.device'],
				})
			: [];
		const groups = new Map<string, GroupStructure>();
		const dependents = new Map<string, Set<string>>();
		for (const config of configs) {
			const own = members.filter((member) => member.groupChannelId === config.groupChannelId);
			const ids = new Set(own.map((member) => member.id));
			const group: GroupStructure = {
				config,
				members: own,
				bindings: bindings.filter((binding) => ids.has(binding.memberId)),
				outputs: outputs.filter((output) => (output.channel as ChannelEntity).id === config.groupChannelId),
				coverReasons: new Map(),
			};
			if (config.profile === VirtualLightGroupProfile.COVER)
				for (const member of own)
					group.coverReasons.set(
						member.id,
						(await loadCoverMemberContract(manager, member.id, member.sourceChannelId, group.outputs)).reasons,
					);
			groups.set(config.groupChannelId, group);
			for (const property of [
				...group.outputs,
				...group.bindings.map((binding) => binding.sourceProperty).filter((source) => !!source),
			]) {
				const device = (property.channel as ChannelEntity).device as DeviceEntity;
				for (const id of [property.id, device?.id]) {
					if (!id) continue;
					const groupIds = dependents.get(id) ?? new Set<string>();
					groupIds.add(config.groupChannelId);
					dependents.set(id, groupIds);
				}
			}
		}
		return { groups, dependents };
	}

	/** Releases what belongs to groups and outputs that are no longer configured. */
	private retireMissing(catalog: GroupCatalog): void {
		const active = new Set<string>();
		for (const group of catalog.groups.values())
			for (const output of group.outputs) if (output.isDerived) active.add(output.id);
		for (const [id, lease] of this.leases)
			if (!active.has(id)) {
				this.producers.unregister(lease);
				this.leases.delete(id);
			}
		for (const id of this.states.keys())
			if (!catalog.groups.has(id)) {
				this.states.delete(id);
				this.stateRevisions.delete(id);
				this.published.delete(id);
			}
	}

	/** Connectivity is live state: it is never taken from the kept rows. */
	private async isOnline(device: DeviceEntity): Promise<boolean> {
		if (this.connectivity) return (await this.connectivity.readLatest(device)).online;
		return (await this.devices.findOne(device.id))?.status.online === true;
	}

	private async evaluateGroup(
		group: GroupStructure,
		online: Map<string, Promise<boolean>>,
		isCurrent: () => boolean,
	): Promise<void> {
		const { config, members, bindings, outputs } = group;
		const now = new Date();
		const snapshots: LightGroupReportedMember[] = [];
		for (const member of members) {
			const samples = new Map<PropertyCategory, QualifiedPropertySample>();
			const reasons = new Set<string>();
			if (!member.sourceChannelId) reasons.add('missing_channel');
			const coverReasons = group.coverReasons.get(member.id) ?? [];
			for (const reason of coverReasons) reasons.add(reason);

			for (const binding of bindings.filter((binding) => binding.memberId === member.id)) {
				if (coverReasons.length) {
					reasons.add('cover_type_incompatible');
					continue;
				}
				if (config.profile === VirtualLightGroupProfile.COVER && binding.quantity === String(PropertyCategory.TYPE))
					continue;
				const property = binding.sourceProperty;
				if (!member.sourceChannelId || !property) {
					reasons.add('missing_property');
					continue;
				}
				if (this.graph.isQuarantined(property.id)) {
					reasons.add('graph_quarantined');
					continue;
				}
				const channel = property.channel as ChannelEntity;
				const output = outputs.find((candidate) => candidate.id === binding.outputPropertyId);
				if (
					channel.id !== member.sourceChannelId ||
					channel.category !== GROUP_PROFILES[config.profile].channelCategory ||
					!output ||
					property.category !== output.category ||
					property.dataType !== output.dataType ||
					resolvePropertyUnit(property) !== resolvePropertyUnit(output) ||
					!groupSourceSupports(property, groupField(config.profile, output.category)) ||
					!groupBooleanContractIsSupported(config.profile, property) ||
					!groupBooleanContractIsSupported(config.profile, output) ||
					groupField(config.profile, output.category)?.access === 'wo' ||
					!typedGroupSourceMatchesOutput(config.profile, groupField(config.profile, output.category), property, output)
				) {
					reasons.add('metadata_incompatible');
					continue;
				}
				const device = channel.device as DeviceEntity;
				if (
					config.profile !== VirtualLightGroupProfile.LIGHT &&
					device &&
					(device.type === 'virtual' || device.category !== GROUP_PROFILES[config.profile].deviceCategory)
				) {
					reasons.add('metadata_incompatible');
					continue;
				}
				if (!device?.enabled) {
					reasons.add(device ? 'disabled' : 'missing_device');
					continue;
				}
				if (!online.has(device.id)) online.set(device.id, this.isOnline(device));
				if (!(await online.get(device.id))) {
					reasons.add('offline');
					continue;
				}
				const sample = this.values.readQualifiedSample(property, LIGHT_GROUP_MAXIMUM_AGE_MS, now);
				if (
					sample &&
					(config.profile !== VirtualLightGroupProfile.COVER ||
						property.category !== PropertyCategory.STATUS ||
						sample.semanticOrigin === 'native_cover_status') &&
					validatePropertyCommandValue(property, sample.value).valid &&
					(![VirtualLightGroupProfile.FAN, VirtualLightGroupProfile.COVER].includes(config.profile) ||
						validatePropertyCommandValue(output, sample.value).valid)
				)
					samples.set(property.category, sample);
				else reasons.add('no_fresh_provider_feedback');
			}
			snapshots.push({ identity: member.sourceChannelIdentity, samples, reasons: [...reasons] });
		}
		if (this.disposed || this.catalog?.groups.get(config.groupChannelId) !== group) return;
		// The structure changed during the reads above: nothing of the old one is published, the next run reads the new.
		if (!isCurrent()) {
			this.allDirty = true;
			return;
		}
		const evidence = this.evidence(outputs, snapshots);
		if (this.isPublished(group, evidence)) return;
		const state = this.report(group, snapshots);
		this.published.delete(config.groupChannelId);
		const versions = new Map<string, number | null>();
		let isComplete = true;
		for (const output of outputs.filter((property) => property.isDerived)) {
			if (!isCurrent()) {
				this.allDirty = true;
				return;
			}
			if (!(await this.publishOutput(group, output, state, isCurrent))) {
				isComplete = false;
				continue;
			}
			const lease = this.leases.get(output.id);
			versions.set(output.id, lease ? this.producers.version(lease) : null);
			if (this.disposed) return;
		}
		// Nobody hears about a state the structure changed under; the next run publishes the new one.
		if (!isCurrent()) {
			this.published.delete(config.groupChannelId);
			this.allDirty = true;
			return;
		}
		// The timer tries again. Until every output carries the new state, readers keep the previous one.
		if (!isComplete) return;
		// Only now: until then readers would see a state whose outputs are not published, or whose structure is gone.
		this.states.set(config.groupChannelId, state);
		this.stateRevisions.set(config.groupChannelId, config.revision);
		this.published.set(config.groupChannelId, { group, evidence, versions });
		this.events.emit(LIGHT_GROUP_REPORTED_STATE_CHANGED, {
			groupChannelId: config.groupChannelId,
			revision: config.revision,
			state: this.getReportedModel(config.groupChannelId),
		});
	}

	/** Everything outside the structure that decides a group's reported state and its publication. */
	private evidence(
		outputs: readonly VirtualChannelPropertyEntity[],
		snapshots: readonly LightGroupReportedMember[],
	): string {
		return JSON.stringify([
			this.graph.isValidated(),
			outputs.filter((output) => this.graph.isQuarantined(output.id)).map((output) => output.id),
			snapshots.map((member) => [
				member.identity,
				member.reasons,
				[...member.samples].map(([category, sample]) => [
					category,
					sample.value,
					sample.sampledAt.getTime(),
					sample.quality,
				]),
			]),
		]);
	}

	/** Whether the outputs still carry exactly the publication this evidence would lead to again. */
	private isPublished(group: GroupStructure, evidence: string): boolean {
		const published = this.published.get(group.config.groupChannelId);
		return (
			published?.group === group &&
			published.evidence === evidence &&
			group.outputs
				.filter((output) => output.isDerived)
				.every((output) => {
					const lease = this.leases.get(output.id);
					return (
						!!lease &&
						this.producers.isAvailable(lease) &&
						published.versions.has(output.id) &&
						published.versions.get(output.id) === this.producers.version(lease)
					);
				})
		);
	}

	private report(group: GroupStructure, snapshots: LightGroupReportedMember[]): LightGroupReportedState {
		const { config, members, bindings } = group;
		const state = reportGroup(config.profile, snapshots);
		if (config.profile !== VirtualLightGroupProfile.COVER) return state;
		const declared = members.map((member) => {
			const binding = bindings.find(
				(binding) => binding.memberId === member.id && binding.quantity === String(PropertyCategory.TYPE),
			);
			const snapshot = snapshots.find((snapshot) => snapshot.identity === member.sourceChannelIdentity);
			return {
				identity: member.sourceChannelIdentity,
				value: snapshot?.reasons.some(
					(reason: string) => reason.startsWith('cover_contract') || reason === 'missing_channel',
				)
					? null
					: (binding?.sourceProperty?.format?.[0] ?? null),
			};
		});
		const mixed = new Set(declared.filter((item) => item.value !== null).map((item) => item.value)).size > 1;
		state.properties.set(PropertyCategory.TYPE, {
			value: !mixed && declared.length > 0 && declared.every((item) => item.value !== null) ? declared[0].value : null,
			mixed,
			samples: [],
			contributors: declared.filter((item) => item.value !== null).map((item) => item.identity),
			provenance: 'configured',
		});
		return state;
	}

	/** Returns whether the output now carries this state; a refused publication is tried again by the timer. */
	private async publishOutput(
		{ config, members }: GroupStructure,
		output: VirtualChannelPropertyEntity,
		state: LightGroupReportedState,
		isCurrent: () => boolean,
	): Promise<boolean> {
		let lease = this.leases.get(output.id);
		if (!lease || lease.revision !== config.revision || !this.producers.isAvailable(lease)) {
			const originalSlot = this.producers.captureRuntimeSlot(output.id, lease);
			lease = this.producers.registerRuntime(output, config.revision, originalSlot, {
				isCurrent: this.graph.capturePublishGuard(),
				reason: 'graph_validation_pending',
			});
			if (!lease) return false;
			this.leases.set(output.id, lease);
		}
		const reported = state.properties.get(output.category);
		if (
			!this.graph.isValidated() ||
			this.graph.isQuarantined(output.id) ||
			!(output.channel as ChannelEntity).device ||
			!((output.channel as ChannelEntity).device as DeviceEntity).enabled ||
			!reported ||
			reported.value === null ||
			!reported.samples.length
		)
			return this.producers.invalidate(lease, [
				this.graph.isQuarantined(output.id)
					? 'graph_quarantined'
					: reported?.provenance === 'configured'
						? 'configured_metadata_no_physical_sample'
						: 'member_evidence_unavailable',
			]);
		const sampledAt = new Date(Math.min(...reported.samples.map((sample) => sample.sampledAt.getTime())));
		let representative = reported.value;
		if (typeof representative === 'number' && config.profile === VirtualLightGroupProfile.LIGHT) {
			const step = output.step ?? (output.dataType === DataTypeType.FLOAT ? null : 1);
			if (step) {
				const lower = typeof output.format?.[0] === 'number' ? output.format[0] : 0;
				representative = lower + Math.round((representative - lower) / step) * step;
			}
		}
		reported.representativeValue = representative;
		reported.rounded = representative !== reported.value;
		// No later attempt can publish it, so the output is settled as unavailable.
		if (!validatePropertyCommandValue({ ...output, step: null }, representative).valid)
			return this.producers.invalidate(lease, ['invalid_value']);
		const unavailable = [VirtualLightGroupProfile.FAN, VirtualLightGroupProfile.COVER].includes(config.profile)
			? reported.samples.length < members.length
			: state.unknownCount > 0;
		const result = await this.values.publishDerived(output, lease, representative, {
			quality: unavailable || reported.mixed ? 'degraded' : 'good',
			reasons: [...(unavailable ? ['members_unavailable'] : []), ...(reported.mixed ? ['mixed'] : [])],
			sampledAt,
			evaluatedAt: new Date(),
			expiresAt: new Date(sampledAt.getTime() + LIGHT_GROUP_MAXIMUM_AGE_MS),
			isCurrent,
		});
		return result.accepted === true;
	}

	private invalidateAll(): void {
		this.states.clear();
		this.stateRevisions.clear();
		this.published.clear();
		for (const lease of this.leases.values()) this.producers.invalidate(lease, ['runtime_unavailable']);
	}
}
