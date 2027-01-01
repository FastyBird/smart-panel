import { validate } from 'class-validator';
import { Repository } from 'typeorm';

import { Injectable, Optional, UnauthorizedException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectRepository } from '@nestjs/typeorm';

import { createExtensionLogger } from '../../../common/logger';
import { toInstance } from '../../../common/utils/transform.utils';
import { describeValidationErrors } from '../../../common/validation/validation-errors.utils';
import { REFRESH_TOKEN_REUSE_GRACE_MS, TokenOwnerType } from '../../auth/auth.constants';
import { LongLiveTokenEntity } from '../../auth/entities/auth.entity';
import { TokensService } from '../../auth/services/tokens.service';
import { hashToken } from '../../auth/utils/token.utils';
import { DISPLAYS_MODULE_NAME, DISPLAY_CREDENTIALS_CHANGED } from '../displays.constants';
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
		@Optional() private readonly events?: EventEmitter2,
	) {}

	async registerDisplay(
		registerDto: RegisterDisplayDto,
		_userAgent: string,
		clientIp: string,
	): Promise<RegistrationResult> {
		const dtoInstance = await this.validateDto(RegisterDisplayDto, registerDto);

		// IsMACAddress validates syntax only. Linux and privacy-restricted clients may all return
		// the same sentinel. Never look up or rotate the credentials of a legacy sentinel row.
		const address = dtoInstance.mac_address.replace(/[^a-f0-9]/gi, '').toLowerCase();
		if (/^(?:0+|f+|020000000000)$/.test(address)) {
			throw new DisplaysValidationException('A stable, non-placeholder display address is required.');
		}

		let display = await this.displaysService.findByMacAddress(dtoInstance.mac_address);
		let created = false;
		if (!display) {
			try {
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
				created = true;
			} catch (error) {
				// Another registration won the same unique address while this request was in flight.
				if (
					!(
						error instanceof Error &&
						error.message.includes('UNIQUE constraint failed: displays_module_displays.macAddress')
					)
				)
					throw error;
				display = await this.displaysService.findByMacAddress(dtoInstance.mac_address);
				if (!display) throw error;
			}
		}

		if (!created) {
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
			// A replay may be the first chance to repair an interrupted registration, even on a no-op.
			await this.displaysService.reconcileDevice(display.id);
		}

		// Claim the row before replacing credentials. Concurrent replays serialize here, a deletion
		// cannot leave a new live token, and saving an old display snapshot cannot undo a room change.
		const issued = await this.displayRepository.manager.transaction(async (manager) => {
			const result = await manager.update(DisplayEntity, display.id, { registeredFromIp: clientIp });
			if (result.affected !== 1) throw new DisplaysValidationException('Display registration no longer exists.');
			display.registeredFromIp = clientIp;
			await this.tokensService.revokeByOwnerId(display.id, TokenOwnerType.DISPLAY, manager);
			return this.displayTokenService.issue(display);
		});
		// Invalidate scoped sockets only after the replacement credentials have committed.
		if (!created) this.events?.emit(DISPLAY_CREDENTIALS_CHANGED, { id: display.id, successorId: issued.tokenId });
		return { display, accessToken: issued.accessToken };
	}

	/**
	 * Rotates the presented display token: in one transaction its successor is stored, the presented token is marked
	 * rotated, and the display's other tokens are revoked. A token presented again within REFRESH_TOKEN_REUSE_GRACE_MS of its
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

		// Signed only: it is stored by the same transaction that rotates the presented token, so a failure or a lost
		// race leaves no orphan live token behind.
		const successor = this.displayTokenService.prepare(display);

		const rotated = await this.tokensService.rotateDisplayToken({
			tokenId: storedToken.id,
			displayId,
			successor: {
				id: successor.tokenId,
				token: successor.accessToken,
				expiresAt: successor.expiresAt,
				name: successor.name,
				description: successor.description,
			},
		});

		if (rotated) {
			this.events?.emit(DISPLAY_CREDENTIALS_CHANGED, { id: displayId, successorId: successor.tokenId });
			this.logger.debug(`Rotated display token id=${storedToken.id} to id=${successor.tokenId} display=${displayId}`);

			return { accessToken: successor.accessToken, expiresAt: successor.expiresAt };
		}

		// The presented token was rotated or revoked meanwhile; nothing was stored for this request.
		this.logger.debug(`Lost the rotation of display token id=${storedToken.id} display=${displayId}`);

		const current = await this.findDisplayToken(displayId, currentToken);

		if (!current.rotatedAt) {
			// Revoked meanwhile without a rotation (re-pairing, unregister): nothing to hand out.
			this.logger.warn(`Token is revoked for display=${displayId}`);
			throw new UnauthorizedException('Token has been revoked');
		}

		return this.answerRepeatedRefresh(display, current);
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
