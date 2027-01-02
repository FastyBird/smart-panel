import { validate } from 'class-validator';
import isUndefined from 'lodash.isundefined';
import omitBy from 'lodash.omitby';
import { DataSource, EntityManager, QueryFailedError, Repository } from 'typeorm';

import { Injectable, Optional } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectRepository } from '@nestjs/typeorm';

import {
	SqliteCommitGuardRefusedError,
	SqliteDataSource,
	registerSqliteCommitGuard,
} from '../../../common/database/sqlite-data-source';
import { createExtensionLogger } from '../../../common/logger';
import { toInstance, toSnakeCase } from '../../../common/utils/transform.utils';
import { describeValidationErrors } from '../../../common/validation/validation-errors.utils';
import { TokenOwnerType } from '../../auth/auth.constants';
import { TokensService } from '../../auth/services/tokens.service';
import { PageEntity } from '../../dashboard/entities/dashboard.entity';
import { SpaceEntity } from '../../spaces/entities/space.entity';
import { DisplayAssignmentWriter, SpacesService } from '../../spaces/services/spaces.service';
import { DISPLAYS_MODULE_NAME, EventType, HomeMode } from '../displays.constants';
import { DisplaysNotFoundException, DisplaysValidationException } from '../displays.exceptions';
import { UpdateDisplayDto } from '../dto/update-display.dto';
import { DisplayEntity } from '../entities/displays.entity';

import { SpaceSelectionValidatorRegistryService } from './space-selection-validator-registry.service';

/** Installed by the Devices integration. Removal remains active while the plugin is stopped. */
export interface DisplayDeviceLifecycle extends DisplayAssignmentWriter {
	reconcile(displayId: string): Promise<void>;
	remove(displayId: string, removeRegistration: (manager: EntityManager) => Promise<void>): Promise<void>;
}

export type DisplaySettingsSource = 'admin' | 'panel';
type DisplayUpdateContext = { source: DisplaySettingsSource; startedAt: number } | { guard: DisplayCommandGuard };

export interface DisplaySettingsRouter {
	guard(id: string, changes: Partial<DisplayEntity>): DisplayCommandGuard | undefined;
	saved(id: string, changes: Partial<DisplayEntity>, source: DisplaySettingsSource, startedAt: number): void;
}

export interface DisplayCommandGuard {
	allowed(): Promise<boolean>;
	current(): boolean;
}

@Injectable()
export class DisplaysService {
	private readonly logger = createExtensionLogger(DISPLAYS_MODULE_NAME, 'DisplaysService');

	private deviceLifecycle?: DisplayDeviceLifecycle;
	private settingsRouter?: DisplaySettingsRouter;

	registerSettingsRouter(router: DisplaySettingsRouter): void {
		this.settingsRouter = router;
	}

	registerDeviceLifecycle(lifecycle: DisplayDeviceLifecycle): void {
		this.deviceLifecycle = lifecycle;
		this.spaces?.registerDisplayAssignment(lifecycle);
	}

	async reconcileDevice(id: string): Promise<void> {
		await this.deviceLifecycle?.reconcile(id);
	}

	/** For each display the update that its next one waits for; it never fails. */
	private readonly updates = new Map<string, Promise<void>>();

	constructor(
		@InjectRepository(DisplayEntity)
		private readonly repository: Repository<DisplayEntity>,
		@InjectRepository(SpaceEntity)
		private readonly spaceRepository: Repository<SpaceEntity>,
		@InjectRepository(PageEntity)
		private readonly pageRepository: Repository<PageEntity>,
		private readonly dataSource: DataSource,
		private readonly eventEmitter: EventEmitter2,
		private readonly spaceSelectionValidatorRegistry: SpaceSelectionValidatorRegistryService,
		private readonly tokensService: TokensService,
		@Optional() private readonly spaces?: SpacesService,
	) {}

	async findAll(): Promise<DisplayEntity[]> {
		this.logger.debug('Fetching all displays');

		const displays = await this.repository.find();

		this.logger.debug(`Found ${displays.length} displays`);

		return displays;
	}

	async findOne(id: string): Promise<DisplayEntity | null> {
		return this.findByField('id', id);
	}

	async findByMacAddress(macAddress: string): Promise<DisplayEntity | null> {
		return this.findByField('macAddress', macAddress);
	}

	async findByRegisteredFromIp(ip: string): Promise<DisplayEntity | null> {
		return this.findByField('registeredFromIp', ip);
	}

	async updateCurrentIpAddress(id: string, ipAddress: string): Promise<void> {
		await this.repository.update(id, { currentIpAddress: ipAddress });

		this.logger.debug(`Updated current IP address for display=${id}`);
	}

	async getOneOrThrow(id: string): Promise<DisplayEntity> {
		const display = await this.findOne(id);

		if (!display) {
			this.logger.error(`Display with id=${id} not found`);

			throw new DisplaysNotFoundException('Requested display does not exist');
		}

		return display;
	}

	async create(data: Partial<DisplayEntity>): Promise<DisplayEntity> {
		this.logger.debug('Creating new display');

		const display = this.repository.create(data);

		await this.repository.save(display);

		// Re-fetch to get database default values populated
		const savedDisplay = await this.getOneOrThrow(display.id);

		this.logger.debug(`Successfully created display with id=${savedDisplay.id}`);

		this.eventEmitter.emit(EventType.DISPLAY_CREATED, savedDisplay);
		await this.reconcileDevice(savedDisplay.id);

		return savedDisplay;
	}

	/** Save the validated settings once. Hardware delivery has its own outcome. */
	async update(id: string, dto: UpdateDisplayDto, source: DisplaySettingsSource = 'admin'): Promise<DisplayEntity> {
		const startedAt = performance.now();
		const settings = toInstance(UpdateDisplayDto, dto, { excludeExtraneousValues: false });
		return this.queueUpdate(id, settings, { source, startedAt });
	}

	/** The property platform re-enters only the owner, never the command router. */
	async updateFromCommand(id: string, dto: UpdateDisplayDto, guard: DisplayCommandGuard): Promise<DisplayEntity> {
		return this.queueUpdate(id, dto, { guard });
	}

	/** A save begun just before the new socket became ready must be part of initial sync. */
	async settingsForSync(id: string): Promise<DisplayEntity> {
		await this.updates.get(id);
		return this.getOneOrThrow(id);
	}

	/**
	 * Updates of one display run one after another. Home mode and home page are only valid together: an update checked
	 * against a display that another one is just changing could store a pair that nobody asked for.
	 */
	private async queueUpdate(
		id: string,
		updateDto: UpdateDisplayDto,
		context: DisplayUpdateContext,
	): Promise<DisplayEntity> {
		const result = (this.updates.get(id) ?? Promise.resolve()).then(() => this.applyUpdate(id, updateDto, context));
		const settled = result.then(
			(): void => undefined,
			(): void => undefined,
		);

		this.updates.set(id, settled);

		try {
			return await result;
		} finally {
			if (this.updates.get(id) === settled) {
				this.updates.delete(id);
			}
		}
	}

	private async applyUpdate(
		id: string,
		updateDto: UpdateDisplayDto,
		context: DisplayUpdateContext,
	): Promise<DisplayEntity> {
		this.logger.debug(`Updating display with id=${id}`);

		const display = await this.getOneOrThrow(id);

		const dtoInstance = await this.validateDto(UpdateDisplayDto, updateDto);

		// Determine the effective spaceId and home mode/page after the update
		const effectiveSpaceId = dtoInstance.space_id !== undefined ? dtoInstance.space_id : display.spaceId;
		const effectiveHomeMode = dtoInstance.home_mode ?? display.homeMode;
		const effectiveHomePageId = dtoInstance.home_page_id !== undefined ? dtoInstance.home_page_id : display.homePageId;

		// Validate space selection (existence + plugin-contributed rules)
		await this.validateSpaceSelection(effectiveSpaceId, display.id);

		// Validate homeMode/homePageId combination
		await this.validateHomeModePageCombination(effectiveHomeMode, effectiveHomePageId);

		const changes = this.changedFields(display, dtoInstance);
		const syncDevice = dtoInstance.name !== undefined || dtoInstance.space_id !== undefined;

		if (Object.keys(changes).length === 0) {
			// A cold panel starts muted even when the saved preference is on.
			// Only its dedicated local enable can request a new guarded write.
			if (
				'source' in context &&
				context.source === 'panel' &&
				dtoInstance.microphone === true &&
				Object.values(dtoInstance).filter((value) => value !== undefined).length === 1
			) {
				const resume = { microphone: true };
				const grant = this.settingsRouter?.guard(id, resume);
				if (grant && (!(await grant.allowed()) || !grant.current())) {
					throw new DisplaysValidationException('Display command is no longer available.');
				}
				this.settingsRouter?.saved(id, resume, context.source, context.startedAt);
				return display;
			}
			// A previous attempt may have committed the display before device reconciliation failed.
			if (syncDevice) await this.reconcileDevice(id);
			return display;
		}

		// Full admin forms include unchanged audio fields. Only actual changes can require a grant.
		const guard = 'guard' in context ? context.guard : this.settingsRouter?.guard(id, changes);

		// Only the changed columns: saving the loaded display would put back what another request stored meanwhile
		const save = async (repository: Repository<DisplayEntity>) => {
			if (guard && (!(await guard.allowed()) || !guard.current())) {
				throw new DisplaysValidationException('Display command is no longer available.');
			}
			await repository.update(id, changes);
		};
		if (guard && this.dataSource instanceof SqliteDataSource) {
			try {
				await this.dataSource.transactionWithWriteIntent(async (manager) => {
					registerSqliteCommitGuard(manager, () => guard.current());
					await save(manager.getRepository(DisplayEntity));
				});
			} catch (error) {
				const cause: unknown = error instanceof QueryFailedError ? error.driverError : error;
				if (cause instanceof SqliteCommitGuardRefusedError && !guard.current()) {
					throw new DisplaysValidationException('Display command is no longer available.');
				}
				throw error;
			}
		} else {
			await save(this.repository);
		}

		// The preferences are committed even if reloading or reconciling the display device fails.
		if ('source' in context) this.settingsRouter?.saved(id, changes, context.source, context.startedAt);
		const updatedDisplay = await this.getOneOrThrow(id);

		this.logger.debug(`Successfully updated display with id=${id}`);

		this.eventEmitter.emit(EventType.DISPLAY_UPDATED, updatedDisplay);
		if (syncDevice) {
			await this.reconcileDevice(id);
		}

		return updatedDisplay;
	}

	/** Removes the display and revokes all its tokens, so a deleted display cannot authenticate any more. */
	async remove(id: string): Promise<void> {
		this.logger.debug(`Removing display with id=${id}`);

		const display = await this.getOneOrThrow(id);

		const removeRegistration = async (manager: EntityManager) => {
			await this.tokensService.revokeByOwnerId(id, TokenOwnerType.DISPLAY, manager);

			// Explicitly clean up page-display relations in the join table
			// TypeORM should handle this automatically, but we do it explicitly to be safe
			await manager
				.createQueryBuilder()
				.delete()
				.from('dashboard_module_pages_displays')
				.where('displayId = :id', { id })
				.execute();

			await manager.getRepository(DisplayEntity).remove(display);
		};

		if (this.deviceLifecycle) {
			await this.deviceLifecycle.remove(id, removeRegistration);
		} else {
			await this.dataSource.transaction(removeRegistration);
		}

		this.logger.debug(`Successfully removed display with id=${id}`);

		try {
			this.eventEmitter.emit(EventType.DISPLAY_DELETED, { id });
		} catch (error) {
			this.logger.error(`Display id=${id} was removed, but the deletion notification failed`, error as Error);
		}
	}

	/**
	 * Validates that the target space exists and passes every plugin-registered
	 * validator. A `null` spaceId is always valid (unassigned display).
	 */
	private async validateSpaceSelection(spaceId: string | null | undefined, displayId: string | null): Promise<void> {
		if (!spaceId) {
			return;
		}

		const space = await this.spaceRepository.findOne({ where: { id: spaceId } });

		if (!space) {
			throw new DisplaysValidationException('The specified space does not exist.');
		}

		for (const validator of this.spaceSelectionValidatorRegistry.getValidators()) {
			await validator.validate(space, displayId);
		}
	}

	/**
	 * Validates the homeMode/homePageId combination:
	 * - homeMode=explicit requires homePageId
	 * - homeMode!=explicit must not have homePageId (or it should be null)
	 */
	private async validateHomeModePageCombination(
		homeMode: HomeMode,
		homePageId: string | null | undefined,
	): Promise<void> {
		if (homeMode === HomeMode.EXPLICIT) {
			// Explicit mode requires a home page
			if (!homePageId) {
				throw new DisplaysValidationException(
					'Home mode "explicit" requires a home page selection. Please select a page.',
				);
			}

			// Validate the page exists
			const page = await this.pageRepository.findOne({ where: { id: homePageId } });

			if (!page) {
				throw new DisplaysValidationException('The specified home page does not exist.');
			}
		} else {
			// Non-explicit modes should not have a homePageId
			if (homePageId) {
				throw new DisplaysValidationException(
					`Home mode "${homeMode}" does not use an explicit page selection. The home page will be determined automatically.`,
				);
			}
		}
	}

	/**
	 * The submitted fields whose value differs from the stored one, under their entity names.
	 *
	 * A converted entity also holds fields nobody submitted: the unit overrides and the weather location come out as
	 * `null`, the connection state as its default. They must not be taken for changes.
	 */
	private changedFields(display: DisplayEntity, dto: UpdateDisplayDto): Partial<DisplayEntity> {
		const submitted = omitBy(dto, isUndefined);

		const fields: Partial<DisplayEntity> = omitBy(
			toInstance(DisplayEntity, dto),
			(value: unknown, key: string) => value === undefined || !(toSnakeCase(key) in submitted),
		);

		// The conversion drops these two when they are null
		if (dto.space_id === null) {
			fields.spaceId = null;
		}

		if (dto.home_page_id === null) {
			fields.homePageId = null;
		}

		return omitBy(
			fields,
			(value: unknown, key: string) => value === ((display[key as keyof DisplayEntity] as unknown) ?? null),
		);
	}

	private async findByField(field: keyof DisplayEntity, value: string): Promise<DisplayEntity | null> {
		this.logger.debug(`Fetching display by ${field}`);

		const display = await this.repository.findOne({ where: { [field]: value } });

		if (!display) {
			this.logger.warn(`Display not found by ${field}`);

			return null;
		}

		this.logger.debug(`Successfully fetched display`);

		return display;
	}

	private async validateDto<T extends object>(DtoClass: new () => T, dto: unknown): Promise<T> {
		const dtoInstance = dto instanceof DtoClass ? dto : toInstance(DtoClass, dto, { excludeExtraneousValues: false });

		const errors = await validate(dtoInstance, {
			whitelist: true,
			forbidNonWhitelisted: true,
			stopAtFirstError: false,
		});

		if (errors.length > 0) {
			this.logger.error(`Validation failed: ${describeValidationErrors(errors)}`);

			throw new DisplaysValidationException('Provided display data is invalid.');
		}

		return dtoInstance;
	}
}
