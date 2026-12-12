import { BeforeApplicationShutdown, Injectable, OnModuleInit } from '@nestjs/common';

import { createExtensionLogger } from '../../../common/logger';
import { AUTH_MODULE_NAME } from '../auth.constants';

import { TokensService } from './tokens.service';

export const refreshTokenHousekeepingIntervalMs = 60 * 60 * 1000;

/**
 * Removes expired rotated refresh tombstones on a timer, so the rows of a session that is never refreshed again
 * (logged out, abandoned) do not stay in the database. A refresh also removes its own owner's expired tombstones.
 */
@Injectable()
export class RefreshTokenHousekeepingService implements OnModuleInit, BeforeApplicationShutdown {
	private readonly logger = createExtensionLogger(AUTH_MODULE_NAME, 'RefreshTokenHousekeepingService');

	private timer?: NodeJS.Timeout;
	private inFlight?: Promise<void>;

	constructor(private readonly tokensService: TokensService) {}

	onModuleInit(): void {
		this.timer = setInterval(() => void this.sweep(), refreshTokenHousekeepingIntervalMs);
		this.timer.unref();
	}

	beforeApplicationShutdown(): Promise<void> | undefined {
		if (this.timer) clearInterval(this.timer);

		return this.inFlight;
	}

	/** One sweep; joins the running one instead of starting a second. Never throws. */
	sweep(): Promise<void> {
		if (this.inFlight !== undefined) return this.inFlight;

		const sweep = this.run().finally(() => {
			this.inFlight = undefined;
		});

		this.inFlight = sweep;

		return sweep;
	}

	private async run(): Promise<void> {
		try {
			await this.tokensService.removeExpiredRotatedRefreshTokens();
		} catch (error) {
			const err = error as Error;

			this.logger.warn('Failed to remove expired rotated refresh tokens', { message: err.message });
		}
	}
}
