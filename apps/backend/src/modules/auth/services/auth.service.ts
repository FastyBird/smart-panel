import bcrypt from 'bcrypt';
import { validate } from 'class-validator';
import { v4 as uuid } from 'uuid';

import { Injectable } from '@nestjs/common';
import { JwtService, JwtSignOptions } from '@nestjs/jwt';

import { createExtensionLogger } from '../../../common/logger';
import { toInstance } from '../../../common/utils/transform.utils';
import { describeValidationErrors } from '../../../common/validation/validation-errors.utils';
import { NotificationKind, NotificationSeverity } from '../../notifications/notifications.constants';
import { NotificationsService } from '../../notifications/services/notifications.service';
import { UserEntity } from '../../users/entities/users.entity';
import { UsersService } from '../../users/services/users.service';
import { UserRole } from '../../users/users.constants';
import { ACCESS_TOKEN_TYPE, AUTH_MODULE_NAME, REFRESH_TOKEN_REUSE_GRACE_MS, TokenType } from '../auth.constants';
import {
	AuthException,
	AuthNotFoundException,
	AuthUnauthorizedException,
	AuthValidationException,
} from '../auth.exceptions';
import { CheckEmailDto } from '../dto/check-email.dto';
import { CheckUsernameDto } from '../dto/check-username.dto';
import { LoginDto } from '../dto/login.dto';
import { RegisterDto } from '../dto/register.dto';
import { RefreshTokenEntity } from '../entities/auth.entity';
import { CheckModel, LoggedInModel, RefreshTokenModel } from '../models/auth.model';
import { hashToken } from '../utils/token.utils';

import { IssuedTokenPair, TokenPairService } from './token-pair.service';
import { TokensService } from './tokens.service';

/** Caller-supplied request context `login()` needs only to report a failed attempt. */
export interface LoginContext {
	ip?: string;
}

/** Short snake_case token for `data.reason` on a `login-failed` event - never user input. */
type FailedLoginReason = 'user_not_found' | 'inactive' | 'wrong_password';

/** Why a replay of an already rotated refresh token was not answered. Logged as a code, never a value. */
type RotatedTokenRejection = 'grace_expired' | 'successor_invalid' | 'successor_rotated' | 'reissue_mismatch';

/** The family a refresh token row belongs to; a token issued before families existed is the root of its own. */
const refreshFamilyOf = (row: RefreshTokenEntity): string => row.familyId ?? row.id;

/**
 * Hard bound on {@link AuthService.failedLoginCounts} so a flood of distinct usernames or IPs
 * cannot grow it without limit - see {@link AuthService.pruneFailedLoginCounts}.
 */
const FAILED_LOGIN_COUNTER_MAX_KEYS = 1000;

@Injectable()
export class AuthService {
	private readonly logger = createExtensionLogger(AUTH_MODULE_NAME, 'AuthService');

	/**
	 * Per-`login-failed` key attempt count, so the notification message can carry "N attempts
	 * this hour". Bounded by {@link pruneFailedLoginCounts}: keys are insertion-ordered, so the
	 * oldest is evicted first once the map is full.
	 */
	private readonly failedLoginCounts = new Map<string, number>();

	constructor(
		private readonly usersService: UsersService,
		private readonly tokensService: TokensService,
		private readonly jwtService: JwtService,
		private readonly notifications: NotificationsService,
		private readonly tokenPairService: TokenPairService,
	) {}

	generateToken(user: UserEntity, role?: UserRole, options?: JwtSignOptions): string {
		this.logger.debug(`Generating token for user=${user.id} role=${role || user.role}`);

		const payload = {
			sub: user.id,
			role: role || user.role,
			iat: Math.floor(Date.now() / 1000),
			jti: uuid().toString(),
		};

		const token = this.jwtService.sign(payload, options);

		this.logger.debug(`Successfully generated token for user=${user.id}`);

		return token;
	}

	async checkUsername({ username }: CheckUsernameDto): Promise<CheckModel> {
		this.logger.debug(`Checking if username=${username} exists`);

		const user = await this.usersService.findByUsername(username);
		const isTaken = user !== null;

		this.logger.debug(`Username=${username} taken=${isTaken}`);

		return toInstance(CheckModel, { valid: !isTaken });
	}

	async checkEmail({ email }: CheckEmailDto): Promise<CheckModel> {
		this.logger.debug(`Checking if email=${email} exists`);

		const user = await this.usersService.findByEmail(email);
		const isTaken = user !== null;

		this.logger.debug(`Email=${email} taken=${isTaken}`);

		return toInstance(CheckModel, { valid: !isTaken });
	}

	async getProfile(id: string): Promise<UserEntity> {
		this.logger.debug(`Fetching profile for user=${id}`);

		const user = await this.usersService.getOneOrThrow(id);

		this.logger.debug(`Successfully fetched profile for user=${id}`);

		return user;
	}

	async login(loginDto: LoginDto, context?: LoginContext): Promise<LoggedInModel> {
		this.logger.debug(`Attempting login for username=${loginDto.username}`);

		const dtoInstance = await this.validateDto<LoginDto>(LoginDto, loginDto);

		const { username, password } = dtoInstance;

		// Normalised once and used by every failure branch below: `user` bounds the notification
		// key and payload against a pathologically long username, `client` is the resolved
		// caller address or 'unknown' when the controller could not resolve one.
		const user = username.slice(0, 64);
		const client = context?.ip ?? 'unknown';

		// Try to find user by username or email
		const account =
			(await this.usersService.findByUsername(username)) ?? (await this.usersService.findByEmail(username));

		if (!account) {
			this.logger.warn(`Failed login attempt for username=${username} (User not found)`);

			await this.reportFailedLogin(user, client, 'user_not_found');

			throw new AuthNotFoundException('Invalid email or password');
		}

		if (account.password === null) {
			this.logger.warn(`Failed login attempt for username=${username} (User password not set)`);

			await this.reportFailedLogin(user, client, 'inactive');

			throw new AuthNotFoundException('User is not activated');
		}

		// Verify password
		const match = await bcrypt.compare(password, account.password);

		if (!match) {
			this.logger.warn(`Failed login attempt for username=${username} (Invalid password)`);

			await this.reportFailedLogin(user, client, 'wrong_password');

			throw new AuthNotFoundException('Invalid email or password');
		}

		const { accessToken, refreshToken } = await this.tokenPairService.issue(account);
		const tokens = { accessToken, refreshToken };

		this.logger.debug(`Successful login for user=${account.id}`);

		const accessTokenExpiresAt = this.getExpiryDate(tokens.accessToken) || new Date();

		return toInstance(LoggedInModel, { ...tokens, type: ACCESS_TOKEN_TYPE, expiration: accessTokenExpiresAt });
	}

	async register(registerDto: RegisterDto): Promise<UserEntity> {
		this.logger.debug(`Registering new user username=${registerDto.username}, email=${registerDto.email}`);

		const dtoInstance = await this.validateDto<RegisterDto>(RegisterDto, registerDto);

		const { password, email, username } = dtoInstance;

		// Ensure only one owner can be registered
		if (await this.usersService.findOwner()) {
			this.logger.warn('Registration failed - owner already exists');

			throw new AuthException('Owner already registered');
		}

		// Check if email or username already exists
		const [emailExists, usernameExists, ownerExists] = await Promise.all([
			email ? this.usersService.findByEmail(email) : null,
			this.usersService.findByUsername(username),
			this.usersService.findOwner(),
		]);

		if (emailExists) {
			this.logger.warn(`Registration failed - email=${email} already exists`);

			throw new AuthException('Email already registered');
		}

		if (usernameExists) {
			this.logger.warn(`Registration failed - username=${username} already exists`);

			throw new AuthException('Username already registered');
		}

		const user = await this.usersService.create({
			...dtoInstance,
			password,
			role: ownerExists ? UserRole.USER : UserRole.OWNER,
		});

		this.logger.debug(`Successfully registered user id=${user.id}`);

		return user;
	}

	async refreshAccessToken(token: string): Promise<RefreshTokenModel> {
		let payload: { sub?: string; role: string };

		try {
			payload = await this.jwtService.verifyAsync(token);
		} catch (error) {
			const err = error as Error;

			this.logger.debug('JWT validation failed', { message: err.message, stack: err.stack });

			throw new AuthUnauthorizedException('Invalid or expired token');
		}

		const row = await this.tokensService.findRefreshTokenByHash(hashToken(token));

		if (
			!row ||
			row.type !== TokenType.REFRESH ||
			row.expiresAt < new Date() ||
			!row.owner ||
			row.owner.id !== payload.sub
		) {
			throw new AuthUnauthorizedException('Invalid or expired token');
		}

		// A rotated token is always answered as a replay, even if its revoked flag was cleared since.
		if (row.revoked || row.rotatedAt) {
			// Only a rotated token can be answered again; a token revoked any other way is final.
			if (!row.rotatedAt) {
				throw new AuthUnauthorizedException('Invalid or expired token');
			}

			const rotatedOwner = await this.usersService.getOneOrThrow(row.owner.id);

			return this.answerRotatedToken(row, rotatedOwner);
		}

		const user = await this.usersService.getOneOrThrow(row.owner.id);
		const pair = await this.tokenPairService.issue(user, refreshFamilyOf(row));

		let claimed: boolean;

		try {
			claimed = await this.tokensService.claimRefreshRotation({
				refreshTokenId: row.id,
				parentAccessTokenId: row.parent?.id ?? null,
				successorId: pair.refreshTokenId,
			});
		} catch (error) {
			const err = error as Error;

			this.logger.error(`Failed to claim rotation of refresh token id=${row.id}`, {
				message: err.message,
				stack: err.stack,
			});

			// The claim may have committed before the error surfaced; keep the pair if the row points at it.
			const outcome = await this.claimOutcome(row.id, pair.refreshTokenId);

			if (outcome === 'unknown') {
				// Keep the pair: if the claim committed, a retry within the grace period recovers it; if not, the
				// presented token is still unrotated and a retry claims it again. The kept pair was never sent.
				this.logger.warn(`Rotation claim of refresh token id=${row.id} has an unknown outcome; issued pair kept`);

				throw new AuthException('Something went wrong. Token can not be refreshed.');
			}

			if (outcome === 'not_committed') {
				await this.discardIssuedPair(pair, row.id);

				throw new AuthException('Something went wrong. Token can not be refreshed.');
			}

			this.logger.warn(`Rotation claim of refresh token id=${row.id} committed despite an error`);

			claimed = true;
		}

		if (!claimed) {
			// A concurrent request rotated the token first: drop our pair and answer like a replay.
			this.logger.debug(`Lost the rotation claim for refresh token id=${row.id} userId=${user.id}`);

			await this.discardIssuedPair(pair, row.id);

			const current = await this.tokensService.findOne(row.id, RefreshTokenEntity);

			// Revoked without rotation in the meantime (password reset, admin revoke): final, not a replay.
			if (!current || !current.rotatedAt) {
				throw new AuthUnauthorizedException('Invalid or expired token');
			}

			// Reload the owner, as the replay path does, so a role change committed meanwhile is not answered.
			const rotatedOwner = await this.usersService.getOneOrThrow(user.id);

			return this.answerRotatedToken(current, rotatedOwner);
		}

		this.logger.debug(`Rotated refresh token id=${row.id} userId=${user.id}`);

		try {
			await this.tokensService.removeRotatedRefreshTokens(user.id, new Date(Date.now() - REFRESH_TOKEN_REUSE_GRACE_MS));
		} catch (error) {
			const err = error as Error;

			this.logger.warn(`Failed to remove rotated refresh tokens userId=${user.id}`, { message: err.message });
		}

		return this.buildRefreshModel(pair);
	}

	/**
	 * Answers a presented token that was already rotated with the pair its successor row stands for, or rejects it.
	 * Checks run in this order, so the logged reason is stable: grace, successor validity, successor rotated, re-sign.
	 * A rotated successor is itself revoked (and so is its access token), so "rotated" is tested before "revoked".
	 */
	private async answerRotatedToken(row: RefreshTokenEntity, user: UserEntity): Promise<RefreshTokenModel> {
		const reject = (reason: RotatedTokenRejection): never => {
			this.logger.warn('Rotated refresh token rejected', { tokenId: row.id, userId: user.id, reason });

			throw new AuthUnauthorizedException('Invalid or expired token');
		};

		// Inclusive boundary: a replay is accepted while now <= rotatedAt + grace.
		if (!row.rotatedAt || Date.now() > row.rotatedAt.getTime() + REFRESH_TOKEN_REUSE_GRACE_MS) {
			// Reuse detection: a rotated token presented after its grace period was copied by someone, either an attacker
			// replaying a stolen token or the owner after an attacker rotated it. Whoever holds the live token of the
			// family can no longer be trusted, so the whole login session ends.
			await this.revokeFamilyOnReuse(row, user);

			return reject('grace_expired');
		}

		const successor = row.successorId ? await this.tokensService.findOne(row.successorId, RefreshTokenEntity) : null;
		const parent = successor?.parent;
		const ownerId = row.owner?.id ?? row.ownerId;

		if (
			!successor ||
			!successor.owner ||
			successor.owner.id !== ownerId ||
			!parent ||
			!successor.expiresAt ||
			successor.expiresAt < new Date()
		) {
			return reject('successor_invalid');
		}

		if (successor.rotatedAt) {
			return reject('successor_rotated');
		}

		if (successor.revoked || parent.revoked || !parent.expiresAt || parent.expiresAt < new Date()) {
			return reject('successor_invalid');
		}

		const pair = this.tokenPairService.reissue(user, successor);

		if (!pair) {
			return reject('reissue_mismatch');
		}

		this.logger.debug('Rotated refresh token replayed within its grace period', { tokenId: row.id, userId: user.id });

		return this.buildRefreshModel(pair);
	}

	/**
	 * Ends the login session of a refresh token: revokes every refresh token of its family and their access tokens.
	 * Never tells the caller whether the token was valid: an invalid, expired, unknown or already revoked token is a
	 * silent no-op. Throws only when the revocation itself fails. Accepts a rotated token too, so a client that missed
	 * its last rotation still ends the session.
	 */
	async logout(token: string): Promise<void> {
		let payload: { sub?: string };

		try {
			payload = await this.jwtService.verifyAsync(token);
		} catch {
			return;
		}

		try {
			const row = await this.tokensService.findRefreshTokenByHash(hashToken(token));

			if (!row || row.type !== TokenType.REFRESH || (row.owner?.id ?? row.ownerId) !== payload.sub) {
				return;
			}

			await this.tokensService.revokeRefreshFamily(refreshFamilyOf(row));

			this.logger.debug(`Logged out refresh token family of userId=${payload.sub}`);
		} catch (error) {
			const err = error as Error;

			this.logger.error('Failed to revoke the refresh token family on logout', { message: err.message });

			throw new AuthException('Something went wrong. Session can not be ended.');
		}
	}

	private async revokeFamilyOnReuse(row: RefreshTokenEntity, user: UserEntity): Promise<void> {
		const familyId = refreshFamilyOf(row);

		this.logger.warn('Rotated refresh token reused after its grace period; revoking its session', {
			tokenId: row.id,
			userId: user.id,
		});

		try {
			await this.tokensService.revokeRefreshFamily(familyId);
		} catch (error) {
			const err = error as Error;

			this.logger.error(`Failed to revoke refresh token family of token id=${row.id}`, { message: err.message });

			// Operational, not a credential rejection: the family is still live, so a client keeps its token for a
			// retry, which detects the reuse again and revokes the family once the database recovers.
			throw new AuthException('Something went wrong. Token can not be refreshed.');
		}
	}

	private buildRefreshModel(pair: IssuedTokenPair): RefreshTokenModel {
		const { accessToken, refreshToken } = pair;

		return toInstance(RefreshTokenModel, {
			accessToken,
			refreshToken,
			type: ACCESS_TOKEN_TYPE,
			expiration: this.getExpiryDate(accessToken) || new Date(),
		});
	}

	/** Whether the presented row is linked to the successor this request issued; 'unknown' when the re-read fails. */
	private async claimOutcome(
		presentedRefreshId: string,
		successorId: string,
	): Promise<'committed' | 'not_committed' | 'unknown'> {
		try {
			const current = await this.tokensService.findOne(presentedRefreshId, RefreshTokenEntity);

			return current?.successorId === successorId ? 'committed' : 'not_committed';
		} catch (error) {
			const err = error as Error;

			this.logger.error(`Failed to re-read refresh token id=${presentedRefreshId} after a failed claim`, {
				message: err.message,
			});

			return 'unknown';
		}
	}

	/**
	 * Removes a pair issued by a request that lost or failed its claim. If removal fails the pair is revoked instead,
	 * so no live orphan remains. Failures are logged (ids only), never thrown.
	 */
	private async discardIssuedPair(pair: IssuedTokenPair, presentedRefreshId: string): Promise<void> {
		try {
			await this.tokensService.remove(pair.accessTokenId);

			return;
		} catch (error) {
			const err = error as Error;

			this.logger.error(
				`Failed to remove unused access token id=${pair.accessTokenId} after refresh token id=${presentedRefreshId}`,
				{ message: err.message },
			);
		}

		try {
			await this.tokensService.revokeIssuedPair(pair.accessTokenId, pair.refreshTokenId);
		} catch (error) {
			const err = error as Error;

			this.logger.error(
				`Failed to revoke unused pair access id=${pair.accessTokenId} refresh id=${pair.refreshTokenId}`,
				{ message: err.message },
			);
		}
	}

	private async validateDto<T extends object>(DtoClass: new () => T, dto: any): Promise<T> {
		this.logger.debug(`Validating DTO for class=${DtoClass.name}`);

		const dtoInstance = toInstance(DtoClass, dto, {
			excludeExtraneousValues: false,
		});

		const errors = await validate(dtoInstance, {
			whitelist: true,
			forbidNonWhitelisted: true,
			stopAtFirstError: false,
		});

		if (errors.length) {
			this.logger.error(`Validation failed: ${describeValidationErrors(errors)}`);

			throw new AuthValidationException('Provided user data are invalid.');
		}

		this.logger.debug(`DTO validation successful for class=${DtoClass.name}`);

		return dtoInstance;
	}

	private getExpiryDate(token: string): Date | null {
		const decodedToken = this.jwtService.decode<{ exp: number }>(token);

		return decodedToken?.exp ? new Date(decodedToken.exp * 1000) : null;
	}

	/**
	 * Reports one failed login attempt as a keyed `login-failed` event, aggregated per user, IP
	 * and UTC hour so a repeated attack shows one growing row instead of flooding the bell with a
	 * fresh one every time.
	 *
	 * Awaited by every caller (`notify()` never throws) so `login()` does not return - and race
	 * ahead of its own notification - before the count it just computed is persisted. That
	 * ordering matters here specifically because `count` is read from {@link failedLoginCounts}
	 * and baked into the message text before the write: without it, two overlapping failures for
	 * the same key could have their database writes reordered so the later, higher count is
	 * overwritten by the earlier, lower one.
	 */
	private async reportFailedLogin(user: string, client: string, reason: FailedLoginReason): Promise<void> {
		const bucket = this.currentHourBucket();
		const key = `login-failed:${user}:${client}:${bucket}`;

		this.pruneFailedLoginCounts(bucket, key);

		const count = (this.failedLoginCounts.get(key) ?? 0) + 1;

		this.failedLoginCounts.set(key, count);

		await this.notifications.notify({
			source: AUTH_MODULE_NAME,
			kind: NotificationKind.EVENT,
			key,
			severity: NotificationSeverity.WARNING,
			title: `Failed login attempt for "${user}"`,
			message: `From ${client} · ${count} attempt(s) this hour`,
			data: { username: user, ip: client, reason },
		});
	}

	/**
	 * Keeps {@link failedLoginCounts} bounded. A bucket keys on the hour it was raised in, so
	 * once that hour has passed the entry carries no further meaning and is dropped outright -
	 * the next failure for the same user and IP starts a fresh key (and a fresh notification
	 * aggregation) anyway. That alone does not bound a flood of *distinct* users or IPs within a
	 * single hour, so a hard cap evicts the oldest key (insertion order) whenever a genuinely new
	 * key would put the map over it; updating an existing key's count never counts as "new".
	 */
	private pruneFailedLoginCounts(currentBucket: string, incomingKey: string): void {
		for (const existingKey of this.failedLoginCounts.keys()) {
			if (!existingKey.endsWith(`:${currentBucket}`)) {
				this.failedLoginCounts.delete(existingKey);
			}
		}

		if (this.failedLoginCounts.has(incomingKey)) {
			return;
		}

		// A call adds at most one new key, so evicting one oldest entry (insertion order) is
		// always enough to stay at the cap. Iterate-and-break instead of `.keys().next().value`:
		// the latter's `IteratorResult` return type widens to `any` under our strict ESLint rules
		// (see the same pattern in ClientAddressService.warnUntrustedForwardedHeaders).
		if (this.failedLoginCounts.size >= FAILED_LOGIN_COUNTER_MAX_KEYS) {
			for (const oldestKey of this.failedLoginCounts.keys()) {
				this.failedLoginCounts.delete(oldestKey);

				break;
			}
		}
	}

	/** Current UTC hour as `yyyy-mm-dd-hh`, the bucket a `login-failed` key aggregates into. */
	private currentHourBucket(): string {
		const now = new Date();
		const year = now.getUTCFullYear();
		const month = String(now.getUTCMonth() + 1).padStart(2, '0');
		const day = String(now.getUTCDate()).padStart(2, '0');
		const hour = String(now.getUTCHours()).padStart(2, '0');

		return `${year}-${month}-${day}-${hour}`;
	}
}
