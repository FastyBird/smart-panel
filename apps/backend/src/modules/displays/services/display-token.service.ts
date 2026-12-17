import { v4 as uuid } from 'uuid';

import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';

import { TokenOwnerType, TokenType } from '../../auth/auth.constants';
import { CreateLongLiveTokenDto } from '../../auth/dto/create-token.dto';
import { LongLiveTokenEntity } from '../../auth/entities/auth.entity';
import { TokensService } from '../../auth/services/tokens.service';
import { hashToken } from '../../auth/utils/token.utils';
import { DISPLAY_TOKEN_LIFETIME_SECONDS } from '../displays.constants';
import { DisplayEntity } from '../entities/displays.entity';

export interface IssuedDisplayToken {
	accessToken: string;
	tokenId: string;
	expiresAt: Date;
}

/** A signed display token and the row facts to store it with; nothing is stored yet. */
export interface PreparedDisplayToken extends IssuedDisplayToken {
	name: string;
	description: string;
}

/**
 * Issues display tokens whose JWT `jti` is the id of the stored row and whose stored expiry is exactly the JWT `exp`,
 * so the identical token can be signed again from the row alone (no token value is stored).
 */
@Injectable()
export class DisplayTokenService {
	constructor(
		private readonly tokensService: TokensService,
		private readonly jwtService: JwtService,
	) {}

	/**
	 * Signs a new display token for `display` without storing it. A refresh stores it in the same transaction that
	 * rotates the presented token (`TokensService.rotateDisplayToken`), so it never exists as an orphan.
	 */
	prepare(display: DisplayEntity): PreparedDisplayToken {
		const iat = Math.floor(Date.now() / 1000);
		const tokenId = uuid();

		return {
			accessToken: this.sign(display, iat, tokenId),
			tokenId,
			expiresAt: new Date((iat + DISPLAY_TOKEN_LIFETIME_SECONDS) * 1000),
			name: `Display Token - ${display.macAddress}`,
			description: `Auto-generated token for display ${display.name ?? display.macAddress}`,
		};
	}

	/** Issues and stores a new, live display token (pairing). */
	async issue(display: DisplayEntity): Promise<IssuedDisplayToken> {
		const prepared = this.prepare(display);

		await this.tokensService.create<LongLiveTokenEntity, CreateLongLiveTokenDto>({
			id: prepared.tokenId,
			type: TokenType.LONG_LIVE,
			token: prepared.accessToken,
			ownerType: TokenOwnerType.DISPLAY,
			ownerId: display.id,
			name: prepared.name,
			description: prepared.description,
			expiresAt: prepared.expiresAt,
		});

		return { accessToken: prepared.accessToken, tokenId: prepared.tokenId, expiresAt: prepared.expiresAt };
	}

	/**
	 * Signs the display token stored as `stored` again. Returns null unless it is a token of this display and the
	 * signed token hashes to the stored hash. Does no database access.
	 */
	reissue(display: DisplayEntity, stored: LongLiveTokenEntity): IssuedDisplayToken | null {
		try {
			if (
				stored.ownerType !== TokenOwnerType.DISPLAY ||
				stored.tokenOwnerId !== display.id ||
				!(stored.expiresAt instanceof Date)
			) {
				return null;
			}

			const iat = stored.expiresAt.getTime() / 1000 - DISPLAY_TOKEN_LIFETIME_SECONDS;

			if (!Number.isInteger(iat)) {
				return null;
			}

			const accessToken = this.sign(display, iat, stored.id);

			if (hashToken(accessToken) !== stored.hashedToken) {
				return null;
			}

			return { accessToken, tokenId: stored.id, expiresAt: new Date(stored.expiresAt.getTime()) };
		} catch {
			return null;
		}
	}

	private sign(display: DisplayEntity, iat: number, jti: string): string {
		return this.jwtService.sign(
			{ sub: display.id, type: TokenOwnerType.DISPLAY, mac: display.macAddress, iat, jti },
			{ expiresIn: DISPLAY_TOKEN_LIFETIME_SECONDS },
		);
	}
}
