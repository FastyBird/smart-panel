import { validate } from 'class-validator';
import isUndefined from 'lodash.isundefined';
import omitBy from 'lodash.omitby';
import { randomInt } from 'node:crypto';
import { EntityManager, In, DataSource as OrmDataSource, Repository } from 'typeorm';

import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectRepository } from '@nestjs/typeorm';

import { createExtensionLogger } from '../../../common/logger';
import { toInstance } from '../../../common/utils/transform.utils';
import { DisplaysService } from '../../displays/services/displays.service';
import { DASHBOARD_MODULE_NAME, EventType } from '../dashboard.constants';
import {
	DashboardAlreadyExistsException,
	DashboardException,
	DashboardNotFoundException,
	DashboardRevisionConflictException,
	DashboardValidationException,
} from '../dashboard.exceptions';
import { CreateDataSourceDto } from '../dto/create-data-source.dto';
import { CreatePageDto } from '../dto/create-page.dto';
import { ReorderPagesItemDto } from '../dto/reorder-pages.dto';
import { UpdatePageDto } from '../dto/update-page.dto';
import { DataSourceEntity, PageEntity } from '../entities/dashboard.entity';

import { DataSourcesTypeMapperService } from './data-source-type-mapper.service';
import { DataSourcesService } from './data-sources.service';
import { PageCreateBuilderRegistryService } from './page-create-builder-registry.service';
import { PageRelationsLoaderRegistryService } from './page-relations-loader-registry.service';
import { PagesTypeMapperService } from './pages-type-mapper.service';

// How long after a failed load of a saved page's relations the page is read again to announce it: 1 s, doubling up to
// 30 s. After LATE_ANNOUNCEMENT_ATTEMPTS tries it is reported as an error and tried every 5 minutes: clients learn of the
// saved page only from this announcement, so it is never given up
const LATE_ANNOUNCEMENT_DELAY_MS = 1_000;
const LATE_ANNOUNCEMENT_MAX_DELAY_MS = 30_000;
const LATE_ANNOUNCEMENT_ATTEMPTS = 10;
const LATE_ANNOUNCEMENT_SLOW_DELAY_MS = 5 * 60_000;

// How many times the relations of a page are loaded for one announcement while its children keep changing
const ANNOUNCEMENT_LOADS = 3;

// The gap between the first revisions of pages created one millisecond apart (see firstRevision)
const REVISIONS_PER_MS = 1024;

// The parts of a tile, data source or card event that tell which parent it belongs to: a card names its page
interface ChildPayload {
	id: string;
	parentType?: string;
	parentId?: string;
	page?: { id: string } | string | null;
}

@Injectable()
export class PagesService implements OnModuleInit, OnModuleDestroy {
	private readonly logger = createExtensionLogger(DASHBOARD_MODULE_NAME, 'PagesService');

	// The tail of the page announcements, which run one after another in the order they were queued (see announce)
	private announcements: Promise<void> = Promise.resolve();

	// The saved pages whose relations could not be loaded, each waiting to be read again and announced (see emitSaved)
	private readonly lateAnnouncements = new Map<
		string,
		{ event: EventType.PAGE_CREATED | EventType.PAGE_UPDATED; timer: NodeJS.Timeout }
	>();

	// The revision each page was last announced with, until its removal (see emitSaved)
	private readonly announcedRevisions = new Map<string, number>();

	// Counts the child events (tiles, data sources, cards): relations loaded before the last one may be out of date
	private childChanges = 0;

	// The saved pages whose creation is not announced yet, and the child events emitted meanwhile: the panel drops a child
	// whose page it does not know, so they are sent again once the page is announced (see replayChildren)
	private readonly unannouncedCreations = new Set<string>();

	private readonly heldChildren = new Map<string, { event: string; payload: ChildPayload }>();

	private replaying = false;

	private listening = false;

	private destroyed = false;

	constructor(
		@InjectRepository(PageEntity)
		private readonly repository: Repository<PageEntity>,
		private readonly dataSourceService: DataSourcesService,
		private readonly pagesMapperService: PagesTypeMapperService,
		private readonly dataSourcesMapperService: DataSourcesTypeMapperService,
		private readonly relationsRegistryService: PageRelationsLoaderRegistryService,
		private readonly nestedCreateBuilders: PageCreateBuilderRegistryService,
		private readonly displaysService: DisplaysService,
		private readonly dataSource: OrmDataSource,
		private readonly eventEmitter: EventEmitter2,
	) {}

	onModuleInit(): void {
		this.eventEmitter.onAny(this.onBusEvent);

		this.listening = true;
	}

	onModuleDestroy(): void {
		this.destroyed = true;

		if (this.listening) {
			this.eventEmitter.offAny(this.onBusEvent);
		}

		for (const { timer } of this.lateAnnouncements.values()) {
			clearTimeout(timer);
		}

		this.lateAnnouncements.clear();
	}

	async getCount<TPage extends PageEntity>(type?: string): Promise<number> {
		const mapping = type ? this.pagesMapperService.getMapping<TPage, any, any>(type) : null;

		const repository = mapping ? this.dataSource.getRepository(mapping.class) : this.repository;

		this.logger.debug('Fetching all pages count');

		const pages = await repository.count();

		this.logger.debug(`Found that in system is ${pages} pages`);

		return pages;
	}

	async findAll<TPage extends PageEntity>(type?: string): Promise<TPage[]> {
		const mapping = type ? this.pagesMapperService.getMapping<TPage, any, any>(type) : null;

		const repository = mapping ? this.dataSource.getRepository(mapping.class) : this.repository;

		this.logger.debug('Fetching all pages');

		const pages = await repository.find({
			relations: ['displays'],
		});

		this.logger.debug(`Found ${pages.length} pages`);

		for (const page of pages) {
			await this.loadRelations(page);
		}

		return pages as TPage[];
	}

	async findOne<TPage extends PageEntity>(id: string, type?: string): Promise<TPage | null> {
		const mapping = type ? this.pagesMapperService.getMapping<TPage, any, any>(type) : null;

		const repository = mapping ? this.dataSource.getRepository(mapping.class) : this.repository;

		this.logger.debug(`Fetching page with id=${id}`);

		const page = (await repository
			.createQueryBuilder('page')
			.leftJoinAndSelect('page.displays', 'displays')
			.where('page.id = :id', { id })
			.getOne()) as TPage | null;

		if (!page) {
			this.logger.debug(`Page with id=${id} not found`);

			return null;
		}

		this.logger.debug(`Successfully fetched page with id=${id}`);

		await this.loadRelations(page);

		return page;
	}

	async create<TPage extends PageEntity, TCreateDTO extends CreatePageDto>(createDto: CreatePageDto): Promise<TPage> {
		this.logger.debug('Creating new page');

		const { type } = createDto;

		if (!type) {
			this.logger.error('Validation failed: Missing required "type" property in data.');

			throw new DashboardException('The "type" property is required in the data.');
		}

		const mapping = this.pagesMapperService.getMapping<TPage, TCreateDTO, any>(type);

		const dtoInstance = await this.validateDto<TCreateDTO>(mapping.createDto, createDto);

		// Handle display assignments: validate all display IDs exist
		if (dtoInstance.displays && dtoInstance.displays.length > 0) {
			const displays = await Promise.all(
				dtoInstance.displays.map((displayId) => this.displaysService.findOne(displayId)),
			);

			const invalidDisplays = displays
				.map((display, index) => (display === null ? dtoInstance.displays[index] : null))
				.filter((id): id is string => id !== null);

			if (invalidDisplays.length > 0) {
				this.logger.error(`[VALIDATION FAILED] Page displays with ids ${invalidDisplays.join(', ')} are not found`);

				throw new DashboardValidationException('One or more provided page display identifiers are invalid.');
			}
		}

		const repository: Repository<TPage> = this.dataSource.getRepository(mapping.class);

		const page = toInstance(mapping.class, dtoInstance);

		// Set displays relation: empty array or null means visible to all displays
		if (dtoInstance.displays !== undefined && dtoInstance.displays !== null) {
			if (dtoInstance.displays.length === 0) {
				page.displays = [];
			} else {
				const displayEntities = await Promise.all(
					dtoInstance.displays.map((displayId) => this.displaysService.getOneOrThrow(displayId)),
				);
				page.displays = displayEntities;
			}
		} else {
			// If not provided or null, default to empty array (visible to all)
			page.displays = [];
		}

		for (const builder of this.nestedCreateBuilders.getBuilders()) {
			if (builder.supports(dtoInstance)) {
				await builder.build(dtoInstance, page);
			}
		}

		page['dataSource'] = (dtoInstance.data_source || []).map((createDataSourceDto: CreateDataSourceDto) => {
			const dataSourceMapping = this.dataSourcesMapperService.getMapping(createDataSourceDto.type);

			const dataSourceRepository: Repository<DataSourceEntity> = this.dataSource.getRepository(dataSourceMapping.class);

			return dataSourceRepository.create(
				toInstance(dataSourceMapping.class, { ...createDataSourceDto, parentType: 'page', parentId: page.id }),
			);
		});

		const created = repository.create(page);

		if (dtoInstance.id) {
			created.revision = this.firstRevision();
		}

		// The page is saved and read back in one transaction, which owns the SQLite connection until it settles, so the
		// page returned and announced is the one written. A read after the commit could miss a page a concurrent request
		// removed meanwhile and answer 404 for a page that was created, and announce nothing for it.
		const savedPage = await this.dataSource.transaction(async (manager): Promise<TPage> => {
			const transactionRepository = manager.getRepository(mapping.class);

			// Saving an entity with the identifier of a stored page would overwrite that page
			if (dtoInstance.id && (await manager.existsBy(PageEntity, { id: dtoInstance.id }))) {
				this.logger.warn(`[CREATE] Page with id=${dtoInstance.id} already exists`);

				throw new DashboardAlreadyExistsException('A page with this identifier already exists.');
			}

			await transactionRepository.save(created);

			const saved = await transactionRepository
				.createQueryBuilder('page')
				.leftJoinAndSelect('page.displays', 'displays')
				.where('page.id = :id', { id: created.id })
				.getOne();

			return saved ?? created;
		});

		// From here on another request can add children to the page
		this.unannouncedCreations.add(savedPage.id);

		// The relations are loaded once committed: their loaders run many queries, and the transaction would hold the only
		// SQLite connection for all of them. A page removed meanwhile loads none, and its creation is still announced
		// before its removal.
		await this.announce(
			() => this.loadCommittedRelations(savedPage, created),
			(complete, current) => this.emitSaved(EventType.PAGE_CREATED, savedPage, complete && current),
		);

		this.logger.debug(`Successfully created page with id=${savedPage.id}`);

		return savedPage;
	}

	/**
	 * Updates a page. With `expectedRevision` the update is refused with DashboardRevisionConflictException when the
	 * stored page holds another revision, and nothing is changed. A change of the page increments its revision; the
	 * revision is moved by one conditional UPDATE inside the same transaction as the rest of the write, so of two
	 * concurrent updates based on the same revision exactly one succeeds.
	 */
	async update<TPage extends PageEntity, TUpdateDTO extends UpdatePageDto>(
		id: string,
		updateDto: UpdatePageDto,
		options: { expectedRevision?: number } = {},
	): Promise<TPage> {
		this.logger.debug(`Updating page with id=${id}`);

		if (options.expectedRevision !== undefined) {
			await this.checkRevision(id, options.expectedRevision);
		}

		const page = await this.getOneOrThrow<TPage>(id);

		const mapping = this.pagesMapperService.getMapping<TPage, any, TUpdateDTO>(page.type);

		const dtoInstance = await this.validateDto<TUpdateDTO>(mapping.updateDto, updateDto);

		// The displays the page gets, or undefined to keep the ones it has
		let nextDisplays: PageEntity['displays'] | undefined;

		// Handle display assignments if provided
		if (dtoInstance.displays !== undefined && dtoInstance.displays !== null) {
			if (dtoInstance.displays.length > 0) {
				// Validate all display IDs exist
				const displays = await Promise.all(
					dtoInstance.displays.map((displayId) => this.displaysService.findOne(displayId)),
				);

				const invalidDisplays = displays
					.map((display, index) => (display === null ? dtoInstance.displays[index] : null))
					.filter((id): id is string => id !== null);

				if (invalidDisplays.length > 0) {
					this.logger.error(`[VALIDATION FAILED] Page displays with ids ${invalidDisplays.join(', ')} are not found`);

					throw new DashboardValidationException('One or more provided page display identifiers are invalid.');
				}

				// Set the displays relation
				nextDisplays = await Promise.all(
					dtoInstance.displays.map((displayId) => this.displaysService.getOneOrThrow(displayId)),
				);
			} else {
				// Empty array means visible to all displays
				nextDisplays = [];
			}
		} else if (dtoInstance.displays !== undefined) {
			nextDisplays = [];
		}
		// If displays is not provided in DTO or is null, keep existing assignments

		// Remove displays from the DTO before assigning other fields (we handle it separately above)
		// eslint-disable-next-line @typescript-eslint/no-unused-vars
		const { displays: _displays, ...dtoWithoutDisplays } = dtoInstance;
		const dtoInstanceWithoutDisplays = omitBy(toInstance(mapping.class, dtoWithoutDisplays), isUndefined);
		// Explicitly exclude displays from being overwritten if not provided in DTO
		delete dtoInstanceWithoutDisplays.displays;
		// The revision is not the client's to set: the entity's initializer would give it 1 here
		delete dtoInstanceWithoutDisplays.revision;

		// Get the fields to update from DTO (excluding undefined values)
		const updateFields = dtoInstanceWithoutDisplays as Record<string, unknown>;

		// The page is read again inside the transaction and only the requested fields are applied to it: the page read
		// above may predate a concurrent change (a reorder, another edit), and writing it back whole would undo that
		// change. The transaction owns the SQLite connection until it settles, so the row read here is the row written.
		// The page returned and announced is read inside the transaction too: a read after the commit could miss a page
		// removed meanwhile and answer 404 for an update that was saved.
		const { changed: entityFieldsChanged, page: updatedPage } = await this.dataSource.transaction(
			async (manager): Promise<{ changed: boolean; page: TPage }> => {
				const repository = manager.getRepository(mapping.class);

				const current = await repository
					.createQueryBuilder('page')
					.leftJoinAndSelect('page.displays', 'displays')
					.where('page.id = :id', { id: page.id })
					.getOne();

				if (!current) {
					throw new DashboardNotFoundException('Requested page does not exist');
				}

				if (options.expectedRevision !== undefined && current.revision !== options.expectedRevision) {
					throw this.createRevisionConflict(current.id, options.expectedRevision);
				}

				const changed = this.displaysChange(current, dtoInstance.displays) || this.fieldsChange(current, updateFields);

				// Nothing to write: the stored page, its revision included, stays exactly as it is
				if (!changed) {
					return { changed: false, page: current };
				}

				Object.assign(current, updateFields);

				if (nextDisplays !== undefined) {
					current.displays = nextDisplays;
				}

				// The conditional update writes the new time, and the page saved next carries the same one: saving the time
				// read above would write it back over the new one
				const updatedAt = new Date();

				current.revision = await this.bumpRevision(manager, current.id, current.revision, { updatedAt });
				current.updatedAt = updatedAt;

				await repository.save(current);

				// The page as the transaction wrote it, read before the commit so no later change or removal affects it
				const saved = await repository
					.createQueryBuilder('page')
					.leftJoinAndSelect('page.displays', 'displays')
					.where('page.id = :id', { id: current.id })
					.getOne();

				return { changed: true, page: saved ?? current };
			},
		);

		await this.announce(
			() => this.loadCommittedRelations(updatedPage, page),
			(complete, current) => {
				if (entityFieldsChanged) {
					this.emitSaved(EventType.PAGE_UPDATED, updatedPage, complete && current);
				}
			},
		);

		this.logger.debug(`Successfully updated page with id=${updatedPage.id}`);

		return updatedPage;
	}

	/**
	 * Throws DashboardRevisionConflictException when the stored page holds another revision. Only the page row is read, so
	 * a stale write is refused as such also when the page's relations cannot be loaded; a missing page passes. The write
	 * itself checks the revision again in its transaction.
	 */
	async checkRevision(id: string, revision: number): Promise<void> {
		const page = await this.repository.findOne({ where: { id } });

		if (page && page.revision !== revision) {
			throw this.createRevisionConflict(id, revision);
		}
	}

	/**
	 * Gives several pages a new order in one transaction: either every page is saved or none is. Each item carries the
	 * revision the new order is based on; a page holding another revision refuses the whole reorder with
	 * DashboardRevisionConflictException, and a page that does not exist with DashboardNotFoundException. A page whose
	 * order does not change keeps its revision, but its revision is still checked. Returns the pages in the order of the
	 * items.
	 */
	async reorder(items: ReorderPagesItemDto[]): Promise<PageEntity[]> {
		this.logger.debug(`Reordering ${items.length} pages`);

		const changed: string[] = [];

		// The pages with their relations from before the write, for when the relations cannot be loaded after it. A failure
		// here refuses the reorder while nothing is saved yet
		const previousById = new Map<string, PageEntity>();

		const previousPages = await this.dataSource.manager.find(PageEntity, {
			where: { id: In(items.map((item) => item.id)) },
		});

		// Refused before the relations are loaded, so a missing or changed page is reported as such also when they cannot be
		this.checkReorder(items, new Map(previousPages.map((page) => [page.id, page])));

		for (const page of previousPages) {
			await this.loadRelations(page);

			previousById.set(page.id, page);
		}

		// The pages as the transaction leaves them. They are kept from the transaction's own read and writes, so the answer
		// and the announcements do not depend on a read after the commit, which a concurrent removal could fail
		const storedById = new Map<string, PageEntity>();

		await this.dataSource.transaction(async (manager) => {
			// Every listed page is read and checked before any is written, and the transaction owns the SQLite connection
			// until it settles: no other write can change a checked page, one left unchanged included, before the commit
			const stored = await manager.find(PageEntity, {
				where: { id: In(items.map((item) => item.id)) },
				relations: ['displays'],
			});

			for (const page of stored) {
				storedById.set(page.id, page);
			}

			// Pages are handled in a stable id order, whatever order the request lists them in
			const sorted = [...items].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

			this.checkReorder(sorted, storedById);

			for (const item of sorted) {
				if (storedById.get(item.id).order === item.order) {
					continue;
				}

				const page = storedById.get(item.id);
				const updatedAt = new Date();

				page.revision = await this.bumpRevision(manager, item.id, item.revision, { order: item.order, updatedAt });
				page.order = item.order;
				page.updatedAt = updatedAt;

				changed.push(item.id);
			}
		});

		const pages = items.map((item) => storedById.get(item.id));

		await this.announce(
			async () => {
				const complete = new Set<string>();

				// After one failure the rest take their earlier relations at once: each further try could wait for the
				// connection until it times out, and hold up every announcement queued behind this one
				let available = true;

				for (const page of pages) {
					const previous = previousById.get(page.id);

					if (available) {
						available = await this.loadCommittedRelations(page, previous);
					} else {
						this.keepRelations(page, previous);
					}

					if (available) {
						complete.add(page.id);
					}
				}

				return complete;
			},
			(complete, current) => {
				for (const page of pages) {
					if (changed.includes(page.id)) {
						this.emitSaved(EventType.PAGE_UPDATED, page, current && complete.has(page.id));
					}
				}
			},
		);

		this.logger.debug(`Successfully reordered pages changed=${changed.length}`);

		return pages;
	}

	async remove(id: string): Promise<void> {
		this.logger.debug(`Removing page with id=${id}`);

		const fullPage = await this.getOneOrThrow<PageEntity>(id);

		await this.dataSource.transaction(async (manager) => {
			const page = await manager.findOneOrFail<PageEntity>(PageEntity, { where: { id } });

			const dataSources = await manager.find<DataSourceEntity>(DataSourceEntity, {
				where: { parentType: 'page', parentId: page.id },
			});

			for (const dataSource of dataSources) {
				await this.dataSourceService.remove(dataSource.id, manager);
			}

			await manager.remove(page);
		});

		this.logger.log(`Successfully removed page with id=${id}`);

		// Announced once committed, in turn with the announcements of the writes committed before it
		await this.announce(
			() => Promise.resolve(fullPage),
			(removed) => {
				this.settleLate(id);
				this.announcedRevisions.delete(id);
				this.forgetCreation(id);

				this.eventEmitter.emit(EventType.PAGE_DELETED, removed);
			},
		);
	}

	async getOneOrThrow<TPage extends PageEntity>(id: string): Promise<TPage> {
		const page = await this.findOne<TPage>(id);

		if (!page) {
			this.logger.error(`[ERROR] Page with id=${id} not found`);

			throw new DashboardNotFoundException('Requested page does not exist');
		}

		return page;
	}

	// Whether the requested displays differ from the ones the page has: an array is compared by its ids, null clears them
	private displaysChange(current: PageEntity, displays: string[] | null | undefined): boolean {
		const currentIds = current.displays?.map((display) => display.id) ?? [];

		if (Array.isArray(displays)) {
			// Copy before sorting so the DTO is not mutated
			return JSON.stringify([...currentIds].sort()) !== JSON.stringify([...displays].sort());
		}

		return displays === null && currentIds.length > 0;
	}

	// Whether any requested field differs from the value the page holds
	private fieldsChange(current: PageEntity, updateFields: Record<string, unknown>): boolean {
		return Object.keys(updateFields).some((key) => {
			const newValue = updateFields[key];
			const stored = current as unknown as Record<string, unknown>;
			// A relation of a plugin's page is not read with it; its identifier is, under `<relation>Id`
			const existingValue = stored[key] === undefined ? stored[`${key}Id`] : stored[key];

			// Deep comparison for arrays and plain objects
			if (
				typeof newValue === 'object' &&
				typeof existingValue === 'object' &&
				newValue !== null &&
				existingValue !== null
			) {
				return JSON.stringify(newValue) !== JSON.stringify(existingValue);
			}

			// Handle null/undefined comparison
			if (newValue === null && existingValue === null) {
				return false;
			}

			if (newValue === null || existingValue === null) {
				return true;
			}

			// Simple value comparison
			return newValue !== existingValue;
		});
	}

	/**
	 * Prepares and emits a page announcement in the order of the writes. A saved page is announced only once its
	 * relations are loaded, which takes several awaits after the commit, and another request's write can commit and be
	 * announced meanwhile: a removal announced before an update of the same page it followed would let clients bring the
	 * removed page back. Every write queues its announcement right after its transaction resolves, with no await in
	 * between, and the transactions run one at a time on the SQLite connection, so the queue holds the commit order; each
	 * announcement waits for the ones queued before it. A failed preparation emits nothing, rejects the write's own
	 * promise and does not hold up the announcements after it.
	 *
	 * A child of a page (a tile, a data source, a card) is written and announced outside this queue. When one is announced
	 * while `prepare` runs, the relations it read may predate the child's change, so it runs again. `emit` learns whether
	 * the value is current, and runs with no await after that check: a child announced later reaches clients after it.
	 */
	private announce<T>(prepare: () => Promise<T>, emit: (value: T, current: boolean) => void): Promise<T> {
		const announcement = this.announcements.then(async () => {
			let childChanges = this.childChanges;
			let value = await prepare();

			for (let loads = 1; loads < ANNOUNCEMENT_LOADS && childChanges !== this.childChanges; loads++) {
				childChanges = this.childChanges;
				value = await prepare();
			}

			emit(value, childChanges === this.childChanges);

			return value;
		});

		this.announcements = announcement.then(
			(): void => undefined,
			(): void => undefined,
		);

		return announcement;
	}

	// Throws when a page the reorder lists does not exist or holds another revision than the one listed
	private checkReorder(items: ReorderPagesItemDto[], pages: Map<string, PageEntity>): void {
		if (items.some((item) => !pages.has(item.id))) {
			this.logger.warn('[REORDER] One or more pages to reorder were not found');

			throw new DashboardNotFoundException('One or more pages to reorder do not exist');
		}

		const stale = items.find((item) => pages.get(item.id).revision !== item.revision);

		if (stale) {
			throw this.createRevisionConflict(stale.id, stale.revision);
		}
	}

	/**
	 * Moves the page from `revision` to the next one with one conditional UPDATE, writing `changes` with it. Returns the
	 * new revision, or throws DashboardRevisionConflictException when the page no longer holds `revision`.
	 */
	private async bumpRevision(
		manager: EntityManager,
		id: string,
		revision: number,
		changes: Partial<Pick<PageEntity, 'order' | 'updatedAt'>> = {},
	): Promise<number> {
		const result = await manager.update(
			PageEntity,
			{ id, revision },
			{ updatedAt: new Date(), ...changes, revision: revision + 1 },
		);

		if (!result.affected) {
			throw this.createRevisionConflict(id, revision);
		}

		return revision + 1;
	}

	// The first revision of a page whose identifier the client chose, which may be one of a removed page. Clients can still
	// hold revisions of that page, so this one starts where no change count gets it: the time in milliseconds, with room
	// for REVISIONS_PER_MS changes each. Also a clock set back repeats a revision only by hitting the same millisecond and
	// the same random offset. The number stays a safe integer until the year 2248
	private firstRevision(): number {
		return Date.now() * REVISIONS_PER_MS + randomInt(REVISIONS_PER_MS);
	}

	private createRevisionConflict(id: string, revision: number): DashboardRevisionConflictException {
		this.logger.warn(`[UPDATE] Page with id=${id} is no longer at revision=${revision}`);

		return new DashboardRevisionConflictException(
			'The page was changed by another client since it was loaded. Reload the pages and try again.',
		);
	}

	private async validateDto<T extends object>(DtoClass: new () => T, dto: any): Promise<T> {
		const dtoInstance = toInstance(DtoClass, dto, {
			excludeExtraneousValues: false,
		});

		const errors = await validate(dtoInstance, {
			whitelist: true,
			forbidNonWhitelisted: true,
			stopAtFirstError: false,
		});

		if (errors.length > 0) {
			this.logger.error(`[VALIDATION FAILED] ${JSON.stringify(errors)}`);

			throw new DashboardValidationException('Provided page data are invalid.');
		}

		return dtoInstance;
	}

	/**
	 * Loads the relations of a page whose write is committed. The write must still be answered when they cannot be loaded,
	 * so the page then takes the ones that were not read from `previous`, the same page from before the write. Returns
	 * whether all were loaded; when not, they may be out of date and the page must not be announced with them (see emitSaved).
	 */
	private async loadCommittedRelations(page: PageEntity, previous?: PageEntity): Promise<boolean> {
		let dataSourcesLoaded = false;

		try {
			await this.loadDataSources(page);

			dataSourcesLoaded = true;

			await this.loadPluginRelations(page);

			return true;
		} catch (error) {
			const err = error as Error;

			this.logger.error(
				`Failed to load relations of the saved page with id=${page.id}, answering with the ones from before the write: ${err.message}`,
				err.stack,
			);

			this.keepRelations(page, previous, dataSourcesLoaded);

			return false;
		}
	}

	/**
	 * Announces a saved page, or, when its relations are not complete, has it read again and announced then. A client
	 * replaces its page with the announced one, and tiles and data sources change without a new revision of the page: one
	 * announced with earlier relations would bring back a removed tile or drop a new one.
	 *
	 * A late announcement reads the page as it is by then, so it can be ahead of writes whose announcements are still
	 * queued. The panel takes every announced page without comparing revisions, so an older one is not announced any more.
	 */
	private emitSaved(event: EventType.PAGE_CREATED | EventType.PAGE_UPDATED, page: PageEntity, complete: boolean): void {
		if (page.revision < (this.announcedRevisions.get(page.id) ?? 0)) {
			return;
		}

		const pending = this.settleLate(page.id);

		// A creation not announced yet stays one, whatever change of the page follows it
		const pendingEvent = pending ?? event;

		if (complete) {
			this.emitPage(pendingEvent, page);

			return;
		}

		this.announceLater(page.id, pendingEvent, 0);
	}

	private emitPage(event: EventType.PAGE_CREATED | EventType.PAGE_UPDATED, page: PageEntity): void {
		this.announcedRevisions.set(page.id, page.revision);

		this.eventEmitter.emit(event, page);

		if (this.unannouncedCreations.has(page.id)) {
			this.replayChildren(page.id);
			this.forgetCreation(page.id);
		}
	}

	private readonly onBusEvent = (event: string | string[], payload: unknown): void => {
		if (this.replaying || typeof event !== 'string' || !this.relationsRegistryService.isChildEvent(event)) {
			return;
		}

		this.childChanges++;

		if (this.unannouncedCreations.size === 0) {
			return;
		}

		// `<extension>.<kind>.<action>`. An identifier is unique only among the children of one kind, so the held ones are
		// kept by both, in the same form as a child names its parent
		const [, kindName, action] = event.split('.');
		const kind = kindName.toLowerCase();

		if (action === 'Reset') {
			for (const key of [...this.heldChildren.keys()].filter((held) => held.startsWith(`${kind}:`))) {
				this.heldChildren.delete(key);
			}

			return;
		}

		const child = payload as ChildPayload | null;

		if (!child?.id) {
			return;
		}

		const key = `${kind}:${child.id}`;

		if (action === 'Deleted') {
			this.heldChildren.delete(key);

			return;
		}

		// Only the latest state is sent again, as a creation when the child was created meanwhile
		this.heldChildren.set(key, { event: this.heldChildren.get(key)?.event ?? event, payload: child });
	};

	// Sends the held events of the page's children again, each after its parent's: of the page itself, then of the cards
	// and tiles just sent. Clients take an event of a child they already hold as its current state
	private replayChildren(pageId: string): void {
		const parents = new Set<string>([`page:${pageId}`]);

		this.replaying = true;

		try {
			let found = true;

			while (found) {
				found = false;

				for (const [key, { event, payload }] of this.heldChildren) {
					const parent =
						payload.parentType !== undefined
							? `${payload.parentType}:${payload.parentId}`
							: `page:${typeof payload.page === 'string' ? payload.page : payload.page?.id}`;

					if (parents.has(parent)) {
						this.heldChildren.delete(key);
						parents.add(key);
						found = true;

						this.eventEmitter.emit(event, payload);
					}
				}
			}
		} finally {
			this.replaying = false;
		}
	}

	// The page's creation is announced, or the page is removed: child events are held only while another one is not
	private forgetCreation(id: string): void {
		this.unannouncedCreations.delete(id);

		if (this.unannouncedCreations.size === 0) {
			this.heldChildren.clear();
		}
	}

	// Ends the page's late announcement, also one already reading the page, and returns the event it was to announce
	private settleLate(id: string): EventType.PAGE_CREATED | EventType.PAGE_UPDATED | undefined {
		const pending = this.lateAnnouncements.get(id);

		clearTimeout(pending?.timer);
		this.lateAnnouncements.delete(id);

		return pending?.event;
	}

	private announceLater(id: string, event: EventType.PAGE_CREATED | EventType.PAGE_UPDATED, attempt: number): void {
		if (this.destroyed) {
			return;
		}

		if (attempt === LATE_ANNOUNCEMENT_ATTEMPTS) {
			this.logger.error(
				`The saved page with id=${id} is still not announced: its relations cannot be loaded or keep changing. Trying again every ${LATE_ANNOUNCEMENT_SLOW_DELAY_MS / 60_000} minutes`,
			);
		}

		const timer = setTimeout(
			() => {
				// Another write's announcement may take over before this one's turn in the queue: it then announces the page, or
				// owns the entry and its timer
				const current = (): boolean => this.lateAnnouncements.get(id)?.timer === timer;

				this.announce(
					() => this.findOne(id),
					(page, relationsCurrent) => {
						if (!current()) {
							return;
						}

						if (page && !relationsCurrent) {
							this.announceLater(id, event, attempt + 1);

							return;
						}

						this.lateAnnouncements.delete(id);

						if (page) {
							this.emitPage(event, page);
						} else {
							// Removed meanwhile: its removal is announced on its own
							this.forgetCreation(id);
						}
					},
				).catch((error: Error) => {
					this.logger.warn(`Failed to read the saved page with id=${id} to announce it: ${error.message}`);

					if (current()) {
						this.announceLater(id, event, attempt + 1);
					}
				});
			},
			attempt < LATE_ANNOUNCEMENT_ATTEMPTS
				? Math.min(LATE_ANNOUNCEMENT_DELAY_MS * 2 ** attempt, LATE_ANNOUNCEMENT_MAX_DELAY_MS)
				: LATE_ANNOUNCEMENT_SLOW_DELAY_MS,
		);

		timer.unref();

		this.lateAnnouncements.set(id, { event, timer });
	}

	// Gives the page the relations `previous` holds: its data sources, which an entity starts without (an empty list), and
	// what the plugin of its type loads. Data sources already read after the write stay. The columns are all
	// read (null when empty), so of the rest only relations not loaded are undefined
	private keepRelations(page: PageEntity, previous?: PageEntity, dataSourcesLoaded = false): void {
		if (!previous) {
			return;
		}

		if (!dataSourcesLoaded) {
			page.dataSource = previous.dataSource;
		}

		const target = page as unknown as Record<string, unknown>;

		for (const [key, value] of Object.entries(previous)) {
			if (target[key] === undefined && value !== undefined) {
				target[key] = value;
			}
		}
	}

	private async loadRelations(entity: PageEntity): Promise<void> {
		await this.loadDataSources(entity);
		await this.loadPluginRelations(entity);
	}

	private async loadDataSources(entity: PageEntity): Promise<void> {
		entity.dataSource = await this.dataSourceService.findAll({
			parentType: 'page',
			parentId: entity.id,
		});
	}

	private async loadPluginRelations(entity: PageEntity): Promise<void> {
		for (const loader of this.relationsRegistryService.getLoaders()) {
			if (loader.supports(entity)) {
				await loader.loadRelations(entity);
			}
		}
	}
}
