import { validate } from 'class-validator';
import isUndefined from 'lodash.isundefined';
import omitBy from 'lodash.omitby';
import { DataSource, EntityManager, FindOptionsWhere, In, IsNull, LessThan, Not, Repository } from 'typeorm';

import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';

import { createExtensionLogger } from '../../../common/logger';
import { toInstance } from '../../../common/utils/transform.utils';
import { describeValidationErrors } from '../../../common/validation/validation-errors.utils';
import { UserEntity } from '../../users/entities/users.entity';
import { AUTH_MODULE_NAME, TokenOwnerType } from '../auth.constants';
import { AuthException, AuthNotFoundException, AuthValidationException } from '../auth.exceptions';
import { CreateTokenDto } from '../dto/create-token.dto';
import { UpdateTokenDto } from '../dto/update-token.dto';
import { AccessTokenEntity, LongLiveTokenEntity, RefreshTokenEntity, TokenEntity } from '../entities/auth.entity';
import { hashToken, refreshFamilyOf } from '../utils/token.utils';

import { AuthenticationAccessToken, AuthenticationToken, TokenMetadataService } from './token-metadata.service';
import { TokenUsageService } from './token-usage.service';
import { TokensTypeMapperService } from './tokens-type-mapper.service';

/**
 * Rows removed per transaction by the expired refresh token sweep. Each batch binds up to twice this many values
 * (refresh ids, then their access-token ids), well below SQLite's historical limit of 999 bound parameters.
 */
export const EXPIRED_REFRESH_SWEEP_BATCH_SIZE = 400;

@Injectable()
export class TokensService {
	private readonly logger = createExtensionLogger(AUTH_MODULE_NAME, 'TokensService');

	constructor(
		@InjectRepository(TokenEntity)
		private readonly repository: Repository<TokenEntity>,
		private readonly tokensMapperService: TokensTypeMapperService,
		private readonly dataSource: DataSource,
		private readonly tokenUsageService: TokenUsageService,
		private readonly tokenMetadata: TokenMetadataService,
	) {}

	async findAll<TToken extends TokenEntity>(type?: new (...args: any[]) => TToken): Promise<TToken[]> {
		this.logger.debug('Fetching all tokens');

		const repository = this.dataSource.getRepository(type ?? TokenEntity);
		const typeName = type?.name;

		let queryBuilder = repository.createQueryBuilder('token');

		// Join relations based on token type
		if (typeName === AccessTokenEntity.name) {
			// AccessTokenEntity has owner and children (no parent)
			queryBuilder = queryBuilder
				.leftJoinAndSelect('token.owner', 'owner')
				.leftJoinAndSelect('token.children', 'children');
		} else if (typeName === RefreshTokenEntity.name) {
			// RefreshTokenEntity has owner and parent (no children)
			queryBuilder = queryBuilder.leftJoinAndSelect('token.owner', 'owner').leftJoinAndSelect('token.parent', 'parent');
		}
		// LongLiveTokenEntity has no relations to join

		const tokens = (await queryBuilder.getMany()) as TToken[];

		this.logger.debug(`Found ${tokens.length} tokens`);

		return tokens;
	}

	async findAllByOwner<TToken extends TokenEntity>(
		owner: string,
		type?: new (...args: any[]) => TToken,
	): Promise<TToken[]> {
		this.logger.debug('Fetching all tokens by owner');

		const repository = this.dataSource.getRepository(type ?? TokenEntity);
		const typeName = type?.name;

		let queryBuilder = repository.createQueryBuilder('token');

		if (typeName === LongLiveTokenEntity.name) {
			// LongLiveTokenEntity uses ownerId field directly
			queryBuilder = queryBuilder.where('token.ownerId = :ownerId', { ownerId: owner });
		} else if (typeName === AccessTokenEntity.name) {
			// AccessTokenEntity has owner and children (no parent)
			queryBuilder = queryBuilder
				.leftJoinAndSelect('token.owner', 'owner')
				.leftJoinAndSelect('token.children', 'children')
				.where('owner.id = :ownerId', { ownerId: owner });
		} else if (typeName === RefreshTokenEntity.name) {
			// RefreshTokenEntity has owner and parent (no children)
			queryBuilder = queryBuilder
				.leftJoinAndSelect('token.owner', 'owner')
				.leftJoinAndSelect('token.parent', 'parent')
				.where('owner.id = :ownerId', { ownerId: owner });
		} else {
			// Generic query for unknown types - just filter by owner
			queryBuilder = queryBuilder
				.leftJoinAndSelect('token.owner', 'owner')
				.where('owner.id = :ownerId', { ownerId: owner });
		}

		const tokens = (await queryBuilder.getMany()) as TToken[];

		this.logger.debug(`Found ${tokens.length} tokens`);

		return tokens;
	}

	async findAccessTokenByOwnerAndHash(ownerId: string, hashedToken: string): Promise<AccessTokenEntity | null> {
		// Filter the presented credential before hydrating its owner and refresh relations.
		// Keep all refresh children so the existing refreshToken invariant/revocation check still applies.
		return this.dataSource
			.getRepository(AccessTokenEntity)
			.createQueryBuilder('token')
			.leftJoinAndSelect('token.owner', 'owner')
			.leftJoinAndSelect('token.children', 'children')
			.where('owner.id = :ownerId', { ownerId })
			.andWhere('token.hashedToken = :hashedToken', { hashedToken })
			.getOne();
	}

	/** Looks a refresh token up by its stored hash, with its owner and parent access token. */
	async findRefreshTokenByHash(hashedToken: string): Promise<RefreshTokenEntity | null> {
		return this.dataSource
			.getRepository(RefreshTokenEntity)
			.createQueryBuilder('token')
			.leftJoinAndSelect('token.owner', 'owner')
			.leftJoinAndSelect('token.parent', 'parent')
			.where('token.hashedToken = :hashedToken', { hashedToken })
			.getOne();
	}

	/**
	 * Atomically marks a refresh token as rotated and links its successor, then revokes its parent access token.
	 * Returns false when the token was already revoked or rotated, so exactly one concurrent caller wins. A rotated row
	 * is never claimed again, even if its revoked flag was cleared later.
	 */
	async claimRefreshRotation(claim: {
		refreshTokenId: string;
		parentAccessTokenId: string | null;
		successorId: string;
	}): Promise<boolean> {
		const claimed = await this.dataSource.transaction(async (manager) => {
			// Stamped once the write is admitted, so a queued claim does not start its grace period early.
			const rotatedAt = new Date();
			const result = await manager
				.getRepository(RefreshTokenEntity)
				.update(
					{ id: claim.refreshTokenId, revoked: false, rotatedAt: IsNull() },
					{ revoked: true, rotatedAt, successorId: claim.successorId },
				);

			if (result.affected !== 1) {
				return false;
			}

			if (claim.parentAccessTokenId) {
				await manager.getRepository(AccessTokenEntity).update({ id: claim.parentAccessTokenId }, { revoked: true });
			}

			return true;
		});

		this.logger.debug(`Refresh token id=${claim.refreshTokenId} rotation ${claimed ? 'claimed' : 'not claimed'}`);

		return claimed;
	}

	/** Revokes a just-issued access and refresh pair by id, in one transaction. */
	async revokeIssuedPair(accessTokenId: string, refreshTokenId: string): Promise<void> {
		await this.dataSource.transaction(async (manager) => {
			await manager.getRepository(AccessTokenEntity).update({ id: accessTokenId }, { revoked: true });
			await manager.getRepository(RefreshTokenEntity).update({ id: refreshTokenId }, { revoked: true });
		});
	}

	/**
	 * Housekeeping after a rotation. An owner's refresh tokens rotated before the cut-off (the end of their grace
	 * period) lose their access token, which is removed, but the refresh row itself stays as a revoked tombstone until
	 * it expires, so a later replay of it is recognised as reuse and revokes its family. Expired detached tombstones
	 * are removed; an expired row still linked to its access token is left to
	 * {@link removeExpiredRotatedRefreshTokens}, which runs for every owner and removes both. Lookup errors
	 * propagate; a failing row is logged and skipped, and keeps its link to the access token so the next pass retries
	 * it. Returns the number of access tokens and tombstones removed.
	 */
	async removeRotatedRefreshTokens(ownerId: string, rotatedBefore: Date): Promise<number> {
		const repository = this.dataSource.getRepository(RefreshTokenEntity);
		const rotated = await repository.find({
			where: { ownerId, rotatedAt: LessThan(rotatedBefore), parentId: Not(IsNull()) },
		});

		let removed = 0;

		for (const token of rotated) {
			try {
				// One transaction: a failed removal rolls the detach back, so the row is still found next time.
				await this.dataSource.transaction(async (manager) => {
					// Detach first: removing the access token would otherwise cascade to the refresh row.
					await manager
						.getRepository(RefreshTokenEntity)
						.update({ id: token.id }, { parentId: null as unknown as string });
					await manager.getRepository(AccessTokenEntity).delete({ id: token.parentId });
				});

				removed++;
			} catch (error) {
				const err = error as Error;

				this.logger.warn(
					`Failed to remove the access token of rotated refresh token id=${token.id} userId=${ownerId}`,
					{
						message: err.message,
					},
				);
			}
		}

		try {
			// Only detached tombstones: a row still linked to its access token (rotated within the grace period, or its
			// detach above failed) is left to removeExpiredRotatedRefreshTokens, which removes both rows together.
			const expired = await repository.delete({
				ownerId,
				rotatedAt: Not(IsNull()),
				expiresAt: LessThan(new Date()),
				parentId: IsNull(),
			});

			removed += expired.affected ?? 0;
		} catch (error) {
			const err = error as Error;

			this.logger.warn(`Failed to remove expired rotated refresh tokens userId=${ownerId}`, { message: err.message });
		}

		this.logger.debug(`Removed ${removed} rotated refresh tokens or their access tokens for userId=${ownerId}`);

		return removed;
	}

	/**
	 * Periodic housekeeping, independent of any owner refreshing again: removes every expired rotated refresh
	 * tombstone, together with its access token when it still has one. Returns the number of refresh rows removed.
	 *
	 * Works in batches of at most `batchSize` rows, each in its own transaction, so the `IN` lists (refresh ids, and
	 * their access-token ids) stay below SQLite's bound-parameter limit however many tombstones have piled up, and a
	 * failure in one batch keeps the batches already removed.
	 */
	async removeExpiredRotatedRefreshTokens(
		now: Date = new Date(),
		batchSize: number = EXPIRED_REFRESH_SWEEP_BATCH_SIZE,
	): Promise<number> {
		const size = Math.max(1, Math.floor(batchSize));
		let removed = 0;

		for (;;) {
			const batch = await this.dataSource.transaction(async (manager) => {
				const repository = manager.getRepository(RefreshTokenEntity);
				const expired = await repository.find({
					select: { id: true, parentId: true },
					where: { rotatedAt: Not(IsNull()), expiresAt: LessThan(now) },
					order: { id: 'ASC' },
					take: size,
				});

				if (expired.length === 0) {
					return 0;
				}

				const parentIds = expired
					.map((token) => token.parentId)
					.filter((id): id is string => typeof id === 'string' && id !== '');

				await repository.delete({ id: In(expired.map((token) => token.id)) });

				if (parentIds.length > 0) {
					await manager.getRepository(AccessTokenEntity).delete({ id: In(parentIds) });
				}

				return expired.length;
			});

			removed += batch;

			// A short batch was the last one: every row matching the filter has been removed.
			if (batch < size) {
				break;
			}
		}

		this.logger.debug(`Removed ${removed} expired rotated refresh tokens`);

		return removed;
	}

	/**
	 * Revokes every refresh token of a login session (`familyId`, or the root token whose id is the family id) and
	 * their access tokens. Used by logout and by reuse detection. Returns the number of refresh tokens revoked.
	 *
	 * Safe against a concurrent rotation without any locking: the refresh tokens are revoked by one conditional
	 * statement, so every member that exists at that moment is revoked, including a successor a rotation has already
	 * stored. A rotation that claims its token afterwards fails, because its claim requires an unrevoked token, and
	 * drops its pair. The access tokens are revoked second, from the refresh tokens' current links, so they include
	 * the access token of any successor revoked by the first statement. No rotation can interleave inside this: the
	 * SQLite data source gives its one connection to a single owner until that owner's transaction settles, so the
	 * successor insert and the claim each run wholly before or wholly after this transaction.
	 */
	async revokeRefreshFamily(familyId: string): Promise<number> {
		const revoked = await this.dataSource.transaction(async (manager) => {
			const result = await manager
				.createQueryBuilder()
				.update(RefreshTokenEntity)
				.set({ revoked: true })
				.where('familyId = :familyId OR id = :familyId', { familyId })
				.execute();

			// Raw subquery: a query-builder subquery would add the access token's type discriminator to the members.
			const table = manager.getRepository(RefreshTokenEntity).metadata.tablePath;

			await manager
				.createQueryBuilder()
				.update(AccessTokenEntity)
				.set({ revoked: true })
				.where(
					`"id" IN (SELECT "member"."parentId" FROM "${table}" "member" WHERE ("member"."familyId" = :familyId ` +
						`OR "member"."id" = :familyId) AND "member"."parentId" IS NOT NULL)`,
					{ familyId },
				)
				.execute();

			return result.affected ?? 0;
		});

		// Bulk updates: make sure no cached access credential of the family outlives the revocation.
		this.tokenMetadata.invalidate();

		this.logger.debug(`Revoked ${revoked} refresh tokens of family id=${familyId}`);

		return revoked;
	}

	/**
	 * Rotates a display token in one transaction: claims the presented token (marks it revoked and rotated and links
	 * its successor), stores the successor, and revokes every other live token of the display, so the display keeps
	 * exactly one live token. All or nothing: if any statement fails, nothing is written and the presented token stays
	 * live, so the display can retry. Returns false, writing nothing, when the presented token is not a live,
	 * unrotated token of this display (a concurrent refresh rotated it, or a re-pair, revoke or unregister revoked
	 * it). The SQLite data source gives its one connection to a single transaction until it settles, so a concurrent
	 * re-pair's revoke runs wholly before this (the claim fails) or wholly after it (the successor is revoked too).
	 */
	async rotateDisplayToken(rotation: {
		tokenId: string;
		displayId: string;
		successor: { id: string; token: string; expiresAt: Date; name: string; description: string | null };
	}): Promise<boolean> {
		const rotated = await this.dataSource.transaction(async (manager) => {
			const repository = manager.getRepository(LongLiveTokenEntity);
			// Stamped once the write is admitted, so a queued rotation does not start its grace period early.
			const rotatedAt = new Date();
			const claim = await repository.update(
				{
					id: rotation.tokenId,
					ownerType: TokenOwnerType.DISPLAY,
					tokenOwnerId: rotation.displayId,
					revoked: false,
					rotatedAt: IsNull(),
				},
				{ revoked: true, rotatedAt, successorId: rotation.successor.id },
			);

			if (claim.affected !== 1) {
				return false;
			}

			const successor = new LongLiveTokenEntity();

			successor.id = rotation.successor.id;
			// The raw token: the entity's insert listener stores only its hash.
			successor.hashedToken = rotation.successor.token;
			successor.ownerType = TokenOwnerType.DISPLAY;
			successor.tokenOwnerId = rotation.displayId;
			successor.name = rotation.successor.name;
			successor.description = rotation.successor.description;
			successor.expiresAt = rotation.successor.expiresAt;

			await repository.insert(successor);

			await repository.update(
				{
					ownerType: TokenOwnerType.DISPLAY,
					tokenOwnerId: rotation.displayId,
					revoked: false,
					id: Not(rotation.successor.id),
				},
				{ revoked: true },
			);

			return true;
		});

		// Bulk update: make sure no cached credential of the display outlives the rotation.
		this.tokenMetadata.invalidate();

		this.logger.debug(
			`Display token id=${rotation.tokenId} display=${rotation.displayId} ${rotated ? 'rotated' : 'not rotated'}`,
		);

		return rotated;
	}

	async findAllByOwnerType(ownerType: TokenOwnerType): Promise<LongLiveTokenEntity[]> {
		this.logger.debug(`Fetching all long-live tokens by owner type=${ownerType}`);

		const repository = this.dataSource.getRepository(LongLiveTokenEntity);

		const tokens = await repository.find({
			where: { ownerType },
		});

		this.logger.debug(`Found ${tokens.length} long-live tokens`);

		return tokens;
	}

	async findByOwnerId(ownerId: string, ownerType: TokenOwnerType): Promise<LongLiveTokenEntity[]> {
		this.logger.debug(`Fetching long-live tokens for ownerId=${ownerId}, ownerType=${ownerType}`);

		const repository = this.dataSource.getRepository(LongLiveTokenEntity);

		const tokens = await repository.find({
			where: { tokenOwnerId: ownerId, ownerType },
		});

		this.logger.debug(`Found ${tokens.length} long-live tokens`);

		return tokens;
	}

	async revokeByOwnerId(ownerId: string, ownerType: TokenOwnerType, manager?: EntityManager): Promise<void> {
		this.logger.debug(`Revoking all tokens for ownerId=${ownerId}, ownerType=${ownerType}`);

		const repository = (manager ?? this.dataSource).getRepository(LongLiveTokenEntity);

		await repository.update({ tokenOwnerId: ownerId, ownerType }, { revoked: true });

		this.logger.debug(`Successfully revoked tokens for ownerId=${ownerId}`);
	}

	async revokeUserCredentials(userId: string): Promise<void> {
		this.logger.debug(`Revoking all authentication credentials for userId=${userId}`);

		await this.dataSource.transaction(async (manager) => {
			await manager.getRepository(AccessTokenEntity).update({ ownerId: userId }, { revoked: true });
			await manager.getRepository(RefreshTokenEntity).update({ ownerId: userId }, { revoked: true });
			await manager
				.getRepository(LongLiveTokenEntity)
				.update({ tokenOwnerId: userId, ownerType: TokenOwnerType.USER }, { revoked: true });
		});

		this.logger.debug(`Successfully revoked all authentication credentials for userId=${userId}`);
	}

	async revoke(id: string, manager?: EntityManager): Promise<void> {
		const repository = (manager ?? this.dataSource).getRepository(LongLiveTokenEntity);
		const result = await repository.update(id, { revoked: true });

		if (!result.affected) {
			throw new AuthNotFoundException('Requested token does not exist');
		}
	}

	/** Runtime access credential facts; role changes and refresh revocation invalidate the shared cache. */
	findAuthenticationAccessToken(ownerId: string, hashedToken: string): Promise<AuthenticationAccessToken | null> {
		return this.tokenMetadata.findAccessToken(ownerId, hashedToken);
	}

	/** The login session (refresh token family) an access or refresh token belongs to, or null for other tokens. */
	async findSessionId(token: TokenEntity): Promise<string | null> {
		if (token instanceof RefreshTokenEntity) {
			return refreshFamilyOf(token);
		}

		if (!(token instanceof AccessTokenEntity)) {
			return null;
		}

		const refreshToken = await this.dataSource
			.getRepository(RefreshTokenEntity)
			.findOne({ where: { parentId: token.id } });

		return refreshToken ? refreshFamilyOf(refreshToken) : null;
	}

	/** Whether a login session still has a refresh token that is neither revoked nor expired. */
	async isSessionActive(sessionId: string): Promise<boolean> {
		// A token without a family is the root of its own, see `refreshFamilyOf`
		const tokens = await this.dataSource
			.getRepository(RefreshTokenEntity)
			.find({ where: [{ familyId: sessionId }, { id: sessionId }] });

		return tokens.some((token) => !token.revoked && (!token.expiresAt || token.expiresAt >= new Date()));
	}

	/** Runtime credential lookup. Administrative token reads retain fresh telemetry and full entities. */
	findAuthenticationTokenByHash(hashedToken: string): Promise<AuthenticationToken | null> {
		return this.tokenMetadata.findByHash(hashedToken);
	}

	async findOneByHashedToken(hashedToken: string): Promise<LongLiveTokenEntity | null> {
		this.logger.debug('Finding long-live token by hashed value');

		const repository = this.dataSource.getRepository(LongLiveTokenEntity);

		const token = await repository.findOne({
			where: { hashedToken },
		});

		return token ?? null;
	}

	/** Records successful credential use in memory; timestamp persistence is delayed and best effort. */
	recordUsage(token: Pick<LongLiveTokenEntity, 'id' | 'hashedToken'>): void {
		this.tokenUsageService.record(token);
	}

	async findOne<TToken extends TokenEntity>(id: string, type?: new (...args: any[]) => TToken): Promise<TToken | null> {
		return this.findByField('id', id, type);
	}

	async findByHashedToken<TToken extends TokenEntity>(
		token: string,
		type?: new (...args: any[]) => TToken,
	): Promise<TToken | null> {
		this.logger.debug('Finding token by hashed value');

		const hashedToken = hashToken(token);
		const allTokens = await this.findAll(type);

		for (const storedToken of allTokens) {
			if (hashedToken === storedToken.hashedToken) {
				return storedToken;
			}
		}

		return null;
	}

	/**
	 * `options.familyId` is set on a refresh token only (see `RefreshTokenEntity.familyId`). It is a separate argument,
	 * not a DTO field, so the public token API can never choose a family.
	 */
	async create<TToken extends TokenEntity, TCreateDTO extends CreateTokenDto>(
		createDto: TCreateDTO,
		options: { familyId?: string } = {},
	): Promise<TToken> {
		this.logger.debug('Creating new token');

		const { type } = createDto;

		if (!type) {
			this.logger.error('Validation failed: Missing required "type" property in data.');

			throw new AuthException('Token property type is required.');
		}

		// Extract entity relations BEFORE validation/transformation
		// toInstance uses plainToInstance which doesn't handle entity references properly
		let ownerEntity: UserEntity | undefined;
		let parentEntity: AccessTokenEntity | undefined;

		// Check if owner is an entity object (has id property and is not a string)
		if ('owner' in createDto && createDto.owner && typeof createDto.owner === 'object' && 'id' in createDto.owner) {
			ownerEntity = createDto.owner as UserEntity;
			// Remove entity from DTO to prevent issues with transformation
			// eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
			delete (createDto as any).owner;
		}

		// Check if parent is an entity object
		if ('parent' in createDto && createDto.parent && typeof createDto.parent === 'object' && 'id' in createDto.parent) {
			parentEntity = createDto.parent as AccessTokenEntity;
			// Remove entity from DTO to prevent issues with transformation
			// eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
			delete (createDto as any).parent;
		}

		const mapping = this.tokensMapperService.getMapping<TToken, TCreateDTO, any>(type);

		const dtoInstance = await this.validateDto<TCreateDTO>(mapping.createDto, createDto);

		const repository: Repository<TToken> = this.dataSource.getRepository(mapping.class);

		// Indexed lookup: rotated refresh tokens are kept until they expire (reuse detection), so loading every stored
		// token of the type to compare hashes would grow with each refresh.
		const existingToken = await repository.exists({
			where: { hashedToken: hashToken(dtoInstance.token) } as FindOptionsWhere<TToken>,
		});

		if (existingToken) {
			this.logger.warn('Token already exists.');

			throw new AuthException('A token with the same hash already exists.');
		}

		// Build the token entity directly without using toInstance for relations
		// toInstance doesn't properly handle entity references
		const token = new mapping.class();

		// Set scalar properties from DTO
		if (dtoInstance.id) {
			token.id = dtoInstance.id;
		}
		token.hashedToken = dtoInstance.token;
		if (dtoInstance.expiresAt) {
			token.expiresAt = dtoInstance.expiresAt;
		}

		// Set LongLiveToken specific properties
		// eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
		if ('ownerType' in dtoInstance && (dtoInstance as any).ownerType) {
			// eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment
			(token as any).ownerType = (dtoInstance as any).ownerType;
		}
		// eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
		if ('ownerId' in dtoInstance && (dtoInstance as any).ownerId) {
			// Use tokenOwnerId for LongLiveTokenEntity to avoid FK conflict with AccessTokenEntity.ownerId
			// eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment
			(token as any).tokenOwnerId = (dtoInstance as any).ownerId;
		}
		// eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
		if ('name' in dtoInstance && (dtoInstance as any).name) {
			// eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment
			(token as any).name = (dtoInstance as any).name;
		}
		// eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
		if ('description' in dtoInstance && (dtoInstance as any).description !== undefined) {
			// eslint-disable-next-line @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment
			(token as any).description = (dtoInstance as any).description;
		}

		// Set entity relations by setting the foreign key columns directly
		// This is more reliable than setting the relation entity
		if (ownerEntity) {
			// eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
			(token as any).ownerId = ownerEntity.id;
		}

		if (parentEntity) {
			// eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
			(token as any).parentId = parentEntity.id;
		}

		if (options.familyId && token instanceof RefreshTokenEntity) {
			token.familyId = options.familyId;
		}

		// Save the token - save returns the entity with the generated ID
		const savedResult = await repository.save(token);

		// Retrieve the saved token with its full relations
		const savedToken = await this.getOneOrThrow<TToken>(savedResult.id, mapping.class);

		this.logger.debug(`Successfully created token with id=${savedToken.id}`);

		return savedToken;
	}

	async update<TToken extends TokenEntity, TUpdateDTO extends UpdateTokenDto>(
		id: string,
		updateDto: TUpdateDTO,
	): Promise<TToken> {
		this.logger.debug(`Updating token with id=${id}`);

		const token = await this.getOneOrThrow(id);

		const mapping = this.tokensMapperService.getMapping<TToken, any, TUpdateDTO>(token.type);

		const dtoInstance = await this.validateDto<TUpdateDTO>(mapping.updateDto, updateDto);

		const repository: Repository<TToken> = this.dataSource.getRepository(mapping.class);

		Object.assign(token, omitBy(toInstance(mapping.class, dtoInstance), isUndefined));

		await repository.save(token as TToken);

		const updatedToken = await this.getOneOrThrow<TToken>(token.id);

		this.logger.debug(`Successfully updated token with id=${updatedToken.id}`);

		return updatedToken;
	}

	async remove(id: string): Promise<void> {
		this.logger.debug(`Removing token with id=${id}`);

		const token = await this.getOneOrThrow(id);

		await this.repository.remove(token);

		if ('children' in token && Array.isArray(token.children)) {
			for (const child of token.children || []) {
				await this.repository.remove(child as TokenEntity);
			}
		}

		this.logger.log(`Successfully removed token with id=${id}`);
	}

	async getOneOrThrow<TToken extends TokenEntity>(
		id: string,
		type?: new (...args: unknown[]) => TToken,
	): Promise<TToken> {
		const token = await this.findOne<TToken>(id, type);

		if (!token) {
			this.logger.error(`Token with id=${id} not found`);

			throw new AuthNotFoundException('Requested token does not exist');
		}

		return token;
	}

	private async findByField<TToken extends TokenEntity>(
		field: keyof TokenEntity,
		value: string | number | boolean,
		type?: new (...args: any[]) => TToken,
	): Promise<TToken | null> {
		this.logger.debug('Fetching token');

		const repository = this.dataSource.getRepository(type ?? TokenEntity);
		const typeName = type?.name;

		let queryBuilder = repository.createQueryBuilder('token');

		// Join relations based on token type
		if (typeName === AccessTokenEntity.name) {
			// AccessTokenEntity has owner and children (no parent)
			queryBuilder = queryBuilder
				.leftJoinAndSelect('token.owner', 'owner')
				.leftJoinAndSelect('token.children', 'children');
		} else if (typeName === RefreshTokenEntity.name) {
			// RefreshTokenEntity has owner and parent (no children)
			queryBuilder = queryBuilder.leftJoinAndSelect('token.owner', 'owner').leftJoinAndSelect('token.parent', 'parent');
		}
		// LongLiveTokenEntity has no relations to join

		queryBuilder = queryBuilder.where(`token.${field} = :fieldValue`, { fieldValue: value });

		const token = (await queryBuilder.getOne()) as TToken;

		if (!token) {
			this.logger.warn('Token not found');

			return null;
		}

		this.logger.debug('Successfully fetched token');

		return token;
	}

	async createPersonalToken(data: {
		token: string;
		ownerType: TokenOwnerType;
		ownerId: string;
		name: string;
		description: string | null;
		expiresAt: Date | null;
	}): Promise<LongLiveTokenEntity> {
		this.logger.debug('Creating personal access token');

		return this.createLongLiveToken(data);
	}

	async createLongLiveToken(
		data: {
			token: string;
			ownerType: TokenOwnerType;
			ownerId: string;
			name: string;
			description: string | null;
			expiresAt: Date | null;
		},
		manager?: EntityManager,
	): Promise<LongLiveTokenEntity> {
		this.logger.debug(`Creating long-live token for ownerType=${data.ownerType}`);

		const repository = (manager ?? this.dataSource).getRepository(LongLiveTokenEntity);

		const entity = new LongLiveTokenEntity();
		entity.hashedToken = data.token; // Will be hashed by @BeforeInsert
		entity.ownerType = data.ownerType;
		entity.tokenOwnerId = data.ownerId;
		entity.name = data.name;
		entity.description = data.description;
		entity.expiresAt = data.expiresAt;

		const saved = await repository.save(entity);

		const result = await repository.findOne({ where: { id: saved.id } });

		if (!result) {
			throw new AuthException('Failed to create long-live token');
		}

		this.logger.debug(`Created long-live token id=${result.id}`);

		return result;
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

			throw new AuthValidationException('Provided token data are invalid.');
		}

		return dtoInstance;
	}
}
