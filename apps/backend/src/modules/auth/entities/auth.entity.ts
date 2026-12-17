import { Exclude, Expose, Transform, Type } from 'class-transformer';
import { IsBoolean, IsDate, IsEnum, IsNotEmpty, IsOptional, IsString, IsUUID } from 'class-validator';
import {
	BeforeInsert,
	ChildEntity,
	Column,
	Entity,
	Index,
	JoinColumn,
	ManyToOne,
	OneToMany,
	TableInheritance,
} from 'typeorm';

import { ApiProperty, ApiPropertyOptional, ApiSchema } from '@nestjs/swagger';

import { BaseEntity } from '../../../common/entities/base.entity';
import { UserEntity } from '../../users/entities/users.entity';
import { TokenOwnerType, TokenType } from '../auth.constants';
import { AuthException } from '../auth.exceptions';
import { hashToken } from '../utils/token.utils';

@ApiSchema({ name: 'AuthModuleDataToken' })
@Entity('auth_module_tokens')
@TableInheritance({ column: { type: 'varchar', name: 'type' } })
export abstract class TokenEntity extends BaseEntity {
	@ApiPropertyOptional({
		description: 'Plain text token value',
		type: 'string',
		example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
	})
	@Expose()
	@IsNotEmpty()
	@IsString()
	token?: string;

	@IsNotEmpty()
	@IsString()
	@Transform(
		({ obj }: { obj: { hashed_token?: string; hashedToken?: string } }) => {
			return obj.hashed_token || obj.hashedToken;
		},
		{ toClassOnly: true },
	)
	@Index()
	@Column()
	hashedToken: string;

	@ApiProperty({
		name: 'expires_at',
		description: 'Token expiration timestamp',
		type: 'string',
		format: 'date-time',
		nullable: true,
		example: '2025-01-18T12:00:00Z',
	})
	@Expose({ name: 'expires_at' })
	@IsDate()
	@Transform(
		({ obj }: { obj: { expires_at?: string | Date; expiresAt?: string | Date } }) => {
			const value: string | Date = obj.expires_at || obj.expiresAt;
			return typeof value === 'string' ? new Date(value) : value;
		},
		{ toClassOnly: true },
	)
	@Transform(({ value }: { value: unknown }) => (value instanceof Date ? value.toISOString() : value), {
		toPlainOnly: true,
	})
	@Index()
	@Column({ type: 'datetime', nullable: true })
	expiresAt: Date | null;

	@ApiProperty({
		description: 'Whether the token has been revoked',
		type: 'boolean',
		example: false,
	})
	@Expose()
	@IsBoolean()
	@Index()
	@Column({ default: false })
	revoked: boolean;

	/**
	 * When the token was rotated: it is revoked, and for a short grace period presenting it again returns its successor
	 * (refresh tokens and display tokens). `null` on a token that was never rotated.
	 */
	@Exclude()
	@Column({ type: 'datetime', nullable: true, default: null })
	rotatedAt: Date | null;

	/** Id of the token issued in place of this one at its rotation. Plain id, not a relation. */
	@Exclude()
	@Column({ type: 'varchar', nullable: true, default: null })
	successorId: string | null;

	@ApiProperty({
		description: 'Token type',
		type: 'string',
		example: 'access',
	})
	@Expose()
	get type(): string {
		const constructorName = (this.constructor as { name: string }).name;
		return constructorName.toLowerCase();
	}

	@BeforeInsert()
	updateToken() {
		if (this.hashedToken && !this.hashedToken.startsWith('$2b$')) {
			this.hashedToken = hashToken(this.hashedToken);
		}
	}
}

@ApiSchema({ name: 'AuthModuleDataAccessToken' })
@ChildEntity()
export class AccessTokenEntity extends TokenEntity {
	@ApiProperty({
		description: 'Token owner ID',
		type: 'string',
		format: 'uuid',
		example: '550e8400-e29b-41d4-a716-446655440000',
	})
	@Expose()
	@IsOptional()
	@Column({ nullable: true })
	ownerId: string;

	@Type(() => UserEntity)
	@Transform(({ value }: { value: UserEntity | string }) => (typeof value === 'string' ? value : value?.id), {
		toPlainOnly: true,
	})
	@ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
	@JoinColumn({ name: 'ownerId' })
	owner: UserEntity;

	@OneToMany(() => RefreshTokenEntity, (token) => token.parent, { cascade: true })
	children: TokenEntity[];

	get refreshToken(): RefreshTokenEntity {
		if (this.children.length !== 1 || !(this.children[0] instanceof RefreshTokenEntity)) {
			throw new AuthException('Refresh token is required');
		}

		return this.children[0];
	}

	@ApiProperty({
		description: 'Token type',
		enum: [TokenType.ACCESS],
		example: TokenType.ACCESS,
	})
	@Expose()
	get type(): TokenType {
		return TokenType.ACCESS;
	}
}

@ApiSchema({ name: 'AuthModuleDataRefreshToken' })
@ChildEntity()
export class RefreshTokenEntity extends TokenEntity {
	@Column({ nullable: true })
	ownerId: string;

	@ApiProperty({
		description: 'Token owner ID',
		type: 'string',
		format: 'uuid',
		example: '550e8400-e29b-41d4-a716-446655440000',
	})
	@Expose()
	@IsOptional()
	@Type(() => UserEntity)
	@Transform(({ value }: { value: UserEntity | string }) => (typeof value === 'string' ? value : value?.id), {
		toPlainOnly: true,
	})
	@ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
	@JoinColumn({ name: 'ownerId' })
	owner: UserEntity;

	@Column({ nullable: true })
	parentId: string;

	@ApiProperty({
		description: 'Parent access token ID',
		type: 'string',
		format: 'uuid',
		example: '550e8400-e29b-41d4-a716-446655440000',
	})
	@Expose()
	@IsOptional()
	@Type(() => AccessTokenEntity)
	@Transform(({ value }: { value: AccessTokenEntity | string }) => (typeof value === 'string' ? value : value?.id), {
		toPlainOnly: true,
	})
	@ManyToOne(() => AccessTokenEntity, (token) => token.children, { onDelete: 'CASCADE' })
	@JoinColumn({ name: 'parentId' })
	parent: AccessTokenEntity;

	/**
	 * Id of the first refresh token of the login session this token belongs to; every rotation passes it on. A rotated
	 * token presented after its grace period revokes the whole family (reuse detection). `null` on tokens issued
	 * before the column existed: such a token is the root of its own family.
	 */
	@Exclude()
	@Index('IDX_auth_module_tokens_family_id')
	@Column({ type: 'varchar', nullable: true, default: null })
	familyId: string | null;

	@ApiProperty({
		description: 'Token type',
		enum: [TokenType.REFRESH],
		example: TokenType.REFRESH,
	})
	@Expose()
	get type(): TokenType {
		return TokenType.REFRESH;
	}
}

@ApiSchema({ name: 'AuthModuleDataLongLiveToken' })
@ChildEntity()
export class LongLiveTokenEntity extends TokenEntity {
	@ApiProperty({
		name: 'owner_type',
		description: 'Type of token owner',
		enum: TokenOwnerType,
		example: TokenOwnerType.USER,
	})
	@Expose({ name: 'owner_type' })
	@IsEnum(TokenOwnerType)
	@Transform(
		({ obj }: { obj: { owner_type?: TokenOwnerType; ownerType?: TokenOwnerType } }) => obj.owner_type ?? obj.ownerType,
		{ toClassOnly: true },
	)
	@Column({ type: 'varchar', default: TokenOwnerType.USER })
	ownerType: TokenOwnerType;

	@ApiPropertyOptional({
		name: 'owner_id',
		description: 'Owner entity ID (user, display, or null for third-party)',
		type: 'string',
		format: 'uuid',
		nullable: true,
		example: '550e8400-e29b-41d4-a716-446655440000',
	})
	@Expose({ name: 'owner_id' })
	@IsOptional()
	@IsUUID('4')
	@Transform(
		({ obj }: { obj: { owner_id?: string; ownerId?: string; tokenOwnerId?: string } }) =>
			obj.owner_id ?? obj.ownerId ?? obj.tokenOwnerId,
		{
			toClassOnly: true,
		},
	)
	@Column({ type: 'uuid', nullable: true })
	tokenOwnerId: string | null;

	// Getter/setter for API compatibility - maps ownerId to tokenOwnerId
	get ownerId(): string | null {
		return this.tokenOwnerId;
	}

	set ownerId(value: string | null) {
		this.tokenOwnerId = value;
	}

	@ApiProperty({
		description: 'Token name',
		type: 'string',
		example: 'My API Token',
	})
	@Expose()
	@IsNotEmpty()
	@IsString()
	@Column()
	name: string;

	@ApiProperty({
		description: 'Token description',
		type: 'string',
		nullable: true,
		example: 'Token for accessing the API from external services',
	})
	@Expose()
	@IsOptional()
	@IsNotEmpty()
	@IsString()
	@Column({ nullable: true })
	description: string | null;

	@ApiPropertyOptional({
		name: 'last_used_at',
		description: 'Timestamp when the token was last used for authentication',
		type: 'string',
		format: 'date-time',
		nullable: true,
		example: '2025-01-25T12:00:00Z',
	})
	@Expose({ name: 'last_used_at' })
	@Column({ type: 'datetime', nullable: true, default: null })
	lastUsedAt: Date | null;

	@ApiProperty({
		description: 'Token type',
		enum: [TokenType.LONG_LIVE],
		example: TokenType.LONG_LIVE,
	})
	@Expose()
	get type(): TokenType {
		return TokenType.LONG_LIVE;
	}
}
