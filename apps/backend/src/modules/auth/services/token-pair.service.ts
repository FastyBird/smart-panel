import { v4 as uuid } from 'uuid';

import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';

import { createExtensionLogger } from '../../../common/logger';
import { UserEntity } from '../../users/entities/users.entity';
import { AUTH_MODULE_NAME, REFRESH_TOKEN_LIFETIME_SECONDS, TokenType } from '../auth.constants';
import { AuthException } from '../auth.exceptions';
import { CreateAccessTokenDto, CreateRefreshTokenDto } from '../dto/create-token.dto';
import { AccessTokenEntity, RefreshTokenEntity } from '../entities/auth.entity';
import { hashToken } from '../utils/token.utils';

import { TokensService } from './tokens.service';

export interface IssuedTokenPair {
	accessToken: string;
	refreshToken: string;
	accessTokenId: string;
	refreshTokenId: string;
}

/**
 * Issues access/refresh token pairs whose JWT `jti` is the id of the stored row and whose `iat` is shared, so the
 * identical pair can be signed again from the stored rows alone (no token value is stored).
 */
@Injectable()
export class TokenPairService {
	private readonly logger = createExtensionLogger(AUTH_MODULE_NAME, 'TokenPairService');

	constructor(
		private readonly tokensService: TokensService,
		private readonly jwtService: JwtService,
	) {}

	/**
	 * Issues and stores a new pair. `familyId` is the login session a rotation continues; a login omits it and the new
	 * refresh token starts its own family.
	 */
	async issue(user: UserEntity, familyId?: string): Promise<IssuedTokenPair> {
		const iat = Math.floor(Date.now() / 1000);
		const accessTokenId = uuid();
		const refreshTokenId = uuid();

		const accessToken = this.signAccess(user, iat, accessTokenId);
		const accessTokenExpiresAt = this.getExpiryDate(accessToken) || new Date();

		let accessTokenEntity: AccessTokenEntity;

		try {
			// Pass user entity directly to ensure relation is properly set
			accessTokenEntity = await this.tokensService.create<AccessTokenEntity, CreateAccessTokenDto>({
				id: accessTokenId,
				token: accessToken,
				type: TokenType.ACCESS,
				owner: user,
				expiresAt: accessTokenExpiresAt,
			});
		} catch (error) {
			const err = error as Error;

			this.logger.error('Failed to create access token', { message: err.message, stack: err.stack });

			throw new AuthException('Access token can not be saved');
		}

		const refreshToken = this.signRefresh(user, iat, refreshTokenId);
		// A whole second equal to the refresh token's `exp`, so a replay can recover `iat` from it.
		const refreshTokenExpiresAt = new Date((iat + REFRESH_TOKEN_LIFETIME_SECONDS) * 1000);

		try {
			// Pass user entity and parent token entity directly to ensure relations are properly set
			await this.tokensService.create<RefreshTokenEntity, CreateRefreshTokenDto>(
				{
					id: refreshTokenId,
					token: refreshToken,
					type: TokenType.REFRESH,
					owner: user,
					parent: accessTokenEntity,
					expiresAt: refreshTokenExpiresAt,
				},
				{ familyId: familyId ?? refreshTokenId },
			);
		} catch (error) {
			const err = error as Error;

			this.logger.error('Failed to create refresh token', { message: err.message, stack: err.stack });

			throw new AuthException('Refresh token can not be saved');
		}

		return { accessToken, refreshToken, accessTokenId, refreshTokenId };
	}

	/**
	 * Signs the pair stored as `successor` (with its parent access token loaded) again. Returns null unless both
	 * signed tokens hash to the stored hashes. Does no database access.
	 */
	reissue(user: UserEntity, successor: RefreshTokenEntity): IssuedTokenPair | null {
		try {
			const parent = successor.parent;

			if (!parent || !(successor.expiresAt instanceof Date)) {
				return null;
			}

			const iat = successor.expiresAt.getTime() / 1000 - REFRESH_TOKEN_LIFETIME_SECONDS;

			if (!Number.isInteger(iat)) {
				return null;
			}

			const accessToken = this.signAccess(user, iat, parent.id);
			const refreshToken = this.signRefresh(user, iat, successor.id);

			if (hashToken(accessToken) !== parent.hashedToken || hashToken(refreshToken) !== successor.hashedToken) {
				return null;
			}

			return { accessToken, refreshToken, accessTokenId: parent.id, refreshTokenId: successor.id };
		} catch {
			return null;
		}
	}

	private signAccess(user: UserEntity, iat: number, jti: string): string {
		return this.jwtService.sign({ sub: user.id, role: user.role, iat, jti });
	}

	private signRefresh(user: UserEntity, iat: number, jti: string): string {
		return this.jwtService.sign(
			{ sub: user.id, role: user.role, iat, jti },
			{ expiresIn: REFRESH_TOKEN_LIFETIME_SECONDS },
		);
	}

	private getExpiryDate(token: string): Date | null {
		const decodedToken = this.jwtService.decode<{ exp: number }>(token);

		return decodedToken?.exp ? new Date(decodedToken.exp * 1000) : null;
	}
}
