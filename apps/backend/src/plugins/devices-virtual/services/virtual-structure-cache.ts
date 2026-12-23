import { DataSource } from 'typeorm';

import { ConfigService as NestConfigService } from '@nestjs/config';

import { hasCurrentSqliteConnectionLease } from '../../../common/database/sqlite-data-source';
import { getEnvValue } from '../../../common/utils/config.utils';
import { PropertyMetadataService } from '../../../modules/devices/services/property-metadata.service';

import { VirtualDependencyGraphService } from './virtual-dependency-graph.service';

/** A raw SQL write that reached neither the metadata catalog nor the graph is seen after this time at the latest. */
export const VIRTUAL_STRUCTURE_RELOAD_MS = 60_000;

/**
 * Structural rows (configurations, inputs, bound properties) a virtual runtime read, kept in memory for as long as
 * the structure they came from is the current one.
 *
 * Two in-process signals cover every regular write: the metadata catalog moves its generation with each device,
 * channel or property mutation, and a write of a virtual configuration goes through the graph, whose publish guard
 * expires with it. Without the metadata catalog, while the graph is not validated, or when other processes may write
 * the database (`FB_PROPERTY_VALUE_LOCKS_ENABLED`), nothing is kept.
 */
export class VirtualStructureCache {
	private readonly entries = new Map<string, unknown>();
	private guard: (() => boolean) | null = null;
	private clearances = 0;
	private readonly metadata?: PropertyMetadataService;

	constructor(
		private readonly dataSource: DataSource,
		private readonly graph: VirtualDependencyGraphService,
		configService: NestConfigService,
		metadata?: PropertyMetadataService,
	) {
		if (!getEnvValue<boolean>(configService, 'FB_PROPERTY_VALUE_LOCKS_ENABLED', false)) this.metadata = metadata;
	}

	/** Whether what was read before still describes the stored structure. */
	isCurrent(): boolean {
		if (this.guard?.()) return true;
		this.drop();
		return false;
	}

	/**
	 * Call right after the first read of an evaluation. The returned function tells whether everything read since then
	 * comes from the same stored structure; a reload in between makes it false for good.
	 */
	pin(): () => boolean {
		const { guard } = this;
		return () => guard !== null && this.isCurrent() && this.guard === guard;
	}

	/**
	 * Like `pin`, for publishing what was computed from the rows read since then. Always true where no signal tells about
	 * a change of the structure. A refused publication is computed again by the next tick of the runtime.
	 */
	pinPublication(): () => boolean {
		if (!this.metadata || hasCurrentSqliteConnectionLease(this.dataSource)) return () => true;
		return this.pin();
	}

	/** Everything is read again, also what is just being read: its rows may be older than the reason for this call. */
	clear(): void {
		this.clearances++;
		this.drop();
	}

	/** The kept result for the key, or a fresh one. A result the structure changed under is returned but not kept. */
	async read<T>(key: string, load: () => Promise<T>): Promise<T> {
		// Inside somebody's transaction the rows may still be rolled back: read them, but share nothing.
		if (!this.metadata || hasCurrentSqliteConnectionLease(this.dataSource)) return load();
		if (this.isCurrent() && this.entries.has(key)) return this.entries.get(key) as T;
		const guard = this.guard ?? this.capture();
		const { clearances } = this;
		const value = await load();
		if (guard?.() && this.clearances === clearances) {
			if (!this.isCurrent()) this.guard = guard;
			this.entries.set(key, value);
		} else if (this.guard !== guard) {
			// Another read has kept rows of a newer structure meanwhile. The caller must not pin that one for older rows.
			this.drop();
		}
		return value;
	}

	private drop(): void {
		this.guard = null;
		this.entries.clear();
	}

	private capture(): (() => boolean) | null {
		const published = this.graph.capturePublishGuard();
		if (!published()) return null;
		const generation = this.metadata.getGeneration();
		const capturedAt = Date.now();
		return () =>
			this.metadata.getGeneration() === generation &&
			published() &&
			Date.now() >= capturedAt &&
			Date.now() < capturedAt + VIRTUAL_STRUCTURE_RELOAD_MS;
	}
}
