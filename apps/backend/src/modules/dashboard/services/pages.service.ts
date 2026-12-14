import { validate } from 'class-validator';
import isUndefined from 'lodash.isundefined';
import omitBy from 'lodash.omitby';
import { EntityManager, DataSource as OrmDataSource, Repository } from 'typeorm';

import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectRepository } from '@nestjs/typeorm';

import { createExtensionLogger } from '../../../common/logger';
import { toInstance } from '../../../common/utils/transform.utils';
import { DisplaysService } from '../../displays/services/displays.service';
import { DASHBOARD_MODULE_NAME, EventType } from '../dashboard.constants';
import {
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

@Injectable()
export class PagesService {
	private readonly logger = createExtensionLogger(DASHBOARD_MODULE_NAME, 'PagesService');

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

		// Save the page
		await repository.save(created);

		// Retrieve the saved page with its full relations
		const savedPage = await this.getOneOrThrow<TPage>(created.id);

		this.logger.debug(`Successfully created page with id=${savedPage.id}`);

		this.eventEmitter.emit(EventType.PAGE_CREATED, savedPage);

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

		const page = await this.getOneOrThrow<TPage>(id);

		const mapping = this.pagesMapperService.getMapping<TPage, any, TUpdateDTO>(page.type);

		const dtoInstance = await this.validateDto<TUpdateDTO>(mapping.updateDto, updateDto);

		// Capture original displays before modification for change detection
		const originalDisplayIds = page.displays?.map((d) => d.id) ?? [];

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
				const displayEntities = await Promise.all(
					dtoInstance.displays.map((displayId) => this.displaysService.getOneOrThrow(displayId)),
				);
				page.displays = displayEntities;
			} else {
				// Empty array means visible to all displays
				page.displays = [];
			}
		} else if (dtoInstance.displays !== undefined) {
			page.displays = [];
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
		const updateFields = dtoInstanceWithoutDisplays;

		// Check if any entity fields are actually being changed by comparing with existing values
		// Also check if displays changed (use originalDisplayIds captured before modification)
		const displaysChanged =
			// Case 1: displays is an array - compare with original displays
			// Use spread to copy array before sorting to avoid mutating the original DTO
			(Array.isArray(dtoInstance.displays) &&
				JSON.stringify([...originalDisplayIds].sort()) !== JSON.stringify([...dtoInstance.displays].sort())) ||
			// Case 2: displays is explicitly null - check if we're clearing existing displays
			(dtoInstance.displays === null && originalDisplayIds.length > 0);
		const entityFieldsChanged =
			displaysChanged ||
			Object.keys(updateFields).some((key) => {
				const newValue = (updateFields as Record<string, unknown>)[key];
				const existingValue = (page as unknown as Record<string, unknown>)[key];

				// Deep comparison for arrays
				if (Array.isArray(newValue) && Array.isArray(existingValue)) {
					return JSON.stringify(newValue) !== JSON.stringify(existingValue);
				}

				// Deep comparison for plain objects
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

		Object.assign(page, updateFields);

		await this.dataSource.transaction(async (manager) => {
			const stored = await manager.findOne(PageEntity, { where: { id: page.id } });

			if (!stored) {
				throw new DashboardNotFoundException('Requested page does not exist');
			}

			// The page read above is written back whole, so it too has to be the expected revision: one read before a
			// concurrent change would put that change's fields back
			if (
				options.expectedRevision !== undefined &&
				(stored.revision !== options.expectedRevision || page.revision !== options.expectedRevision)
			) {
				throw this.createRevisionConflict(page.id, options.expectedRevision);
			}

			if (entityFieldsChanged) {
				page.revision = await this.bumpRevision(manager, page.id, stored.revision);
			} else {
				page.revision = stored.revision;
			}

			await manager.getRepository(mapping.class).save(page);
		});

		const updatedPage = await this.getOneOrThrow<TPage>(page.id);

		this.logger.debug(`Successfully updated page with id=${updatedPage.id}`);

		if (entityFieldsChanged) {
			this.eventEmitter.emit(EventType.PAGE_UPDATED, updatedPage);
		}

		return updatedPage;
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

		await this.dataSource.transaction(async (manager) => {
			for (const item of items) {
				const stored = await manager.findOne(PageEntity, { where: { id: item.id } });

				if (!stored) {
					this.logger.warn(`[REORDER] Page with id=${item.id} not found`);

					throw new DashboardNotFoundException('One or more pages to reorder do not exist');
				}

				if (stored.revision !== item.revision) {
					throw this.createRevisionConflict(item.id, item.revision);
				}

				if (stored.order === item.order) {
					continue;
				}

				await this.bumpRevision(manager, item.id, item.revision, { order: item.order });

				changed.push(item.id);
			}
		});

		const pages: PageEntity[] = [];

		for (const item of items) {
			const page = await this.getOneOrThrow<PageEntity>(item.id);

			pages.push(page);

			if (changed.includes(page.id)) {
				this.eventEmitter.emit(EventType.PAGE_UPDATED, page);
			}
		}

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

			this.logger.log(`Successfully removed page with id=${id}`);

			this.eventEmitter.emit(EventType.PAGE_DELETED, fullPage);
		});
	}

	async getOneOrThrow<TPage extends PageEntity>(id: string): Promise<TPage> {
		const page = await this.findOne<TPage>(id);

		if (!page) {
			this.logger.error(`[ERROR] Page with id=${id} not found`);

			throw new DashboardNotFoundException('Requested page does not exist');
		}

		return page;
	}

	/**
	 * Moves the page from `revision` to the next one with one conditional UPDATE, writing `changes` with it. Returns the
	 * new revision, or throws DashboardRevisionConflictException when the page no longer holds `revision`.
	 */
	private async bumpRevision(
		manager: EntityManager,
		id: string,
		revision: number,
		changes: Partial<Pick<PageEntity, 'order'>> = {},
	): Promise<number> {
		const result = await manager.update(
			PageEntity,
			{ id, revision },
			{ ...changes, revision: revision + 1, updatedAt: new Date() },
		);

		if (!result.affected) {
			throw this.createRevisionConflict(id, revision);
		}

		return revision + 1;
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

	private async loadRelations(entity: PageEntity): Promise<void> {
		entity.dataSource = await this.dataSourceService.findAll({
			parentType: 'page',
			parentId: entity.id,
		});

		for (const loader of this.relationsRegistryService.getLoaders()) {
			if (loader.supports(entity)) {
				await loader.loadRelations(entity);
			}
		}
	}
}
