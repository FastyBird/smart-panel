import { validate } from 'class-validator';
import isUndefined from 'lodash.isundefined';
import omitBy from 'lodash.omitby';
import { DataSource, EntityManager, In, Repository } from 'typeorm';

import { Injectable, Optional } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectRepository } from '@nestjs/typeorm';

import { createExtensionLogger } from '../../../common/logger';
import { buildSqliteFtsNameRankExpression } from '../../../common/utils/sqlite-fts.utils';
import { toInstance } from '../../../common/utils/transform.utils';
import { describeValidationErrors } from '../../../common/validation/validation-errors.utils';
import {
	ChannelCategory,
	DEVICE_PLACEMENT_LOCKED_MESSAGE,
	DeviceCategory,
	EventType as DevicesEventType,
	PermissionType,
	PropertyCategory,
} from '../../devices/devices.constants';
import { DevicesNotAllowedException } from '../../devices/devices.exceptions';
import { DeviceEntity } from '../../devices/entities/devices.entity';
import { DeviceConnectionStateService } from '../../devices/services/device-connection-state.service';
import { DeviceZonesService } from '../../devices/services/device-zones.service';
import {
	DevicesService,
	VisibleDeviceSummaryPage,
	VisibleDeviceSummaryScope,
} from '../../devices/services/devices.service';
import { assertDeviceOwner } from '../../devices/services/managed-device-owner';
import { PlatformRegistryService } from '../../devices/services/platform.registry.service';
import { DisplayEntity } from '../../displays/entities/displays.entity';
import { BulkAssignDto } from '../dto/bulk-assign.dto';
import { CreateSpaceDto } from '../dto/create-space.dto';
import { UpdateSpaceDto } from '../dto/update-space.dto';
import { SpaceEntity } from '../entities/space.entity';
import {
	EventType,
	SPACES_MODULE_NAME,
	SpaceRoleType,
	SpaceType,
	isFloorZoneCategory,
	isValidCategoryForType,
} from '../spaces.constants';
import { SpacesNotFoundException, SpacesValidationException } from '../spaces.exceptions';
import { canonicalizeSpaceName } from '../spaces.utils';

import { SpaceLifecycleRegistryService } from './space-lifecycle-registry.service';
import { SpaceTypeMapping, SpacesTypeMapperService } from './spaces-type-mapper.service';

/** The display owner can provision the managed graph inside the same transaction as placement. */
export interface DisplayAssignmentWriter {
	assignDisplays<T>(ids: string[], write: (manager: EntityManager) => Promise<T>): Promise<T>;
	syncSpaceRooms(space: SpaceEntity, manager: EntityManager): Promise<string[]>;
}

export interface SpaceSnapshotScope {
	deviceScope: VisibleDeviceSummaryScope;
	securityDeviceScope?: VisibleDeviceSummaryScope;
	sceneSpaceIds?: string[];
	wholeHome: boolean;
}

export interface SpaceSummaryPage {
	spaces: SpaceEntity[];
	total: number;
}

export interface SpaceSearchSummary {
	id: string;
	name: string;
	type: SpaceType;
	category: string | null;
	parentId: string | null;
	rankTier: number;
	lexicalScore: number;
}

export interface SpaceSearchSummaryInput {
	match: string;
	offset?: number;
	limit: number;
	rawQuery?: string;
	normalizedQuery?: string;
	normalizedTokens?: string[];
	spaceIds?: string[];
	parentSpaceId?: string;
	types?: SpaceType[];
	categories?: string[];
}

export interface SpaceSearchSummaryPage {
	spaces: SpaceSearchSummary[];
	total: number;
}

const LIGHTING_DISCOVERY_SPACE_BATCH_SIZE = 50;
const LIGHTING_DISCOVERY_DEVICE_BATCH_SIZE = 100;
const WRITABLE_PROPERTY_PERMISSION_PREDICATE =
	'(property.permissions = :readWrite OR property.permissions = :writeOnly ' +
	'OR property.permissions LIKE :readWriteFirst OR property.permissions LIKE :readWriteMiddle ' +
	'OR property.permissions LIKE :readWriteLast OR property.permissions LIKE :writeOnlyFirst ' +
	'OR property.permissions LIKE :writeOnlyMiddle OR property.permissions LIKE :writeOnlyLast)';
const WRITABLE_PROPERTY_PERMISSION_PARAMETERS = {
	readWrite: PermissionType.READ_WRITE,
	writeOnly: PermissionType.WRITE_ONLY,
	readWriteFirst: `${PermissionType.READ_WRITE},%`,
	readWriteMiddle: `%,${PermissionType.READ_WRITE},%`,
	readWriteLast: `%,${PermissionType.READ_WRITE}`,
	writeOnlyFirst: `${PermissionType.WRITE_ONLY},%`,
	writeOnlyMiddle: `%,${PermissionType.WRITE_ONLY},%`,
	writeOnlyLast: `%,${PermissionType.WRITE_ONLY}`,
};

/**
 * Narrow check for whether a subtype mapping owns a given shared-STI-table
 * column. Kept as a module-level helper so the `Readonly<Record<string, unknown>>`
 * default doesn't collapse to `any` through the generic `getMapping<>()`
 * return type.
 */
function subtypeOwnsColumn(
	mapping: SpaceTypeMapping<SpaceEntity, CreateSpaceDto, UpdateSpaceDto>,
	column: string,
): boolean {
	const columns = mapping.subtypeColumns;
	return columns !== undefined && Object.hasOwn(columns, column);
}

@Injectable()
export class SpacesService {
	private readonly logger = createExtensionLogger(SPACES_MODULE_NAME, 'SpacesService');

	constructor(
		@InjectRepository(SpaceEntity)
		private readonly repository: Repository<SpaceEntity>,
		@InjectRepository(DeviceEntity)
		private readonly deviceRepository: Repository<DeviceEntity>,
		@InjectRepository(DisplayEntity)
		private readonly displayRepository: Repository<DisplayEntity>,
		private readonly deviceZonesService: DeviceZonesService,
		private readonly devicesService: DevicesService,
		private readonly platformRegistryService: PlatformRegistryService,
		private readonly deviceConnectionStateService: DeviceConnectionStateService,
		private readonly dataSource: DataSource,
		private readonly eventEmitter: EventEmitter2,
		private readonly spacesTypeMapper: SpacesTypeMapperService,
		@Optional() private readonly lifecycle?: SpaceLifecycleRegistryService,
	) {}

	private displayAssignment?: DisplayAssignmentWriter;

	registerDisplayAssignment(writer: DisplayAssignmentWriter): void {
		this.displayAssignment = writer;
	}

	async findAll(): Promise<SpaceEntity[]> {
		this.logger.debug('Fetching all spaces');

		const spaces = await this.repository.find({
			order: { displayOrder: 'ASC', name: 'ASC' },
		});

		this.logger.debug(`Found ${spaces.length} spaces`);

		return spaces;
	}

	async findSummaryPage(limit: number, offset: number): Promise<SpaceSummaryPage> {
		const [spaces, total] = await this.repository
			.createQueryBuilder('space')
			.orderBy('space.displayOrder', 'ASC')
			.addOrderBy('space.name', 'ASC')
			.addOrderBy('space.id', 'ASC')
			.skip(offset)
			.take(limit)
			.getManyAndCount();

		return { spaces, total };
	}

	async searchSummaryPage(input: SpaceSearchSummaryInput): Promise<SpaceSearchSummaryPage> {
		if (
			input.limit <= 0 ||
			input.spaceIds?.length === 0 ||
			input.types?.length === 0 ||
			input.categories?.length === 0
		) {
			return { spaces: [], total: 0 };
		}

		const predicates = ['home_context_entity_search_fts.entity_kind = ?', 'home_context_entity_search_fts MATCH ?'];
		const parameters: Array<string | number> = ['space', input.match];

		const scopePredicates: string[] = [];

		if (input.spaceIds) {
			scopePredicates.push(`space.id IN (${input.spaceIds.map(() => '?').join(', ')})`);
			parameters.push(...input.spaceIds);
		}

		if (input.parentSpaceId) {
			scopePredicates.push('space."parentId" = ?');
			parameters.push(input.parentSpaceId);
		}

		if (scopePredicates.length > 0) {
			predicates.push(`(${scopePredicates.join(' OR ')})`);
		}

		if (input.types) {
			predicates.push(`space.type IN (${input.types.map(() => '?').join(', ')})`);
			parameters.push(...input.types);
		}

		if (input.categories) {
			predicates.push(`space.category IN (${input.categories.map(() => '?').join(', ')})`);
			parameters.push(...input.categories);
		}

		interface SpaceSearchRow extends Omit<SpaceSearchSummary, 'rankTier' | 'lexicalScore'> {
			rankTier: string | number;
			lexicalScore: string | number;
		}

		interface CountRow {
			total: string | number;
		}

		const where = predicates.join('\n AND ');
		const rank = buildSqliteFtsNameRankExpression({
			ftsTable: 'home_context_entity_search_fts',
			vocabularyTable: 'home_context_entity_search_vocab',
			entityIdExpression: 'space.id',
			rawQuery: input.rawQuery,
			normalizedQuery: input.normalizedQuery,
			normalizedTokens: input.normalizedTokens,
		});
		const [rows, countRows] = await Promise.all([
			this.dataSource.query<SpaceSearchRow[]>(
				`SELECT space.id AS id,
				        space.name AS name,
				        space.type AS type,
				        space.category AS category,
				        space."parentId" AS "parentId",
				        ${rank.sql} AS "rankTier",
				        bm25(home_context_entity_search_fts) AS "lexicalScore"
				 FROM home_context_entity_search_fts
				 INNER JOIN spaces_module_spaces space
				   ON space.id = home_context_entity_search_fts.entity_id
				 WHERE ${where}
				 ORDER BY "rankTier" ASC, "lexicalScore" ASC, LOWER(space.name) ASC, space.id ASC
				 LIMIT ? OFFSET ?`,
				[...rank.parameters, ...parameters, input.limit, input.offset ?? 0],
			),
			this.dataSource.query<CountRow[]>(
				`SELECT COUNT(*) AS total
				 FROM home_context_entity_search_fts
				 INNER JOIN spaces_module_spaces space
				   ON space.id = home_context_entity_search_fts.entity_id
				 WHERE ${where}`,
				parameters,
			),
		]);

		return {
			spaces: rows.map((row) => ({
				...row,
				rankTier: Number(row.rankTier),
				lexicalScore: Number(row.lexicalScore),
			})),
			total: Number(countRows[0]?.total ?? 0),
		};
	}

	async findLightingTriggerSummaryPage(limit: number): Promise<SpaceSummaryPage> {
		if (limit <= 0) {
			return { spaces: [], total: 0 };
		}

		const registeredDeviceTypes = this.platformRegistryService.list();

		if (registeredDeviceTypes.length === 0) {
			return { spaces: [], total: 0 };
		}

		const targetCount = limit + 1;
		const spaces: SpaceEntity[] = [];
		let offset = 0;
		let exhausted = false;

		while (spaces.length < targetCount && !exhausted) {
			const candidateSpaces = await this.findLightingCandidateSpaceBatch(
				registeredDeviceTypes,
				offset,
				LIGHTING_DISCOVERY_SPACE_BATCH_SIZE,
			);

			offset += candidateSpaces.length;
			exhausted = candidateSpaces.length < LIGHTING_DISCOVERY_SPACE_BATCH_SIZE;

			for (const space of candidateSpaces) {
				if (await this.hasOnlineLightingTarget(space, registeredDeviceTypes)) {
					spaces.push(space);

					if (spaces.length === targetCount) {
						break;
					}
				}
			}
		}

		return {
			spaces: spaces.slice(0, limit),
			total: spaces.length >= targetCount ? targetCount : spaces.length,
		};
	}

	private async findLightingCandidateSpaceBatch(
		registeredDeviceTypes: string[],
		offset: number,
		limit: number,
	): Promise<SpaceEntity[]> {
		return this.repository
			.createQueryBuilder('space')
			.where(
				`EXISTS (
					SELECT 1
					FROM devices_module_devices device
					INNER JOIN devices_module_channels channel ON channel."deviceId" = device.id
					INNER JOIN devices_module_channels_properties property ON property."channelId" = channel.id
					LEFT JOIN devices_module_devices_zones deviceZone ON deviceZone."deviceId" = device.id
					WHERE device.enabled = :enabled
						AND device.hidden = :hidden
						AND device.type IN (:...registeredDeviceTypes)
						AND device.category = :deviceCategory
						AND channel.category = :channelCategory
						AND property.category = :propertyCategory
						AND ${WRITABLE_PROPERTY_PERMISSION_PREDICATE}
						AND NOT EXISTS (
							SELECT 1
							FROM spaces_module_space_roles lightingRole
							WHERE lightingRole.type = :lightingRoleType
								AND lightingRole."spaceId" = space.id
								AND lightingRole."deviceId" = device.id
								AND lightingRole."channelId" = channel.id
								AND lightingRole.role = :hiddenLightingRole
						)
						AND ((space.type = :roomType AND device."roomId" = space.id)
							OR (space.type = :zoneType AND deviceZone."zoneId" = space.id))
				)`,
				{
					enabled: true,
					hidden: false,
					registeredDeviceTypes,
					deviceCategory: DeviceCategory.LIGHTING,
					channelCategory: ChannelCategory.LIGHT,
					propertyCategory: PropertyCategory.ON,
					...WRITABLE_PROPERTY_PERMISSION_PARAMETERS,
					lightingRoleType: SpaceRoleType.LIGHTING,
					hiddenLightingRole: 'hidden',
					roomType: SpaceType.ROOM,
					zoneType: SpaceType.ZONE,
				},
			)
			.orderBy('space.displayOrder', 'ASC')
			.addOrderBy('space.name', 'ASC')
			.addOrderBy('space.id', 'ASC')
			.skip(offset)
			.take(limit)
			.getMany();
	}

	private async hasOnlineLightingTarget(space: SpaceEntity, registeredDeviceTypes: string[]): Promise<boolean> {
		let offset = 0;

		while (true) {
			const devices = await this.deviceRepository
				.createQueryBuilder('device')
				.innerJoin('device.channels', 'channel')
				.innerJoin('channel.properties', 'property')
				.leftJoin('device.deviceZones', 'deviceZone')
				.select('device.id')
				.distinct(true)
				.where('device.enabled = :enabled', { enabled: true })
				.andWhere('device.hidden = :hidden', { hidden: false })
				.andWhere('device.type IN (:...registeredDeviceTypes)', { registeredDeviceTypes })
				.andWhere('device.category = :deviceCategory', { deviceCategory: DeviceCategory.LIGHTING })
				.andWhere('channel.category = :channelCategory', { channelCategory: ChannelCategory.LIGHT })
				.andWhere('property.category = :propertyCategory', { propertyCategory: PropertyCategory.ON })
				.andWhere(WRITABLE_PROPERTY_PERMISSION_PREDICATE, WRITABLE_PROPERTY_PERMISSION_PARAMETERS)
				.andWhere(
					`NOT EXISTS (
						SELECT 1
						FROM spaces_module_space_roles lightingRole
						WHERE lightingRole.type = :lightingRoleType
							AND lightingRole."spaceId" = :spaceId
							AND lightingRole."deviceId" = device.id
							AND lightingRole."channelId" = channel.id
							AND lightingRole.role = :hiddenLightingRole
					)`,
					{
						lightingRoleType: SpaceRoleType.LIGHTING,
						spaceId: space.id,
						hiddenLightingRole: 'hidden',
					},
				)
				.andWhere(
					'((:spaceType = :roomType AND device.roomId = :spaceId) ' +
						'OR (:spaceType = :zoneType AND deviceZone.zoneId = :spaceId))',
					{
						spaceType: space.type,
						roomType: SpaceType.ROOM,
						zoneType: SpaceType.ZONE,
						spaceId: space.id,
					},
				)
				.orderBy('device.id', 'ASC')
				.skip(offset)
				.take(LIGHTING_DISCOVERY_DEVICE_BATCH_SIZE)
				.callListeners(false)
				.getMany();
			const statuses = await this.deviceConnectionStateService.readLatestMany(devices);

			if (devices.some((device) => statuses.get(device.id)?.online === true)) {
				return true;
			}

			if (devices.length < LIGHTING_DISCOVERY_DEVICE_BATCH_SIZE) {
				return false;
			}

			offset += devices.length;
		}
	}

	async findOne(id: string): Promise<SpaceEntity | null> {
		this.logger.debug(`Fetching space with id=${id}`);

		const space = await this.repository.findOne({ where: { id } });

		if (!space) {
			this.logger.warn(`Space not found by id=${id}`);

			return null;
		}

		this.logger.debug('Successfully fetched space');

		return space;
	}

	async getOneOrThrow(id: string): Promise<SpaceEntity> {
		const space = await this.findOne(id);

		if (!space) {
			this.logger.error(`Space with id=${id} not found`);

			throw new SpacesNotFoundException('Requested space does not exist');
		}

		return space;
	}

	/**
	 * Find a space by its canonical name
	 * Used for deduplication during creation
	 */
	async findByCanonicalName(canonicalName: string): Promise<SpaceEntity | null> {
		const allSpaces = await this.findAll();
		return allSpaces.find((space) => canonicalizeSpaceName(space.name) === canonicalName) ?? null;
	}

	async create(createDto: CreateSpaceDto): Promise<SpaceEntity> {
		this.logger.debug('Creating new space');

		// The caller supplies `type` on the incoming DTO. Dispatch through the
		// type mapper so each subtype gets validated against its own DTO —
		// home-control types (room/zone) carry category / suggestions_enabled /
		// status_widgets that do not exist on master/entry/signage DTOs, and
		// the base `CreateSpaceDto` whitelist would reject them.
		const rawType = (createDto as Partial<CreateSpaceDto> | null | undefined)?.type;
		if (!rawType || !Object.values(SpaceType).includes(rawType)) {
			this.logger.error(`Missing or unknown space type on create: ${String(rawType)}`);
			throw new SpacesValidationException('A valid space type is required.');
		}

		const mapping = this.spacesTypeMapper.getMapping(rawType);
		const dtoInstance = await this.validateDto(mapping.createDto as new () => CreateSpaceDto, createDto);

		// Check for existing space with same canonical name (deduplication)
		const canonicalName = canonicalizeSpaceName(dtoInstance.name);
		const existingSpace = await this.findByCanonicalName(canonicalName);

		if (existingSpace) {
			this.logger.debug(
				`Space with canonical name "${canonicalName}" already exists (id=${existingSpace.id}), returning existing`,
			);
			return existingSpace;
		}

		const type = dtoInstance.type;
		const rawCategory = (dtoInstance as { category?: string | null }).category;
		const category: string | null = rawCategory ?? null;

		// Zones must have a category
		if (type === SpaceType.ZONE && category === null) {
			this.logger.error('Zone must have a category');
			throw new SpacesValidationException('Category is required for zones.');
		}

		// Validate that the category matches the space type (blocks e.g. creating a
		// ROOM with a zone category, or a MASTER/ENTRY singleton with any category).
		// `update()` has this check; `create()` was missing it.
		if (category !== null && !isValidCategoryForType(category, type)) {
			this.logger.error(`Category '${category}' is not valid for type '${type}'`);
			throw new SpacesValidationException(`Category '${category}' is not valid for space type '${type}'.`);
		}

		// Validate parent assignment
		await this.validateParentAssignment(type, dtoInstance.parent_id ?? null);

		// Instantiate the concrete subtype via the plugin mapper so TableInheritance writes the correct discriminator.
		// We obtain a repository scoped to the subclass — calling `this.repository.create()` on the base
		// SpaceEntity repo would do `new SpaceEntity()` + Object.assign, which discards the concrete class
		// (and won't copy the prototype-only `type` getter), so TypeORM would write a null/incorrect
		// discriminator on save.
		const subtypeRepository = this.dataSource.getRepository(mapping.class);

		// Singleton space types (master, entry, and any future plugin-contributed
		// singleton) are seeded once per install and must not be duplicatable via
		// `POST /spaces`. The seeder handles first-boot creation; reject any
		// subsequent attempt.
		if (mapping.singleton) {
			const existing = await subtypeRepository.findOne({ where: {} });
			if (existing) {
				this.logger.error(`Cannot create a second space of singleton type '${type}' (existing id=${existing.id})`);
				throw new SpacesValidationException(
					`Space type '${type}' is a singleton and already exists. Edit the existing space instead of creating a new one.`,
				);
			}
		}

		const space = subtypeRepository.create(
			toInstance(mapping.class, {
				...dtoInstance,
				category,
			}),
		);

		await this.dataSource.transaction(async (manager) => {
			await manager.save(space);
			await this.lifecycle?.reconcile(space, manager);
		});

		// Re-fetch to get database default values populated
		const savedSpace = await this.getOneOrThrow(space.id);

		this.logger.debug(`Successfully created space with id=${savedSpace.id}`);

		this.eventEmitter.emit(EventType.SPACE_CREATED, savedSpace);

		return savedSpace;
	}

	async update(id: string, updateDto: UpdateSpaceDto): Promise<SpaceEntity> {
		this.logger.debug(`Updating space with id=${id}`);

		const space = await this.getOneOrThrow(id);
		const originalIdentity = { type: space.type, createdAt: space.createdAt, updatedAt: space.updatedAt };

		// Dispatch to the per-type update DTO so subtype-specific fields
		// (category / suggestions_enabled / status_widgets on home-control
		// rooms/zones) are preserved under the forbidNonWhitelisted guard.
		// The effective type is whatever the caller provides, otherwise the
		// existing space's type.
		const rawType = (updateDto as Partial<UpdateSpaceDto> | null | undefined)?.type ?? space.type;
		if (!Object.values(SpaceType).includes(rawType)) {
			this.logger.error(`Unknown space type on update: ${String(rawType)}`);
			throw new SpacesValidationException('A valid space type is required.');
		}

		const effectiveMapping = this.spacesTypeMapper.getMapping<SpaceEntity, CreateSpaceDto, UpdateSpaceDto>(rawType);
		const dtoInstance = await this.validateDto(effectiveMapping.updateDto as new () => UpdateSpaceDto, updateDto);

		// Effective type equals `rawType`. The `UpdateSpaceDto.type` transform
		// only coerces `null → undefined`, so after validation
		// `dtoInstance.type ?? space.type` resolves to the same value the
		// pre-validation `rawType` captured — no second `getMapping()` lookup
		// is needed.
		const effectiveType: SpaceType = rawType;
		const targetAcceptsCategory = subtypeOwnsColumn(effectiveMapping, 'category');

		// Determine the effective category. Three cases, in order:
		//
		// 1. DTO provided a value (including explicit null) — honor the caller's
		//    intent verbatim.
		// 2. Target subtype doesn't whitelist `category` (e.g. master/entry/
		//    signage after a type change from room/zone) — treat as null. Without
		//    this, stored room/zone categories would leak into the compat check
		//    against a non-home-control type and the update would fail, and
		//    since the target DTO doesn't accept `category` the client can't
		//    clear it in the same PATCH. One-step conversions must work.
		// 3. Target is home-control and DTO omitted — preserve the stored value.
		//    Prefer the subtype-hydrated property; fall back to a raw column
		//    read only when the source subtype didn't declare the column (legacy
		//    rows written before the column moved). This gates the extra SQL
		//    round-trip to the rare legacy-row case instead of every update.
		const dtoCategory = (dtoInstance as { category?: unknown }).category;
		let effectiveCategory: string | null;
		if (dtoCategory !== undefined) {
			effectiveCategory = dtoCategory as string | null;
		} else if (!targetAcceptsCategory) {
			effectiveCategory = null;
		} else if ((space as { category?: unknown }).category !== undefined) {
			effectiveCategory = ((space as { category?: unknown }).category ?? null) as string | null;
		} else {
			effectiveCategory = await this.readRawSpaceCategory(id);
		}

		// Zones must have a category
		if (effectiveType === SpaceType.ZONE && effectiveCategory === null) {
			this.logger.error(`Zone must have a category. Update rejected for space id=${id}`);
			throw new SpacesValidationException('Category is required for zones.');
		}

		// Validate that the category is compatible with the type
		// This handles the case where type is changed but category is not,
		// or category is changed but type is not provided
		if (effectiveCategory !== null && !isValidCategoryForType(effectiveCategory, effectiveType)) {
			this.logger.error(
				`Category '${effectiveCategory}' is not valid for type '${effectiveType}'. ` +
					`Update rejected for space id=${id}`,
			);
			throw new SpacesValidationException(
				`Category '${effectiveCategory}' is not valid for space type '${effectiveType}'.`,
			);
		}

		// Validate parent assignment if provided
		const effectiveParentId = dtoInstance.parent_id !== undefined ? dtoInstance.parent_id : space.parentId;
		await this.validateParentAssignment(effectiveType, effectiveParentId ?? null, id);

		// Build the update object
		const updateData = {
			...dtoInstance,
		};

		// Get the fields to update from DTO (excluding undefined values).
		// Use the *effective* type's mapping (resolved earlier for the category
		// check) so that when a subtype change adds new @Expose'd fields, those
		// fields survive `toInstance` and land in the raw update below. Using
		// `space.type` here would use the OLD subtype's class and silently drop
		// new-subtype-specific fields.
		const updateFields = omitBy(toInstance(effectiveMapping.class, updateData), isUndefined);

		// Decide type-change BEFORE any in-memory mutation. `space.type` is a
		// prototype-only getter today, so computing after `Object.assign(space, ...)`
		// happens to work — but it's fragile: any future change that makes `type` an
		// own property (e.g. a different serialization library or a `@Column` being
		// re-introduced) would let Object.assign shadow the getter and make this
		// comparison silently return `false`, skipping the raw discriminator update.
		const typeChanged = effectiveType !== space.type;
		// Resolve the *old* subtype mapping once up front when the type is
		// changing — reused by the singleton guard below and the stale-column
		// wipe in the later `if (typeChanged)` raw-UPDATE block.
		const oldMapping = typeChanged
			? this.spacesTypeMapper.getMapping<SpaceEntity, CreateSpaceDto, UpdateSpaceDto>(space.type)
			: null;

		// Singleton space types (master, entry, future plugin-contributed singletons)
		// must not be reachable via a type change in either direction — flipping a
		// room into a master would violate the "exactly one per install" invariant
		// the seeders and reset handlers depend on, and flipping an existing singleton
		// away would destroy it outright. The only supported lifecycle for a singleton
		// is: seeder creates once, admin edits in place.
		if (typeChanged && oldMapping) {
			if (oldMapping.singleton) {
				this.logger.error(`Cannot change type away from singleton '${space.type}' (space id=${id})`);
				throw new SpacesValidationException(
					`Space type '${space.type}' is a singleton and cannot be converted to another type.`,
				);
			}
			if (effectiveMapping.singleton) {
				this.logger.error(`Cannot change type to singleton '${effectiveType}' (space id=${id})`);
				throw new SpacesValidationException(
					`Space type '${effectiveType}' is a singleton and cannot be assigned via a type change. The singleton is created by its seeder.`,
				);
			}
		}

		// Check if any entity fields are actually being changed by comparing with existing values
		const entityFieldsChanged =
			Object.keys(updateFields).some((key) => {
				const newValue = (updateFields as Record<string, unknown>)[key];
				const existingValue = (space as unknown as Record<string, unknown>)[key];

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
			}) ||
			(dtoInstance.parent_id !== undefined && space.parentId !== (dtoInstance.parent_id ?? null));

		Object.assign(space, updateFields);

		// Explicitly handle parent_id being set to null (toInstance with exposeUnsetFields:false drops null values)
		if (dtoInstance.parent_id === null) {
			space.parentId = null;
		}

		// When the space type changes we cannot just save the existing entity instance —
		// TableInheritance keys off the concrete class (RoomSpaceEntity vs ZoneSpaceEntity),
		// and the `type` getter is immutable on an already-loaded instance. Update the
		// discriminator column directly via a raw update, then reload as the new subtype.
		if (typeChanged) {
			// `toInstance(mapping.class, ...)` applies every @Expose()'d property on the
			// entity, including relations (`parent`, `children`) and read-only columns
			// (`createdAt`, `lastActivityAt`). TypeORM's `QueryBuilder.set()` will reject
			// relation keys and happily overwrite read-only columns if they sneak in.
			// Filter to actual @Column property names from the repository metadata so the
			// raw UPDATE only touches real data columns.
			// Pull column metadata from the *effective* subtype repository so the
			// UPDATE set also includes columns that only the target subtype declares
			// (e.g. home-control's category / suggestionsEnabled / statusWidgets live
			// on RoomSpaceEntity / ZoneSpaceEntity, not the abstract base).
			const columnPropertyNames = new Set(
				this.dataSource.getRepository(effectiveMapping.class).metadata.columns.map((col) => col.propertyName),
			);
			const rawUpdate: Record<string, unknown> = { type: effectiveType };
			for (const [key, value] of Object.entries(updateFields)) {
				if (columnPropertyNames.has(key)) {
					rawUpdate[key] = value;
				}
			}
			// The `parent_id` transform on the DTO collapses null into undefined, so an
			// explicit null clear would be dropped by `omitBy(..., isUndefined)` above.
			// Mirror the in-memory fix-up for the raw update set().
			if (dtoInstance.parent_id === null) {
				rawUpdate.parentId = null;
			}
			// Pin `category` to the compat-checked `effectiveCategory`. If the
			// target subtype accepts category this persists whatever the compat
			// check endorsed; if the target doesn't accept it the value is null
			// (forced above) and the stale stored value gets wiped.
			if (!Object.prototype.hasOwnProperty.call(rawUpdate, 'category')) {
				rawUpdate.category = effectiveCategory;
			}
			// Generalized wipe: any column the OLD subtype owned but the NEW
			// subtype doesn't must be reset, otherwise stale values survive
			// on the shared STI table with no way for the client to clear
			// them (the new type's DTO doesn't whitelist those fields).
			// `category` is handled above; this loop covers the rest (e.g.
			// home-control's `suggestionsEnabled` + `statusWidgets` when
			// flipping away to master/entry/signage).
			//
			// The wipe value is plugin-declared because NOT NULL columns need
			// their column default (e.g. `suggestionsEnabled` → `true`),
			// whereas nullable columns can use `null`. Writing a blind `null`
			// across the board would violate NOT NULL constraints on the
			// shared table and surface as a 500.
			//
			// `oldMapping` is hoisted above the first `typeChanged` block; it's
			// guaranteed non-null here because this branch is gated on the same
			// `typeChanged` flag.
			const oldColumns = oldMapping?.subtypeColumns ?? {};
			for (const column of Object.keys(oldColumns)) {
				if (!subtypeOwnsColumn(effectiveMapping, column) && !Object.hasOwn(rawUpdate, column)) {
					rawUpdate[column] = oldColumns[column];
				}
			}
			// Wrap the raw discriminator UPDATE and the subsequent reload in a single
			// transaction so a concurrent update or delete cannot wedge us into a state
			// where the UPDATE committed but the reload observes stale / missing data.
			const { reloaded, moved } = await this.mutateLifecycle(
				id,
				'type-change',
				async (transactionalManager, instrumented) => {
					if (instrumented) await this.assertLifecycleIdentity(transactionalManager, id, originalIdentity);
					await transactionalManager
						.createQueryBuilder()
						.update(SpaceEntity)
						.set(rawUpdate)
						.where('id = :id', { id })
						.execute();
					const fresh = await transactionalManager.findOne(SpaceEntity, { where: { id } });
					if (!fresh) {
						this.logger.error(`Space with id=${id} disappeared during type-change UPDATE`);
						throw new SpacesNotFoundException('Requested space does not exist');
					}
					await this.lifecycle?.reconcile(fresh, transactionalManager);
					// Changing a room to a zone (or back) changes device placement even though
					// the display's space ID stays the same. Roll both changes back on failure.
					const moved = (await this.displayAssignment?.syncSpaceRooms(fresh, transactionalManager)) ?? [];
					return { reloaded: fresh, moved };
				},
			);
			// A type change is always a semantically-meaningful update even when no other
			// field changed: the entity's concrete subtype (and therefore any subscriber
			// branching on it) has flipped, so downstream listeners must be notified.
			this.eventEmitter.emit(EventType.SPACE_UPDATED, reloaded);
			if (moved.length) {
				const devices = await this.deviceRepository.find({ where: { id: In(moved) } });
				for (const device of devices) this.eventEmitter.emit(DevicesEventType.DEVICE_UPDATED, device);
			}
			return reloaded;
		}

		await this.repository.save(space);

		this.logger.debug(`Successfully updated space with id=${space.id}`);

		if (entityFieldsChanged) {
			this.eventEmitter.emit(EventType.SPACE_UPDATED, space);
		}

		return space;
	}

	async remove(id: string): Promise<void> {
		this.logger.debug(`Removing space with id=${id}`);

		const space = await this.getOneOrThrow(id);

		await this.mutateLifecycle(id, 'delete', async (manager, instrumented) => {
			const removed = instrumented ? await this.assertLifecycleIdentity(manager, id, space) : space;
			// Set parentId to null for all child spaces (rooms that belong to this zone)
			await manager
				.createQueryBuilder()
				.update(SpaceEntity)
				.set({ parentId: null })
				.where('parentId = :id', { id })
				.execute();

			// Set roomId to null for all devices in this space (if it's a room)
			await manager
				.createQueryBuilder()
				.update(DeviceEntity)
				.set({ roomId: null })
				.where('roomId = :id', { id })
				.execute();

			// Unassign any displays pointing at this space. Displays now point
			// at any space type (Phase 5 dropped the role=room constraint), so
			// cleanup is not room-specific.
			await manager
				.createQueryBuilder()
				.update(DisplayEntity)
				.set({ spaceId: null })
				.where('spaceId = :id', { id })
				.execute();

			await manager.remove(removed);
		});

		this.logger.debug(`Successfully removed space with id=${id}`);

		this.eventEmitter.emit(EventType.SPACE_DELETED, { id });
	}

	private mutateLifecycle<T>(
		id: string,
		kind: 'delete' | 'type-change',
		work: (manager: EntityManager, instrumented: boolean) => Promise<T>,
	): Promise<T> {
		return this.lifecycle
			? this.lifecycle.mutate(this.dataSource, id, kind, work)
			: this.dataSource.transaction((manager) => work(manager, false));
	}

	/** A pre-lock lookup is descriptive; only the reserved manager may authorize lifecycle mutation. */
	private async assertLifecycleIdentity(
		manager: EntityManager,
		id: string,
		expected: Pick<SpaceEntity, 'type' | 'createdAt' | 'updatedAt'>,
	): Promise<SpaceEntity> {
		const current = await manager.findOneBy(SpaceEntity, { id });
		if (!current) throw new SpacesNotFoundException('Requested space does not exist');
		const timestamp = (value: Date | string | null) => (value instanceof Date ? value.getTime() : value);
		if (
			current.type !== expected.type ||
			timestamp(current.createdAt) !== timestamp(expected.createdAt) ||
			timestamp(current.updatedAt) !== timestamp(expected.updatedAt)
		)
			throw new SpacesValidationException('Space changed before lifecycle mutation; reload and retry.');
		return current;
	}

	async findDevicesBySpace(spaceId: string): Promise<DeviceEntity[]> {
		this.logger.debug(`Fetching devices for space with id=${spaceId}`);

		// Verify space exists
		const space = await this.getOneOrThrow(spaceId);

		// Hidden devices are left out of both branches. Every caller of this is a user-facing projection
		// of "what is in this space" — the lighting, covers, climate and sensor role and state services,
		// media capability, Buddy's context, the space device listing — and a hidden device is a physical
		// source a virtual device has replaced. Including it shows and counts the source beside its
		// replacement, and lets a command reach the source directly, bypassing the abstraction that
		// replaced it. Callers that want the full set ask the devices service, which still defaults to
		// returning everything.
		if (space.type === SpaceType.ROOM) {
			// Rooms have directly assigned devices via roomId
			const devices = await this.deviceRepository.find({
				where: { roomId: spaceId, hidden: false },
				relations: ['channels', 'channels.properties'],
				order: { name: 'ASC' },
			});

			this.logger.debug(`Found ${devices.length} devices in room`);

			return devices;
		} else {
			// Zones have devices via junction table
			const devices = (await this.deviceZonesService.getZoneDevices(spaceId)).filter((device) => !device.hidden);

			this.logger.debug(`Found ${devices.length} devices in zone`);

			return devices;
		}
	}

	async findVisibleDeviceSummariesBySpace(spaceId: string, limit: number): Promise<VisibleDeviceSummaryPage> {
		const space = await this.getOneOrThrow(spaceId);
		const scope = await this.resolveSnapshotScope(space);

		return this.devicesService.findVisibleSummaryPage(limit, scope.deviceScope);
	}

	async resolveSnapshotScope(space: SpaceEntity): Promise<SpaceSnapshotScope> {
		if (space.type === SpaceType.MASTER) {
			return { deviceScope: {}, wholeHome: true };
		}

		if (space.type === SpaceType.ROOM) {
			return { deviceScope: { roomIds: [space.id] }, sceneSpaceIds: [space.id], wholeHome: false };
		}

		if (space.type === SpaceType.ENTRY) {
			return {
				deviceScope: { roomIds: [] },
				securityDeviceScope: {},
				sceneSpaceIds: [],
				wholeHome: false,
			};
		}

		if (space.type !== SpaceType.ZONE) {
			return { deviceScope: { roomIds: [] }, sceneSpaceIds: [], wholeHome: false };
		}

		const category = (space as { category?: string | null }).category ?? null;

		if (!isFloorZoneCategory(category)) {
			return { deviceScope: { zoneId: space.id }, sceneSpaceIds: [space.id], wholeHome: false };
		}

		const childRooms = await this.repository.find({
			select: { id: true },
			where: { parentId: space.id },
		});
		const roomIds = childRooms.map((room) => room.id);

		return { deviceScope: { roomIds }, sceneSpaceIds: [space.id, ...roomIds], wholeHome: false };
	}

	/**
	 * Find multiple devices by their IDs
	 * Returns devices with channels and properties loaded
	 */
	async findDevicesByIds(deviceIds: string[]): Promise<DeviceEntity[]> {
		if (deviceIds.length === 0) {
			return [];
		}

		this.logger.debug(`Fetching ${deviceIds.length} devices by IDs`);

		const devices = await this.deviceRepository.find({
			where: { id: In(deviceIds) },
			relations: ['channels', 'channels.properties'],
		});

		this.logger.debug(`Found ${devices.length} of ${deviceIds.length} requested devices`);

		return devices;
	}

	/**
	 * Check if a device belongs to a space (room or zone)
	 * - For rooms: checks device.roomId
	 * - For zones: checks the zone-device junction table
	 */
	async isDeviceInSpace(spaceId: string, deviceId: string): Promise<boolean> {
		const space = await this.getOneOrThrow(spaceId);

		if (space.type === SpaceType.ROOM) {
			// For rooms, check device.roomId
			const device = await this.deviceRepository.findOne({
				where: { id: deviceId, roomId: spaceId },
			});
			return device !== null;
		} else {
			// For zones, check the junction table
			const zoneDevices = await this.deviceZonesService.getZoneDevices(spaceId);
			return zoneDevices.some((d) => d.id === deviceId);
		}
	}

	async findDisplaysBySpace(spaceId: string): Promise<DisplayEntity[]> {
		this.logger.debug(`Fetching displays for space with id=${spaceId}`);

		// Verify space exists
		await this.getOneOrThrow(spaceId);

		const displays = await this.displayRepository.find({
			where: { spaceId },
			order: { name: 'ASC' },
		});

		this.logger.debug(`Found ${displays.length} displays in space`);

		return displays;
	}

	async bulkAssign(
		spaceId: string,
		bulkAssignDto: BulkAssignDto,
	): Promise<{ devicesAssigned: number; displaysAssigned: number }> {
		this.logger.debug(`Bulk assigning to space with id=${spaceId}`);

		// Verify space exists
		const space = await this.getOneOrThrow(spaceId);

		const dtoInstance = await this.validateDto(BulkAssignDto, bulkAssignDto);

		const requested = [...new Set(dtoInstance.deviceIds ?? [])];
		if (requested.length) {
			if (space.type !== SpaceType.ROOM) {
				throw new SpacesValidationException('Devices can only be assigned to rooms, not zones');
			}

			await this.assertPlacementAllowed(requested);
		}

		const result = await this.assignToSpace(spaceId, dtoInstance.displayIds ?? [], requested);
		if (result.devicesAssigned) {
			const updatedDevices = await this.deviceRepository.find({ where: { id: In(requested) } });
			for (const device of updatedDevices) {
				this.eventEmitter.emit(DevicesEventType.DEVICE_UPDATED, device);
			}
		}

		this.logger.debug(`Successfully bulk assigned to space with id=${spaceId}`);

		return result;
	}

	private async assignToSpace(spaceId: string | null, displayIds: string[], requested: string[] = []) {
		const displays = [...new Set(displayIds)];
		if (!requested.length && !displays.length) return { devicesAssigned: 0, displaysAssigned: 0 };

		// A mixed selection is one transaction. Neither the ordinary devices nor the display registrations
		// may move if the last managed device fails to follow them.
		const write = async (manager: EntityManager) => {
			let devicesAssigned = 0;
			let displaysAssigned = 0;
			if (requested.length) {
				// Repeat the visibility check at the write, in case a virtual device took over a source
				// after the preflight. Throw inside the transaction to undo the other rows in the batch.
				const result = await manager
					.createQueryBuilder()
					.update(DeviceEntity)
					.set({ roomId: spaceId })
					.where('id IN (:...ids)', { ids: requested })
					.andWhere('COALESCE(hidden, 0) = 0')
					.execute();

				devicesAssigned = result.affected || 0;

				// Asked about the hidden rows directly rather than inferred from the count. A row the
				// statement skipped is not necessarily a hidden one: an id naming a device deleted since
				// the client built its selection is skipped too, and reading the shortfall as a hidden
				// device turned that into a placement-lock refusal that rolled back every valid device in
				// the batch. A missing id is simply not assigned, which is what the returned count has
				// always said. Same transaction as the statement, so a device hidden underneath this call
				// is still caught — that is the race this condition exists for.
				const blocked = await manager
					.createQueryBuilder(DeviceEntity, 'device')
					.where('device.id IN (:...ids)', { ids: requested })
					.andWhere('COALESCE(device.hidden, 0) = 1')
					.getCount();

				// Thrown from inside so the transaction rolls back: a caller told its change was refused has
				// to find nothing changed.
				if (blocked > 0) {
					this.logger.error(`Refused bulk assignment: ${blocked} device(s) were hidden while it was being applied`);

					throw new DevicesNotAllowedException(DEVICE_PLACEMENT_LOCKED_MESSAGE);
				}
			}

			if (displays.length) {
				const result = await manager
					.getRepository(DisplayEntity)
					.createQueryBuilder()
					.update()
					.set({ spaceId })
					.where('id IN (:...ids)', { ids: displays })
					.execute();
				displaysAssigned = result.affected || 0;
			}

			return { devicesAssigned, displaysAssigned };
		};

		return displays.length && this.displayAssignment
			? this.displayAssignment.assignDisplays(displays, write)
			: this.deviceRepository.manager.transaction(write);
	}

	async unassignDevices(deviceIds: string[]): Promise<number> {
		this.logger.debug(`Unassigning ${deviceIds.length} devices from their rooms`);

		if (deviceIds.length === 0) {
			return 0;
		}

		await this.assertPlacementAllowed(deviceIds);

		// Same condition and the same transaction on the way out as on the way in: unassigning is a
		// placement change too, a device hidden between the preflight and the statement is as inert for one
		// as for the other, and a refusal has to leave the other devices where they were.
		// De-duplicated for the same reason as the assignment above: `IN` updates a repeated id once, so
		// the count returned would otherwise be short of what the caller named.
		const requested = [...new Set(deviceIds)];

		const unassigned = await this.deviceRepository.manager.transaction(async (manager): Promise<number> => {
			const result = await manager
				.createQueryBuilder()
				.update(DeviceEntity)
				.set({ roomId: null })
				.where('id IN (:...ids)', { ids: requested })
				.andWhere('COALESCE(hidden, 0) = 0')
				.execute();

			const affected = result.affected || 0;

			// Hidden rows counted directly, for the same reason as the assignment above: an id that names
			// nothing is skipped by the statement too, and reading that shortfall as a hidden device
			// refused the whole batch over a device that had simply been deleted.
			const blocked = await manager
				.createQueryBuilder(DeviceEntity, 'device')
				.where('device.id IN (:...ids)', { ids: requested })
				.andWhere('COALESCE(device.hidden, 0) = 1')
				.getCount();

			if (blocked > 0) {
				this.logger.error(`Refused bulk unassignment: ${blocked} device(s) were hidden while it was being applied`);

				throw new DevicesNotAllowedException(DEVICE_PLACEMENT_LOCKED_MESSAGE);
			}

			return affected;
		});
		this.logger.debug(`Unassigned ${unassigned} devices`);

		// Emit DEVICE_UPDATED events so connected clients refresh derived data
		if (unassigned > 0) {
			const updatedDevices = await this.deviceRepository.find({
				where: { id: In(requested) },
			});

			for (const device of updatedDevices) {
				this.eventEmitter.emit(DevicesEventType.DEVICE_UPDATED, device);
			}
		}

		return unassigned;
	}

	async unassignDisplays(displayIds: string[]): Promise<number> {
		this.logger.debug(`Unassigning ${displayIds.length} displays from their spaces`);

		if (displayIds.length === 0) {
			return 0;
		}

		const { displaysAssigned } = await this.assignToSpace(null, displayIds);
		this.logger.debug(`Unassigned ${displaysAssigned} displays`);

		return displaysAssigned;
	}

	/**
	 * Refuses a bulk placement write that targets a hidden device or a registered display.
	 *
	 * `bulkAssign()` and `unassignDevices()` write `roomId` with a raw query builder UPDATE, so they
	 * never reach `DevicesService.update()` and the placement guard living there cannot see them. That
	 * makes this route a way around the rule rather than an exception to it: a hidden device is one a
	 * virtual device has replaced, and its placement belongs to that virtual device regardless of which
	 * endpoint the write arrives on. `POST /spaces/:id/assign` is gated by owner/admin, but that is an
	 * authorization check — it says who may move devices, not which devices may be moved.
	 *
	 * All-or-nothing by design. Skipping the hidden ids and reporting `devicesAssigned: N` for the rest
	 * would be a silent partial write: the caller asked for one thing, got another, and the response
	 * says `success: true`. A refusal naming the offending ids is something the caller can act on.
	 */
	private async assertPlacementAllowed(deviceIds: string[]): Promise<void> {
		const candidates = await this.deviceRepository.find({
			where: [
				{ id: In(deviceIds), hidden: true },
				{ id: In(deviceIds), category: DeviceCategory.DISPLAY },
			],
		});

		for (const device of candidates) assertDeviceOwner(device);

		const hidden = candidates.filter((device) => device.hidden);
		if (hidden.length === 0) {
			return;
		}

		const hiddenIds = hidden.map((device) => device.id);

		this.logger.error(`Refused bulk placement change targeting hidden device(s) id=${hiddenIds.join(', ')}`);

		throw new DevicesNotAllowedException(`${DEVICE_PLACEMENT_LOCKED_MESSAGE} Hidden devices: ${hiddenIds.join(', ')}`);
	}

	/**
	 * Validate parent assignment for a space
	 * - Zones cannot have a parent
	 * - Rooms can only have a zone as parent
	 * - Cannot assign self as parent
	 */
	private async validateParentAssignment(
		spaceType: SpaceType,
		parentId: string | null,
		currentSpaceId?: string,
	): Promise<void> {
		if (parentId === null) {
			return;
		}

		// Only rooms participate in the zone→room hierarchy. Zones are root-level,
		// and synthetic singletons (master, entry) — as well as any future
		// plugin-contributed space types — are also always root-level unless they
		// opt in to the hierarchy. Using an allowlist here means new space types
		// default to the safe "no parent allowed" behavior.
		if (spaceType !== SpaceType.ROOM) {
			this.logger.error(`Spaces of type '${spaceType}' cannot have a parent`);
			throw new SpacesValidationException(
				`Spaces of type '${spaceType}' cannot have a parent. Only rooms can belong to a zone.`,
			);
		}

		// Cannot assign self as parent
		if (currentSpaceId && parentId === currentSpaceId) {
			this.logger.error('Cannot assign space as its own parent');
			throw new SpacesValidationException('A space cannot be its own parent.');
		}

		// Parent must exist and be a zone
		const parent = await this.findOne(parentId);

		if (!parent) {
			this.logger.error(`Parent space with id=${parentId} not found`);
			throw new SpacesNotFoundException('Parent space does not exist.');
		}

		if (parent.type !== SpaceType.ZONE) {
			this.logger.error(`Parent space ${parentId} is not a zone`);
			throw new SpacesValidationException('Parent must be a zone. Rooms can only belong to zones.');
		}
	}

	/**
	 * Read the `category` column straight from the shared physical table,
	 * bypassing TypeORM's subtype hydration. Non-home-control entities
	 * (master/entry/signage) don't declare `@Column() category`, so loading
	 * them as a concrete subtype yields `space.category === undefined` even
	 * when the underlying row still carries a value written before this
	 * column moved off the abstract base. The update flow needs the real
	 * stored value to run an honest category/type compatibility check.
	 */
	private async readRawSpaceCategory(id: string): Promise<string | null> {
		const rows = await this.dataSource.query<{ category: string | null }[]>(
			'SELECT category FROM spaces_module_spaces WHERE id = ? LIMIT 1',
			[id],
		);
		return rows[0]?.category ?? null;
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
			this.logger.error(`Validation failed: ${describeValidationErrors(errors)}`);

			throw new SpacesValidationException('Provided space data is invalid.');
		}

		return dtoInstance;
	}
}
