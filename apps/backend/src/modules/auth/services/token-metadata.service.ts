import {
	DataSource,
	EntitySubscriberInterface,
	InsertEvent,
	QueryRunner,
	RemoveEvent,
	TransactionCommitEvent,
	TransactionRollbackEvent,
	UpdateEvent,
} from 'typeorm';

import { Injectable, OnModuleDestroy, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { getEnvValue } from '../../../common/utils/config.utils';
import { DisplayEntity } from '../../displays/entities/displays.entity';
import { UserEntity } from '../../users/entities/users.entity';
import { TokenOwnerType } from '../auth.constants';
import { AccessTokenEntity, LongLiveTokenEntity, RefreshTokenEntity, TokenEntity } from '../entities/auth.entity';
import { refreshFamilyOf } from '../utils/token.utils';

export type AuthenticationToken = Pick<
	LongLiveTokenEntity,
	'id' | 'hashedToken' | 'ownerType' | 'ownerId' | 'revoked' | 'expiresAt' | 'rotatedAt'
>;
export interface AuthenticationAccessToken {
	id: string;
	revoked: boolean;
	expiresAt: Date | null;
	owner: Pick<UserEntity, 'id' | 'role'> | null;
	refreshRevoked: boolean;
	/** The login session, i.e. the refresh token family; it stays the same when the tokens are refreshed */
	sessionId: string | null;
}

export const tokenMetadataCapacity = 1_000;

type CachedToken =
	| { kind: 'long-lived'; facts: AuthenticationToken }
	| { kind: 'access'; facts: AuthenticationAccessToken };

type PendingToken = { generation: number; promise: Promise<CachedToken | null> };

/** Bounded credential facts for runtime authentication; never caches an authorization decision or usage telemetry. */
@Injectable()
export class TokenMetadataService implements EntitySubscriberInterface, OnModuleDestroy {
	private readonly enabled: boolean;
	private readonly tokens = new Map<string, CachedToken>();
	private readonly loading = new Map<string, PendingToken>();
	private readonly dirtyTransactions = new Set<QueryRunner>();
	private generation = 0;
	private stopped = false;

	constructor(
		private readonly dataSource: DataSource,
		@Optional() config: ConfigService = new ConfigService(),
	) {
		this.enabled = !getEnvValue<boolean>(config, 'FB_PROPERTY_VALUE_LOCKS_ENABLED', false);
		dataSource.subscribers.push(this);
	}

	/** Returns detached facts; JWT verification, expiry, owner/role and MCP policy checks remain request-local. */
	async findByHash(hash: string): Promise<AuthenticationToken | null> {
		const entry = await this.findCached(`long-lived:${hash}`, async () => {
			const facts = await this.query(hash);
			return facts ? { kind: 'long-lived', facts } : null;
		});
		return entry?.kind === 'long-lived' ? entry.facts : null;
	}

	/** Caches only the presented access credential and its current owner/refresh facts. */
	async findAccessToken(ownerId: string, hash: string): Promise<AuthenticationAccessToken | null> {
		const entry = await this.findCached(JSON.stringify(['access', ownerId, hash]), async () => {
			const token = await this.dataSource
				.getRepository(AccessTokenEntity)
				.createQueryBuilder('token')
				.leftJoinAndSelect('token.owner', 'owner')
				.leftJoinAndSelect('token.children', 'children')
				.select([
					'token.id',
					'token.revoked',
					'token.expiresAt',
					'owner.id',
					'owner.role',
					'children.id',
					'children.revoked',
					'children.familyId',
				])
				.where('owner.id = :ownerId', { ownerId })
				.andWhere('token.hashedToken = :hash', { hash })
				.getOne();
			if (!token) return null;
			const refreshToken = token.children.find((child) => child instanceof RefreshTokenEntity);
			return {
				kind: 'access',
				facts: {
					id: token.id,
					revoked: token.revoked,
					expiresAt: token.expiresAt,
					owner: token.owner ? { id: token.owner.id, role: token.owner.role } : null,
					// Preserve the entity's missing/multiple refresh-child rejection before retaining any facts.
					refreshRevoked: token.revoked || token.refreshToken.revoked,
					sessionId: refreshToken ? refreshFamilyOf(refreshToken) : null,
				},
			};
		});
		return entry?.kind === 'access' ? entry.facts : null;
	}

	private async findCached(key: string, query: () => Promise<CachedToken | null>): Promise<CachedToken | null> {
		while (true) {
			if (!this.enabled || this.stopped || this.dirtyTransactions.size > 0) return query();
			const cached = this.tokens.get(key);
			if (cached) {
				// Refresh LRU order; expiration is still checked by the caller on every request.
				this.tokens.delete(key);
				if (!cached.facts.expiresAt || cached.facts.expiresAt.getTime() >= Date.now()) this.tokens.set(key, cached);
				return this.copy(cached);
			}
			const generation = this.generation;
			let pending = this.loading.get(key);
			if (!pending || pending.generation !== generation) {
				// Invalid credentials and concurrent cold misses must not create an unbounded pending map.
				if (!pending && this.loading.size >= tokenMetadataCapacity) return query();
				pending = { generation, promise: query() };
				this.loading.set(key, pending);
			}
			try {
				const token = await pending.promise;
				if (generation !== this.generation) continue;
				if (
					token &&
					!token.facts.revoked &&
					(token.kind !== 'access' || !token.facts.refreshRevoked) &&
					(!token.facts.expiresAt || token.facts.expiresAt.getTime() >= Date.now()) &&
					!this.stopped &&
					this.dirtyTransactions.size === 0
				) {
					if (!this.tokens.has(key) && this.tokens.size >= tokenMetadataCapacity) {
						const oldest: unknown = this.tokens.keys().next().value;
						if (typeof oldest === 'string') this.tokens.delete(oldest);
					}
					this.tokens.set(key, token);
				}
				return token ? this.copy(token) : null;
			} finally {
				if (this.loading.get(key) === pending) this.loading.delete(key);
			}
		}
	}

	/** Explicit escape hatch for administrative raw SQL/bulk clears that bypass TypeORM subscribers. */
	invalidate(): void {
		this.generation++;
		this.tokens.clear();
	}

	beforeInsert(event: InsertEvent<unknown>): void {
		this.mutation(event);
	}
	afterInsert(event: InsertEvent<unknown>): void {
		this.mutation(event);
	}
	beforeRemove(event: RemoveEvent<unknown>): void {
		this.removal(event);
	}
	afterRemove(event: RemoveEvent<unknown>): void {
		this.removal(event);
	}
	beforeUpdate(event: UpdateEvent<unknown>): void {
		if (!this.isUsageOnly(event)) this.mutation(event);
	}
	afterUpdate(event: UpdateEvent<unknown>): void {
		if (!this.isUsageOnly(event)) this.mutation(event);
	}
	afterTransactionCommit(event: TransactionCommitEvent): void {
		this.settled(event.queryRunner);
	}
	afterTransactionRollback(event: TransactionRollbackEvent): void {
		this.settled(event.queryRunner);
	}

	onModuleDestroy(): void {
		this.stopped = true;
		const index = this.dataSource.subscribers.indexOf(this);
		if (index >= 0) this.dataSource.subscribers.splice(index, 1);
		this.invalidate();
		this.dirtyTransactions.clear();
	}

	/** A removed display takes its tokens with it (see `query`); other display changes do not affect credentials. */
	private removal(event: RemoveEvent<unknown>): void {
		if (event.metadata.inheritanceTree.includes(DisplayEntity)) this.drop(event.queryRunner);
		else this.mutation(event);
	}

	private mutation(event: InsertEvent<unknown> | UpdateEvent<unknown> | RemoveEvent<unknown>): void {
		if (!event.metadata.inheritanceTree.some((type) => type === TokenEntity || type === UserEntity)) return;
		this.drop(event.queryRunner);
	}

	private drop(runner: QueryRunner): void {
		if (runner.isTransactionActive) this.dirtyTransactions.add(runner);
		this.invalidate();
	}

	private settled(runner: QueryRunner): void {
		if (!this.dirtyTransactions.has(runner)) return;
		this.invalidate();
		if (!runner.isTransactionActive) this.dirtyTransactions.delete(runner);
	}

	private isUsageOnly(event: UpdateEvent<unknown>): boolean {
		// Accept only the exact partial update emitted by TokenUsageService. Unknown/bulk updates invalidate.
		const keys = Object.keys(event.entity ?? {});
		return (
			event.metadata.inheritanceTree.includes(LongLiveTokenEntity) && keys.length === 1 && keys[0] === 'lastUsedAt'
		);
	}

	private async query(hash: string): Promise<AuthenticationToken | null> {
		const token = await this.dataSource.getRepository(LongLiveTokenEntity).findOne({
			select: {
				id: true,
				hashedToken: true,
				ownerType: true,
				tokenOwnerId: true,
				revoked: true,
				expiresAt: true,
				rotatedAt: true,
			},
			where: { hashedToken: hash },
		});
		// The token of a deleted display is not a credential. Deleting a display also revokes its tokens, so this
		// matters for tokens that were left live, such as those of displays deleted before that was the case.
		if (
			token?.ownerType === TokenOwnerType.DISPLAY &&
			token.ownerId &&
			!(await this.dataSource.getRepository(DisplayEntity).existsBy({ id: token.ownerId }))
		) {
			return null;
		}
		return token
			? {
					id: token.id,
					hashedToken: token.hashedToken,
					ownerType: token.ownerType,
					ownerId: token.ownerId,
					revoked: token.revoked,
					expiresAt: token.expiresAt,
					rotatedAt: token.rotatedAt,
				}
			: null;
	}

	private copy(token: CachedToken): CachedToken {
		// Facts contain only plain records, scalar values and dates; never retain ORM entities or passwords.
		return structuredClone(token);
	}
}
