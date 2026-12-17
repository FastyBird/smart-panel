import { validate } from 'class-validator';
import { Repository } from 'typeorm';

import { Injectable, UnauthorizedException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';

import { createExtensionLogger } from '../../../common/logger';
import { toInstance } from '../../../common/utils/transform.utils';
import { describeValidationErrors } from '../../../common/validation/validation-errors.utils';
import { REFRESH_TOKEN_REUSE_GRACE_MS, TokenOwnerType } from '../../auth/auth.constants';
import { LongLiveTokenEntity } from '../../auth/entities/auth.entity';
import { TokensService } from '../../auth/services/tokens.service';
import { hashToken } from '../../auth/utils/token.utils';
import { DISPLAYS_MODULE_NAME } from '../displays.constants';
import { DisplaysValidationException } from '../displays.exceptions';
import { RegisterDisplayDto } from '../dto/register-display.dto';
import { DisplayEntity } from '../entities/displays.entity';

import { DisplayTokenService } from './display-token.service';
import { DisplaysService } from './displays.service';

export interface RegistrationResult {
	display: DisplayEntity;
	accessToken: string;
}

export interface TokenRefreshResult {
	accessToken: string;
	expiresAt: Date;
}

/** Why a repeated refresh with an already rotated display token was refused. Logged, never returned. */
type ReplayRejection = 'grace_expired' | 'successor_invalid' | 'successor_rotated' | 'reissue_mismatch';

@Injectable()
export class RegistrationService {
	private readonly logger = createExtensionLogger(DISPLAYS_MODULE_NAME, 'RegistrationService');

	constructor(
		private readonly displaysService: DisplaysService,
		private readonly tokensService: TokensService,
		private readonly displayTokenService: DisplayTokenService,
		@InjectRepository(DisplayEntity)
		private readonly displayRepository: Repository<DisplayEntity>,
	) {}

	async registerDisplay(
		registerDto: RegisterDisplayDto,
		_userAgent: string,
		clientIp: string,
	): Promise<RegistrationResult> {
		const dtoInstance = await this.validateDto(RegisterDisplayDto, registerDto);

		// Check if display already exists by MAC address
		let display = await this.displaysService.findByMacAddress(dtoInstance.mac_address);

		if (display) {
			// Update existing display

			display = await this.displaysService.update(display.id, {
				version: dtoInstance.version,
				build: dtoInstance.build ?? null,
				screen_width: dtoInstance.screen_width,
				screen_height: dtoInstance.screen_height,
				pixel_ratio: dtoInstance.pixel_ratio,
				unit_size: dtoInstance.unit_size,
				rows: dtoInstance.rows,
				cols: dtoInstance.cols,
			});

			// Update registeredFromIp directly on the entity (not via DTO)
			display.registeredFromIp = clientIp;
			display = await this.displayRepository.save(display);

			// Revoke existing tokens for this display
			await this.tokensService.revokeByOwnerId(display.id, TokenOwnerType.DISPLAY);
		} else {
			// Create new display

			display = await this.displaysService.create({
				macAddress: dtoInstance.mac_address,
				version: dtoInstance.version,
				build: dtoInstance.build ?? null,
				screenWidth: dtoInstance.screen_width ?? 0,
				screenHeight: dtoInstance.screen_height ?? 0,
				pixelRatio: dtoInstance.pixel_ratio ?? 1,
				unitSize: dtoInstance.unit_size ?? 8,
				rows: dtoInstance.rows ?? 12,
				cols: dtoInstance.cols ?? 24,
				audioOutputSupported: dtoInstance.audio_output_supported ?? false,
				audioInputSupported: dtoInstance.audio_input_supported ?? false,
				registeredFromIp: clientIp,
			});
		}

		// Generate long-lived token for the display
		const { accessToken } = await this.displayTokenService.issue(display);

		return { display, accessToken };
	}

	/**
	 * Rotates the presented display token: issues its successor, then claims the presented token atomically, which
	 * revokes it and the display's other tokens. A token presented again within REFRESH_TOKEN_REUSE_GRACE_MS of its
	 * rotation (a display whose refresh answer was lost) gets the successor that was already issued, signed again
	 * from its row, as long as that successor is still the display's live token. No token value is stored or logged.
	 */
	async refreshDisplayToken(displayId: string, currentToken: string): Promise<TokenRefreshResult> {
		// Verify the display exists
		const display = await this.displaysService.getOneOrThrow(displayId);

		const storedToken = await this.findDisplayToken(displayId, currentToken);

		if (storedToken.rotatedAt) {
			return this.answerRepeatedRefresh(display, storedToken);
		}

		if (storedToken.revoked) {
			this.logger.warn(`Token is revoked for display=${displayId}`);
			throw new UnauthorizedException('Token has been revoked');
		}

		const issued = await this.displayTokenService.issue(display);

		const claimed = await this.tokensService.claimDisplayTokenRotation({
			tokenId: storedToken.id,
			displayId,
			successorId: issued.tokenId,
		});

		if (claimed) {
			this.logger.debug(`Rotated display token id=${storedToken.id} to id=${issued.tokenId} display=${displayId}`);

			return { accessToken: issued.accessToken, expiresAt: issued.expiresAt };
		}

		// A concurrent refresh with the same token won: drop this request's token and answer with the winner's.
		this.logger.debug(`Lost the rotation of display token id=${storedToken.id} display=${displayId}`);

		await this.discardIssuedToken(issued.tokenId, displayId);

		const rotated = await this.findDisplayToken(displayId, currentToken);

		if (!rotated.rotatedAt) {
			// Revoked meanwhile without a rotation (re-pairing, unregister): nothing to hand out.
			this.logger.warn(`Token is revoked for display=${displayId}`);
			throw new UnauthorizedException('Token has been revoked');
		}

		return this.answerRepeatedRefresh(display, rotated);
	}

	private async findDisplayToken(displayId: string, token: string): Promise<LongLiveTokenEntity> {
		const storedToken = await this.tokensService.findOneByHashedToken(hashToken(token));

		if (!storedToken || storedToken.ownerType !== TokenOwnerType.DISPLAY || storedToken.tokenOwnerId !== displayId) {
			this.logger.warn(`Token not found for display=${displayId}`);
			throw new UnauthorizedException('Invalid token');
		}

		return storedToken;
	}

	private async answerRepeatedRefresh(
		display: DisplayEntity,
		rotated: LongLiveTokenEntity,
	): Promise<TokenRefreshResult> {
		const rotatedAt = rotated.rotatedAt;

		if (!rotatedAt || Date.now() > rotatedAt.getTime() + REFRESH_TOKEN_REUSE_GRACE_MS) {
			this.rejectRepeatedRefresh(display, rotated, 'grace_expired');
		}

		const successor = rotated.successorId
			? await this.tokensService.findOne<LongLiveTokenEntity>(rotated.successorId, LongLiveTokenEntity)
			: null;

		if (successor?.rotatedAt) {
			this.rejectRepeatedRefresh(display, rotated, 'successor_rotated');
		}

		if (
			!successor ||
			successor.revoked ||
			successor.ownerType !== TokenOwnerType.DISPLAY ||
			successor.tokenOwnerId !== display.id ||
			!successor.expiresAt ||
			successor.expiresAt.getTime() <= Date.now()
		) {
			this.rejectRepeatedRefresh(display, rotated, 'successor_invalid');
		}

		const reissued = this.displayTokenService.reissue(display, successor);

		if (!reissued) {
			this.rejectRepeatedRefresh(display, rotated, 'reissue_mismatch');
		}

		this.logger.debug(
			`Answered a repeated refresh of display token id=${rotated.id} with id=${successor.id} display=${display.id}`,
		);

		return { accessToken: reissued.accessToken, expiresAt: reissued.expiresAt };
	}

	private rejectRepeatedRefresh(display: DisplayEntity, rotated: LongLiveTokenEntity, reason: ReplayRejection): never {
		this.logger.warn(
			`Rejected a repeated refresh of display token id=${rotated.id} display=${display.id} reason=${reason}`,
		);

		throw new UnauthorizedException('Token has been revoked');
	}

	/** Removes a token this request issued but lost the claim for; revokes it if it cannot be removed. */
	private async discardIssuedToken(tokenId: string, displayId: string): Promise<void> {
		try {
			await this.tokensService.removeIssuedDisplayToken(tokenId);

			return;
		} catch (error) {
			const err = error as Error;

			this.logger.warn(`Failed to remove unused display token id=${tokenId} display=${displayId}, revoking it`, {
				message: err.message,
			});
		}

		await this.tokensService.revoke(tokenId);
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

			throw new DisplaysValidationException('Provided registration data is invalid.');
		}

		return dtoInstance;
	}
}
