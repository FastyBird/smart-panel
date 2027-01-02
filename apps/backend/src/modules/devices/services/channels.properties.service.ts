import { validate } from 'class-validator';
import isUndefined from 'lodash.isundefined';
import omitBy from 'lodash.omitby';
import { DataSource, EntityManager, Repository } from 'typeorm';

import { Injectable, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectRepository } from '@nestjs/typeorm';

import { SqliteDataSource, hasCurrentSqliteConnectionLease } from '../../../common/database/sqlite-data-source';
import { createExtensionLogger } from '../../../common/logger/extension-logger.service';
import { buildSqliteFtsNameRankExpression } from '../../../common/utils/sqlite-fts.utils';
import { toInstance } from '../../../common/utils/transform.utils';
import { describeValidationErrors } from '../../../common/validation/validation-errors.utils';
import { type StorageBackendBinding } from '../../storage/services/storage.service';
import {
	ChannelCategory,
	DEVICES_MODULE_NAME,
	DataTypeType,
	DeviceCategory,
	EventType,
	PermissionType,
	PropertyCategory,
} from '../devices.constants';
import {
	DevicesException,
	DevicesNotFoundException,
	DevicesPreconditionFailedException,
	DevicesValidationException,
} from '../devices.exceptions';
import { CreateChannelPropertyDto } from '../dto/create-channel-property.dto';
import { UpdateChannelPropertyDto } from '../dto/update-channel-property.dto';
import { ChannelPropertyEntity } from '../entities/devices.entity';
import { PROPERTY_VALUE_BASELINE, PropertySampleEvidence } from '../models/property-sample.model';
import { PropertyValueState, clonePropertyValueState } from '../models/property-value-state.model';
import { DISPLAY_HOME_CHANNELS } from '../utils/home-property.utils';
import {
	type PropertyCommandValue,
	SUPPORTED_PROPERTY_COMMAND_DATA_TYPES,
	validatePropertyCommandValue,
} from '../utils/property-command-value.utils';
import { resolvePropertyUnit } from '../utils/property-metadata.utils';
import { isPrimaryKeyCollision } from '../utils/unique-constraint.utils';

import {
	type ChannelPropertyTypeMapping,
	ChannelsPropertiesTypeMapperService,
} from './channels.properties-type-mapper.service';
import { CommandLatencyTraceCollectorService } from './command-latency-trace-collector.service';
import { ControllerPublicationContext } from './controller-publication-context';
import { captureCreation, creationMapping } from './creation-capture';
import { DeviceCreationContext } from './device-creation-context';
import { DeviceStructureLockService } from './device-structure-lock.service';
import { ManagedDeviceCleanup, assertChannelParent, assertDeviceOwner } from './managed-device-owner';
import {
	PropertyCommandReceipt,
	PropertyCommandWindowHandle,
	PropertyCommandWindowService,
	isMeasuredLater,
	isSourceCurrent,
} from './property-command-window.service';
import { PropertyMetadataService } from './property-metadata.service';
import { nextSampleIngress } from './property-sample-ingress';
import { PropertyStateCoordinatorService } from './property-state-coordinator.service';
import { PropertyValueSourceRegistryService } from './property-value-source.registry.service';
import { PropertyValueService, type PropertyValueWriteResult } from './property-value.service';

export interface BoundedChannelProperties {
	properties: ChannelPropertyEntity[];
	totals: Record<string, number>;
}

export interface WritablePropertyCandidates {
	properties: ChannelPropertyEntity[];
	total: number;
}

export interface VisibleReadableStateCandidateScope {
	deviceId?: string;
	roomIds?: string[];
	zoneId?: string;
}

export interface VisibleReadableStateCandidatesInput {
	limit: number;
	offset?: number;
	scope?: VisibleReadableStateCandidateScope;
	roomParentId?: string;
	channelCategories?: ChannelCategory[];
	propertyCategories?: PropertyCategory[];
	dataTypes?: DataTypeType[];
}

export interface VisibleReadableStateCandidates {
	properties: ChannelPropertyEntity[];
	total: number;
}

export interface VisiblePropertySearchSummary {
	id: string;
	name: string | null;
	identifier: string | null;
	category: PropertyCategory;
	dataType: DataTypeType;
	permissions: PermissionType[];
	channelId: string;
	channelName: string;
	channelCategory: ChannelCategory;
	deviceId: string;
	deviceName: string;
	deviceCategory: DeviceCategory;
	deviceEnabled: boolean;
	roomId: string | null;
	rankTier: number;
	lexicalScore: number;
}

export interface VisiblePropertySearchSummaryInput {
	match: string;
	offset?: number;
	limit: number;
	rawQuery?: string;
	normalizedQuery?: string;
	normalizedTokens?: string[];
	scope?: {
		roomIds?: string[];
		zoneId?: string;
	};
	roomParentId?: string;
	categories?: PropertyCategory[];
	candidateCapability?: 'read' | 'write';
}

export interface VisiblePropertySearchSummaryPage {
	properties: VisiblePropertySearchSummary[];
	total: number;
}

export interface ChannelPropertyUpdateOptions {
	/** Recheck an ordinary provider scalar's endpoint at value admission. */
	valueIsCurrent?: () => boolean;
	/**
	 * Judged on the stored row as re-read under the same lock the write then holds, before anything is
	 * written. False aborts the update with DevicesPreconditionFailedException. Lets a caller that
	 * decided to write from an earlier read (e.g. "this property is still locally owned") make that
	 * decision atomic with the write: a concurrent structural PATCH needs exclusive admission, so it
	 * cannot change the row between this check and the write.
	 */
	precondition?: (stored: ChannelPropertyEntity) => boolean;
	/** Internal provider evidence; excluded from public DTOs. */
	sampleEvidence?: PropertySampleEvidence;
	/** Provider discovery may use the value path when its validated metadata is unchanged. */
	skipUnchangedMetadata?: boolean;
	strictValuePersistence?: boolean;
	storageBinding?: StorageBackendBinding;
	comparePersistedValue?: boolean;
	expectedPersistedState?: PropertyValueState | null;
	beforeValuePersistence?: () => Promise<void>;
	valueTimestamp?: Date;
	resolveValueTimestamp?: () => Date;
	/** Internal API PATCH receipt. Command-origin writes bypass provider read-back classification. */
	commandOrigin?: {
		readonly handle: PropertyCommandWindowHandle;
		readonly baseline: PropertyValueState;
	};
}

interface WindowedValueCommitResult {
	readonly changed: boolean;
	readonly state: PropertyValueState | null;
	readonly held: boolean;
	readonly forceValueEvent: boolean;
}

interface WindowedValueWriters {
	readonly unwindowed: () => Promise<PropertyValueWriteResult>;
	readonly windowed: () => Promise<PropertyValueWriteResult>;
}

@Injectable()
export class ChannelsPropertiesService implements OnModuleInit, OnModuleDestroy {
	private readonly logger = createExtensionLogger(DEVICES_MODULE_NAME, 'ChannelsPropertiesService');
	private static readonly VISIBLE_READABLE_STATE_CANDIDATE_MAX_LIMIT = 500;
	private commandWindowCleanupTimer: NodeJS.Timeout | null = null;

	constructor(
		@InjectRepository(ChannelPropertyEntity)
		private readonly repository: Repository<ChannelPropertyEntity>,
		private readonly propertiesMapperService: ChannelsPropertiesTypeMapperService,
		private readonly propertyValueService: PropertyValueService,
		private readonly valueSourceRegistry: PropertyValueSourceRegistryService,
		private readonly structureLock: DeviceStructureLockService,
		private readonly propertyStateCoordinator: PropertyStateCoordinatorService,
		private readonly propertyCommandWindowService: PropertyCommandWindowService,
		private readonly dataSource: DataSource,
		private readonly eventEmitter: EventEmitter2,
		@Optional()
		private readonly commandLatencyTraceCollector: CommandLatencyTraceCollectorService = new CommandLatencyTraceCollectorService(),
		@Optional()
		private readonly propertyMetadata?: PropertyMetadataService,
	) {}

	onModuleInit(): void {
		if (this.commandWindowCleanupTimer !== null) {
			return;
		}

		this.commandWindowCleanupTimer = setInterval(() => {
			void this.recoverExpiredCommandWindows().catch((error: unknown) => {
				const message = error instanceof Error ? error.message : 'unknown failure';
				this.logger.error(`Failed to recover an expired property command window: ${message}`);
			});
		}, 500);
		this.commandWindowCleanupTimer.unref();
	}

	onModuleDestroy(): void {
		if (this.commandWindowCleanupTimer !== null) {
			clearInterval(this.commandWindowCleanupTimer);
			this.commandWindowCleanupTimer = null;
		}

		this.propertyCommandWindowService.clear();
	}

	async findAll<TProperty extends ChannelPropertyEntity>(
		channelId?: string | string[],
		type?: string,
	): Promise<TProperty[]> {
		const mapping = type ? this.propertiesMapperService.getMapping<TProperty, any, any>(type) : null;

		const repository = mapping ? this.dataSource.getRepository(mapping.class) : this.repository;

		if (channelId) {
			if (Array.isArray(channelId)) {
				this.logger.debug(`Fetching all properties for channelIds=${channelId.join(', ')}`);

				const properties = (await repository
					.createQueryBuilder('property')
					.innerJoinAndSelect('property.channel', 'channel')
					.innerJoinAndSelect('channel.device', 'device')
					.where('channel.id IN (:...channelIds)', { channelIds: channelId })
					.getMany()) as TProperty[];

				for (const property of properties) property.unit = resolvePropertyUnit(property);

				this.logger.debug(`Found ${properties.length} properties for channelIds=${channelId.join(', ')}`);

				return properties;
			} else {
				this.logger.debug(`Fetching all properties for channelId=${channelId}`);

				const properties = (await repository
					.createQueryBuilder('property')
					.innerJoinAndSelect('property.channel', 'channel')
					.innerJoinAndSelect('channel.device', 'device')
					.where('channel.id = :channelId', { channelId })
					.getMany()) as TProperty[];

				for (const property of properties) property.unit = resolvePropertyUnit(property);

				this.logger.debug(`Found ${properties.length} properties for channelId=${channelId}`);

				return properties;
			}
		}

		this.logger.debug('Fetching all properties');

		const properties = (await repository.find({ relations: ['channel', 'channel.device'] })) as TProperty[];

		for (const property of properties) property.unit = resolvePropertyUnit(property);

		this.logger.debug(`Found ${properties.length} properties`);

		return properties;
	}

	async findBoundedForChannels(
		channelIds: string[],
		perChannelLimit: number,
		strictValues = false,
		propertyCategories?: string[],
	): Promise<BoundedChannelProperties> {
		if (channelIds.length === 0 || propertyCategories?.length === 0) {
			return { properties: [], totals: {} };
		}

		interface PropertyIdRow {
			id: string;
		}

		interface PropertyCountRow {
			channelId: string;
			propertyCount: string | number;
		}

		const placeholders = channelIds.map(() => '?').join(', ');
		const categoryPredicate = propertyCategories
			? `AND property."category" IN (${propertyCategories.map(() => '?').join(', ')})`
			: '';
		const [idRows, countRows] = await Promise.all([
			this.dataSource.query<PropertyIdRow[]>(
				`SELECT ranked."id" AS "id"
				 FROM (
				   SELECT property."id" AS "id",
				          ROW_NUMBER() OVER (
				            PARTITION BY property."channelId"
				            ORDER BY COALESCE(property."name", ''), property."id"
				          ) AS "rowNumber"
				   FROM devices_module_channels_properties property
				   WHERE property."channelId" IN (${placeholders})
				   ${categoryPredicate}
				 ) ranked
				 WHERE ranked."rowNumber" <= ?`,
				[...channelIds, ...(propertyCategories ?? []), perChannelLimit],
			),
			(() => {
				const query = this.repository
					.createQueryBuilder('property')
					.innerJoin('property.channel', 'channel')
					.select('channel.id', 'channelId')
					.addSelect('COUNT(property.id)', 'propertyCount')
					.where('channel.id IN (:...channelIds)', { channelIds });

				if (propertyCategories) {
					query.andWhere('property.category IN (:...propertyCategories)', { propertyCategories });
				}

				return query.groupBy('channel.id').getRawMany<PropertyCountRow>();
			})(),
		]);
		const propertyIds = idRows.map((row) => row.id);
		const properties =
			propertyIds.length === 0
				? []
				: await this.repository
						.createQueryBuilder('property')
						.innerJoinAndSelect('property.channel', 'channel')
						.where('property.id IN (:...propertyIds)', { propertyIds })
						.callListeners(!strictValues)
						.getMany();

		if (strictValues) {
			const values = await this.propertyValueService.readLatestManyStrict(properties);

			for (const property of properties) {
				property.unit = resolvePropertyUnit(property);
				property.value = values.get(property.id) ?? null;
			}
		}

		return {
			properties,
			totals: Object.fromEntries(countRows.map((row) => [row.channelId, Number(row.propertyCount)])),
		};
	}

	async findWritableCandidates(limit: number, offset = 0): Promise<WritablePropertyCandidates> {
		const query = this.repository
			.createQueryBuilder('property')
			.innerJoinAndSelect('property.channel', 'channel')
			.innerJoinAndSelect('channel.device', 'device')
			.where('device.enabled = :enabled', { enabled: true })
			.andWhere('device.hidden = :hidden', { hidden: false })
			.andWhere('property.dataType IN (:...supportedDataTypes)', {
				supportedDataTypes: SUPPORTED_PROPERTY_COMMAND_DATA_TYPES,
			})
			.andWhere(
				'(property.permissions = :readWrite OR property.permissions = :writeOnly ' +
					'OR property.permissions LIKE :readWriteFirst OR property.permissions LIKE :readWriteMiddle ' +
					'OR property.permissions LIKE :readWriteLast OR property.permissions LIKE :writeOnlyFirst ' +
					'OR property.permissions LIKE :writeOnlyMiddle OR property.permissions LIKE :writeOnlyLast)',
				{
					readWrite: PermissionType.READ_WRITE,
					writeOnly: PermissionType.WRITE_ONLY,
					readWriteFirst: `${PermissionType.READ_WRITE},%`,
					readWriteMiddle: `%,${PermissionType.READ_WRITE},%`,
					readWriteLast: `%,${PermissionType.READ_WRITE}`,
					writeOnlyFirst: `${PermissionType.WRITE_ONLY},%`,
					writeOnlyMiddle: `%,${PermissionType.WRITE_ONLY},%`,
					writeOnlyLast: `%,${PermissionType.WRITE_ONLY}`,
				},
			)
			.orderBy('device.name', 'ASC')
			.addOrderBy('channel.name', 'ASC')
			.addOrderBy('property.name', 'ASC')
			.addOrderBy('property.id', 'ASC')
			.callListeners(false)
			.take(limit)
			.skip(offset);
		const [properties, total] = await query.getManyAndCount();

		return { properties, total };
	}

	async findVisibleReadableStateCandidates(
		input: VisibleReadableStateCandidatesInput,
	): Promise<VisibleReadableStateCandidates> {
		const offset = input.offset ?? 0;

		if (!Number.isInteger(input.limit) || input.limit < 0) {
			throw new RangeError('Visible readable state candidate limit must be a non-negative integer');
		}
		if (input.limit > ChannelsPropertiesService.VISIBLE_READABLE_STATE_CANDIDATE_MAX_LIMIT) {
			throw new RangeError(
				`At most ${ChannelsPropertiesService.VISIBLE_READABLE_STATE_CANDIDATE_MAX_LIMIT} visible readable state candidates may be selected at once`,
			);
		}
		if (!Number.isInteger(offset) || offset < 0) {
			throw new RangeError('Visible readable state candidate offset must be a non-negative integer');
		}
		if (
			input.limit === 0 ||
			input.scope?.roomIds?.length === 0 ||
			input.channelCategories?.length === 0 ||
			input.propertyCategories?.length === 0 ||
			input.dataTypes?.length === 0
		) {
			return { properties: [], total: 0 };
		}

		const query = this.repository
			.createQueryBuilder('property')
			.innerJoinAndSelect('property.channel', 'channel')
			.innerJoinAndSelect('channel.device', 'device')
			.where('device.hidden = :hidden', { hidden: false })
			.andWhere('(device.category != :display OR (device.enabled = 1 AND channel.category IN (:...homeChannels)))', {
				display: DeviceCategory.DISPLAY,
				homeChannels: DISPLAY_HOME_CHANNELS,
			})
			.andWhere(
				'(property.permissions = :readOnly OR property.permissions = :readWrite ' +
					'OR property.permissions LIKE :readOnlyFirst OR property.permissions LIKE :readOnlyMiddle ' +
					'OR property.permissions LIKE :readOnlyLast OR property.permissions LIKE :readWriteFirst ' +
					'OR property.permissions LIKE :readWriteMiddle OR property.permissions LIKE :readWriteLast)',
				{
					readOnly: PermissionType.READ_ONLY,
					readWrite: PermissionType.READ_WRITE,
					readOnlyFirst: `${PermissionType.READ_ONLY},%`,
					readOnlyMiddle: `%,${PermissionType.READ_ONLY},%`,
					readOnlyLast: `%,${PermissionType.READ_ONLY}`,
					readWriteFirst: `${PermissionType.READ_WRITE},%`,
					readWriteMiddle: `%,${PermissionType.READ_WRITE},%`,
					readWriteLast: `%,${PermissionType.READ_WRITE}`,
				},
			);

		if (input.scope?.deviceId !== undefined) {
			query.andWhere('device.id = :deviceId', { deviceId: input.scope.deviceId });
		}
		if (input.scope?.roomIds) {
			query.andWhere('device.roomId IN (:...roomIds)', { roomIds: input.scope.roomIds });
		}
		if (input.scope?.zoneId) {
			query
				.innerJoin('device.deviceZones', 'stateCandidateZone')
				.andWhere('stateCandidateZone.zoneId = :zoneId', { zoneId: input.scope.zoneId });
		}
		if (input.roomParentId) {
			query.andWhere(
				'device.roomId IN (SELECT state_candidate_room.id FROM spaces_module_spaces state_candidate_room ' +
					'WHERE state_candidate_room.parentId = :roomParentId)',
				{ roomParentId: input.roomParentId },
			);
		}
		if (input.channelCategories) {
			query.andWhere('channel.category IN (:...channelCategories)', {
				channelCategories: input.channelCategories,
			});
		}
		if (input.propertyCategories) {
			query.andWhere('property.category IN (:...propertyCategories)', {
				propertyCategories: input.propertyCategories,
			});
		}
		if (input.dataTypes) {
			query.andWhere('property.dataType IN (:...dataTypes)', { dataTypes: input.dataTypes });
		}

		const [properties, total] = await query
			.addSelect('COALESCE(property.name, property.identifier, property.id)', 'stateCandidatePropertyOrder')
			.orderBy('device.name', 'ASC')
			.addOrderBy('device.id', 'ASC')
			.addOrderBy('channel.name', 'ASC')
			.addOrderBy('channel.id', 'ASC')
			.addOrderBy('stateCandidatePropertyOrder', 'ASC')
			.addOrderBy('property.id', 'ASC')
			.callListeners(false)
			.take(input.limit)
			.skip(offset)
			.getManyAndCount();

		return { properties, total };
	}

	async searchVisibleSummaryPage(input: VisiblePropertySearchSummaryInput): Promise<VisiblePropertySearchSummaryPage> {
		if (input.limit <= 0 || input.scope?.roomIds?.length === 0 || input.categories?.length === 0) {
			return { properties: [], total: 0 };
		}

		const predicates = [
			'home_context_entity_search_fts.entity_kind = ?',
			'home_context_entity_search_fts MATCH ?',
			'device.hidden = 0',
			// Apply the same privacy boundary before ranking and counting, including searches by name.
			`(device.category != ? OR (device.enabled = 1 AND channel.category IN (${DISPLAY_HOME_CHANNELS.map(() => '?').join(', ')}) AND property.category != ?))`,
		];
		const parameters: Array<string | number> = [
			'property',
			input.match,
			DeviceCategory.DISPLAY,
			...DISPLAY_HOME_CHANNELS,
			PropertyCategory.EVENT,
		];

		if (input.scope?.roomIds) {
			predicates.push(`device."roomId" IN (${input.scope.roomIds.map(() => '?').join(', ')})`);
			parameters.push(...input.scope.roomIds);
		}

		if (input.scope?.zoneId) {
			predicates.push(
				'EXISTS (SELECT 1 FROM devices_module_devices_zones scoped_zone ' +
					'WHERE scoped_zone."deviceId" = device.id AND scoped_zone."zoneId" = ?)',
			);
			parameters.push(input.scope.zoneId);
		}

		if (input.roomParentId) {
			predicates.push(
				'device."roomId" IN (SELECT scoped_room.id FROM spaces_module_spaces scoped_room ' +
					'WHERE scoped_room."parentId" = ?)',
			);
			parameters.push(input.roomParentId);
		}

		if (input.categories) {
			predicates.push(`property.category IN (${input.categories.map(() => '?').join(', ')})`);
			parameters.push(...input.categories);
		}

		if (input.candidateCapability) {
			const permissionFilter = this.buildSearchPermissionFilter(
				input.candidateCapability === 'read'
					? [PermissionType.READ_ONLY, PermissionType.READ_WRITE]
					: [PermissionType.READ_WRITE, PermissionType.WRITE_ONLY],
			);

			predicates.push(permissionFilter.sql);
			parameters.push(...permissionFilter.parameters);

			if (input.candidateCapability === 'write') {
				predicates.push('device.enabled = 1');
				predicates.push(`property."dataType" IN (${SUPPORTED_PROPERTY_COMMAND_DATA_TYPES.map(() => '?').join(', ')})`);
				parameters.push(...SUPPORTED_PROPERTY_COMMAND_DATA_TYPES);
			}
		}

		interface PropertySearchRow extends Omit<
			VisiblePropertySearchSummary,
			'deviceEnabled' | 'rankTier' | 'lexicalScore' | 'permissions'
		> {
			deviceEnabled: boolean | number;
			rankTier: string | number;
			lexicalScore: string | number;
			permissions: string;
		}

		interface CountRow {
			total: string | number;
		}

		const joins = `FROM home_context_entity_search_fts
			 INNER JOIN devices_module_channels_properties property
			   ON property.id = home_context_entity_search_fts.entity_id
			 INNER JOIN devices_module_channels channel ON channel.id = property."channelId"
			 INNER JOIN devices_module_devices device ON device.id = channel."deviceId"`;
		const where = predicates.join('\n AND ');
		const rank = buildSqliteFtsNameRankExpression({
			ftsTable: 'home_context_entity_search_fts',
			vocabularyTable: 'home_context_entity_search_vocab',
			entityIdExpression: 'property.id',
			fallbackName: {
				vocabularyColumn: 'identifier',
				whenPrimaryNameExpression: 'property.name',
			},
			rawQuery: input.rawQuery,
			normalizedQuery: input.normalizedQuery,
			normalizedTokens: input.normalizedTokens,
		});
		const [rows, countRows] = await Promise.all([
			this.dataSource.query<PropertySearchRow[]>(
				`SELECT property.id AS id,
				        property.name AS name,
				        property.identifier AS identifier,
				        property.category AS category,
				        property."dataType" AS "dataType",
				        property.permissions AS permissions,
				        channel.id AS "channelId",
				        channel.name AS "channelName",
				        channel.category AS "channelCategory",
				        device.id AS "deviceId",
				        device.name AS "deviceName",
				        device.category AS "deviceCategory",
				        device.enabled AS "deviceEnabled",
				        device."roomId" AS "roomId",
				        ${rank.sql} AS "rankTier",
				        bm25(home_context_entity_search_fts) AS "lexicalScore"
				 ${joins}
				 WHERE ${where}
				 ORDER BY "rankTier" ASC, "lexicalScore" ASC,
				          LOWER(COALESCE(property.name, property.identifier, property.id)) ASC, property.id ASC
				 LIMIT ? OFFSET ?`,
				[...rank.parameters, ...parameters, input.limit, input.offset ?? 0],
			),
			this.dataSource.query<CountRow[]>(
				`SELECT COUNT(*) AS total
				 ${joins}
				 WHERE ${where}`,
				parameters,
			),
		]);

		return {
			properties: rows.map((row) => ({
				...row,
				deviceEnabled: Boolean(row.deviceEnabled),
				rankTier: Number(row.rankTier),
				lexicalScore: Number(row.lexicalScore),
				permissions: row.permissions.split(',') as PermissionType[],
			})),
			total: Number(countRows[0]?.total ?? 0),
		};
	}

	private buildSearchPermissionFilter(permissions: PermissionType[]): {
		sql: string;
		parameters: string[];
	} {
		const predicate = permissions
			.map(
				() =>
					'(property.permissions = ? OR property.permissions LIKE ? OR property.permissions LIKE ? ' +
					'OR property.permissions LIKE ?)',
			)
			.join(' OR ');

		return {
			sql: `(${predicate})`,
			parameters: permissions.flatMap((permission) => [
				permission,
				`${permission},%`,
				`%,${permission},%`,
				`%,${permission}`,
			]),
		};
	}

	/** Checks the same parent chain as findOne without invoking value/status subscribers. */
	async exists(id: string, channelId?: string): Promise<boolean> {
		const query = this.repository
			.createQueryBuilder('property')
			.innerJoin('property.channel', 'channel')
			.innerJoin('channel.device', 'device')
			.where('property.id = :id', { id });

		if (channelId) {
			query.andWhere('channel.id = :channelId', { channelId });
		}

		return query.getExists();
	}

	async findOne<TProperty extends ChannelPropertyEntity>(
		id: string,
		channelId?: string,
		type?: string,
	): Promise<TProperty | null> {
		const mapping = type ? this.propertiesMapperService.getMapping<TProperty, any, any>(type) : null;

		const repository = mapping ? this.dataSource.getRepository(mapping.class) : this.repository;

		let property: TProperty | null;

		if (channelId) {
			this.logger.debug(`Fetching property with id=${id} for channelId=${channelId}`);

			property = (await repository
				.createQueryBuilder('property')
				.innerJoinAndSelect('property.channel', 'channel')
				.innerJoinAndSelect('channel.device', 'device')
				.where('property.id = :id', { id })
				.andWhere('channel.id = :channelId', { channelId })
				.getOne()) as TProperty | null;

			if (!property) {
				this.logger.debug(`Property with id=${id} for channelId=${channelId} not found`);

				return null;
			}

			this.logger.debug(`Successfully fetched property with id=${id} for channelId=${channelId}`);
		} else {
			property = (await repository
				.createQueryBuilder('property')
				.innerJoinAndSelect('property.channel', 'channel')
				.innerJoinAndSelect('channel.device', 'device')
				.where('property.id = :id', { id })
				.getOne()) as TProperty | null;

			if (!property) {
				this.logger.debug(`Property with id=${id} not found`);

				return null;
			}

			this.logger.debug(`Successfully fetched property with id=${id}`);
		}

		return property;
	}

	async findOneBy<TProperty extends ChannelPropertyEntity>(
		column: 'id' | 'category' | 'identifier' | 'name',
		value: string | number | boolean,
		channelId?: string,
		type?: string,
	): Promise<TProperty | null> {
		const mapping = type ? this.propertiesMapperService.getMapping<TProperty, any, any>(type) : null;

		const repository = mapping ? this.dataSource.getRepository(mapping.class) : this.repository;

		let property: TProperty | null;

		if (channelId) {
			this.logger.debug(`Fetching property with ${column}=${value} for channelId=${channelId}`);

			property = (await repository
				.createQueryBuilder('property')
				.innerJoinAndSelect('property.channel', 'channel')
				.innerJoinAndSelect('channel.device', 'device')
				.where(`property.${column} = :filterBy`, { filterBy: value })
				.andWhere('channel.id = :channelId', { channelId })
				.getOne()) as TProperty | null;

			if (!property) {
				this.logger.debug(`Property with ${column}=${value} for channelId=${channelId} not found`);

				return null;
			}

			this.logger.debug(`Successfully fetched property with ${column}=${value} for channelId=${channelId}`);
		} else {
			property = (await repository
				.createQueryBuilder('property')
				.innerJoinAndSelect('property.channel', 'channel')
				.innerJoinAndSelect('channel.device', 'device')
				.where(`property.${column} = :filterBy`, { filterBy: value })
				.getOne()) as TProperty | null;

			if (!property) {
				this.logger.debug(`Property with ${column}=${value} not found`);

				return null;
			}

			this.logger.debug(`Successfully fetched property with ${column}=${value}`);
		}

		return property;
	}

	captureCreationCatalog(type: string) {
		const api = captureCreation(this, [
			'captureCreationCatalog',
			'create',
			'createCatalog',
			'validateDto',
			'getOneOrThrow',
			'propertiesMapperService',

			'structureLock',
			'dataSource',
			'eventEmitter',
		] as (keyof this)[]);
		const events = captureCreation(this.eventEmitter, ['emit']);
		const mapper = captureCreation(this.propertiesMapperService, ['captureMapping', 'getMapping']);
		const property = mapper.values.captureMapping.call(this.propertiesMapperService, type);
		return { property, current: () => api.current() && events.current() && mapper.current() && property.current() };
	}

	async create<TProperty extends ChannelPropertyEntity, TCreateDTO extends CreateChannelPropertyDto>(
		channelId: string,
		createDto: TCreateDTO,
		creation?: DeviceCreationContext,
	): Promise<TProperty> {
		DeviceCreationContext.assertGenuine(creation);
		if (DeviceCreationContext.isPinned(creation))
			return creation.catalog('property', createDto, (child) => {
				child.assertParent(channelId);
				return this.createCatalog<TProperty, TCreateDTO>(channelId, createDto, child);
			});
		return this.createCatalog<TProperty, TCreateDTO>(channelId, createDto, creation);
	}

	private async createCatalog<TProperty extends ChannelPropertyEntity, TCreateDTO extends CreateChannelPropertyDto>(
		channelId: string,
		createDto: TCreateDTO,
		creation?: DeviceCreationContext,
	): Promise<TProperty> {
		const { type } = createDto;
		creation?.assertType(type);

		if (!type) {
			this.logger.error('Validation failed: Missing required "type" attribute in data.');

			throw new DevicesException('Channel property attribute type is required.');
		}

		const mapping = DeviceCreationContext.isPinned(creation)
			? (creationMapping(creation.mapping('property')) as ChannelPropertyTypeMapping<TProperty, TCreateDTO, any>)
			: this.propertiesMapperService.getMapping<TProperty, TCreateDTO, any>(type);

		const dtoInstance = await DeviceCreationContext.check(creation, () =>
			this.validateDto<TCreateDTO>(mapping.createDto, createDto),
		);

		const errors = await DeviceCreationContext.check(creation, () =>
			validate(dtoInstance, {
				whitelist: true,
				forbidNonWhitelisted: true,
				stopAtFirstError: false,
			}),
		);

		if (errors.length > 0) {
			this.logger.error(
				`Validation failed:Validation failed for channel property creation error=${describeValidationErrors(errors)}`,
			);

			throw new DevicesValidationException('Provided channel property data are invalid.');
		}

		const repository: Repository<TProperty> = creation
			? creation.manager.getRepository(mapping.class)
			: this.dataSource.getRepository(mapping.class);

		if (creation && createDto.value != null)
			throw new DevicesValidationException('Atomic creation cannot seed property values.');
		const property = repository.create(
			toInstance(mapping.class, {
				...dtoInstance,
				channel: channelId,
			}),
		);

		if (!creation) assertDeviceOwner(property);

		// A property whose value is stored under *another* property's key — a virtual device's linked
		// property, say — has no series of its own to seed, and creation dispatches no command that the
		// supplied value could have meant instead (unlike the update path below, whose callers forward
		// the value to the source device's platform). The only thing it could become is a fabricated
		// measurement of the source device: a value in the source's history that its hardware never
		// reported, taking its latest value and trend with it. Refused rather than silently dropped,
		// because a caller that sent a value has to be told it was not, and could not have been, stored.
		//
		// Checked on the built-but-unsaved entity, before `repository.save` below, so a refused create
		// leaves no row behind — and before the `afterCreate` hook, whose implementations may rewrite the
		// very fields this decides on. `null` is not refused: it means "no value", which is precisely
		// what a projection has of its own, and PropertyValueService.write() already treats it as a no-op.
		//
		// The registry answers this in core's own terms — "does this property own its series?" — so core
		// stays unaware of any particular plugin, exactly as it does in PropertyValueService.
		if (createDto.value !== undefined && createDto.value !== null && this.valueSourceRegistry.isProjected(property)) {
			this.logger.error('Validation failed: A value cannot be stored on a property that projects another one.');

			throw new DevicesValidationException(
				'Channel property value cannot be set on a property whose value is stored by its source property.',
			);
		}

		// `id` is client-suppliable here as it is on the device and channel creates, and the same two
		// hazards follow. `save()` treats a row whose primary key exists as an *update*, so a create
		// carrying an existing id moved that property under this channel instead of inserting — and
		// `DevicesService.create()`'s rollback then removed it as one of its own, destroying a property
		// the request had nothing to do with. Asked of the base repository, because a collision with a
		// property of *another* type is the same collision: ids are unique across the table.
		if (property.id) {
			const existing = creation
				? await DeviceCreationContext.check(creation, () =>
						creation.manager
							.createQueryBuilder(ChannelPropertyEntity, 'row')
							.select('row.id')
							.where('row.id = :id', { id: property.id })
							.callListeners(false)
							.getOne(),
					)
				: await DeviceCreationContext.check(creation, () => this.repository.findOne({ where: { id: property.id } }));

			if (existing) {
				this.logger.error(
					`[VALIDATION FAILED] Channel property id=${property.id} already exists, refusing to create over it`,
				);

				throw new DevicesValidationException(
					`Channel property with id=${property.id} already exists. Creating a channel property with an id already in use is not allowed.`,
				);
			}
		}

		// Hook and insert together under the structure lock. What the type owner judges below is decided
		// against the device's *category* — a projection is compared to the spec slot that category
		// defines — and a device PATCH judges the reverse: the channels and properties the device already
		// has, against the category it is about to store. Each reads what the other is about to change,
		// so a property validated against the old category could commit inside the window a
		// recategorisation had already judged (see DeviceStructureLockService).
		return this.structureLock.runExclusive(async (): Promise<TProperty> => {
			const persist = async (manager?: EntityManager): Promise<TProperty> => {
				const writeRepository = manager ? manager.getRepository(mapping.class) : repository;
				await DeviceCreationContext.check(creation, () =>
					assertChannelParent(manager ?? this.dataSource.manager, channelId, property),
				);

				// The type owner's last look at the row before it exists — the only point at which an
				// invariant spanning the property and the channel it is being attached to is decidable, since
				// `channelId` is a route parameter and never reaches the create DTO. Throwing here persists
				// nothing.
				if (mapping.beforeCreate) {
					if (manager)
						await DeviceCreationContext.check(creation, () => mapping.beforeCreate(property, channelId, manager));
					else await DeviceCreationContext.check(creation, () => mapping.beforeCreate(property, channelId));
				}

				// Inserted, not saved: the check above closes the collision only for a caller who is alone,
				// and two requests carrying the same client-generated uuid can both pass it before either
				// writes. `insert()` always issues an INSERT, so the primary key constraint decides.
				await DeviceCreationContext.check(creation, () =>
					(creation
						? writeRepository
								.createQueryBuilder()
								.insert()
								.values(property as unknown as Parameters<Repository<TProperty>['insert']>[0])
								.updateEntity(false)
								.execute()
						: writeRepository.insert(property as unknown as Parameters<Repository<TProperty>['insert']>[0])
					).catch((error: unknown) => {
						if (isPrimaryKeyCollision(error)) {
							this.logger.error(
								`[VALIDATION FAILED] Channel property id=${property.id} was created concurrently by another request`,
							);

							throw new DevicesValidationException(
								`Channel property with id=${property.id} already exists. Creating a channel property with an id already in use is not allowed.`,
							);
						}

						throw error;
					}),
				);

				return property;
			};
			const raw = creation
				? await DeviceCreationContext.check(creation, () => persist(creation.manager))
				: mapping.withStructuralWrite
					? await DeviceCreationContext.check(creation, () => mapping.withStructuralWrite(persist))
					: await DeviceCreationContext.check(creation, () => persist());

			if (!creation && typeof createDto.value !== 'undefined') {
				await DeviceCreationContext.check(creation, () => this.propertyValueService.write(raw, createDto.value));
			}

			let savedProperty = creation
				? await DeviceCreationContext.check(creation, () =>
						creation.manager
							.createQueryBuilder(mapping.class, 'row')
							.where('row.id = :id', { id: property.id })
							.callListeners(false)
							.getOneOrFail(),
					)
				: ((await DeviceCreationContext.check(creation, () => this.getOneOrThrow(property.id))) as TProperty);

			if (mapping.afterCreate && !creation) {
				await DeviceCreationContext.check(creation, () => mapping.afterCreate(savedProperty));

				savedProperty = (await DeviceCreationContext.check(creation, () =>
					this.getOneOrThrow(property.id),
				)) as TProperty;
			}

			if (creation)
				creation.defer(
					async () => {
						creation.assertPublication();
						if (mapping.afterCreate) await mapping.afterCreate(savedProperty);
						creation.assertPublication();
						const published = await this.getOneOrThrow(savedProperty.id);
						creation.assertPublication();
						this.eventEmitter.emit(EventType.CHANNEL_PROPERTY_CREATED, published);
					},
					savedProperty.type === 'virtual' && 'valueOrigin' in savedProperty && savedProperty.valueOrigin === 'derived',
				);
			else this.eventEmitter.emit(EventType.CHANNEL_PROPERTY_CREATED, savedProperty);

			return savedProperty;
		});
	}

	/** Uses exactly the ordinary update/window admission path; evidence is not a public DTO field. */
	reportSample<TProperty extends ChannelPropertyEntity, TUpdateDTO extends UpdateChannelPropertyDto>(
		id: string,
		updateDto: TUpdateDTO,
		evidence: PropertySampleEvidence,
		options: Pick<ChannelPropertyUpdateOptions, 'skipUnchangedMetadata'> = {},
	): Promise<TProperty> {
		const captured = Object.freeze({
			sampledAt: new Date(evidence.sampledAt),
			receivedAt: new Date(evidence.receivedAt),
			provenance: evidence.provenance,
			...(evidence.reportScope ? { reportScope: evidence.reportScope } : {}),
			...(evidence.semanticOrigin ? { semanticOrigin: evidence.semanticOrigin } : {}),
			...(evidence.nativeCoverTagPresent !== undefined
				? { nativeCoverTagPresent: evidence.nativeCoverTagPresent }
				: {}),
			...(evidence.commandObservation ? { commandObservation: evidence.commandObservation } : {}),
			...(evidence.isCurrent ? { isCurrent: evidence.isCurrent } : {}),
			...(evidence.sourceIsCurrent ? { sourceIsCurrent: evidence.sourceIsCurrent } : {}),
			...(evidence.gatewayClockGrant ? { gatewayClockGrant: true as const } : {}),
			...(evidence.revalidate ? { revalidate: evidence.revalidate } : {}),
			...(evidence.baseline ? { baseline: evidence.baseline } : {}),
			...(evidence.observedAt ? { observedAt: new Date(evidence.observedAt) } : {}),
			...(evidence.replay === true ? { replay: true } : {}),
			...(evidence.ageUnknown === true ? { ageUnknown: true } : {}),
			...(evidence.seedOnly ? { seedOnly: Object.freeze({ assertCurrent: evidence.seedOnly.assertCurrent }) } : {}),
			...(evidence.commandEcho === true ? { commandEcho: true } : {}),
			// Arrival order is fixed here, before metadata lookups and the value lock.
			ingressSequence: evidence.ingressSequence ?? nextSampleIngress(),
		});
		return this.update<TProperty, TUpdateDTO>(id, updateDto, { ...options, sampleEvidence: captured });
	}

	async update<TProperty extends ChannelPropertyEntity, TUpdateDTO extends UpdateChannelPropertyDto>(
		id: string,
		updateDto: TUpdateDTO,
		options: ChannelPropertyUpdateOptions = {},
	): Promise<TProperty> {
		const windowGeneration =
			options.commandOrigin?.handle.generation ??
			(this.commandLatencyTraceCollector.isEnabled()
				? this.propertyCommandWindowService.peekGeneration(id)
				: undefined);

		return this.commandLatencyTraceCollector.traceUpdate(
			{
				propertyId: id,
				value: updateDto.value as PropertyCommandValue | undefined,
				windowGeneration,
			},
			() => this.updateInternal<TProperty, TUpdateDTO>(id, updateDto, options),
		);
	}

	private async updateInternal<TProperty extends ChannelPropertyEntity, TUpdateDTO extends UpdateChannelPropertyDto>(
		id: string,
		updateDto: TUpdateDTO,
		options: ChannelPropertyUpdateOptions = {},
	): Promise<TProperty> {
		this.logger.debug(`Updating data source with id=${id}`);
		const valueIsCurrent = options.valueIsCurrent;

		if (this.isValueOnlyUpdate(updateDto, options)) {
			const valueOnlyMapping =
				typeof updateDto.type === 'string'
					? this.getValueOnlyMapping<TProperty, TUpdateDTO>(updateDto.type)
					: undefined;

			if (valueOnlyMapping !== null) {
				const result = await this.updateValueOnly<TProperty, TUpdateDTO>(
					id,
					updateDto,
					valueOnlyMapping,
					options.skipUnchangedMetadata,
					options.sampleEvidence,
					valueIsCurrent,
					options.precondition,
					options.resolveValueTimestamp ?? (() => options.valueTimestamp),
				);

				if ('property' in result) {
					return result.property;
				}

				// Changed metadata or hooks discovered after loading a type-less report need the
				// structural path. Leave shared admission first; the lifecycle barrier forbids upgrades.
				// Disable the optimization on retry so a metadata difference cannot recurse.
				return this.updateInternal<TProperty, TUpdateDTO>(id, { ...updateDto, type: result.type } as TUpdateDTO, {
					...options,
					skipUnchangedMetadata: false,
				});
			}
		}

		const property = await this.getOneOrThrow(id);

		const mapping = this.propertiesMapperService.getMapping<TProperty, any, TUpdateDTO>(property.type);

		const dtoInstance = await this.validateDto<TUpdateDTO>(mapping.updateDto, updateDto);

		const repository: Repository<TProperty> = this.dataSource.getRepository(mapping.class);

		// Get the fields to update from DTO (excluding undefined values)
		const updateFields = omitBy(toInstance(mapping.class, dtoInstance), isUndefined);

		// The type owner's last look at the merged row, before anything is written — the only point at
		// which an invariant spanning a field the PATCH sent and a field it did not is decidable.
		// Same lock as the create path above, for the same reason: a PATCH can move a property's data
		// type or permissions, which is exactly what a device recategorisation judges its structure by.
		// The ticket remains held through value persistence and readback as well. Stale pruning removes
		// the row under this same lock; releasing after save would let pruning delete the property and its
		// history before this PATCH resumed and appended an orphaned measurement for the deleted id.
		return this.structureLock.runExclusive(async (): Promise<TProperty> => {
			let entityFieldsChanged = false;
			const persist = async (manager?: EntityManager): Promise<TProperty> => {
				// Re-read after acquiring the ticket. Stale pruning may have removed the row while this update
				// was validating; saving the earlier entity would otherwise insert it again.
				const current = manager
					? await manager
							.getRepository(mapping.class)
							.findOne({ where: { id } as never, relations: ['channel', 'channel.device'] })
					: ((await this.getOneOrThrow(id)) as TProperty);
				if (!current) throw new DevicesNotFoundException(`Channel property with id=${id} does not exist.`);
				this.assertPrecondition(current, options.precondition);
				const previousCanonicalPropertyId = this.valueSourceRegistry.resolve(current);
				entityFieldsChanged = this.hasEntityFieldChanges(current, updateFields);
				if (entityFieldsChanged) {
					// Shared live-report admission has drained. Finish accepted old-type/source history
					// before changing the catalog so it cannot arrive after remapping or recategorization.
					await this.propertyValueService.flushHistory();
				}
				Object.assign(current, updateFields);
				if (entityFieldsChanged) {
					const nextCanonicalPropertyId = this.valueSourceRegistry.resolve(current);

					if (nextCanonicalPropertyId !== previousCanonicalPropertyId) {
						this.propertyCommandWindowService.cancel(previousCanonicalPropertyId);
						this.propertyCommandWindowService.cancel(nextCanonicalPropertyId);
					}
				}

				if (mapping.beforeUpdate) {
					if (manager) await mapping.beforeUpdate(current, manager);
					else await mapping.beforeUpdate(current);
				}

				return await (manager ? manager.getRepository(mapping.class) : repository).save(current);
			};
			const raw = mapping.withStructuralWrite ? await mapping.withStructuralWrite(persist) : await persist();

			// Track if value actually changed
			//
			// Deliberately not mirroring create()'s refusal above for a projected property. Service-level
			// updates can carry provider measurements, while the REST controllers remove command values and
			// dispatch them through PropertyCommandService instead. A projected property still owns no series,
			// so PropertyValueService.write() drops any value here and leaves the source's own report to record
			// what the hardware actually did.
			let valueChanged = false;
			let persistedValueState: PropertyValueState | null = null;
			let forceConfirmationValueEvent = false;
			if (typeof updateDto.value !== 'undefined') {
				const valueTimestamp = options.resolveValueTimestamp?.() ?? options.valueTimestamp;
				const writeStrictValue = async (): Promise<PropertyValueWriteResult | null> => {
					if (options.strictValuePersistence && options.comparePersistedValue) {
						return this.propertyValueService.writeStrictIfPersistedDifferent(
							raw,
							updateDto.value,
							options.expectedPersistedState ?? null,
							options.beforeValuePersistence,
							valueTimestamp,
						);
					}

					if (options.strictValuePersistence) {
						await options.beforeValuePersistence?.();

						return this.propertyValueService.writeStrictWithState(
							raw,
							updateDto.value,
							options.storageBinding,
							valueTimestamp,
						);
					}

					return null;
				};
				const writeWithoutWindow = async (): Promise<PropertyValueWriteResult> => {
					if (options.sampleEvidence)
						return this.propertyValueService.writeSampleWithState(raw, updateDto.value, options.sampleEvidence);
					const strictResult = await writeStrictValue();

					if (strictResult !== null) {
						return strictResult;
					}

					return {
						changed: await this.propertyValueService.write(raw, updateDto.value, valueTimestamp),
						state: null,
					};
				};
				const writeWithWindow = async (): Promise<PropertyValueWriteResult> => {
					if (options.sampleEvidence)
						return this.propertyValueService.writeSampleWithState(raw, updateDto.value, options.sampleEvidence);
					const strictResult = await writeStrictValue();

					return strictResult ?? this.propertyValueService.writeWithState(raw, updateDto.value, valueTimestamp);
				};
				const guardedWrite =
					valueIsCurrent && !options.sampleEvidence && !options.strictValuePersistence
						? () => this.propertyValueService.writeLiveWithState(raw, updateDto.value, valueTimestamp, valueIsCurrent)
						: undefined;
				const windowed =
					options.commandOrigin === undefined
						? await this.commitWindowedProviderValue(
								raw,
								updateDto.value,
								{
									unwindowed: guardedWrite ?? writeWithoutWindow,
									windowed: guardedWrite ?? writeWithWindow,
								},
								options.sampleEvidence,
								valueIsCurrent,
							)
						: await this.commitCommandOriginValue(raw, updateDto.value, options.commandOrigin, writeWithWindow);
				valueChanged = windowed.changed;
				persistedValueState = windowed.state;
				forceConfirmationValueEvent = windowed.forceValueEvent;
				this.commandLatencyTraceCollector.recordWriteComplete(raw, {
					changed: windowed.changed,
					held: windowed.held,
				});
				if (windowed.held) {
					this.commandLatencyTraceCollector.recordSuppressed(
						raw,
						'The provider report was held by the command window.',
					);
				}
			}
			const strictValueEventEmitted = options.strictValuePersistence === true && valueChanged;
			const confirmationValueEventEmitted = forceConfirmationValueEvent && !strictValueEventEmitted;

			if (strictValueEventEmitted) {
				// Persistence is already durable. Publish before post-update readback/hooks so a later failure
				// cannot make an idempotent retry skip the only value event for this measurement.
				raw.value = persistedValueState;
				this.publishValueSet(raw);
			} else if (confirmationValueEventEmitted) {
				raw.value = persistedValueState;
				this.publishValueSet(raw);
			}

			let updatedProperty = (await this.getOneOrThrow(property.id)) as TProperty;

			if (mapping.afterUpdate) {
				await mapping.afterUpdate(updatedProperty);

				updatedProperty = (await this.getOneOrThrow(property.id)) as TProperty;
			}

			this.logger.debug(`Successfully updated property with id=${updatedProperty.id}`);

			// Emit separate events for structural changes vs value-only changes
			// This allows listeners to differentiate between metadata updates (which may require cache invalidation)
			// and value updates (which don't need cache invalidation)
			if (entityFieldsChanged) {
				// Metadata changed - emit CHANNEL_PROPERTY_UPDATED (covers both metadata and value changes)
				this.eventEmitter.emit(EventType.CHANNEL_PROPERTY_UPDATED, updatedProperty);
			} else if (valueChanged && !strictValueEventEmitted && !confirmationValueEventEmitted) {
				// Only value changed - emit CHANNEL_PROPERTY_VALUE_SET
				this.publishValueSet(updatedProperty);
			}

			return updatedProperty;
		});
	}

	private assertPrecondition(
		stored: ChannelPropertyEntity,
		precondition: ChannelPropertyUpdateOptions['precondition'],
	): void {
		if (precondition && !precondition(stored)) {
			throw new DevicesPreconditionFailedException(
				`Channel property with id=${stored.id} no longer satisfies the update's precondition.`,
			);
		}
	}

	/** Keeps diagnostic capture synchronous and immediately adjacent to the existing value event. */
	private publishValueSet(property: ChannelPropertyEntity): void {
		this.commandLatencyTraceCollector.recordSourcePublication(property);
		this.eventEmitter.emit(EventType.CHANNEL_PROPERTY_VALUE_SET, property);
	}

	private publishProviderValue(
		property: ChannelPropertyEntity,
		result: PropertyValueWriteResult,
		evidence?: PropertySampleEvidence,
		forceValueEvent = false,
	): void {
		// Rejected reports have no replacement state. Keep the existing read-back.
		if (result.state === null) return;
		if (evidence?.revalidate && (evidence.isCurrent?.() === false || evidence.sourceIsCurrent?.() === false)) return;
		property.value = this.snapshotValueState(result.state);
		const baseline = evidence?.baseline?.() === true;
		if (baseline) Object.defineProperty(property.value, PROPERTY_VALUE_BASELINE, { value: true });
		if (result.changed || forceValueEvent) {
			this.publishValueSet(property);
		} else if (baseline) {
			// Recovery to an unchanged value restores availability without another scalar change.
			this.eventEmitter.emit(EventType.CHANNEL_PROPERTY_VALUE_STATE_CHANGED, property);
		}
	}

	private async updateValueOnly<TProperty extends ChannelPropertyEntity, TUpdateDTO extends UpdateChannelPropertyDto>(
		id: string,
		updateDto: TUpdateDTO,
		knownMapping: ChannelPropertyTypeMapping<TProperty, any, TUpdateDTO> | undefined,
		skipUnchangedMetadata = false,
		evidence?: PropertySampleEvidence,
		valueIsCurrent?: () => boolean,
		precondition?: ChannelPropertyUpdateOptions['precondition'],
		resolveValueTimestamp?: () => Date | undefined,
	): Promise<{ property: TProperty } | { type: string }> {
		return this.structureLock.runShared(() =>
			this.propertyStateCoordinator.run(id, async (): Promise<{ property: TProperty } | { type: string }> => {
				// Read the structural catalog without loading a value. In the default single-writer mode,
				// initialized metadata is served from memory; writeLiveWithState supplies the live value below.
				const current = (await this.findOneForValueUpdate(id)) as TProperty;
				const mapping =
					knownMapping ?? this.propertiesMapperService.getMapping<TProperty, any, TUpdateDTO>(current.type);

				if (mapping.beforeUpdate || mapping.afterUpdate) {
					return { type: current.type };
				}
				const dto = await this.validateDto<TUpdateDTO>(mapping.updateDto, {
					...updateDto,
					type: updateDto.type ?? current.type,
				});

				if (dto.type !== current.type) {
					throw new DevicesValidationException('Provided property type does not match the stored property type.');
				}
				if (skipUnchangedMetadata) {
					const updateFields = omitBy(toInstance(mapping.class, dto), isUndefined);
					if (this.hasEntityFieldChanges(current, updateFields)) {
						// Leave shared admission before taking the structural path. It re-reads the row
						// under exclusive admission, so deletion or remapping cannot resurrect stale data.
						return { type: current.type };
					}
				}
				const value = dto.value;
				if (value === undefined) {
					return { type: current.type };
				}
				// Under shared admission, which a structural PATCH cannot hold at the same time.
				this.assertPrecondition(current, precondition);
				const commit = async (): Promise<{ property: TProperty }> => {
					const valueTimestamp = resolveValueTimestamp?.();
					let publishedAtAcceptance = false;
					const onAccepted = (result: PropertyValueWriteResult): void => {
						publishedAtAcceptance = true;
						this.publishProviderValue(current, result, evidence);
					};
					const write = (): Promise<PropertyValueWriteResult> => {
						if (evidence) return this.propertyValueService.writeSampleWithState(current, value, evidence);
						if (valueIsCurrent)
							return this.propertyValueService.writeLiveWithState(current, value, valueTimestamp, valueIsCurrent);
						return valueTimestamp
							? this.propertyValueService.writeLiveWithState(current, value, valueTimestamp)
							: this.propertyValueService.writeLiveWithState(current, value);
					};
					const result = await this.commitWindowedProviderValue(
						current,
						value,
						{
							// Revocable, unwindowed samples publish at acceptance. Command confirmations
							// still wait for the window decision, which can force a same-value event.
							unwindowed: evidence?.revalidate
								? () => this.propertyValueService.writeSampleWithState(current, value, evidence, onAccepted)
								: write,
							windowed: write,
						},
						evidence,
						valueIsCurrent,
					);
					this.commandLatencyTraceCollector.recordWriteComplete(current, {
						changed: result.changed,
						held: result.held,
					});

					if (result.held) {
						this.commandLatencyTraceCollector.recordSuppressed(
							current,
							'The provider report was held by the command window.',
						);
						return { property: current };
					}

					if (!publishedAtAcceptance) this.publishProviderValue(current, result, evidence, result.forceValueEvent);

					return { property: current };
				};
				const canonicalPropertyId = this.valueSourceRegistry.resolve(current);

				return canonicalPropertyId === id ? commit() : this.propertyStateCoordinator.run(canonicalPropertyId, commit);
			}),
		);
	}

	/**
	 * Classifies a provider report at the serialized value-commit boundary. The writer remains the
	 * existing persistence path, so strict callers retain their storage/CAS behavior while the normal
	 * fast path can hold a stale report before it reaches cache, history, trend, or events.
	 */
	private async commitWindowedProviderValue(
		property: ChannelPropertyEntity,
		value: string | number | boolean | null,
		writers: WindowedValueWriters,
		evidence?: PropertySampleEvidence,
		valueIsCurrent?: () => boolean,
	): Promise<WindowedValueCommitResult> {
		const canonicalPropertyId = this.valueSourceRegistry.resolve(property);
		const isCurrent = () =>
			valueIsCurrent?.() !== false && evidence?.isCurrent?.() !== false && evidence?.sourceIsCurrent?.() !== false;
		if (!isCurrent()) return { changed: false, state: null, held: true, forceValueEvent: false };
		// Protective faults revoke qualification independently of command acknowledgement causality.
		const validation = validatePropertyCommandValue(property, value);

		if (!validation.valid || validation.value === undefined) {
			// A valid measurement that fails only the command step is still a replay to hold while its
			// command is pending or being recovered; invalid measurements keep the fault path below.
			if (
				evidence?.replay === true &&
				(this.propertyCommandWindowService.get(canonicalPropertyId) !== null ||
					this.propertyCommandWindowService.hasRecovery(canonicalPropertyId)) &&
				validatePropertyCommandValue({ ...property, step: null }, value).valid
			)
				return { changed: false, state: null, held: true, forceValueEvent: false };
			const result = await writers.unwindowed();
			// This stored report is newer than a held one, which must not overwrite it when the window expires.
			if (result.state !== null)
				this.propertyCommandWindowService.discardHeld(canonicalPropertyId, evidence?.sampledAt.getTime());

			return { ...result, held: false, forceValueEvent: false };
		}
		// The same for a report with an impossible time or meaning. Held, it would keep out the ones that are right.
		if (evidence && !this.propertyValueService.isSampleAdmissible(property, value, evidence))
			return { ...(await writers.unwindowed()), held: false, forceValueEvent: false };
		const activeWindow = this.propertyCommandWindowService.get(canonicalPropertyId);
		if (
			activeWindow &&
			(evidence || activeWindow.requiresLiveEvidence) &&
			(!evidence ||
				evidence.provenance !== 'live' ||
				evidence.replay === true ||
				!evidence.observedAt ||
				!Number.isFinite(evidence.observedAt.getTime()) ||
				evidence.observedAt.getTime() < activeWindow.openedAt ||
				evidence.observedAt.getTime() > evidence.receivedAt.getTime())
		) {
			// Preserve a legacy report for ordinary recovery, without granting live sample authority
			// or confirming a composite generation from an evidence-less value.
			if (!evidence && activeWindow.state === 'pending') {
				this.propertyCommandWindowService.hold(
					{ canonicalPropertyId, generation: activeWindow.generation },
					{ value: validation.value, receivedAt: Date.now() },
				);
			}
			return { changed: false, state: null, held: true, forceValueEvent: false };
		}

		// A report that arrives at/after the deadline is fresher than a due recovery candidate. Retire
		// that candidate before its write so an old stale report can never replay after this report.
		this.propertyCommandWindowService.expire(canonicalPropertyId);

		const window = this.propertyCommandWindowService.get(canonicalPropertyId);
		if (window === null) {
			// A replay neither supersedes nor races a pending reconciliation: hold it so the recovery
			// (including a rollback) runs first.
			if (evidence?.replay === true && this.propertyCommandWindowService.hasRecovery(canonicalPropertyId))
				return { changed: false, state: null, held: true, forceValueEvent: false };
			// Reports can arrive out of order: the one waiting for its recovery was measured after this one.
			if (this.propertyCommandWindowService.hasNewerRecovery(canonicalPropertyId, evidence?.sampledAt.getTime()))
				return { changed: false, state: null, held: true, forceValueEvent: false };
			const reconcilesCommand = this.propertyCommandWindowService.cancelRecovery(canonicalPropertyId);
			const result = await (reconcilesCommand ? writers.windowed() : writers.unwindowed());

			// Clients may still display the unconfirmed command even when the provider reports the
			// unchanged stored value. Resolve that optimistic state without adding duplicate history.
			if (!isCurrent()) return { changed: false, state: null, held: false, forceValueEvent: false };
			return { ...result, held: false, forceValueEvent: reconcilesCommand && result.state !== null };
		}

		const handle = { canonicalPropertyId, generation: window.generation };
		const receipt = {
			value: validation.value,
			receivedAt: Date.now(),
			...(evidence && { sampledAt: evidence.sampledAt.getTime(), evidence }),
		};

		// Sibling-observation actions can only be confirmed by the core-minted proof context.
		if (window.proofKind === 'cover_action') {
			// Position/slat readings remain physical observations while their command is pending.
			// Persist them normally, without confirming, closing or extending the motor window.
			// Only the core proof context can confirm the exact admitted sibling sample bundle.
			if (evidence && [PropertyCategory.POSITION, PropertyCategory.TILT].includes(property.category)) {
				const result = await writers.unwindowed();
				return { ...result, held: false, forceValueEvent: false };
			}
			return { changed: false, state: null, held: true, forceValueEvent: false };
		}
		const isConfirmation = validation.value === window.commandedValue;

		// A same-value command (or a repeated command generation) can deliberately have an identical
		// previous and commanded value. A valid matching report still confirms that generation; holding it
		// would make a received read-back invisible until expiry.
		if (!isConfirmation && window.previousValue !== null && validation.value === window.previousValue) {
			// A delayed report must not come back later as the current value.
			if (!evidence || !this.propertyValueService.isSampleOutdated(canonicalPropertyId, evidence))
				this.propertyCommandWindowService.hold(handle, receipt);

			return { changed: false, state: null, held: true, forceValueEvent: false };
		}

		// The held report was measured after this one, so this one is no longer the current value.
		if (!isConfirmation && isMeasuredLater(window.heldReceipt, receipt.sampledAt))
			return { changed: false, state: null, held: true, forceValueEvent: false };

		// Unchanged confirmation still resolves optimistic client state; ordinary heartbeats emit no scalar event.
		const firstConfirmation = isConfirmation && window.state === 'pending';
		const result = await writers.windowed();

		if (result.state === null || !isCurrent()) {
			return { changed: false, state: null, held: false, forceValueEvent: false };
		}

		if (isConfirmation) {
			this.propertyCommandWindowService.confirm(handle, receipt);
		} else if (window.requiresLiveEvidence && window.state === 'pending') {
			// A dimmer that fades reports steps on its way. The group keeps waiting for the commanded value.
			this.propertyCommandWindowService.discardHeld(canonicalPropertyId);
		} else {
			this.propertyCommandWindowService.close(handle);
		}

		return { ...result, held: false, forceValueEvent: firstConfirmation };
	}

	/**
	 * Persists a controller-originated optimistic PATCH without treating it as a provider report.
	 * A stale receipt is deliberately a no-op: a newer command or accepted report already owns truth.
	 */
	private async commitCommandOriginValue(
		property: ChannelPropertyEntity,
		value: string | number | boolean | null,
		origin: NonNullable<ChannelPropertyUpdateOptions['commandOrigin']>,
		write: () => Promise<PropertyValueWriteResult>,
	): Promise<WindowedValueCommitResult> {
		if (this.valueSourceRegistry.resolve(property) !== origin.handle.canonicalPropertyId) {
			return { changed: false, state: null, held: false, forceValueEvent: false };
		}

		const window = this.propertyCommandWindowService.get(origin.handle.canonicalPropertyId);
		if (window === null || window.generation !== origin.handle.generation || window.state !== 'pending') {
			return { changed: false, state: null, held: false, forceValueEvent: false };
		}

		const result = await write();

		if (result.changed && result.state !== null) {
			this.propertyCommandWindowService.attachPatchReceipt(origin.handle, {
				baseline: origin.baseline,
				optimisticState: result.state,
			});
		}

		return { ...result, held: false, forceValueEvent: false };
	}

	private async recoverExpiredCommandWindows(): Promise<void> {
		const handles = this.propertyCommandWindowService.sweep();

		for (const handle of handles) {
			await this.structureLock.runShared(() =>
				this.propertyStateCoordinator.run(handle.canonicalPropertyId, async () => {
					const recovery = this.propertyCommandWindowService.getRecovery(handle);
					if (recovery === null) {
						return;
					}

					let property: ChannelPropertyEntity;
					try {
						property = await this.findOneForValueUpdate(handle.canonicalPropertyId);
					} catch (error) {
						if (error instanceof DevicesNotFoundException) {
							this.propertyCommandWindowService.completeRecovery(handle);

							return;
						}

						throw error;
					}

					if (this.valueSourceRegistry.resolve(property) !== handle.canonicalPropertyId) {
						this.propertyCommandWindowService.completeRecovery(handle);

						return;
					}

					const held =
						recovery.heldReceipt !== null ? await this.recoverHeldReport(property, recovery.heldReceipt) : null;
					// A report whose source is gone proves nothing any more. The command stays unconfirmed all the same, so its
					// optimistic value is taken back and clients get the value that remains.
					const result =
						held?.state != null
							? held
							: recovery.patchReceipt !== null
								? await this.propertyValueService.writeStrictIfPersistedDifferent(
										property,
										recovery.patchReceipt.baseline.value,
										recovery.patchReceipt.optimisticState,
									)
								: recovery.heldReceipt !== null
									? { changed: false, state: await this.propertyValueService.readLatest(property) }
									: null;

					// The value is stored now, so publish it even when the recovery ran past its deadline meanwhile:
					// the next equal report counts as unchanged and would never correct the clients.
					if (result === null || result.state === null) {
						return;
					}

					property.value = this.snapshotValueState(result.state);
					// A held provider report resolves the client's optimistic command even if the backend
					// never moved from this value. Publish it once; storage still deduplicates the sample.
					if (result.changed || recovery.heldReceipt !== null) {
						this.eventEmitter.emit(EventType.CHANNEL_PROPERTY_VALUE_SET, property);
					}
					this.propertyCommandWindowService.completeRecovery(handle);
				}),
			);
		}
	}

	/**
	 * Stores a held report as the current value and restores what it proves about the device. Stores nothing and returns
	 * no state when the source of the report is gone.
	 */
	private async recoverHeldReport(
		property: ChannelPropertyEntity,
		receipt: PropertyCommandReceipt,
	): Promise<PropertyValueWriteResult> {
		const { value, sampledAt, evidence } = receipt;

		if (evidence === undefined) return this.propertyValueService.writeWithState(property, value);

		// The property changed while the report was held, so it means nothing any more. This stores no value.
		if (!this.propertyValueService.isSampleAdmissible(property, value, evidence))
			return this.propertyValueService.writeSampleWithState(property, value, evidence);

		const stored = await this.propertyValueService.readLatest(property);

		// A report measured later was stored meanwhile.
		if (this.propertyValueService.isSampleOutdated(property.id, evidence)) return { changed: false, state: stored };

		// Kept at the time of the measurement, but behind the unconfirmed value it replaces: after a restart the latest
		// stored value counts.
		const storedAt = stored?.lastUpdated ? Date.parse(stored.lastUpdated) : NaN;
		const timestamp = new Date(Number.isFinite(storedAt) ? Math.max(sampledAt, storedAt + 1) : sampledAt);
		// The source is checked in the same step that stores the value, after all waiting.
		const result = await this.propertyValueService.writeLiveWithState(property, value, timestamp, () =>
			isSourceCurrent(receipt),
		);

		// The value is stored already. This makes older reports lose against it and qualifies it for controllers, unless
		// a newer request has started meanwhile.
		if (result.state !== null) await this.propertyValueService.writeSampleWithState(property, value, evidence);

		return result;
	}

	async remove(id: string, manager: EntityManager = this.dataSource.manager): Promise<void> {
		const standalone =
			!this.structureLock.hasCurrentStructuralLease() &&
			!hasCurrentSqliteConnectionLease(this.dataSource) &&
			!manager.queryRunner?.isTransactionActive;
		const removeOriginal = () =>
			this.structureLock.runExclusive(
				ControllerPublicationContext.captureCallback(async (): Promise<void> => {
					const property = await manager.findOne<ChannelPropertyEntity>(ChannelPropertyEntity, {
						where: { id },
					});

					if (!property) {
						this.logger.warn(`Property with id=${id} not found during removal (skipping)`);
						return;
					}
					const cleanup = ManagedDeviceCleanup.current(manager);
					assertDeviceOwner(property, cleanup?.owner);
					const remove = async () => {
						this.propertyCommandWindowService.cancel(id);
						this.propertyCommandWindowService.cancel(this.valueSourceRegistry.resolve(property));

						// Capture property entity before removal to preserve ID for event emission
						const propertyForEvent = { ...property };

						// beforeRemove subscribers read the catalog. A standalone deferred transaction
						// could acquire a read lock and then fail to upgrade while another connection writes.
						// Reserve the writer before those reads; borrowed managers keep their original owner.
						if (standalone && manager === this.dataSource.manager && this.dataSource instanceof SqliteDataSource)
							await this.dataSource.transactionWithWriteIntent((scoped) => scoped.remove(property));
						else await manager.remove(property);

						this.logger.log(`Successfully removed property with id=${id}`);

						// Emit event with the property entity captured before removal to preserve ID
						const publish = () => {
							this.eventEmitter.emit(EventType.CHANNEL_PROPERTY_DELETED, propertyForEvent);
						};
						if (cleanup) cleanup.defer(publish);
						else publish();
					};
					// Custody only: deletion grants no new read/publication authority. Nested removals
					// keep their original outer manager and completion owner; never drain under that owner.
					if (standalone && property.type === 'virtual')
						return new ControllerPublicationContext(() => false).run(remove);
					return remove();
				}),
			);
		return standalone ? ControllerPublicationContext.complete(removeOriginal, true) : removeOriginal();
	}

	async getOneOrThrow(id: string): Promise<ChannelPropertyEntity> {
		const property = await this.findOne(id);

		if (!property) {
			this.logger.error(`Property with id=${id} not found`);

			throw new DevicesNotFoundException('Channel property does not exist');
		}

		return property;
	}

	private hasEntityFieldChanges(current: ChannelPropertyEntity, updateFields: object): boolean {
		return Object.keys(updateFields).some((key) => {
			if (key === 'value' || key === 'type') {
				return false;
			}

			const newValue = (updateFields as Record<string, unknown>)[key];
			const existingValue = (current as unknown as Record<string, unknown>)[key];

			if (Array.isArray(newValue) && Array.isArray(existingValue)) {
				return JSON.stringify(newValue) !== JSON.stringify(existingValue);
			}
			if (
				typeof newValue === 'object' &&
				typeof existingValue === 'object' &&
				newValue !== null &&
				existingValue !== null
			) {
				return JSON.stringify(newValue) !== JSON.stringify(existingValue);
			}
			if (newValue === null && existingValue === null) {
				return false;
			}
			if (newValue === null || existingValue === null) {
				return true;
			}

			return newValue !== existingValue;
		});
	}

	private isValueOnlyUpdate<TUpdateDTO extends UpdateChannelPropertyDto>(
		updateDto: TUpdateDTO,
		options: ChannelPropertyUpdateOptions,
	): boolean {
		const keys = Object.keys(updateDto);

		return (
			!options.strictValuePersistence &&
			options.commandOrigin === undefined &&
			updateDto.value !== undefined &&
			Object.prototype.hasOwnProperty.call(updateDto, 'value') &&
			(options.skipUnchangedMetadata || keys.every((key) => key === 'type' || key === 'value'))
		);
	}

	private getValueOnlyMapping<TProperty extends ChannelPropertyEntity, TUpdateDTO extends UpdateChannelPropertyDto>(
		type: string,
	): ChannelPropertyTypeMapping<TProperty, any, TUpdateDTO> | null {
		try {
			const mapping = this.propertiesMapperService.getMapping<TProperty, any, TUpdateDTO>(type);

			return mapping.beforeUpdate || mapping.afterUpdate ? null : mapping;
		} catch {
			return null;
		}
	}

	private async findOneForValueUpdate(id: string): Promise<ChannelPropertyEntity> {
		if (this.propertyMetadata) {
			const property = await this.propertyMetadata.findOne(id);
			if (!property) throw new DevicesNotFoundException('Channel property does not exist');
			return property;
		}

		const property = await this.repository
			.createQueryBuilder('property')
			.innerJoinAndSelect('property.channel', 'channel')
			.innerJoinAndSelect('channel.device', 'device')
			.where('property.id = :id', { id })
			.callListeners(false)
			.getOne();

		if (!property) {
			throw new DevicesNotFoundException('Channel property does not exist');
		}

		property.unit = resolvePropertyUnit(property);

		return property;
	}

	private snapshotValueState(state: PropertyValueState | null): PropertyValueState | null {
		return state === null ? null : clonePropertyValueState(state);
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
			this.logger.error(`Validation failed:${describeValidationErrors(errors)}`);

			throw new DevicesValidationException('Provided property data are invalid.');
		}

		return dtoInstance;
	}
}
